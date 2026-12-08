// Samples where people actually walk on a floor, using the real recovery-logic router, so concourse props (desks,
// lounge seating) are only placed where no route goes. Cached per mall object. Pure (no React).
import { buildNavGraph, findRoute } from '@never-lose-it/recovery-logic';
import type { Mall, RouteOrigin } from '@never-lose-it/recovery-logic';
import type { P } from './geo';

const cache = new WeakMap<Mall, Map<string, P[]>>();

/**
 * Points (about every 0.4 m) along every sampled route's segments on `floorId`. Origins: this floor's connectors, store
 * entrances and checkpoints (where journeys actually start). Destinations: every checkpoint in the mall, both with
 * and without the step-free profile (so lift-only paths are covered too).
 */
export function sampleTraffic(mall: Mall, floorId: string): P[] {
  let byFloor = cache.get(mall);
  if (!byFloor) { byFloor = new Map(); cache.set(mall, byFloor); }
  const hit = byFloor.get(floorId);
  if (hit) return hit;

  const floor = mall.floors.find(f => f.id === floorId);
  const points: P[] = [];
  if (floor) {
    const graph = buildNavGraph(mall);
    const origins: RouteOrigin[] = [
      ...floor.connectors.map(c => ({ floorId, point: c.position })),
      ...floor.checkpoints.map(c => ({ checkpointId: c.id })),
      ...floor.stores.map(s => ({ storeId: s.id })),
    ];
    const destinations = mall.floors.flatMap(f => f.checkpoints.map(c => c.id));
    const seen = new Set<string>();
    for (const from of origins) {
      for (const to of destinations) {
        for (const accessible of [false, true]) {
          const r = findRoute(graph, from, to, { accessible });
          if (!r.ok) continue;
          for (const seg of r.value.segments) {
            if (seg.floorId !== floorId) continue;
            for (let i = 1; i < seg.points.length; i++) {
              const a = seg.points[i - 1]!, b = seg.points[i]!;
              const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.4));
              for (let k = 0; k <= steps; k++) {
                const p = { x: a.x + ((b.x - a.x) * k) / steps, z: a.z + ((b.z - a.z) * k) / steps };
                const key = `${Math.round(p.x * 2)},${Math.round(p.z * 2)}`; // thin out to a 0.5 m grid
                if (!seen.has(key)) { seen.add(key); points.push(p); }
              }
            }
          }
        }
      }
    }
  }
  byFloor.set(floorId, points);
  return points;
}
