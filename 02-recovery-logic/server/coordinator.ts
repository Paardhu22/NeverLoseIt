// Recovery Coordinator Agent: orchestrates the other agents and the existing recovery engine when a lost report or
// found item is submitted. Deterministic control flow (no model decides who gets an item); every step is emitted as
// an event so the frontend can show the agents working. SERVER-SIDE ONLY.
import type { AgentEvent, AiMode, CoordinatorResult, MatchExplanation, VisualAnalysis } from '../src/agent-types';
import { rankMatches } from '../src/matching';
import { nearestCheckpoints } from '../src/navigation';
import type { RouteOrigin } from '../src/navigation';
import type { FoundItemInput, LostReportInput } from '../src/reporting';
import type { Failure, ImageEvidence, Result } from '../src/schema';
import type { RepoRecoveryService } from '../src/repo-service';
import type { RunKind } from '../src/repository';
import type { RecoveryTask } from '../src/tasks';
import { matchingAgent, verificationAgent, visualAgent } from './agents';
import type { Emit, UploadedImage } from './agents';
import type { EventHub } from './events';
import { normalizeRunId } from './events';
import { describeError } from './gemini';
import type { GeminiJsonClient } from './gemini';

/** Score at/above which a candidate counts as convincing / strong. */
export const CONVINCING_SCORE = 0.5;
export const STRONG_SCORE = 0.75;

export type LostSubmission = {
  input: Partial<LostReportInput>;
  image?: UploadedImage;
  imageName?: string;
  /** Opaque visitor/session id. Needed for the coordinator to start verification automatically. */
  claimantRef?: string;
  runId?: string;
};
export type FoundSubmission = {
  input: Partial<FoundItemInput>;
  image?: UploadedImage;
  imageName?: string;
  runId?: string;
  /** Authenticated uid that started the run (stored with the run record). */
  ownerUid?: string;
};

export type Coordinator = {
  handleLostReport(s: LostSubmission): Promise<Result<CoordinatorResult, Failure[]>>;
  handleFoundItem(s: FoundSubmission): Promise<Result<CoordinatorResult, Failure[]>>;
  /** Visual agent alone, for a live preview while the visitor is still filling in the form. */
  analyzeImage(s: { image: UploadedImage; imageName?: string; hint?: string; runId?: string; ownerUid?: string }): Promise<{ runId: string; visual: VisualAnalysis; events: AgentEvent[]; aiMode: AiMode }>;
};

function aiModeOf(events: AgentEvent[]): AiMode {
  const ai = events.filter(e => e.type === 'completed' && e.agent !== 'coordinator' && e.source !== 'rules');
  if (!ai.length && !events.some(e => e.type === 'fallback')) return 'none';
  const live = ai.filter(e => e.source === 'gemini').length;
  const mock = ai.filter(e => e.source === 'mock').length;
  return live && !mock ? 'live' : mock && !live ? 'mock' : 'mixed';
}

