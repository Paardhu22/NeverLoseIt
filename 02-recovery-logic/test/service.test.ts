import { assert, equal, test } from './harness';
import { demoItems, demoMall } from '../src/demo-data';
import { createInMemoryRecoveryService } from '../src/service';
import { demoPrivateRecords } from '../src/demo-private';
import { withFallback } from '../src/adapters';
import type { ImageAnalyzer } from '../src/adapters';

const SECRETS = ['golden retriever', '4821', 'blue star', 'elephant', 'lip balm', 'dark green'];
const right = { wallpaper: 'golden retriever puppy', sticker: 'blue star sticker', 'pin-hint': '4821' };

function setup(opts: { analyzer?: ImageAnalyzer } = {}) {
  let t = Date.parse('2026-12-08T11:00:00+05:30');
  const svc = createInMemoryRecoveryService({ mall: demoMall, items: demoItems, privateRecords: demoPrivateRecords, now: () => new Date(t).toISOString(), imageAnalyzer: opts.analyzer });
  return { svc, advance: (minutes: number) => { t += minutes * 60_000; } };
}
const report = { description: 'black smartphone lost near Rare Rabbit', category: 'phones', lastSeenFloorId: 'f3', lastSeenStoreId: 'rare-rabbit', lastSeenAt: '2026-12-08T09:30:00+05:30', imageUrl: 'https://example.test/photos/black-phone.jpg' };

test('demo path end to end: report -> candidate on floor 2 -> directions -> verify -> staff approve -> handoff', async () => {
  const { svc } = setup();
  const seen: unknown[] = []; // everything a claimant's browser could see

  const filed = await svc.submitLostReport(report);
  assert(filed.ok);
  seen.push(filed.value);
  const top = filed.value.plan.candidates[0]!;
  equal(top.item.id, 'demo-01');
  equal(top.checkpoint.floorId, 'f2');
  equal(top.route!.segments.map(s => s.floorId), ['f3', 'f2']);
  equal(filed.value.report.imageEvidence!.source, 'mock', 'simulated image evidence is labelled');
  assert(top.match.requiresHumanReview && !top.match.isProofOfOwnership);

  const started = await svc.startClaim({ itemId: 'demo-01', claimantRef: 'visitor-1', reportId: filed.value.report.id });
  assert(started.ok);
  seen.push(started.value);
  equal(started.value.prompts.length, 3);
  const shelf = await svc.getInventory('f2-cp1');
  equal(shelf.items.map(i => i.id), ['demo-02'], 'reserved item leaves the public shelf');

  const miss = await svc.submitClaimAnswers({ claimId: started.value.claim.id, answers: { wallpaper: 'a cat', sticker: 'none', 'pin-hint': '1' } });
  assert(miss.ok);
  seen.push(miss.value);
  equal(miss.value.outcome, 'try-again');
  const hit = await svc.submitClaimAnswers({ claimId: started.value.claim.id, answers: right });
  assert(hit.ok);
  seen.push(hit.value);
  equal(hit.value.claim.status, 'under-review');

  const outsider = await svc.listClaimsForReview({ id: 'visitor-1' });
  assert(!outsider.ok);
  equal(outsider.error.code, 'unauthorized');
  const queue = await svc.listClaimsForReview({ id: 'staff-demo' });
  assert(queue.ok);
  equal(queue.value.length, 1);
  assert(queue.value[0]!.matchScore! > 0.5);

  const early = await svc.completeHandoff({ claimId: started.value.claim.id, staff: { id: 'staff-demo' }, idChecked: true });
  assert(!early.ok, 'no handoff before approval');
  assert(!(await svc.decideClaim({ claimId: started.value.claim.id, staff: { id: 'visitor-1' }, decision: 'approve' })).ok);
  const approved = await svc.decideClaim({ claimId: started.value.claim.id, staff: { id: 'staff-demo' }, decision: 'approve' });
  assert(approved.ok);
  equal(approved.value.status, 'approved');
  const noId = await svc.completeHandoff({ claimId: started.value.claim.id, staff: { id: 'staff-demo' }, idChecked: false });
  assert(!noId.ok);
  const done = await svc.completeHandoff({ claimId: started.value.claim.id, staff: { id: 'staff-demo' }, idChecked: true });
  assert(done.ok);
  equal(done.value.status, 'handed-over');
  equal((await svc.getInventory('f2-cp1', { statuses: ['returned'] })).items.map(i => i.id), ['demo-01']);

  const blob = JSON.stringify(seen);
  for (const s of SECRETS) assert(!blob.includes(s), `claimant-facing data leaked "${s}"`);
});

