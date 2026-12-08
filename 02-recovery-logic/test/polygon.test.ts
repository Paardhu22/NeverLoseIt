import { approx, assert, equal, test } from './harness';
import {
  floorOutline, pointInPolygon, pointStrictlyInPolygon, polygonsOverlap, segmentCrossesPolygon, segmentWithinPolygon, storePolygon,
} from '../src/geometry';
import { validateMall } from '../src/layout';
import { buildNavGraph, findRoute } from '../src/navigation';
import type { Floor, Mall, Point, Store } from '../src/schema';

const pt = (x: number, z: number): Point => ({ x, z });
const store = (id: string, polygon: Point[], entrance?: Point): Store => {
  const xs = polygon.map(p => p.x), zs = polygon.map(p => p.z);
  const s: Store = { id, name: id, floorId: 'f1', center: pt((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2), width: Math.max(...xs) - Math.min(...xs), depth: Math.max(...zs) - Math.min(...zs), polygon };
  if (entrance) s.entrance = entrance;
  return s;
};

// L-shaped floor: lower arm x 15..40 / z 0..12, upper arm x 0..15 / z 12..30. Reflex wall corner at (15,12).
const BOUNDARY = [pt(0, 0), pt(40, 0), pt(40, 12), pt(15, 12), pt(15, 30), pt(0, 30)];
const TRI = [pt(9, 16), pt(14, 16), pt(9, 24)];
const SHOP_A = [pt(20, 0), pt(28, 0), pt(28, 6), pt(20, 6)];
const SHOP_B = [pt(28, 0), pt(36, 0), pt(36, 5), pt(31, 8), pt(28, 6)]; // shares the x=28 wall with A
function lMall(overrides: Partial<Floor> = {}): Mall {
  const floor: Floor = {
    id: 'f1', label: 'Level 1', level: 1, width: 40, depth: 30, boundary: BOUNDARY,
    stores: [store('tri', TRI, pt(10, 15)), store('shop-a', SHOP_A, pt(24, 7)), store('shop-b', SHOP_B, pt(32.5, 8.5))],
    checkpoints: [
      { id: 'cp-a', name: 'Desk A', floorId: 'f1', position: pt(30, 10) },
      { id: 'cp-b', name: 'Desk B', floorId: 'f1', position: pt(3, 27) },
      { id: 'cp-c', name: 'Desk C', floorId: 'f1', position: pt(38, 2) },
    ],
    connectors: [], ...overrides,
  };
  return { id: 'poly', name: 'Polygon mall', floors: [floor] };
}
const outline = (id: string) => storePolygon(lMall().floors[0]!.stores.find(s => s.id === id)!);

test('polygon primitives: inside/boundary/concave notch, crossings, winding independence', () => {
  const l = floorOutline({ boundary: BOUNDARY })!;
  assert(pointInPolygon(pt(5, 5), l) && pointInPolygon(pt(30, 10), l) && pointInPolygon(pt(5, 25), l));
  assert(!pointInPolygon(pt(30, 20), l), 'the notch is outside');
  assert(pointInPolygon(pt(15, 20), l) && !pointStrictlyInPolygon(pt(15, 20), l), 'boundary counts as inside but not strictly');
  assert(floorOutline({ boundary: [...BOUNDARY].reverse() })!.length === 6, 'clockwise input is accepted');
  const sq = [pt(0, 0), pt(10, 0), pt(10, 10), pt(0, 10)];
  assert(segmentCrossesPolygon(pt(-5, 5), pt(15, 5), sq), 'through the middle');
  assert(!segmentCrossesPolygon(pt(-5, 0), pt(15, 0), sq), 'along an edge is allowed');
  assert(!segmentCrossesPolygon(pt(-5, 5), pt(0, 10), sq), 'touching a corner is allowed');
  assert(segmentCrossesPolygon(pt(-5, 2), pt(5, 12), sq), 'clipping a corner region crosses');
  assert(!segmentWithinPolygon(pt(30, 10), pt(3, 27), l) && segmentWithinPolygon(pt(30, 10), pt(30, 2), l), 'leaving a concave outline is detected');
  assert(!polygonsOverlap(SHOP_A, SHOP_B), 'shared wall is not overlap');
  assert(polygonsOverlap(SHOP_A, SHOP_A) && polygonsOverlap(SHOP_A, [pt(25, 2), pt(32, 2), pt(32, 4)]), 'identical / partial overlap is');
});

test('routing inside an irregular floor: bends around the reflex corner, never leaves the outline or enters a store', () => {
  const mall = lMall();
  const graph = buildNavGraph(mall);
  equal(graph.warnings, []);
  const r = findRoute(graph, { checkpointId: 'cp-a' }, 'cp-b');
  assert(r.ok, r.ok ? '' : r.error.message);
  const seg = r.value.segments[0]!;
  const straight = Math.hypot(30 - 3, 10 - 27);
  assert(r.value.totalDistanceMetres! > straight + 0.5, 'a detour around the wall corner and the triangle is required');
  const wall = floorOutline({ boundary: BOUNDARY })!;
  for (let i = 1; i < seg.points.length; i++) {
    const a = seg.points[i - 1]!, b = seg.points[i]!;
    assert(segmentWithinPolygon(a, b, wall), `leaves the floor outline: ${JSON.stringify([a, b])}`);
    for (const id of ['tri', 'shop-a', 'shop-b']) assert(!segmentCrossesPolygon(a, b, outline(id)), `crosses ${id}`);
  }
  assert(seg.points.some(p => Math.abs(p.x - 14.7) < 0.05 && Math.abs(p.z - 11.7) < 0.05), 'passes the (inset) reflex corner');
});

test('shared walls: adjacent stores act as one solid; the route goes around, entrances start the route', () => {
  const graph = buildNavGraph(lMall());
  const r = findRoute(graph, { floorId: 'f1', point: pt(17, 2) }, 'cp-c');
  assert(r.ok);
  const pts = r.value.segments[0]!.points;
  assert(Math.max(...pts.map(p => p.z)) > 6, 'goes over the top of both shops (the wall side is closed)');
  for (let i = 1; i < pts.length; i++) for (const id of ['shop-a', 'shop-b']) assert(!segmentCrossesPolygon(pts[i - 1]!, pts[i]!, outline(id)), `crosses ${id}`);

  for (const [id, e] of [['tri', pt(10, 15)], ['shop-a', pt(24, 7)], ['shop-b', pt(32.5, 8.5)]] as const) {
    const s = findRoute(graph, { storeId: id }, 'cp-a');
    assert(s.ok, id);
    equal(s.value.segments[0]!.points[0], e, `${id} route starts at its entrance`);
  }
});

test('validation: polygons, boundary, entrances, shared walls, overlaps', () => {
  const clean = validateMall(lMall());
  assert(clean.ok, JSON.stringify(clean.issues.filter(i => i.severity === 'error')));
  assert(!clean.issues.some(i => i.code === 'stores-overlap'), 'shared walls are not overlaps');
  const codes = (floor: Partial<Floor>) => validateMall(lMall(floor)).issues.filter(i => i.severity === 'error').map(i => i.code);
  const base = lMall().floors[0]!.stores;
  assert(codes({ stores: [...base, store('bow', [pt(1, 1), pt(5, 5), pt(5, 1), pt(1, 5)])] }).includes('bad-store-polygon'), 'self-intersecting polygon');
  assert(codes({ stores: [...base, store('notch', [pt(25, 18), pt(35, 18), pt(35, 25)])] }).includes('store-out-of-bounds'), 'store in the notch');
  assert(codes({ stores: [store('tri', TRI, pt(11, 18))] }).includes('entrance-in-store'), 'entrance inside own footprint');
  assert(codes({ stores: [store('tri', TRI, pt(31, 20))] }).includes('entrance-out-of-bounds'), 'entrance outside the floor');
  assert(codes({ boundary: [pt(0, 0), pt(10, 10)] }).includes('bad-floor-boundary'));
  assert(codes({ checkpoints: [{ id: 'cp-x', name: 'x', floorId: 'f1', position: pt(30, 20) }] }).includes('checkpoint-out-of-bounds'), 'checkpoint in the notch');
  const overlap = validateMall(lMall({ stores: [...base, store('dup', [pt(22, 1), pt(26, 1), pt(26, 4), pt(22, 4)])] }));
  assert(overlap.issues.some(i => i.code === 'stores-overlap'), 'overlapping interiors are reported');
});

test('backward compatible: a rectangle expressed as a polygon routes identically to the v0.1 rectangle', () => {
  const mk = (polygon?: Point[]): Mall => {
    const s: Store = { id: 's', name: 's', floorId: 'f', center: pt(15, 10), width: 6, depth: 6 };
    if (polygon) s.polygon = polygon;
    return { id: 'm', name: 'm', floors: [{ id: 'f', label: 'F', level: 0, width: 30, depth: 20, stores: [s], connectors: [], checkpoints: [
      { id: 'a', name: 'A', floorId: 'f', position: pt(3, 9) }, { id: 'b', name: 'B', floorId: 'f', position: pt(27, 11) }] }] };
  };
  const rect = findRoute(buildNavGraph(mk()), { checkpointId: 'a' }, 'b');
  const poly = findRoute(buildNavGraph(mk([pt(12, 7), pt(18, 7), pt(18, 13), pt(12, 13)])), { checkpointId: 'a' }, 'b');
  assert(rect.ok && poly.ok);
  approx(poly.value.totalDistanceMetres!, rect.value.totalDistanceMetres!, 1e-9);
  equal(poly.value.segments[0]!.points, rect.value.segments[0]!.points);
  // An unusable polygon degrades to the rectangle with a warning instead of breaking routing.
  const bad = buildNavGraph(mk([pt(0, 0), pt(1, 1)]));
  assert(bad.warnings.some(w => w.includes('unusable polygon')) && findRoute(bad, { checkpointId: 'a' }, 'b').ok);
});
