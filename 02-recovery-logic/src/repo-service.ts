// Repository-backed recovery service. SERVER-SIDE ONLY (exported from `./server`).
//
// Same behaviour as the in-memory service (it reuses the same pure verification, task, inventory and matching
// functions) but every read and write goes through a `RecoveryRepository`, so the same code runs against the local
// in-memory store or Firestore. Multi-step changes run inside `repo.transact`:
//   * starting a claim reserves the item and creates the claim together (no double-claim, no orphaned reservation)
//   * answers, decisions and handoff update the claim, the item and the staff tasks together
//   * every state change also writes the claimant's durable in-app notification / history entry
// Identity is NOT decided here: the HTTP layer authenticates callers and passes the uid as `claimantRef` / staff id.
import { mockImageAnalyzer } from './adapters';
import { browseCheckpointItems, categoryCounts, summarizeInventory, transitionItem } from './inventory';
import { scoreMatch } from './matching';
import { buildNavGraph, findRoute, nearestCheckpoints, routeCandidates } from './navigation';
import type { NavGraph, NavGraphOptions } from './navigation';
import { MAX_CLAIMS_SCAN, MAX_ITEMS_SCAN, MAX_REPORTS_SCAN, MAX_TASKS_SCAN, isSafeId } from './repository';
import type { RecoveryRepository, StoredReport, Tx, UserEvent, UserEventKind } from './repository';
import { createFoundItem, createLostReport } from './reporting';
import type { FoundItemInput, LostReportInput } from './reporting';
import { fail, ok } from './schema';
import type { Failure, FoundItem, ImageEvidence, LostReport, Mall, Result } from './schema';
import type { RecoveryService, StaffActor } from './service-types';
import { moveTask, suggestAssignee } from './tasks';
import type { RecoveryTask, TaskKind } from './tasks';
import { fnv1a, parseTime } from './text';
import type { ImageAnalyzer } from './adapters';
import {
  buildReviewPacket, completeHandoff, promptsFor, refreshClaim, releasesItem, reviewClaim, startClaim,
  submitAnswers, toPublicClaimView,
} from './verification';
import type { Claim, PrivateItemRecord, PublicClaimView, SecretAttribute, SubmitOutcome, VerificationOptions, VerificationPrompt } from './verification';
import { planRecovery } from './workflow';
import type { RecoveryPlan } from './workflow';

export type RepoServiceConfig = {
  repo: RecoveryRepository;
  /** Used only when the repository holds no layout yet. */
  defaultMall: Mall;
  now?: () => string;
  imageAnalyzer?: ImageAnalyzer;
  verification?: VerificationOptions;
  nav?: NavGraphOptions;
  /** Always-staff uids (the local demo allow-list or STAFF_UIDS). Firestore users with role staff/admin are staff too. */
  staffIds?: string[];
  /** At most this many unfinished claims per claimant. Default 3. */
  maxActiveClaimsPerClaimant?: number;
};

export type ClaimantCheck = { claimantRef?: string };
export type NotifyInput = { kind: UserEventKind; title: string; body: string; notify?: boolean; reportId?: string; itemId?: string; claimId?: string; checkpointId?: string; key?: string };