test('a locked claimant is blocked from retrying; the item returns to the shelf', async () => {
  const { svc } = setup();
  const s = await svc.startClaim({ itemId: 'demo-01', claimantRef: 'guesser' });
  assert(s.ok);
  for (let i = 0; i < 3; i++) await svc.submitClaimAnswers({ claimId: s.value.claim.id, answers: { wallpaper: 'x', sticker: 'y', 'pin-hint': 'z' } });
  equal((await svc.getClaim(s.value.claim.id) as { value: { claim: { status: string } } }).value.claim.status, 'locked');
  equal((await svc.getInventory('f2-cp1')).items.length, 2, 'released');
  const again = await svc.startClaim({ itemId: 'demo-01', claimantRef: 'guesser' });
  assert(!again.ok);
  equal(again.error.code, 'claim-blocked');
  assert((await svc.startClaim({ itemId: 'demo-01', claimantRef: 'someone-else' })).ok, 'other people are unaffected');
});

test('expired claims release the item; two people cannot claim the same item at once', async () => {
  const { svc, advance } = setup();
  const a = await svc.startClaim({ itemId: 'demo-02', claimantRef: 'a' });
  assert(a.ok);
  const b = await svc.startClaim({ itemId: 'demo-02', claimantRef: 'b' });
  assert(!b.ok);
  equal(b.error.code, 'item-unavailable');
  advance(25 * 60);
  const got = await svc.getClaim(a.value.claim.id);
  assert(got.ok);
  equal(got.value.claim.status, 'expired');
  equal(got.value.prompts, undefined, 'no questions for an expired claim');
  assert((await svc.startClaim({ itemId: 'demo-02', claimantRef: 'b' })).ok);
});

test('sweepExpired expires overdue claims in bulk', async () => {
  const { svc, advance } = setup();
  const a = await svc.startClaim({ itemId: 'demo-01', claimantRef: 'a' });
  assert(a.ok);
  equal(svc.sweepExpired(), []);
  advance(25 * 60);
  equal(svc.sweepExpired(), [a.value.claim.id]);
  equal(svc.sweepExpired(), [], 'only reported once');
  equal(svc.snapshotItems().every(i => i.status === 'available'), true);
});

test('items without enough private details need in-person verification', async () => {
  const { svc } = setup();
  const found = await svc.reportFoundItem({ checkpointId: 'f1-cp1', category: 'other', title: 'Umbrella' });
  assert(found.ok);
  assert(found.value.warnings.length > 0);
  const r = await svc.startClaim({ itemId: found.value.item.id, claimantRef: 'v' });
  assert(!r.ok);
  equal(r.error.code, 'manual-verification-required');
  equal((await svc.startClaim({ itemId: 'ghost', claimantRef: 'v' }) as { error: { code: string } }).error.code, 'unknown-item');
});

test('found item with private details becomes claimable; its secrets stay server-side', async () => {
  const { svc } = setup();
  const found = await svc.reportFoundItem({
    checkpointId: 'f1-cp1', category: 'accessories', title: 'Silver ring', imageUrl: 'https://example.test/silver-ring.jpg',
    privateDetails: [{ prompt: 'What is engraved inside?', answer: 'Forever Asha' }, { prompt: 'Which stone is set in it?', answer: 'blue sapphire' }],
  });
  assert(found.ok);
  equal(found.value.item.imageEvidence!.source, 'mock');
  assert(!JSON.stringify(found.value).includes('Asha') && !JSON.stringify(found.value).includes('sapphire'));
  const s = await svc.startClaim({ itemId: found.value.item.id, claimantRef: 'owner' });
  assert(s.ok);
  const r = await svc.submitClaimAnswers({ claimId: s.value.claim.id, answers: { 'secret-1': 'forever asha', 'secret-2': 'a blue sapphire' } });
  assert(r.ok);
  equal(r.value.outcome, 'submitted-for-review');
  assert(!(await svc.reportFoundItem({ checkpointId: 'f1-cp1', category: 'phones', title: 'Phone 9876543210' })).ok, 'private data in a public title is refused');
});

test('mock mode survives an analyzer outage (fallback) and a hanging analyzer (timeout)', async () => {
  const broken: ImageAnalyzer = { analyze: async () => { throw new Error('quota exceeded'); } };
  const hanging: ImageAnalyzer = { analyze: () => new Promise(() => {}) };
  for (const primary of [broken, withFallback(hanging, undefined, 20)]) {
    const { svc } = setup({ analyzer: withFallback(primary, undefined, 20) });
    const filed = await svc.submitLostReport(report);
    assert(filed.ok, 'report still filed');
    equal(filed.value.report.imageEvidence!.source, 'mock');
    equal(filed.value.plan.candidates[0]!.item.id, 'demo-01');
  }
});

