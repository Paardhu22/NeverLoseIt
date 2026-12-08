import { approx, assert, equal, test } from './harness';
import { demoMall } from '../src/demo-data';
import { storeRect, segmentCrossesRect, polylineLength } from '../src/geometry';
import { buildNavGraph, findRoute, nearestCheckpoints, routeCandidates } from '../src/navigation';
import type { Connector, Floor, Mall, MallRoute } from '../src/schema';

const mkFloor = (id: string, level: number, over: Partial<Floor> = {}): Floor => ({
  id, label: `Floor ${level}`, level, width: 40, depth: 20, stores: [], checkpoints: [], connectors: [], ...over,
});
const mkMall = (...floors: Floor[]): Mall => ({ id: 'm', name: 'M', floors });
const lift = (id: string, floorId: string, x: number, z: number, connectsTo: string[], extra: Partial<Connector> = {}): Connector =>
  ({ id, kind: 'lift', floorId, position: { x, z }, connectsTo, ...extra });

function assertNoStoreCrossing(mall: Mall, route: MallRoute): void {
  for (const seg of route.segments) {
    const floor = mall.floors.find(f => f.id === seg.floorId)!;
    for (const s of floor.stores) {
      for (let i = 1; i < seg.points.length; i++) {
        assert(!segmentCrossesRect(seg.points[i - 1]!, seg.points[i]!, storeRect(s)), `segment crosses ${s.id}`);
      }
    }
  }
}

test('same floor, clear line: one straight segment', () => {
  const g = buildNavGraph(demoMall);
  const r = findRoute(g, { checkpointId: 'f1-cp1' }, 'f1-cp2');
  assert(r.ok);
  equal(r.value.segments.length, 1);
  equal(r.value.segments[0]!.points, [{ x: 25, z: 30 }, { x: 50, z: 30 }]);
  approx(r.value.totalDistanceMetres!, 25);
  equal(r.value.accessible, true);
});

test('detours around a store (never through it) and picks the shortest way', () => {
  const store = { id: 's', name: 'S', floorId: 'a', center: { x: 20, z: 10 }, width: 4, depth: 12 };
  const mall = mkMall(mkFloor('a', 1, {
    stores: [store],
    checkpoints: [{ id: 'p', name: 'P', floorId: 'a', position: { x: 35, z: 10 } }, { id: 'q', name: 'Q', floorId: 'a', position: { x: 5, z: 10 } }],
  }));
  const r = findRoute(buildNavGraph(mall), { checkpointId: 'q' }, 'p');
  assert(r.ok);
  const c = 0.4; // default clearance
  const expected = 2 * Math.hypot(18 - c - 5, 6 + c) + (4 + 2 * c); // corner-to-corner of the inflated store
  approx(polylineLength(r.value.segments[0]!.points), expected, 1e-6);
  assertNoStoreCrossing(mall, r.value);
});

test('a gap narrower than twice the clearance is not walkable (and a wide enough one is)', () => {
  const gapRoute = (gap: number) => {
    // Store A spans z 0..10; store B starts `gap` metres above it. Checkpoints sit left/right of the gap.
    const a = { id: 'a1', name: 'A', floorId: 'a', center: { x: 20, z: 5 }, width: 4, depth: 10 };
    const bDepth = 9;
    const b = { id: 'b1', name: 'B', floorId: 'a', center: { x: 20, z: 10 + gap + bDepth / 2 }, width: 4, depth: bDepth };
    const z = 10 + gap / 2;
    const mall = mkMall(mkFloor('a', 1, {
      depth: 25, stores: [a, b],
      checkpoints: [{ id: 'p', name: 'P', floorId: 'a', position: { x: 5, z } }, { id: 'q', name: 'Q', floorId: 'a', position: { x: 35, z } }],
    }));
    const r = findRoute(buildNavGraph(mall), { checkpointId: 'p' }, 'q');
    assert(r.ok);
    assertNoStoreCrossing(mall, r.value);
    return r.value.totalDistanceMetres!;
  };
  assert(gapRoute(0.6) > 31, 'gap < 2 x clearance (0.8 m): must go around');
  assert(gapRoute(1.2) < 30.5, 'gap > 2 x clearance: may pass through');
});