export type RepoRecoveryService = Omit<RecoveryService, 'getClaim' | 'submitClaimAnswers'> & {
  readonly graph: NavGraph;
  readonly repo: RecoveryRepository;
  /** Pass `claimantRef` to require that the claim belongs to that user (answers: "unknown claim" otherwise). */
  getClaim(claimId: string, check?: ClaimantCheck): Promise<Result<{ claim: PublicClaimView; prompts?: VerificationPrompt[] }>>;
  submitClaimAnswers(input: { claimId: string; answers: Record<string, string>; claimantRef?: string }): Promise<Result<{ claim: PublicClaimView; outcome: SubmitOutcome }>>;
  fileLostReport(input: LostReportInput, extras?: { imageEvidence?: ImageEvidence; ownerRef?: string }): Promise<Result<{ report: LostReport; plan: RecoveryPlan }, Failure[]>>;
  fileFoundItem(input: FoundItemInput, extras?: { imageEvidence?: ImageEvidence; extraSecrets?: SecretAttribute[] }): Promise<Result<{ item: FoundItem; warnings: string[] }, Failure[]>>;
  createStaffTask(input: { kind: TaskKind; title: string; checkpointId: string; reportId?: string; itemId?: string; notes?: string; key?: string }): Promise<RecoveryTask>;
  getReport(id: string): Promise<StoredReport | undefined>;
  listOpenReports(limit?: number): Promise<StoredReport[]>;
  getItem(id: string): Promise<FoundItem | undefined>;
  categoryCountsAt(checkpointId: string): Promise<ReturnType<typeof categoryCounts>>;
  /** Staff publish a layout: it is persisted and served to every signed-in session. */
  updateMall(mall: Mall, by?: string): Promise<void>;
  /** The current layout with how it got there (`published` = staff pushed it; otherwise the built-in default). */
  currentMall(): Promise<{ mall: Mall; published: boolean; updatedAt?: string; updatedBy?: string }>;
  /** Expire overdue claims and release their items. Returns the ids that expired. */
  sweepExpired(): Promise<string[]>;
  isStaff(uid: string): Promise<boolean>;
  notifyUser(uid: string, input: NotifyInput): Promise<void>;
  /** Insert demo data exactly once per `key`, even across restarts. */
  seedOnce(key: string, data: { items?: FoundItem[]; privateRecords?: PrivateItemRecord[] }): Promise<boolean>;
};

const taskId = (kind: string, key: string) => `task-${fnv1a(`${kind}|${key}`)}`;