test('bad input returns typed errors, never throws', async () => {
  const { svc } = setup();
  const bad = await svc.submitLostReport({ description: '', category: 'x', lastSeenFloorId: 'nope' });
  assert(!bad.ok);
  assert(bad.error.length >= 3);
  equal((await svc.submitClaimAnswers({ claimId: 'nope', answers: {} }) as { error: { code: string } }).error.code, 'unknown-claim');
  equal((await svc.getClaim('nope') as { error: { code: string } }).error.code, 'unknown-claim');
  equal((await svc.getRoute({ storeId: 'nope' }, 'f1-cp1') as { error: { code: string } }).error.code, 'unknown-origin');
  equal((await svc.decideClaim({ claimId: 'nope', staff: { id: 'staff-demo' }, decision: 'approve' }) as { error: { code: string } }).error.code, 'unknown-claim');
  const opts = await svc.getRouteOptions({ storeId: 'rare-rabbit' }, 'f2-cp1');
  assert(opts.length >= 2);
  equal((await svc.getInventorySummary()).length, 8);
});

test('staff tasks follow the claim: review -> approve -> handoff; assignment is staff-only', async () => {
  let t = Date.parse('2026-12-08T11:00:00+05:30');
  const svc = createInMemoryRecoveryService({ mall: demoMall, items: demoItems, privateRecords: demoPrivateRecords, now: () => new Date(t).toISOString(), staffIds: ['staff-a', 'staff-b'] });
  const a = { id: 'staff-a' };
  const claim = await svc.startClaim({ itemId: 'demo-01', claimantRef: 'v1' });
  assert(claim.ok);
  equal((await svc.listTasks({ staff: a }) as { value: unknown[] }).value.length, 0, 'no task until answers pass');
  await svc.submitClaimAnswers({ claimId: claim.value.claim.id, answers: right });

  const open = await svc.listTasks({ staff: a, status: 'open' });
  assert(open.ok && open.value.length === 1);
  const review = open.value[0]!;
  equal([review.kind, review.checkpointId], ['review-claim', 'f2-cp1']);
  assert(!(await svc.listTasks({ staff: { id: 'visitor' } })).ok, 'visitors cannot see tasks');

  const auto = await svc.assignTask({ taskId: review.id, staff: a });
  assert(auto.ok);
  equal(auto.value.assigneeId, 'staff-a', 'least-loaded, lowest id first');
  assert(!(await svc.assignTask({ taskId: review.id, staff: a, assigneeId: 'visitor' })).ok, 'assignee must be staff');
  assert(!(await svc.updateTask({ taskId: review.id, staff: { id: 'staff-b' }, status: 'in-progress' })).ok, 'only the assignee updates');
  assert((await svc.updateTask({ taskId: review.id, staff: a, status: 'in-progress' })).ok);

  await svc.decideClaim({ claimId: claim.value.claim.id, staff: a, decision: 'approve' });
  const all = (await svc.listTasks({ staff: a }) as { value: { kind: string; status: string }[] }).value;
  equal(all.map(x => `${x.kind}:${x.status}`), ['review-claim:done', 'prepare-handoff:open']);
  const next = await svc.assignTask({ taskId: all.length ? (await svc.listTasks({ staff: a, status: 'open' }) as { value: { id: string }[] }).value[0]!.id : '', staff: a });
  assert(next.ok);
  equal(next.value.assigneeId, 'staff-a', 'finished tasks do not count as load, so the lowest id wins the tie');

  await svc.completeHandoff({ claimId: claim.value.claim.id, staff: a, idChecked: true });
  equal((await svc.listTasks({ staff: a, status: 'done' }) as { value: unknown[] }).value.length, 2);
  void t;
});

test('nearest checkpoints and a swapped-in mall are used immediately', async () => {
  const svc = createInMemoryRecoveryService({ mall: demoMall, items: demoItems });
  const near = await svc.getNearestCheckpoints({ storeId: 'rare-rabbit' }, 3);
  equal(near.length, 3);
  equal(near[0]!.floorId, 'f3');
  const moved = JSON.parse(JSON.stringify(demoMall)) as typeof demoMall;
  moved.floors[2]!.stores[0]!.center = { x: 70, z: 20 };
  svc.updateMall(moved);
  const after = await svc.getRoute({ storeId: 'rare-rabbit' }, 'f2-cp1');
  assert(after.ok);
  assert(after.value.segments[0]!.points[0]!.x > 60, 'route starts at the store’s new position');
  equal((await svc.getInventory('f2-cp1')).total, 2, 'inventory survives a layout change');
});
