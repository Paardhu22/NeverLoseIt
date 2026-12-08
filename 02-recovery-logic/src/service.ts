// In-memory RecoveryService for MOCK MODE and tests. SERVER-SIDE ONLY (exported from `./server`).
//
// This is a simulation: state lives in memory, staff "auth" is an allow-list, and image analysis defaults to the mock
// analyzer. Importing it in a browser bundle ships its private mock records to the client; that is acceptable for
// clearly labelled demo data only. With real data the same RecoveryService interface must sit behind a server.
import { browseCheckpointItems, summarizeInventory, transitionItem } from './inventory';
import { scoreMatch } from './matching';
import { buildNavGraph, findRoute, nearestCheckpoints, routeCandidates } from './navigation';
import type { NavGraph, NavGraphOptions } from './navigation';
import { createFoundItem, createLostReport } from './reporting';
import type { FoundItemInput, LostReportInput } from './reporting';
import { fail, ok } from './schema';
import type { Failure, FoundItem, ImageEvidence, LostReport, Mall, Result } from './schema';
import type { RecoveryService, StaffActor } from './service-types';
import { moveTask, suggestAssignee } from './tasks';
import type { RecoveryTask, TaskKind } from './tasks';
import { fnv1a, parseTime } from './text';
import { mockImageAnalyzer } from './adapters';
import type { ImageAnalyzer } from './adapters';
import {
  buildReviewPacket, completeHandoff, promptsFor, refreshClaim, releasesItem, reviewClaim, startClaim,
  submitAnswers, toPublicClaimView,
} from './verification';
import type { Claim, PrivateItemRecord, SecretAttribute, VerificationOptions } from './verification';
import { planRecovery } from './workflow';
import type { RecoveryPlan } from './workflow';

export type InMemoryServiceConfig = {
  mall: Mall;
  items: FoundItem[];
  /** Private verification records, keyed by itemId. Never exposed by any service method. */
  privateRecords?: PrivateItemRecord[];
  reports?: LostReport[];
  /** Injectable clock (ISO string). Default: the real clock. */
  now?: () => string;
  imageAnalyzer?: ImageAnalyzer;
  verification?: VerificationOptions;
  nav?: NavGraphOptions;
  /** Staff ids allowed to review/hand over. Default ['staff-demo']. MOCK auth only. */
  staffIds?: string[];
};

export type InMemoryRecoveryService = RecoveryService & {
  /** Test/debug helper: current items snapshot. */
  snapshotItems(): FoundItem[];
  /** Expire overdue claims and release their items. Returns the ids that expired. */
  sweepExpired(): string[];
  /** File a lost report with AI-derived evidence already attached (used by the agent coordinator). */
  fileLostReport(input: LostReportInput, extras?: { imageEvidence?: ImageEvidence; claimantRef?: string }): Promise<Result<{ report: LostReport; plan: RecoveryPlan }, Failure[]>>;
  /** File a found item; `extraSecrets` are additional PRIVATE verification details (e.g. AI-generated). */
  fileFoundItem(input: FoundItemInput, extras?: { imageEvidence?: ImageEvidence; extraSecrets?: SecretAttribute[] }): Promise<Result<{ item: FoundItem; warnings: string[] }, Failure[]>>;
  /** Open staff task not tied to a claim (search / notify). */
  createStaffTask(input: { kind: TaskKind; title: string; checkpointId: string; reportId?: string; itemId?: string; notes?: string }): RecoveryTask;
  getReport(id: string): LostReport | undefined;
  getReportOwner(id: string): string | undefined;
  /** All lost reports on file. */
  listOpenReports(): LostReport[];
  /** Swap in a new/edited layout (e.g. from the layout builder). Rebuilds the nav graph; inventory is kept. */
  updateMall(mall: Mall): void;
  readonly graph: NavGraph;
};

