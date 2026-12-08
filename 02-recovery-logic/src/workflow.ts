// Recovery workflow ("agent") orchestration: report -> ranked candidates -> directions -> next action.
// Deterministic and pure: no network, no clock, no model calls. A real LLM/vision step plugs in through the
// server-side adapters (see adapters.ts); this plan is what the UI shows either way, including a step trace.
import { findRoute, routeCandidates } from './navigation';
import type { NavGraph, RouteCandidate, RouteOptions, RouteOrigin } from './navigation';
import { rankMatches } from './matching';
import type { MatchOptions, MatchResult } from './matching';
import type { Failure, FoundItem, LostReport, MallRoute } from './schema';

export type WorkflowStep = {
  step: 'intake' | 'match' | 'route' | 'next-action';
  status: 'done' | 'skipped' | 'failed';
  summary: string;
};

export type RecoveryCandidate = {
  /** Ranking only. Never proof of ownership. */
  match: MatchResult;
  /** Public summary of the found item. */
  item: FoundItem;
  checkpoint: { id: string; name: string; floorId: string };
  /** Fastest route to the checkpoint, when an origin was available. */
  route?: MallRoute;
  routeError?: Failure;
  /** Other meaningful routes (e.g. step-free), only when they differ from `route`. */
  alternatives?: RouteCandidate[];
};

export type RecoveryNextAction = 'visit-checkpoint' | 'review-candidates' | 'no-match-keep-searching';

export type RecoveryPlan = {
  reportId: string;
  origin?: RouteOrigin;
  candidates: RecoveryCandidate[];
  nextAction: RecoveryNextAction;
  trace: WorkflowStep[];
  disclaimer: string;
};

export const MATCH_DISCLAIMER = 'Matches are suggestions, not proof of ownership. Collecting an item requires private verification and staff review.';

export type PlanInput = {
  report: LostReport;
  items: FoundItem[];
  graph: NavGraph;
  /** Where the visitor is. Defaults to the report's last-seen store, else a checkpoint on the last-seen floor. */
  origin?: RouteOrigin;
  routeOptions?: RouteOptions;
  matchOptions?: MatchOptions;
  /** Default 3. */
  maxCandidates?: number;
};

export function planRecovery(input: PlanInput): RecoveryPlan {
  const { report, items, graph } = input;
  const trace: WorkflowStep[] = [];
  const intake = `Received a ${report.category} report${report.lastSeenStoreId ? ` last seen at ${graph.storesById.get(report.lastSeenStoreId)?.store.name ?? report.lastSeenStoreId}` : ''}.`;
  trace.push({ step: 'intake', status: 'done', summary: intake });

  const matches = rankMatches(report, items, { graph }, { limit: input.maxCandidates ?? 3, ...input.matchOptions });
  trace.push({
    step: 'match', status: 'done',
    summary: matches.length ? `Ranked ${matches.length} possible match${matches.length === 1 ? '' : 'es'}; best score ${matches[0]!.score}.` : 'No available item scored high enough.',
  });

  // Origin: explicit > last-seen store > a checkpoint on the last-seen floor (disclosed in the trace).
  let origin = input.origin;
  let originNote = '';
  if (!origin && report.lastSeenStoreId && graph.storesById.has(report.lastSeenStoreId)) {
    origin = { storeId: report.lastSeenStoreId };
  } else if (!origin) {
    const floor = graph.mall.floors.find(f => f.id === report.lastSeenFloorId);
    const cp = floor?.checkpoints[0];
    if (cp) {
      origin = { checkpointId: cp.id };
      originNote = ` (exact spot unknown; starting from ${cp.name} on ${floor!.label})`;
    }
  }

  const candidates: RecoveryCandidate[] = [];
  let routed = 0;
  for (const match of matches) {
    const item = items.find(i => i.id === match.itemId)!;
    const found = graph.checkpointsById.get(item.checkpointId);
    const candidate: RecoveryCandidate = {
      match, item,
      checkpoint: { id: item.checkpointId, name: found?.checkpoint.name ?? item.checkpointId, floorId: found?.floor.id ?? '' },
    };
    if (origin && found) {
      const r = findRoute(graph, origin, item.checkpointId, input.routeOptions);
      if (r.ok) {
        candidate.route = r.value;
        routed++;
        const alts = routeCandidates(graph, origin, item.checkpointId, input.routeOptions).filter(c => c.profile !== 'fastest');
        if (alts.length) candidate.alternatives = alts;
      } else {
        candidate.routeError = r.error;
      }
    }
    candidates.push(candidate);
  }
  trace.push(!origin
    ? { step: 'route', status: 'skipped', summary: 'No starting point available, so directions were skipped.' }
    : candidates.length === 0
      ? { step: 'route', status: 'skipped', summary: 'No candidates to route to.' }
      : routed === candidates.length
        ? { step: 'route', status: 'done', summary: `Planned directions to ${routed} checkpoint${routed === 1 ? '' : 's'}${originNote}.` }
        : { step: 'route', status: 'failed', summary: `Could not plan directions to ${candidates.length - routed} of ${candidates.length} checkpoints${originNote}.` });

  const nextAction: RecoveryNextAction = candidates.length === 0
    ? 'no-match-keep-searching'
    : candidates[0]!.match.confidence === 'high' ? 'visit-checkpoint' : 'review-candidates';
  trace.push({
    step: 'next-action', status: 'done',
    summary: nextAction === 'visit-checkpoint'
      ? 'Visit the checkpoint to start private verification.'
      : nextAction === 'review-candidates'
        ? 'Review the possible matches, then start verification for the right one.'
        : 'Nothing matches yet. New items arrive through the day; check back or file the report.',
  });

  const plan: RecoveryPlan = { reportId: report.id, candidates, nextAction, trace, disclaimer: MATCH_DISCLAIMER };
  if (origin) plan.origin = origin;
  return plan;
}
