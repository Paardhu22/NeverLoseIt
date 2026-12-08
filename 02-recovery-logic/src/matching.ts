// Ranked matching of a lost report against found items using category, text, image, time and location evidence.
//
// IMPORTANT: a match score is a RANKING signal, never proof of ownership. Every result is typed
// `isProofOfOwnership: false` and `requiresHumanReview: true`; handing an item over goes through the private
// verification workflow (verification.ts) and a human reviewer.
//
// Evidence that is missing is excluded and the remaining weights are renormalised, so a report without a photo is not
// punished. Thin evidence (fewer than three evidence types) is cautioned and can never be 'high' confidence.
import { estimateTravelSeconds } from './navigation';
import type { NavGraph } from './navigation';
import type { FoundItem, ImageEvidence, ItemStatus, LostReport, Mall } from './schema';
import { cosineSimilarity, parseTime, textSimilarity, tokenSimilarity, tokenize } from './text';

export type MatchWeights = { category: number; text: number; image: number; time: number; location: number };
export const DEFAULT_MATCH_WEIGHTS: MatchWeights = { category: 0.2, text: 0.3, image: 0.2, time: 0.15, location: 0.15 };

export type MatchComponent = { score: number; weight: number; note: string };
export type MatchBreakdown = Partial<Record<keyof MatchWeights, MatchComponent>>;
export type MatchConfidence = 'high' | 'medium' | 'low';

export type MatchResult = {
  itemId: string;
  /** 0..1 ranking score. */
  score: number;
  confidence: MatchConfidence;
  /** Only components that had evidence appear here. */
  breakdown: MatchBreakdown;
  /** Human-readable reasons, safe to show. */
  reasons: string[];
  /** Things that lowered or limit the confidence. */
  cautions: string[];
  /** How many of the five evidence types were available. */
  evidenceCount: number;
  /** Always false: a match is not proof the claimant owns the item. */
  isProofOfOwnership: false;
  /** Always true: handoff needs verification and human review. */
  requiresHumanReview: true;
};

export type MatchContext = { mall?: Mall; graph?: NavGraph };

export type MatchOptions = {
  weights?: Partial<MatchWeights>;
  /** Drop results scoring below this. Default 0.25. */
  minScore?: number;
  /** Default 10. */
  limit?: number;
  /** Which item statuses are eligible. Default ['available']. */
  statuses?: ItemStatus[];
  /** An item found this long BEFORE the owner last saw it is impossible. Default 30 min. */
  clockSkewMinutes?: number;
};

const HOUR = 3_600_000;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

type Cache = Map<string, number | undefined>;

function imageComponent(a?: ImageEvidence, b?: ImageEvidence): { score: number; note: string; simulated: boolean } | undefined {
  if (!a || !b) return undefined;
  const simulated = a.source === 'mock' || b.source === 'mock';
  if (a.embedding && b.embedding) {
    const c = cosineSimilarity(a.embedding, b.embedding);
    if (c !== undefined) return { score: clamp01(c), note: 'Image embeddings compared', simulated };
  }
  const la = tokenize([...(a.labels ?? []), ...(a.dominantColors ?? [])].join(' '));
  const lb = tokenize([...(b.labels ?? []), ...(b.dominantColors ?? [])].join(' '));
  const sim = tokenSimilarity(la, lb);
  if (sim.empty) return undefined;
  return {
    score: sim.score,
    note: sim.matched.length ? `Image labels agree: ${sim.matched.join(', ')}` : 'Image labels do not overlap',
    simulated,
  };
}

function locationComponent(report: LostReport, item: FoundItem, ctx: MatchContext, cache: Cache): { score: number; note: string } | undefined {
  const mall = ctx.graph?.mall ?? ctx.mall;
  if (!mall) return undefined;
  const itemFloor = mall.floors.find(f => f.checkpoints.some(c => c.id === item.checkpointId));
  if (!itemFloor) return undefined;
  if (report.lastSeenStoreId && item.foundStoreId === report.lastSeenStoreId) {
    return { score: 1, note: 'Found at the store where it was last seen' };
  }
  if (ctx.graph && report.lastSeenStoreId && ctx.graph.storesById.has(report.lastSeenStoreId)) {
    const key = `${report.lastSeenStoreId}>${item.checkpointId}`;
    if (!cache.has(key)) cache.set(key, estimateTravelSeconds(ctx.graph, { storeId: report.lastSeenStoreId }, item.checkpointId));
    const secs = cache.get(key);
    if (secs !== undefined) {
      const mins = Math.max(1, Math.round(secs / 60));
      return { score: 0.5 ** (secs / 90), note: `About ${mins} min away from where it was last seen` };
    }
  }
  const seenFloor = mall.floors.find(f => f.id === report.lastSeenFloorId);
  if (!seenFloor) return undefined;
  const gap = Math.abs(seenFloor.level - itemFloor.level);
  const score = gap === 0 ? 0.7 : gap === 1 ? 0.4 : gap === 2 ? 0.2 : 0.1;
  return { score, note: gap === 0 ? 'Found on the floor where it was last seen' : `Found ${gap} floor${gap === 1 ? '' : 's'} from where it was last seen` };
}