export async function createRepoRecoveryService(config: RepoServiceConfig): Promise<RepoRecoveryService> {
  const { repo } = config;
  const now = config.now ?? (() => new Date().toISOString());
  const analyzer = config.imageAnalyzer ?? mockImageAnalyzer;
  const staffIds = new Set(config.staffIds ?? []);
  const maxActive = config.maxActiveClaimsPerClaimant ?? 3;
  let mall = (await repo.getMall()) ?? config.defaultMall;
  if (!(await repo.getMall())) await repo.putMall(mall, { published: false }, now());
  let graph = buildNavGraph(mall, config.nav);
  let counter = 0;

  const isStaff = async (uid: string): Promise<boolean> => {
    if (staffIds.has(uid)) return true;
    const role = (await repo.getUser(uid))?.role;
    return role === 'staff' || role === 'admin';
  };
  const staffList = async () => [...new Set([...staffIds, ...(await repo.listStaffIds(100))])];
  const denied = async (actor: StaffActor): Promise<Failure | undefined> => ((await isStaff(actor.id)) ? undefined : { code: 'unauthorized', message: 'Staff access required.' });

  /** Queue a durable user event inside a transaction. `key` makes it idempotent across retries. */
  const queueEvent = (tx: Tx, uid: string, e: NotifyInput) => {
    const id = `ev-${fnv1a(`${uid}|${e.key ?? `${e.kind}|${e.claimId ?? e.reportId ?? e.itemId ?? ''}|${++counter}|${now()}`}`)}`;
    const event: UserEvent = { id, kind: e.kind, title: e.title, body: e.body, notify: e.notify ?? true, createdAt: now() };
    for (const k of ['reportId', 'itemId', 'claimId', 'checkpointId'] as const) if (e[k]) event[k] = e[k];
    tx.addUserEvent(uid, event);
  };

  /** Staff tasks that follow a claim's status, plus the claimant's notification. All within `tx`. */
  async function track(tx: Tx, before: Claim | undefined, after: Claim, item: FoundItem | undefined): Promise<void> {
    if (before?.status === after.status) return;
    const t = now();
    const existing = await tx.tasksForClaim(after.id);
    const add = (kind: TaskKind, title: string) => {
      if (!item) return;
      const id = taskId(kind, after.id);
      if (existing.some(x => x.id === id)) return;
      tx.putTask({ id, kind, claimId: after.id, itemId: item.id, checkpointId: item.checkpointId, title: `${title}: ${item.title}`, status: 'open', createdAt: t, updatedAt: t });
    };
    const close = (to: 'done' | 'cancelled', only?: TaskKind) => {
      for (const task of existing) {
        if (only && task.kind !== only) continue;
        if (task.status === 'done' || task.status === 'cancelled') continue;
        // The claim's lifecycle (not a person) closes these tasks, so an unstarted task may go straight to done.
        const r = moveTask(task, to, t);
        tx.putTask(r.ok ? r.value : { ...task, status: to, updatedAt: t });
      }
    };
    const ref = { claimId: after.id, itemId: after.itemId, checkpointId: item?.checkpointId };
    const name = item?.title ?? 'your item';
    switch (after.status) {
      case 'under-review':
        add('review-claim', 'Review ownership claim');
        queueEvent(tx, after.claimantRef, { ...ref, kind: 'claim-under-review', key: `${after.id}|under-review`, title: 'Your answers are with staff', body: `Thanks. Mall staff will review your ownership claim for ${name}. Nothing is handed over until they approve it.` });
        break;
      case 'approved':
        close('done', 'review-claim');
        add('prepare-handoff', 'Prepare handoff and check photo ID');
        queueEvent(tx, after.claimantRef, { ...ref, kind: 'claim-approved', key: `${after.id}|approved`, title: 'Staff approved your claim', body: `Collect ${name} from the collection point and bring photo ID. Staff will check it before handing the item over.` });
        break;
      case 'handed-over':
        close('done');
        queueEvent(tx, after.claimantRef, { ...ref, kind: 'item-returned', key: `${after.id}|handed-over`, title: 'Item returned', body: `${name} was handed back to you.` });
        break;
      case 'rejected':
        close('done');
        queueEvent(tx, after.claimantRef, { ...ref, kind: 'claim-rejected', key: `${after.id}|rejected`, title: 'Claim not approved', body: 'Staff could not confirm ownership. Please speak to mall staff at the collection point.' });
        break;
      case 'locked':
        close('cancelled');
        queueEvent(tx, after.claimantRef, { ...ref, kind: 'claim-locked', key: `${after.id}|locked`, title: 'Verification locked', body: 'Too many incorrect answers. Please speak to mall staff.' });
        break;
      case 'expired':
        close('cancelled');
        queueEvent(tx, after.claimantRef, { ...ref, kind: 'claim-expired', key: `${after.id}|expired`, title: 'Claim expired', body: `Your claim for ${name} expired. You can start again if the item is still available.` });
        break;
      case 'cancelled':
        close('cancelled');
        break;
      default: break;
    }
  }

  /** Apply expiry, persist the change, release the item. Returns the (possibly updated) claim. */
  async function sync(tx: Tx, claim: Claim): Promise<Claim> {
    const next = refreshClaim(claim, now());
    if (next === claim) return claim;
    tx.putClaim(next);
    const item = await tx.getItem(next.itemId);
    await track(tx, claim, next, item);
    if (item && releasesItem(next.status) && item.status === 'pending') tx.putItem({ ...item, status: 'available' });
    return next;
  }

  /** Persist a new claim state: tasks, notification, and item release (when the claim ends) together. */
  async function store(tx: Tx, before: Claim, after: Claim): Promise<void> {
    tx.putClaim(after);
    const item = await tx.getItem(after.itemId);
    await track(tx, before, after, item);
    if (item && releasesItem(after.status) && !releasesItem(before.status) && item.status === 'pending') tx.putItem({ ...item, status: 'available' });
  }

  const owns = (claim: Claim, check?: ClaimantCheck) => !check?.claimantRef || claim.claimantRef === check.claimantRef;
  const unknownClaim = () => fail('unknown-claim', 'Unknown claim.');
  const availableItems = () => repo.listItems({ status: 'available', limit: MAX_ITEMS_SCAN });

  async function fileLostReport(input: LostReportInput, extras: { imageEvidence?: ImageEvidence; ownerRef?: string } = {}): Promise<Result<{ report: LostReport; plan: RecoveryPlan }, Failure[]>> {
    const recent = await repo.listReports(MAX_REPORTS_SCAN);
    const made = createLostReport(input, { mall, now: now(), existingIds: recent.map(r => r.report.id) });
    if (!made.ok) return made;
    const report = { ...made.value };
    if (extras.imageEvidence) report.imageEvidence = extras.imageEvidence;
    else if (report.imageUrl) report.imageEvidence = await analyzer.analyze({ imageUrl: report.imageUrl, hint: report.title ?? report.description });
    const stored: StoredReport = extras.ownerRef ? { report, ownerRef: extras.ownerRef } : { report };
    const created = await repo.transact(async tx => {
      if (await tx.getReport(report.id)) return false;
      tx.putReport(stored);
      if (extras.ownerRef) queueEvent(tx, extras.ownerRef, { kind: 'report-filed', notify: false, reportId: report.id, key: `${report.id}|filed`, title: 'Lost report filed', body: report.title ?? report.description.slice(0, 80) });
      return true;
    });
    if (!created) return { ok: false, error: [{ code: 'duplicate-report', message: 'This report was already filed.' }] };
    return ok({ report, plan: planRecovery({ report, items: await availableItems(), graph }) });
  }

  async function fileFoundItem(input: FoundItemInput, extras: { imageEvidence?: ImageEvidence; extraSecrets?: SecretAttribute[] } = {}): Promise<Result<{ item: FoundItem; warnings: string[] }, Failure[]>> {
    const nearby = input.checkpointId ? await repo.listItems({ checkpointId: input.checkpointId, limit: MAX_ITEMS_SCAN }) : [];
    const made = createFoundItem(input, { mall, now: now(), existingIds: nearby.map(i => i.id) });
    if (!made.ok) return made;
    const warnings = [...made.value.warnings];
    const item = { ...made.value.item };
    if (extras.imageEvidence) item.imageEvidence = extras.imageEvidence;
    else if (item.imageUrl) item.imageEvidence = await analyzer.analyze({ imageUrl: item.imageUrl, hint: item.title });
    const secrets = [...(made.value.privateRecord?.secrets ?? []), ...(extras.extraSecrets ?? [])];
    const created = await repo.transact(async tx => {
      if (await tx.getItem(item.id)) return false;
      tx.putItem(item);
      if (secrets.length) tx.putRecord({ itemId: item.id, secrets });
      return true;
    });
    if (!created) return { ok: false, error: [{ code: 'duplicate-item', message: 'This item was already filed.' }] };
    return ok({ item, warnings: secrets.length >= 2 ? warnings.filter(w => !w.startsWith('Add at least 2')) : warnings });
  }

  return {
    repo,
    get graph() { return graph; },
    isStaff,
    async updateMall(next, by) { await repo.putMall(next, { published: true, by }, now()); mall = next; graph = buildNavGraph(mall, config.nav); },
    async currentMall() { const m = await repo.getMallMeta(); return { mall, ...m }; },

    async sweepExpired() {
      const expired: string[] = [];
      const open = await repo.claimsByStatus(['challenge', 'under-review', 'approved'], MAX_CLAIMS_SCAN);
      for (const c of open) {
        if (refreshClaim(c, now()) === c) continue;
        const changed = await repo.transact(async tx => {
          const cur = await tx.getClaim(c.id);
          if (!cur) return false;
          return (await sync(tx, cur)).status === 'expired' && cur.status !== 'expired';
        });
        if (changed) expired.push(c.id);
      }
      return expired;
    },

    async getInventory(checkpointId, options) {
      return browseCheckpointItems(await repo.listItems({ checkpointId, limit: MAX_ITEMS_SCAN }), checkpointId, options);
    },
    async getInventorySummary() { return summarizeInventory(mall, await repo.listItems({ limit: MAX_ITEMS_SCAN })); },
    async categoryCountsAt(checkpointId) { return categoryCounts(await repo.listItems({ checkpointId, limit: MAX_ITEMS_SCAN }), checkpointId); },
    async getItem(id) { return repo.transact(tx => tx.getItem(id)); },
    async getRoute(from, checkpointId, options) { return findRoute(graph, from, checkpointId, options); },
    async getRouteOptions(from, checkpointId, options) { return routeCandidates(graph, from, checkpointId, options); },
    async getNearestCheckpoints(from, limit, options) { return nearestCheckpoints(graph, from, limit, options); },

    fileLostReport,
    fileFoundItem,
    async submitLostReport(input) { return fileLostReport(input); },
    async reportFoundItem(input) { return fileFoundItem(input); },

    async createStaffTask(input) {
      const t = now();
      const id = taskId(input.kind, `${input.key ?? `${input.reportId ?? input.itemId ?? ''}|${input.title}|${++counter}`}`);
      const task: RecoveryTask = { id, kind: input.kind, title: input.title, checkpointId: input.checkpointId, status: 'open', createdAt: t, updatedAt: t };
      if (input.reportId) task.reportId = input.reportId;
      if (input.itemId) task.itemId = input.itemId;
      if (input.notes) task.notes = input.notes;
      return repo.transact(async tx => (await tx.getTask(id)) ?? (tx.putTask(task), task));
    },
    async getReport(id) { return repo.transact(tx => tx.getReport(id)); },
    async listOpenReports(limit = MAX_REPORTS_SCAN) { return repo.listReports(Math.min(limit, MAX_REPORTS_SCAN)); },

    async notifyUser(uid, input) {
      if (!isSafeId(uid)) return;
      await repo.transact(async tx => { queueEvent(tx, uid, input); });
    },

    async seedOnce(key, data) {
      return repo.seedOnce(key, async tx => {
        for (const i of data.items ?? []) if (!(await tx.getItem(i.id))) tx.putItem(i);
        for (const r of data.privateRecords ?? []) if (!(await tx.getRecord(r.itemId))) tx.putRecord(r);
      }, now());
    },

    async startClaim({ itemId, claimantRef, reportId }) {
      if (!isSafeId(claimantRef)) return fail('invalid-claim', 'A valid claimant reference is required.', 'claimantRef');
      return repo.transact(async tx => {
        const item = await tx.getItem(itemId);
        if (!item) return fail('unknown-item', `Unknown item "${itemId}".`);
        const theirs = await tx.activeClaimsOf(claimantRef);
        // Expire stale claims first so they do not count against the claimant.
        const live: Claim[] = [];
        for (const c of theirs) { const s = await sync(tx, c); if (s.status === 'challenge' || s.status === 'under-review' || s.status === 'approved') live.push(s); }
        if (live.some(c => c.itemId === itemId)) return fail('duplicate-claim', 'You already have an open claim for this item.');
        if (live.length >= maxActive) return fail('too-many-claims', 'You have too many open claims. Finish or wait for one to end first.');
        // A claimant who already failed/was rejected for this item must go to staff, not retry online.
        const prior = await tx.claimsForItem(itemId);
        if (prior.some(c => c.claimantRef === claimantRef && (c.status === 'locked' || c.status === 'rejected'))) return fail('claim-blocked', 'Please speak to mall staff about this item.');
        const fresh = (await tx.getItem(itemId)) ?? item; // sync() above may have released it
        const record = await tx.getRecord(itemId);
        if (!record) return fail('manual-verification-required', 'Not enough private details are on file for online verification. Please ask staff to verify in person.');
        const stored = reportId ? await tx.getReport(reportId) : undefined;
        if (stored && stored.ownerRef && stored.ownerRef !== claimantRef) return fail('unknown-report', 'Unknown report.');
        const t = now();
        const claimId = `claim-${fnv1a(`${itemId}|${claimantRef}|${t}|${++counter}`)}`;
        const started = startClaim({ claimId, item: fresh, record, claimantRef, now: t, options: config.verification, matchScore: stored ? scoreMatch(stored.report, fresh, { graph }).score : undefined });
        if (!started.ok) return started;
        const reserve = transitionItem([fresh], itemId, 'pending'); // 'available' -> 'pending' or a clear failure
        if (!reserve.ok) return reserve;
        tx.putItem(reserve.value[0]!);
        tx.putClaim(started.value.claim);
        queueEvent(tx, claimantRef, { kind: 'verification-started', notify: false, claimId, itemId, reportId, checkpointId: fresh.checkpointId, key: `${claimId}|started`, title: 'Verification started', body: `Answer the private questions to prove ${fresh.title} is yours.` });
        return ok({ claim: toPublicClaimView(started.value.claim), prompts: started.value.prompts });
      });
    },

    async submitClaimAnswers({ claimId, answers, claimantRef }) {
      return repo.transact(async tx => {
        const existing = await tx.getClaim(claimId);
        if (!existing || !owns(existing, { claimantRef })) return unknownClaim();
        const current = await sync(tx, existing);
        const record = await tx.getRecord(current.itemId);
        if (!record) return fail('manual-verification-required', 'This item needs in-person verification.');
        const r = submitAnswers(current, record, answers, now());
        if (!r.ok) return r;
        await store(tx, current, r.value.claim);
        return ok({ claim: toPublicClaimView(r.value.claim), outcome: r.value.outcome });
      });
    },

    async getClaim(claimId, check) {
      return repo.transact(async tx => {
        const existing = await tx.getClaim(claimId);
        if (!existing || !owns(existing, check)) return unknownClaim();
        const claim = await sync(tx, existing);
        const record = await tx.getRecord(claim.itemId);
        const view = toPublicClaimView(claim);
        return ok(claim.status === 'challenge' && record ? { claim: view, prompts: promptsFor(claim, record) } : { claim: view });
      });
    },

    async listClaimsForReview(actor) {
      const d = await denied(actor);
      if (d) return { ok: false, error: d };
      const pending = await repo.claimsByStatus(['under-review'], MAX_CLAIMS_SCAN);
      const packets = await repo.transact(async tx => {
        const out = [];
        for (const c of pending.sort((a, b) => (parseTime(a.createdAt) ?? 0) - (parseTime(b.createdAt) ?? 0) || a.id.localeCompare(b.id))) {
          const cur = await sync(tx, c);
          if (cur.status !== 'under-review') continue;
          const [record, item] = await Promise.all([tx.getRecord(cur.itemId), tx.getItem(cur.itemId)]);
          if (record && item) out.push(buildReviewPacket(cur, record, item));
        }
        return out;
      });
      return ok(packets);
    },

    async decideClaim({ claimId, staff: actor, decision, note }) {
      const d = await denied(actor);
      if (d) return { ok: false, error: d };
      return repo.transact(async tx => {
        const existing = await tx.getClaim(claimId);
        if (!existing) return unknownClaim();
        const current = await sync(tx, existing);
        const input: Parameters<typeof reviewClaim>[1] = { reviewerId: actor.id, decision };
        if (note) input.note = note;
        const r = reviewClaim(current, input, now(), config.verification);
        if (!r.ok) return r;
        await store(tx, current, r.value);
        return ok(toPublicClaimView(r.value));
      });
    },

    async completeHandoff({ claimId, staff: actor, idChecked, note }) {
      const d = await denied(actor);
      if (d) return { ok: false, error: d };
      return repo.transact(async tx => {
        const existing = await tx.getClaim(claimId);
        if (!existing) return unknownClaim();
        const current = await sync(tx, existing);
        const input: Parameters<typeof completeHandoff>[1] = { staffId: actor.id, idChecked };
        if (note) input.note = note;
        const r = completeHandoff(current, input, now());
        if (!r.ok) return r;
        await store(tx, current, r.value);
        const item = await tx.getItem(r.value.itemId);
        if (item) { const ret = transitionItem([item], item.id, 'returned'); if (ret.ok) tx.putItem(ret.value[0]!); }
        return ok(toPublicClaimView(r.value));
      });
    },

    async listTasks({ staff: actor, status, assigneeId }) {
      const d = await denied(actor);
      if (d) return { ok: false, error: d };
      const list = (await repo.listTasks(MAX_TASKS_SCAN))
        .filter(t => (!status || t.status === status) && (!assigneeId || t.assigneeId === assigneeId))
        .sort((a, b) => (parseTime(a.createdAt) ?? 0) - (parseTime(b.createdAt) ?? 0) || a.id.localeCompare(b.id));
      return ok(list);
    },

    async assignTask({ taskId: id, staff: actor, assigneeId }) {
      const d = await denied(actor);
      if (d) return { ok: false, error: d };
      const staff = await staffList();
      return repo.transact(async tx => {
        const task = await tx.getTask(id);
        if (!task) return fail('unknown-task', 'Unknown task.');
        const target = assigneeId ?? suggestAssignee(await tx.recentTasks(MAX_TASKS_SCAN), staff);
        if (!target || !(await isStaff(target))) return fail('invalid-assignee', 'The assignee must be a staff member.', 'assigneeId');
        const r = moveTask(task, 'assigned', now(), target);
        if (!r.ok) return r;
        tx.putTask(r.value);
        return ok(r.value);
      });
    },

    async updateTask({ taskId: id, staff: actor, status }) {
      const d = await denied(actor);
      if (d) return { ok: false, error: d };
      return repo.transact(async tx => {
        const task = await tx.getTask(id);
        if (!task) return fail('unknown-task', 'Unknown task.');
        if (task.assigneeId && task.assigneeId !== actor.id) return fail('not-assignee', 'Only the assigned staff member can update this task.');
        const r = moveTask(task, status, now());
        if (!r.ok) return r;
        tx.putTask(r.value);
        return ok(r.value);
      });
    },
  };
}