export function createCoordinator(deps: { svc: RepoRecoveryService; hub: EventHub; client?: GeminiJsonClient }): Coordinator {
  const { svc, hub, client } = deps;

  /** Keep a durable, privacy-safe record of the run (events carry counts and ids only). Never blocks or fails the run. */
  const persist = async (runId: string, kind: RunKind, ownerUid: string | undefined, extra: { reportId?: string; itemId?: string; aiMode?: string }) => {
    try { await svc.repo.putRun({ runId, kind, ownerUid, createdAt: new Date().toISOString(), events: hub.history(runId).slice(0, 200), ...extra }); }
    catch (e) { console.warn('Could not store run record:', describeError(e)); }
  };

  const begin = (runIdIn: unknown) => {
    const runId = normalizeRunId(runIdIn);
    const emit: Emit = e => { hub.emit(runId, e); };
    return { runId, emit, ctx: { client, emit } };
  };

  const finish = (runId: string, partial: Omit<CoordinatorResult, 'runId' | 'aiMode' | 'events'>): CoordinatorResult => {
    const events = hub.history(runId);
    return { ...partial, runId, events, aiMode: aiModeOf(events) };
  };

  return {
    async analyzeImage({ image, imageName, hint, runId: runIdIn, ownerUid }) {
      const { runId, emit, ctx } = begin(runIdIn);
      emit({ agent: 'coordinator', type: 'started', source: 'rules', message: 'Image preview requested.' });
      const v = await visualAgent(ctx, { image, hint, fileName: imageName });
      emit({ agent: 'coordinator', type: 'completed', source: 'rules', message: 'Image preview finished.' });
      const events = hub.history(runId);
      await persist(runId, 'image-preview', ownerUid, { aiMode: aiModeOf(events) });
      return { runId, visual: v.analysis, events, aiMode: aiModeOf(events) };
    },

    async handleLostReport(s) {
      const { runId, emit, ctx } = begin(s.runId);
      emit({ agent: 'coordinator', type: 'started', source: 'rules', message: 'Lost report received. Starting the recovery agents.' });
      const warnings: string[] = [];
      const tasks: RecoveryTask[] = [];
      try {
        // 1. Visual Intelligence Agent (only when a photo was supplied)
        let visual: VisualAnalysis | undefined;
        let evidence: ImageEvidence | undefined;
        if (s.image) {
          const v = await visualAgent(ctx, { image: s.image, hint: s.input.description, fileName: s.imageName });
          visual = v.analysis;
          evidence = v.evidence;
        } else {
          emit({ agent: 'visual', type: 'progress', source: 'rules', message: 'No photo supplied; matching will use the written description only.' });
        }

        // 2. File the report (existing validation), filling gaps from the photo
        const input: LostReportInput = {
          description: s.input.description?.trim() || visual?.publicDescription || '',
          category: s.input.category?.trim() && s.input.category !== 'auto' ? s.input.category : visual?.category ?? '',
          lastSeenFloorId: s.input.lastSeenFloorId ?? '',
          lastSeenStoreId: s.input.lastSeenStoreId,
          lastSeenAt: s.input.lastSeenAt,
          title: s.input.title ?? (visual ? `${visual.colors[0] ?? ''} ${visual.objectType}`.trim() : undefined),
        };
        const filed = await svc.fileLostReport(input, { imageEvidence: evidence, ownerRef: s.claimantRef });
        if (!filed.ok) {
          emit({ agent: 'coordinator', type: 'failed', source: 'rules', message: `The report could not be filed: ${filed.error.map(e => e.message).join(' ')}` });
          return filed;
        }
        const { report, plan } = filed.value;
        emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: `Report ${report.id} filed.`, data: { reportId: report.id } });

        // 3. Matching Agent (ranking = existing algorithm; Gemini only explains it)
        const explanations: MatchExplanation[] = await matchingAgent(ctx, { report, candidates: plan.candidates, graph: svc.graph });

        // Tell the owner (durable in-app notification; no email/SMS/push is sent) when something convincing turned up.
        const best = plan.candidates[0];
        if (best && best.match.score >= CONVINCING_SCORE && s.claimantRef) {
          await svc.notifyUser(s.claimantRef, { kind: 'match-found', reportId: report.id, itemId: best.item.id, checkpointId: best.item.checkpointId, key: `${report.id}|match|${best.item.id}`, title: best.match.score >= STRONG_SCORE ? 'A strong match was found' : 'A possible match was found', body: `${best.item.title} is held at ${best.checkpoint.name}. A match is a suggestion, not proof: you will be asked private questions before staff can release it.` });
        }

        // 4. Recommend checkpoints by travel time from where the visitor last was
        const origin: RouteOrigin | undefined = plan.origin;
        const nearby = origin ? nearestCheckpoints(svc.graph, origin, 3) : [];
        const recommended = [...plan.candidates.map(c => c.checkpoint.id), ...nearby.map(n => n.checkpointId)]
          .filter((id, i, all) => all.indexOf(id) === i)
          .flatMap(id => nearestCheckpoints(svc.graph, origin ?? { checkpointId: id }, 99).filter(n => n.checkpointId === id));
        emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: recommended.length ? `Recommended checkpoint(s): ${recommended.slice(0, 3).map(r => r.checkpointId).join(', ')} (nearest first).` : 'No checkpoints could be recommended.', data: { checkpoints: recommended.slice(0, 3).map(r => r.checkpointId) } });

        // 5. Decide the next step
        const top = plan.candidates[0];
        let verification: CoordinatorResult['verification'];
        if (top && top.match.score >= STRONG_SCORE && s.claimantRef) {
          const started = await svc.startClaim({ itemId: top.item.id, claimantRef: s.claimantRef, reportId: report.id });
          if (started.ok) {
            verification = started.value;
            emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: `Strong match (${top.match.score}). Private verification started for ${top.item.title}; ${started.value.prompts.length} question(s) issued. Staff will review before any handoff.`, data: { itemId: top.item.id, questions: started.value.prompts.length } });
          } else {
            warnings.push(started.error.message);
            emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: `Strong match found but verification could not start: ${started.error.message}` });
          }
        } else if (top && top.match.score >= STRONG_SCORE) {
          emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: 'Strong match found. Provide a claimantRef (session id) to start private verification.' });
        } else if (top && top.match.score >= CONVINCING_SCORE) {
          emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: `Possible match (${top.match.score}). Review it and start verification if it looks right.` });
        } else {
          const first = recommended[0]?.checkpointId ?? svc.graph.mall.floors.find(f => f.id === report.lastSeenFloorId)?.checkpoints[0]?.id;
          if (first) {
            const task = await svc.createStaffTask({
              kind: 'search-for-item', reportId: report.id, checkpointId: first, key: `search|${report.id}`,
              title: `Search for a missing ${report.category} item (last seen ${report.lastSeenStoreId ? svc.graph.storesById.get(report.lastSeenStoreId)?.store.name ?? report.lastSeenFloorId : report.lastSeenFloorId})`,
              notes: `Report ${report.id}: ${report.description.slice(0, 160)}. Suggested order: ${recommended.slice(0, 3).map(r => r.checkpointId).join(', ') || first}.`,
            });
            tasks.push(task);
            emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: `No convincing match. Created a staff search task starting at ${first}.`, data: { taskId: task.id } });
          } else {
            warnings.push('No convincing match and no checkpoint available for a search task.');
          }
        }

        emit({ agent: 'coordinator', type: 'completed', source: 'rules', message: 'Recovery run finished.' });
        await persist(runId, 'lost-report', s.claimantRef, { reportId: report.id, aiMode: aiModeOf(hub.history(runId)) });
        return { ok: true, value: finish(runId, { report, visual, plan, explanations, recommendedCheckpoints: recommended.slice(0, 3), verification, potentialOwners: [], tasks, warnings }) };
      } catch (e) {
        emit({ agent: 'coordinator', type: 'failed', source: 'rules', message: `Unexpected error: ${describeError(e)}` });
        return { ok: false, error: [{ code: 'agent-error', message: 'The recovery agents hit an unexpected error. Please try again.' }] };
      }
    },

    async handleFoundItem(s) {
      const { runId, emit, ctx } = begin(s.runId);
      emit({ agent: 'coordinator', type: 'started', source: 'rules', message: 'Found item received. Starting the recovery agents.' });
      const warnings: string[] = [];
      const tasks: RecoveryTask[] = [];
      try {
        let visual: VisualAnalysis | undefined;
        let evidence: ImageEvidence | undefined;
        let features: string[] = [];
        if (s.image) {
          const v = await visualAgent(ctx, { image: s.image, hint: s.input.title ?? s.input.description, fileName: s.imageName });
          visual = v.analysis;
          evidence = v.evidence;
          features = v.features;
        } else {
          emit({ agent: 'visual', type: 'progress', source: 'rules', message: 'No photo supplied; using the written details only.' });
        }

        // Where should it be held? Use the given checkpoint, else the nearest to where it was found.
        let checkpointId = s.input.checkpointId?.trim() ?? '';
        const foundStoreId = s.input.foundStoreId?.trim() || undefined;
        const from: RouteOrigin | undefined = foundStoreId ? { storeId: foundStoreId } : undefined;
        const nearby = from ? nearestCheckpoints(svc.graph, from, 3) : [];
        if (!checkpointId && nearby[0]) {
          checkpointId = nearby[0].checkpointId;
          emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: `Recommended holding checkpoint ${checkpointId} (nearest to where it was found).`, data: { checkpointId } });
        }

        // Verification Agent: confidential features -> ownership questions (answers stay server-side)
        const gen = await verificationAgent(ctx, { item: { title: s.input.title ?? visual?.objectType ?? 'item', category: (visual?.category ?? 'other') }, features });

        const input: FoundItemInput = {
          checkpointId,
          category: s.input.category?.trim() && s.input.category !== 'auto' ? s.input.category : visual?.category ?? '',
          title: s.input.title?.trim() || (visual ? `${visual.colors[0] ?? ''} ${visual.objectType}`.trim() : ''),
          description: s.input.description?.trim() || visual?.publicDescription,
          foundAt: s.input.foundAt,
          foundStoreId,
          privateDetails: s.input.privateDetails,
        };
        const filed = await svc.fileFoundItem(input, { imageEvidence: evidence, extraSecrets: gen.secrets });
        if (!filed.ok) {
          emit({ agent: 'coordinator', type: 'failed', source: 'rules', message: `The item could not be filed: ${filed.error.map(e => e.message).join(' ')}` });
          return filed;
        }
        const { item, warnings: w } = filed.value;
        warnings.push(...w);
        emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: `Item ${item.id} filed at ${item.checkpointId}.`, data: { itemId: item.id } });

        // Match against open lost reports (existing ranking algorithm)
        const owners: CoordinatorResult['potentialOwners'] = [];
        const ownerRefs = new Map<string, string>();
        for (const stored of await svc.listOpenReports()) {
          const report = stored.report;
          const m = rankMatches(report, [item], { graph: svc.graph }, { minScore: CONVINCING_SCORE })[0];
          if (m) { owners.push({ reportId: report.id, score: m.score, confidence: m.confidence }); if (stored.ownerRef) ownerRefs.set(report.id, stored.ownerRef); }
        }
        owners.sort((a, b) => b.score - a.score || a.reportId.localeCompare(b.reportId));
        emit({ agent: 'matching', type: 'completed', source: 'rules', message: owners.length ? `${owners.length} open lost report(s) may match this item (best score ${owners[0]!.score}).` : 'No open lost report matches this item yet.', data: { potentialOwners: owners.length } });
        for (const o of owners.slice(0, 3)) {
          const ref = ownerRefs.get(o.reportId);
          if (ref) await svc.notifyUser(ref, { kind: 'possible-owner-found', reportId: o.reportId, itemId: item.id, checkpointId: item.checkpointId, key: `${o.reportId}|owner|${item.id}`, title: 'An item that may be yours was handed in', body: `${item.title} is held at ${item.checkpointId}. Open your report to answer the private questions. A match is not proof of ownership.` });
          const task = await svc.createStaffTask({ kind: 'notify-reporter', key: `notify|${o.reportId}|${item.id}`, reportId: o.reportId, itemId: item.id, checkpointId: item.checkpointId, title: `Possible owner for found ${item.title}: tell the reporter to verify at ${item.checkpointId}`, notes: `Match score ${o.score} (${o.confidence}). A match is not proof of ownership.` });
          tasks.push(task);
        }
        if (tasks.length) emit({ agent: 'coordinator', type: 'progress', source: 'rules', message: `Created ${tasks.length} staff task(s) to notify possible owners. Ownership is decided only after private verification and staff review.`, data: { tasks: tasks.length } });

        const recommended = nearby.length ? nearby : nearestCheckpoints(svc.graph, { checkpointId: item.checkpointId }, 1);
        emit({ agent: 'coordinator', type: 'completed', source: 'rules', message: 'Recovery run finished.' });
        await persist(runId, 'found-item', s.ownerUid, { itemId: item.id, aiMode: aiModeOf(hub.history(runId)) });
        return { ok: true, value: finish(runId, { item, visual, explanations: [], recommendedCheckpoints: recommended, potentialOwners: owners, tasks, warnings }) };
      } catch (e) {
        emit({ agent: 'coordinator', type: 'failed', source: 'rules', message: `Unexpected error: ${describeError(e)}` });
        return { ok: false, error: [{ code: 'agent-error', message: 'The recovery agents hit an unexpected error. Please try again.' }] };
      }
    },
  };
}
