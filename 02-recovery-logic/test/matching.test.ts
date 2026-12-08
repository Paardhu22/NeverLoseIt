import { approx, assert, equal, test } from './harness';
import { fixtureItems, fixtureMall, fixtureReports } from '../src/fixtures';
import { rankMatches, scoreMatch } from '../src/matching';
import { buildNavGraph } from '../src/navigation';
import { planRecovery } from '../src/workflow';
import type { FoundItem, LostReport } from '../src/schema';

const graph = buildNavGraph(fixtureMall);
const phoneReport = fixtureReports[0]!;
const baseItem: FoundItem = { id: 'i', checkpointId: 'f2-cp1', category: 'phones', title: 'Black smartphone', foundAt: '2026-12-08T11:00:00+05:30', status: 'available' };

test('ranks the right phone first; colour conflict and impossible timing rank lower', () => {
  const ranked = rankMatches(phoneReport, fixtureItems, { graph }, { minScore: 0 });
  equal(ranked[0]!.itemId, 'fx-phone-black');
  const order = ranked.map(m => m.itemId);
  assert(order.indexOf('fx-phone-black') < order.indexOf('fx-phone-white'));
  assert(order.indexOf('fx-phone-white') < order.indexOf('fx-bag-brown'));
  const old = ranked.find(m => m.itemId === 'fx-phone-old')!;
  assert(old.score <= 0.4, 'found before last seen is capped');
  assert(old.cautions.some(c => c.includes('before')));
  assert(ranked[0]!.confidence !== 'low');
});

test('never returns returned/pending items by default', () => {
  const ids = rankMatches(phoneReport, [...fixtureItems, { ...baseItem, id: 'p', status: 'pending' }], { graph }, { minScore: 0, limit: 99 }).map(m => m.itemId);
  assert(!ids.includes('fx-wallet') && !ids.includes('p'));
  const withPending = rankMatches(phoneReport, [{ ...baseItem, id: 'p', status: 'pending' }], { graph }, { statuses: ['pending'] });
  equal(withPending.length, 1);
});

test('every result is typed and valued as "not proof; needs human review"', () => {
  for (const m of rankMatches(phoneReport, fixtureItems, { graph }, { minScore: 0 })) {
    equal(m.isProofOfOwnership, false);
    equal(m.requiresHumanReview, true);
    assert(m.score >= 0 && m.score <= 1);
  }
});

test('category mismatch caps the score even when the text is identical', () => {
  const r: LostReport = { id: 'r', description: 'black smartphone', category: 'bags', lastSeenFloorId: 'f2' };
  const m = scoreMatch(r, baseItem, { graph });
  assert(m.score <= 0.45);
  assert(m.cautions.some(c => c.includes('Category differs')));
});

test('synonyms and plurals match ("smartphones" ~ "mobile")', () => {
  const r: LostReport = { id: 'r', description: 'my Black Mobile', category: 'phones', lastSeenFloorId: 'f2' };
  const m = scoreMatch(r, baseItem, { graph });
  assert(m.breakdown.text!.score > 0.9, `text ${m.breakdown.text!.score}`);
});

test('missing evidence is excluded, not punished; thin evidence cannot be high confidence', () => {
  const r: LostReport = { id: 'r', description: 'black smartphone', category: 'phones', lastSeenFloorId: 'f2' };
  const m = scoreMatch(r, baseItem, {}); // no mall/graph => no location; no times; no images
  equal(Object.keys(m.breakdown).sort(), ['category', 'text']);
  assert(m.score > 0.9);
  assert(m.confidence !== 'high');
  assert(m.cautions.some(c => c.includes('Little evidence')));
});

test('empty or unreadable inputs do not crash', () => {
  const r: LostReport = { id: 'r', description: '', category: 'phones', lastSeenFloorId: 'nope', lastSeenAt: 'not a date' };
  const m = scoreMatch(r, { ...baseItem, foundAt: 'also bad' }, { graph });
  assert(Number.isFinite(m.score));
  assert(m.cautions.some(c => c.includes('could not be read')));
  equal(m.breakdown.text, undefined);
  equal(rankMatches(r, [], { graph }).length, 0);
});