export function createInMemoryRecoveryService(config: InMemoryServiceConfig): InMemoryRecoveryService {
  const now = config.now ?? (() => new Date().toISOString());
  let mall = config.mall;
  let graph = buildNavGraph(mall, config.nav);
  const analyzer = config.imageAnalyzer ?? mockImageAnalyzer;
  const staff = new Set(config.staffIds ?? ['staff-demo']);
  let items = [...config.items];
  const records = new Map((config.privateRecords ?? []).map(r => [r.itemId, r] as const));
  const reports = new Map((config.reports ?? []).map(r => [r.id, r] as const));
  const reportOwners = new Map<string, string>();
  const claims = new Map<string, Claim>();
  const tasks = new Map<string, RecoveryTask>();
  let counter = 0;

  const authorize = (actor: StaffActor): Failure | undefined =>
    staff.has(actor.id) ? undefined : { code: 'unauthorized', message: 'Staff access required.' };

  const setItemStatus = (itemId: string, to: FoundItem['status']) => {
    const r = transitionItem(items, itemId, to);
    if (r.ok) items = r.value;
  };

  const addTask = (kind: TaskKind, claim: Claim, title: string) => {
    const item = items.find(i => i.id === claim.itemId);
    if (!item) return;
    const id = `task-${fnv1a(`${claim.id}|${kind}`)}`;
    if (tasks.has(id)) return;
    const t = now();
    tasks.set(id, { id, kind, claimId: claim.id, itemId: item.id, checkpointId: item.checkpointId, title: `${title}: ${item.title}`, status: 'open', createdAt: t, updatedAt: t });
  };
  const closeTasks = (claimId: string, to: 'done' | 'cancelled', only?: TaskKind) => {
    for (const t of tasks.values()) {
      if (t.claimId !== claimId || (only && t.kind !== only)) continue;
      const r = moveTask(t, to, now());
      if (r.ok) tasks.set(t.id, r.value);
    }
  };
  /** Keep staff tasks in step with claim progress. */
  const track = (before: Claim | undefined, after: Claim) => {
    if (before?.status === after.status) return;
    switch (after.status) {
      case 'under-review': addTask('review-claim', after, 'Review ownership claim'); break;
      case 'approved': closeTasks(after.id, 'done', 'review-claim'); addTask('prepare-handoff', after, 'Prepare handoff and check photo ID'); break;
      case 'handed-over': case 'rejected': closeTasks(after.id, 'done'); break;
      case 'locked': case 'expired': case 'cancelled': closeTasks(after.id, 'cancelled'); break;
      default: break;
    }
  };

  /** Apply expiry to one claim, persist it and release its item when it ends. */
  const sync = (claim: Claim): Claim => {
    const next = refreshClaim(claim, now());
    if (next !== claim) {
      claims.set(next.id, next);
      track(claim, next);
      if (releasesItem(next.status)) setItemStatus(next.itemId, 'available');
    }
    return next;
  };

  const store = (claim: Claim): Claim => {
    const before = claims.get(claim.id);
    claims.set(claim.id, claim);
    track(before, claim);
    if (releasesItem(claim.status) && before && !releasesItem(before.status)) setItemStatus(claim.itemId, 'available');
    return claim;
  };

  async function fileLostReport(input: LostReportInput, extras: { imageEvidence?: ImageEvidence; claimantRef?: string } = {}): Promise<Result<{ report: LostReport; plan: RecoveryPlan }, Failure[]>> {
    const made = createLostReport(input, { mall, now: now(), existingIds: reports.keys() });
    if (!made.ok) return made;
    const report = { ...made.value };
    if (extras.imageEvidence) report.imageEvidence = extras.imageEvidence;
    else if (report.imageUrl) report.imageEvidence = await analyzer.analyze({ imageUrl: report.imageUrl, hint: report.title ?? report.description });
    reports.set(report.id, report);
    if (extras.claimantRef) reportOwners.set(report.id, extras.claimantRef);
    return ok({ report, plan: planRecovery({ report, items, graph }) });
  }

  async function fileFoundItem(input: FoundItemInput, extras: { imageEvidence?: ImageEvidence; extraSecrets?: SecretAttribute[] } = {}): Promise<Result<{ item: FoundItem; warnings: string[] }, Failure[]>> {
    const made = createFoundItem(input, { mall, now: now(), existingIds: items.map(i => i.id) });
    if (!made.ok) return made;
    const warnings = [...made.value.warnings];
    const item = { ...made.value.item };
    if (extras.imageEvidence) item.imageEvidence = extras.imageEvidence;
    else if (item.imageUrl) item.imageEvidence = await analyzer.analyze({ imageUrl: item.imageUrl, hint: item.title });
    const secrets = [...(made.value.privateRecord?.secrets ?? []), ...(extras.extraSecrets ?? [])];
    items = [...items, item];
    if (secrets.length) records.set(item.id, { itemId: item.id, secrets });
    // The "need 2 private details" warning from createFoundItem is stale once AI secrets are added.
    return ok({ item, warnings: secrets.length >= 2 ? warnings.filter(w => !w.startsWith('Add at least 2')) : warnings });
  }

  return {
    get graph() { return graph; },
    snapshotItems: () => [...items],
    updateMall(next) { mall = next; graph = buildNavGraph(mall, config.nav); },

    sweepExpired() {
      const expired: string[] = [];
      for (const c of [...claims.values()]) if (sync(c).status === 'expired' && c.status !== 'expired') expired.push(c.id);
      return expired;
    },

    async getInventory(checkpointId, options) {
      return browseCheckpointItems(items, checkpointId, options);
    },
    async getInventorySummary() {
      return summarizeInventory(mall, items);
    },
    async getRoute(from, checkpointId, options) {
      return findRoute(graph, from, checkpointId, options);
    },
    async getRouteOptions(from, checkpointId, options) {
      return routeCandidates(graph, from, checkpointId, options);
    },
    async getNearestCheckpoints(from, limit, options) {
      return nearestCheckpoints(graph, from, limit, options);
    },

    fileLostReport,
    fileFoundItem,
    async submitLostReport(input) {
      return fileLostReport(input);
    },
    async reportFoundItem(input) {
      return fileFoundItem(input);
    },
    createStaffTask(input) {
      const t = now();
      const id = `task-${fnv1a(`${input.kind}|${input.reportId ?? input.itemId ?? ''}|${input.title}|${++counter}`)}`;
      const task: RecoveryTask = { id, kind: input.kind, title: input.title, checkpointId: input.checkpointId, status: 'open', createdAt: t, updatedAt: t };
      if (input.reportId) task.reportId = input.reportId;
      if (input.itemId) task.itemId = input.itemId;
      if (input.notes) task.notes = input.notes;
      tasks.set(id, task);
      return task;
    },
    getReport: id => reports.get(id),
    getReportOwner: id => reportOwners.get(id),
    listOpenReports: () => [...reports.values()],

    async startClaim({ itemId, claimantRef, reportId }) {
      const item = items.find(i => i.id === itemId);
      if (!item) return fail('unknown-item', `Unknown item "${itemId}".`);
      // A claimant who already failed/was rejected for this item must go to staff, not retry online.
      const blocked = [...claims.values()].some(c => c.itemId === itemId && c.claimantRef === claimantRef && (c.status === 'locked' || c.status === 'rejected'));
      if (blocked) return fail('claim-blocked', 'Please speak to mall staff about this item.');
      const record = records.get(itemId);
      if (!record) return fail('manual-verification-required', 'Not enough private details are on file for online verification. Please ask staff to verify in person.');
      const report = reportId ? reports.get(reportId) : undefined;
      const claimId = `claim-${fnv1a(`${itemId}|${claimantRef}|${now()}|${++counter}`)}`;
      const started = startClaim({
        claimId, item, record, claimantRef, now: now(), options: config.verification,
        matchScore: report ? scoreMatch(report, item, { graph }).score : undefined,
      });
      if (!started.ok) return started;
      const reserve = transitionItem(items, itemId, 'pending');
      if (!reserve.ok) return reserve;
      items = reserve.value;
      claims.set(claimId, started.value.claim);
      return ok({ claim: toPublicClaimView(started.value.claim), prompts: started.value.prompts });
    },

    async submitClaimAnswers({ claimId, answers }) {
      const existing = claims.get(claimId);
      if (!existing) return fail('unknown-claim', 'Unknown claim.');
      const current = sync(existing);
      const record = records.get(current.itemId);
      if (!record) return fail('manual-verification-required', 'This item needs in-person verification.');
      const r = submitAnswers(current, record, answers, now());
      if (!r.ok) return r;
      store(r.value.claim);
      return ok({ claim: toPublicClaimView(r.value.claim), outcome: r.value.outcome });
    },

    async getClaim(claimId) {
      const existing = claims.get(claimId);
      if (!existing) return fail('unknown-claim', 'Unknown claim.');
      const claim = sync(existing);
      const record = records.get(claim.itemId);
      const view = toPublicClaimView(claim);
      return ok(claim.status === 'challenge' && record ? { claim: view, prompts: promptsFor(claim, record) } : { claim: view });
    },

    async listClaimsForReview(actor) {
      const denied = authorize(actor);
      if (denied) return { ok: false, error: denied };
      const packets = [...claims.values()].map(sync)
        .filter(c => c.status === 'under-review')
        .sort((a, b) => (parseTime(a.createdAt) ?? 0) - (parseTime(b.createdAt) ?? 0) || a.id.localeCompare(b.id))
        .flatMap(c => {
          const record = records.get(c.itemId);
          const item = items.find(i => i.id === c.itemId);
          return record && item ? [buildReviewPacket(c, record, item)] : [];
        });
      return ok(packets);
    },

    async decideClaim({ claimId, staff: actor, decision, note }) {
      const denied = authorize(actor);
      if (denied) return { ok: false, error: denied };
      const existing = claims.get(claimId);
      if (!existing) return fail('unknown-claim', 'Unknown claim.');
      const input: Parameters<typeof reviewClaim>[1] = { reviewerId: actor.id, decision };
      if (note) input.note = note;
      const r = reviewClaim(sync(existing), input, now(), config.verification);
      if (!r.ok) return r;
      store(r.value);
      return ok(toPublicClaimView(r.value));
    },

    async completeHandoff({ claimId, staff: actor, idChecked, note }) {
      const denied = authorize(actor);
      if (denied) return { ok: false, error: denied };
      const existing = claims.get(claimId);
      if (!existing) return fail('unknown-claim', 'Unknown claim.');
      const input: Parameters<typeof completeHandoff>[1] = { staffId: actor.id, idChecked };
      if (note) input.note = note;
      const r = completeHandoff(sync(existing), input, now());
      if (!r.ok) return r;
      store(r.value);
      setItemStatus(r.value.itemId, 'returned');
      return ok(toPublicClaimView(r.value));
    },

    async listTasks({ staff: actor, status, assigneeId }) {
      const denied = authorize(actor);
      if (denied) return { ok: false, error: denied };
      const list = [...tasks.values()]
        .filter(t => (!status || t.status === status) && (!assigneeId || t.assigneeId === assigneeId))
        .sort((a, b) => (parseTime(a.createdAt) ?? 0) - (parseTime(b.createdAt) ?? 0)); // stable: ties keep creation order
      return ok(list);
    },

    async assignTask({ taskId, staff: actor, assigneeId }) {
      const denied = authorize(actor);
      if (denied) return { ok: false, error: denied };
      const task = tasks.get(taskId);
      if (!task) return fail('unknown-task', 'Unknown task.');
      const target = assigneeId ?? suggestAssignee([...tasks.values()], [...staff]);
      if (!target || !staff.has(target)) return fail('invalid-assignee', 'The assignee must be a staff member.', 'assigneeId');
      const r = moveTask(task, 'assigned', now(), target);
      if (!r.ok) return r;
      tasks.set(taskId, r.value);
      return ok(r.value);
    },

    async updateTask({ taskId, staff: actor, status }) {
      const denied = authorize(actor);
      if (denied) return { ok: false, error: denied };
      const task = tasks.get(taskId);
      if (!task) return fail('unknown-task', 'Unknown task.');
      if (task.assigneeId && task.assigneeId !== actor.id) return fail('not-assignee', 'Only the assigned staff member can update this task.');
      const r = moveTask(task, status, now());
      if (!r.ok) return r;
      tasks.set(taskId, r.value);
      return ok(r.value);
    },
  };
}