/** Score one report/item pair. Prefer rankMatches; this is exposed for tests and explanations. */
export function scoreMatch(report: LostReport, item: FoundItem, ctx: MatchContext = {}, options: MatchOptions = {}, cache: Cache = new Map()): MatchResult {
  const w: MatchWeights = { ...DEFAULT_MATCH_WEIGHTS, ...options.weights };
  const breakdown: MatchBreakdown = {};
  const reasons: string[] = [];
  const cautions: string[] = [];
  let categoryMismatch = false;
  let impossibleTime = false;

  // Category
  if (report.category === item.category) {
    breakdown.category = { score: 1, weight: w.category, note: `Both are ${item.category}` };
    reasons.push(`Same category (${item.category})`);
  } else if (report.category === 'other' || item.category === 'other') {
    breakdown.category = { score: 0.5, weight: w.category, note: 'One side is "other"' };
  } else {
    categoryMismatch = true;
    breakdown.category = { score: 0, weight: w.category, note: `Reported as ${report.category}, found as ${item.category}` };
    cautions.push(`Category differs (${report.category} vs ${item.category}); it may have been filed under the wrong one.`);
  }

  // Text
  const sim = textSimilarity(`${report.title ?? ''} ${report.description}`, `${item.title} ${item.description ?? ''}`);
  if (!sim.empty) {
    breakdown.text = { score: sim.score, weight: w.text, note: sim.matched.length ? `Shared words: ${sim.matched.join(', ')}` : 'No shared words' };
    if (sim.matched.length) reasons.push(`Description overlaps: ${sim.matched.join(', ')}`);
    if (sim.colorConflict) cautions.push('The colours described do not agree.');
  }

  // Image
  const img = imageComponent(report.imageEvidence, item.imageEvidence);
  if (img) {
    breakdown.image = { score: img.score, weight: w.image, note: img.note };
    if (img.score >= 0.5) reasons.push(img.note);
    if (img.simulated) cautions.push('Image evidence is simulated (mock mode), not real image analysis.');
  }

  // Time: the item should be found at/after the owner last saw it.
  const seenAt = parseTime(report.lastSeenAt);
  const foundAt = parseTime(item.foundAt);
  if (report.lastSeenAt && seenAt === undefined) cautions.push('The last-seen time could not be read, so time was ignored.');
  if (seenAt !== undefined && foundAt !== undefined) {
    const deltaH = (foundAt - seenAt) / HOUR;
    const skewH = (options.clockSkewMinutes ?? 30) / 60;
    if (deltaH < -skewH) {
      impossibleTime = true;
      breakdown.time = { score: 0, weight: w.time, note: 'Found before it was last seen' };
      cautions.push('The item was found before the owner says they last saw it.');
    } else if (deltaH > 24 * 7) {
      breakdown.time = { score: 0, weight: w.time, note: 'Found over a week later' };
    } else {
      const score = deltaH <= 0 ? 1 : 0.5 ** (deltaH / 12);
      const mins = Math.round(Math.max(0, deltaH) * 60);
      breakdown.time = { score, weight: w.time, note: mins < 90 ? `Found ${mins} min after last seen` : `Found ${Math.round(deltaH)} h after last seen` };
      if (score >= 0.5) reasons.push(breakdown.time.note);
    }
  }

  // Location
  const loc = locationComponent(report, item, ctx, cache);
  if (loc) {
    breakdown.location = { score: loc.score, weight: w.location, note: loc.note };
    if (loc.score >= 0.4) reasons.push(loc.note);
  }

  const parts = Object.values(breakdown);
  const evidenceWeight = parts.reduce((acc, p) => acc + p.weight, 0);
  let score = evidenceWeight > 0 ? parts.reduce((acc, p) => acc + p.score * p.weight, 0) / evidenceWeight : 0;
  if (categoryMismatch) score = Math.min(score, 0.45);
  if (impossibleTime) score = Math.min(score, 0.4);
  score = Math.round(clamp01(score) * 1000) / 1000;

  // Fewer than three kinds of evidence => tentative. ("high" separately requires >= 3 kinds including text.)
  if (parts.length < 3) cautions.push('Little evidence is available, so this ranking is tentative.');
  const confidence: MatchConfidence = score >= 0.75 && parts.length >= 3 && breakdown.text ? 'high' : score >= 0.5 ? 'medium' : 'low';

  return {
    itemId: item.id, score, confidence, breakdown, reasons, cautions, evidenceCount: parts.length,
    isProofOfOwnership: false, requiresHumanReview: true,
  };
}

/**
 * Rank eligible items for a report, best first. Ties break by item id so output is stable.
 * Pass `ctx.graph` (from buildNavGraph) to score location by real walking time, or `ctx.mall` for floor-level only.
 */
export function rankMatches(report: LostReport, items: FoundItem[], ctx: MatchContext = {}, options: MatchOptions = {}): MatchResult[] {
  const statuses = options.statuses ?? ['available'];
  const minScore = options.minScore ?? 0.25;
  const limit = Math.max(0, options.limit ?? 10);
  const cache: Cache = new Map();
  return items
    .filter(i => statuses.includes(i.status))
    .map(i => scoreMatch(report, i, ctx, options, cache))
    .filter(m => m.score >= minScore)
    .sort((a, b) => b.score - a.score || a.itemId.localeCompare(b.itemId))
    .slice(0, limit);
}