test('demo path: floor 3 Rare Rabbit -> floor 2 checkpoint crosses floors via a connector', () => {
  const g = buildNavGraph(demoMall);
  const r = findRoute(g, { storeId: 'rare-rabbit' }, 'f2-cp1');
  assert(r.ok);
  const [s1, s2] = r.value.segments;
  equal(r.value.segments.length, 2);
  equal(s1!.floorId, 'f3');
  equal(s2!.floorId, 'f2');
  assert(s1!.transition, 'first segment ends in a transition');
  equal(s1!.transition!.toFloorId, 'f2');
  equal(s1!.transition!.direction, 'down');
  equal(s1!.points[s1!.points.length - 1], s2!.points[0], 'segments join at the connector');
  equal(s2!.points[s2!.points.length - 1], { x: 25, z: 30 });
  assert(s1!.instruction!.startsWith('Leave Rare Rabbit.'));
  assert(g.warnings.length === 0, `no layout warnings: ${g.warnings.join('; ')}`);
  assertNoStoreCrossing(demoMall, r.value);
});

test('step-free routing uses the lift; fastest is never slower', () => {
  const g = buildNavGraph(demoMall);
  const fast = findRoute(g, { storeId: 'rare-rabbit' }, 'f2-cp1');
  const free = findRoute(g, { storeId: 'rare-rabbit' }, 'f2-cp1', { accessible: true });
  assert(fast.ok && free.ok);
  equal(free.value.segments[0]!.transition!.kind, 'lift');
  equal(free.value.accessible, true);
  assert(fast.value.estimatedSeconds! <= free.value.estimatedSeconds!);
  const cands = routeCandidates(g, { storeId: 'rare-rabbit' }, 'f2-cp1');
  assert(cands.length >= 2 && cands[0]!.profile === 'fastest');
  equal(new Set(cands.map(c => c.route.segments.map(s => s.transition?.connectorId ?? '-').join('>'))).size, cands.length, 'alternatives are distinct');
});

test('avoiding every connector kind makes cross-floor routes unreachable', () => {
  const g = buildNavGraph(demoMall);
  const r = findRoute(g, { checkpointId: 'f3-cp1' }, 'f1-cp1', { avoidConnectorKinds: ['lift', 'stairs', 'escalator'] });
  assert(!r.ok);
  equal(r.error.code, 'unreachable');
});

test('a mall with no connectors cannot route between floors but still routes within a floor', () => {
  const mall: Mall = { ...demoMall, floors: demoMall.floors.map(f => ({ ...f, connectors: [] })) };
  const g = buildNavGraph(mall);
  const cross = findRoute(g, { checkpointId: 'f3-cp1' }, 'f2-cp1');
  assert(!cross.ok);
  equal(cross.error.code, 'unreachable');
  assert(findRoute(g, { checkpointId: 'f3-cp1' }, 'f3-cp2').ok);
});

test('a direct multi-floor lift is used instead of chaining hops', () => {
  const g = buildNavGraph(demoMall);
  const r = findRoute(g, { checkpointId: 'f1-cp1' }, 'f4-cp1', { accessible: true });
  assert(r.ok);
  equal(r.value.segments.length, 2, 'one lift ride, not three');
  equal(r.value.segments[0]!.transition!.floorsTravelled, 3);
  equal(r.value.segments[0]!.transition!.direction, 'up');
});

test('connectsTo may name a floor id: resolved to the nearest connector of the same kind', () => {
  const mall = mkMall(
    mkFloor('a', 1, { checkpoints: [{ id: 'pa', name: 'PA', floorId: 'a', position: { x: 5, z: 10 } }], connectors: [lift('la', 'a', 10, 10, ['b'])] }),
    mkFloor('b', 2, { checkpoints: [{ id: 'pb', name: 'PB', floorId: 'b', position: { x: 5, z: 10 } }], connectors: [lift('lb-near', 'b', 11, 10, []), lift('lb-far', 'b', 35, 10, [])] }),
  );
  const g = buildNavGraph(mall);
  const r = findRoute(g, { checkpointId: 'pa' }, 'pb');
  assert(r.ok);
  equal(r.value.segments[0]!.transition!.toConnectorId, 'lb-near');
});

test('unresolved / same-floor / kind-mismatched links are reported as warnings, not crashes', () => {
  const mall = mkMall(
    mkFloor('a', 1, { connectors: [lift('la', 'a', 10, 10, ['nope', 'la2']), lift('la2', 'a', 12, 10, [])] }),
    mkFloor('b', 2, { connectors: [{ id: 'sb', kind: 'stairs', floorId: 'b', position: { x: 10, z: 10 }, connectsTo: ['la'] }] }),
  );
  const g = buildNavGraph(mall);
  assert(g.warnings.some(w => w.includes('unknown "nope"')));
  assert(g.warnings.some(w => w.includes('same floor')));
  assert(g.warnings.some(w => w.includes('kinds must match')));
});

