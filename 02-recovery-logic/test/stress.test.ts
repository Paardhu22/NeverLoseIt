import { approx, assert, equal, test } from './harness';
import { fixtureMall } from '../src/fixtures';
import { segmentCrossesRect, storeRect } from '../src/geometry';
import { buildNavGraph, findRoute } from '../src/navigation';
import type { RouteOptions, RouteOrigin } from '../src/navigation';
import type { MallRoute } from '../src/schema';

const graph = buildNavGraph(fixtureMall);
const checkpoints = fixtureMall.floors.flatMap(f => f.checkpoints);
const stores = fixtureMall.floors.flatMap(f => f.stores);
const connectors = new Map(fixtureMall.floors.flatMap(f => f.connectors).map(c => [c.id, c] as const));

function checkRoute(route: MallRoute, label: string): void {
  assert(route.segments.length >= 1, label);
  route.segments.forEach((seg, i) => {
    assert(seg.points.length >= 2, `${label}: segment ${i} has >= 2 points`);
    const floor = fixtureMall.floors.find(f => f.id === seg.floorId)!;
    for (let k = 1; k < seg.points.length; k++) {
      const a = seg.points[k - 1]!;
      const b = seg.points[k]!;
      assert([a.x, a.z, b.x, b.z].every(Number.isFinite), `${label}: finite`);
      assert(a.x >= -1e-6 && a.x <= floor.width + 1e-6 && a.z >= -1e-6 && a.z <= floor.depth + 1e-6, `${label}: inside the floor`);
      for (const s of floor.stores) assert(!segmentCrossesRect(a, b, storeRect(s)), `${label}: crosses ${s.id}`);
    }
    const next = route.segments[i + 1];
    if (next) {
      assert(seg.transition, `${label}: a floor change needs a transition`);
      equal(seg.transition!.toFloorId, next.floorId, label);
      // Connectors on different floors need not share coordinates: each segment ends at ITS connector and the
      // next one starts at the PAIRED connector on the new floor.
      const from = connectors.get(seg.transition!.connectorId)!;
      const to = connectors.get(seg.transition!.toConnectorId)!;
      equal(from.floorId, seg.floorId, label);
      equal(to.floorId, next.floorId, label);
      equal(seg.points[seg.points.length - 1], from.position, `${label}: leaves via the connector`);
      equal(next.points[0], to.position, `${label}: arrives at the paired connector`);
    } else {
      assert(!seg.transition, `${label}: last segment has no transition`);
    }
  });
  const sum = route.segments.reduce((a, s) => a + (s.distanceMetres ?? 0), 0);
  approx(sum, route.totalDistanceMetres!, 0.15 * route.segments.length, `${label}: distances add up`);
  assert(route.estimatedSeconds! >= 0, label);
}

test('every checkpoint reaches every other checkpoint without touching a store (fastest and step-free)', () => {
  let n = 0;
  for (const opts of [{}, { accessible: true }] as RouteOptions[]) {
    for (const a of checkpoints) for (const b of checkpoints) {
      const r = findRoute(graph, { checkpointId: a.id }, b.id, opts);
      assert(r.ok, `${a.id} -> ${b.id} ${JSON.stringify(opts)}: ${r.ok ? '' : r.error.message}`);
      checkRoute(r.value, `${a.id}->${b.id}`);
      if (opts.accessible) equal(r.value.accessible, true);
      n++;
    }
  }
  equal(n, 128);
});

test('every store (as an origin) reaches every checkpoint, starting on its walkable edge', () => {
  let n = 0;
  for (const s of stores) {
    for (const cp of checkpoints) {
      const from: RouteOrigin = { storeId: s.id };
      const r = findRoute(graph, from, cp.id);
      assert(r.ok, `${s.id} -> ${cp.id}: ${r.ok ? '' : r.error.message}`);
      checkRoute(r.value, `${s.id}->${cp.id}`);
      n++;
    }
  }
  equal(n, 48 * 8);
});

test('travel time is consistent: a longer trip never beats a strictly contained shorter one on the same floor', () => {
  const a = findRoute(graph, { checkpointId: 'f1-cp1' }, 'f1-cp2');
  const b = findRoute(graph, { checkpointId: 'f1-cp1' }, 'f2-cp2');
  assert(a.ok && b.ok);
  assert(b.value.estimatedSeconds! > a.value.estimatedSeconds!, 'crossing floors costs more than staying put');
});

test('no hard-coded coordinates: moving a layout moves the route', () => {
  const moved = JSON.parse(JSON.stringify(fixtureMall)) as typeof fixtureMall;
  const f = moved.floors[0]!;
  f.checkpoints[1]!.position = { x: 15, z: 44 };
  const r1 = findRoute(buildNavGraph(fixtureMall), { checkpointId: 'f1-cp1' }, 'f1-cp2');
  const r2 = findRoute(buildNavGraph(moved), { checkpointId: 'f1-cp1' }, 'f1-cp2');
  assert(r1.ok && r2.ok);
  equal(r2.value.segments[0]!.points.at(-1), { x: 15, z: 44 });
  assert(r1.value.totalDistanceMetres !== r2.value.totalDistanceMetres);
});