test('same store as found => full location score; travel time decays the score', () => {
  const r: LostReport = { id: 'r', description: 'black smartphone', category: 'phones', lastSeenFloorId: 'f3', lastSeenStoreId: 'rare-rabbit' };
  const same = scoreMatch(r, { ...baseItem, foundStoreId: 'rare-rabbit', checkpointId: 'f3-cp1' }, { graph });
  approx(same.breakdown.location!.score, 1);
  const near = scoreMatch(r, { ...baseItem, checkpointId: 'f3-cp1' }, { graph });
  const far = scoreMatch(r, { ...baseItem, checkpointId: 'f1-cp2' }, { graph });
  assert(near.breakdown.location!.score > far.breakdown.location!.score);
  const floorOnly = scoreMatch(r, { ...baseItem, checkpointId: 'f3-cp1' }, { mall: fixtureMall });
  approx(floorOnly.breakdown.location!.score, 0.7);
});

test('image evidence: embeddings and labels; mock evidence is flagged as simulated', () => {
  const a = { embedding: [1, 0, 0], source: 'google-vision' as const };
  const same = scoreMatch({ id: 'r', description: 'phone', category: 'phones', lastSeenFloorId: 'f2', imageEvidence: a }, { ...baseItem, imageEvidence: { embedding: [2, 0, 0] } }, {});
  approx(same.breakdown.image!.score, 1);
  const ortho = scoreMatch({ id: 'r', description: 'phone', category: 'phones', lastSeenFloorId: 'f2', imageEvidence: a }, { ...baseItem, imageEvidence: { embedding: [0, 1, 0] } }, {});
  approx(ortho.breakdown.image!.score, 0);
  const lenMismatch = scoreMatch({ id: 'r', description: 'phone', category: 'phones', lastSeenFloorId: 'f2', imageEvidence: a }, { ...baseItem, imageEvidence: { embedding: [1, 0] } }, {});
  equal(lenMismatch.breakdown.image, undefined, 'incomparable embeddings => no image evidence');
  const mock = scoreMatch({ id: 'r', description: 'phone', category: 'phones', lastSeenFloorId: 'f2', imageEvidence: { labels: ['black', 'phone'], source: 'mock' } }, { ...baseItem, imageEvidence: { labels: ['phone', 'black'], source: 'mock' } }, {});
  assert(mock.breakdown.image!.score > 0.9);
  assert(mock.cautions.some(c => c.includes('simulated')));
});

test('ordering is deterministic: ties break by item id; limit and minScore apply', () => {
  const twins = ['z', 'a', 'm'].map(id => ({ ...baseItem, id }));
  const ranked = rankMatches(phoneReport, twins, { graph });
  equal(ranked.map(m => m.itemId), ['a', 'm', 'z']);
  equal(rankMatches(phoneReport, twins, { graph }, { limit: 2 }).length, 2);
  equal(rankMatches(phoneReport, twins, { graph }, { limit: 0 }).length, 0);
  equal(rankMatches(phoneReport, twins, { graph }, { minScore: 1.01 }).length, 0);
  equal(rankMatches(phoneReport, twins, { graph }), rankMatches(phoneReport, [...twins].reverse(), { graph }), 'input order does not matter');
});

test('planRecovery: ranked candidates with cross-floor directions and a trace', () => {
  const plan = planRecovery({ report: phoneReport, items: fixtureItems, graph });
  equal(plan.candidates[0]!.item.id, 'fx-phone-black');
  const route = plan.candidates[0]!.route!;
  equal(route.segments[0]!.floorId, 'f3');
  equal(route.segments[route.segments.length - 1]!.floorId, 'f2');
  assert(plan.candidates[0]!.alternatives === undefined || plan.candidates[0]!.alternatives.every(a => a.profile !== 'fastest'));
  equal(plan.trace.map(t => t.step), ['intake', 'match', 'route', 'next-action']);
  assert(plan.disclaimer.includes('not proof'));
  assert(['visit-checkpoint', 'review-candidates'].includes(plan.nextAction));
});

test('planRecovery with no matches and with no known origin degrades gracefully', () => {
  const none = planRecovery({ report: { id: 'r', description: 'umbrella', category: 'other', lastSeenFloorId: 'f1' }, items: [], graph });
  equal(none.nextAction, 'no-match-keep-searching');
  equal(none.candidates.length, 0);
  const noFloor = planRecovery({ report: { ...phoneReport, lastSeenStoreId: undefined, lastSeenFloorId: 'nope' }, items: fixtureItems, graph });
  assert(noFloor.candidates.length > 0);
  assert(noFloor.candidates.every(c => c.route === undefined));
  equal(noFloor.trace.find(t => t.step === 'route')!.status, 'skipped');
});