test('bad inputs return typed failures instead of throwing', () => {
  const g = buildNavGraph(demoMall);
  const cases: [Parameters<typeof findRoute>[1], string, string][] = [
    [{ checkpointId: 'f1-cp1' }, 'nope', 'unknown-checkpoint'],
    [{ checkpointId: 'nope' }, 'f1-cp1', 'unknown-origin'],
    [{ storeId: 'nope' }, 'f1-cp1', 'unknown-origin'],
    [{ floorId: 'nope', point: { x: 1, z: 1 } }, 'f1-cp1', 'unknown-origin'],
    [{ floorId: 'f1', point: { x: NaN, z: 1 } }, 'f1-cp1', 'unknown-origin'],
  ];
  for (const [from, to, code] of cases) {
    const r = findRoute(g, from, to);
    assert(!r.ok, `${JSON.stringify(from)} should fail`);
    equal(r.error.code, code);
  }
});

test('origin inside a store is snapped to its edge with a warning; the route never enters the store', () => {
  const g = buildNavGraph(demoMall);
  const r = findRoute(g, { floorId: 'f3', point: { x: 18, z: 14 } }, 'f3-cp1');
  assert(r.ok);
  assert((r.value.warnings ?? []).length === 1);
  assertNoStoreCrossing(demoMall, r.value);
});

test('origin outside the floor walls is clamped inside', () => {
  const g = buildNavGraph(demoMall);
  const r = findRoute(g, { floorId: 'f1', point: { x: -50, z: 500 } }, 'f1-cp1');
  assert(r.ok);
  for (const p of r.value.segments[0]!.points) assert(p.x >= 0 && p.x <= 90 && p.z >= 0 && p.z <= 65);
});

test('a checkpoint sealed inside a ring of stores is unreachable', () => {
  const ring = [
    { id: 'n', name: 'N', floorId: 'a', center: { x: 20, z: 6 }, width: 14, depth: 2 },
    { id: 's', name: 'S', floorId: 'a', center: { x: 20, z: 14 }, width: 14, depth: 2 },
    { id: 'e', name: 'E', floorId: 'a', center: { x: 26, z: 10 }, width: 2, depth: 10 },
    { id: 'w', name: 'W', floorId: 'a', center: { x: 14, z: 10 }, width: 2, depth: 10 },
  ];
  const mall = mkMall(mkFloor('a', 1, {
    stores: ring,
    checkpoints: [{ id: 'in', name: 'In', floorId: 'a', position: { x: 20, z: 10 } }, { id: 'out', name: 'Out', floorId: 'a', position: { x: 3, z: 10 } }],
  }));
  const r = findRoute(buildNavGraph(mall), { checkpointId: 'out' }, 'in');
  assert(!r.ok);
  equal(r.error.code, 'unreachable');
});

test('origin equals destination: one zero-length segment with >= 2 points', () => {
  const g = buildNavGraph(demoMall);
  const r = findRoute(g, { checkpointId: 'f2-cp1' }, 'f2-cp1');
  assert(r.ok);
  equal(r.value.segments.length, 1);
  assert(r.value.segments[0]!.points.length >= 2);
  approx(r.value.totalDistanceMetres!, 0);
  assert(r.value.segments[0]!.instruction!.startsWith('You have arrived'));
});

test("floor origin 'center' is honoured", () => {
  const mall = mkMall(mkFloor('a', 1, {
    origin: 'center', checkpoints: [
      { id: 'p', name: 'P', floorId: 'a', position: { x: -15, z: 0 } }, { id: 'q', name: 'Q', floorId: 'a', position: { x: 15, z: 0 } }],
  }));
  const r = findRoute(buildNavGraph(mall), { checkpointId: 'p' }, 'q');
  assert(r.ok);
  approx(r.value.totalDistanceMetres!, 30);
});

test('routing is deterministic and nearestCheckpoints is ordered by travel time', () => {
  const g1 = buildNavGraph(demoMall);
  const g2 = buildNavGraph(demoMall);
  const a = findRoute(g1, { storeId: 'rare-rabbit' }, 'f1-cp2');
  const b = findRoute(g2, { storeId: 'rare-rabbit' }, 'f1-cp2');
  equal(a, b);
  const near = nearestCheckpoints(g1, { storeId: 'rare-rabbit' }, 8);
  equal(near.length, 8);
  equal(near[0]!.floorId, 'f3', 'same-floor checkpoints come first');
  for (let i = 1; i < near.length; i++) assert(near[i - 1]!.seconds <= near[i]!.seconds);
});
