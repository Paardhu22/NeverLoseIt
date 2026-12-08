// Layout validation: checks that a `Mall` (e.g. from the layout builder's JSON import) is usable for routing and
// keeps IDs stable. Pure; never throws. Run it after importing or editing a layout.
import {
  distanceToPolygonBoundary, floorBounds, floorContains, floorOutline, polygonBounds, polygonProblem,
  polygonsOverlap, rectContains, segmentWithinPolygon, rectsOverlap, storeContainsStrict, storeOutline, storePolygon, storeRect,
} from './geometry';
import { buildNavGraph, findRoute } from './navigation';
import type { NavGraphOptions } from './navigation';
import type { Mall } from './schema';

export type LayoutIssue = {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  /** The id of the floor/store/checkpoint/connector concerned, if any. */
  ref?: string;
};
export type LayoutReport = {
  /** True when there are no errors (warnings are allowed). */
  ok: boolean;
  issues: LayoutIssue[];
  stats: { floors: number; stores: number; checkpoints: number; connectors: number };
};
export type LayoutRules = {
  /** README target: 2-3 checkpoints per floor. Violations are warnings. */
  checkpointsPerFloor?: { min: number; max: number };
  nav?: NavGraphOptions;
};

function segmentInsideFloor(floor: Mall['floors'][number], a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const o = floorOutline(floor);
  return !o || segmentWithinPolygon(a, b, o);
}

export function validateMall(mall: Mall, rules: LayoutRules = {}): LayoutReport {
  const issues: LayoutIssue[] = [];
  const err = (code: string, message: string, ref?: string) => issues.push(ref === undefined ? { severity: 'error', code, message } : { severity: 'error', code, message, ref });
  const warn = (code: string, message: string, ref?: string) => issues.push(ref === undefined ? { severity: 'warning', code, message } : { severity: 'warning', code, message, ref });
  const range = rules.checkpointsPerFloor ?? { min: 2, max: 3 };
  const stats = { floors: mall.floors.length, stores: 0, checkpoints: 0, connectors: 0 };

  if (mall.floors.length === 0) err('no-floors', 'The mall has no floors.');

  const ids = new Map<string, string>();
  const claim = (kind: string, id: string) => {
    if (!id || !id.trim()) { err('empty-id', `A ${kind} has an empty id.`); return; }
    const prior = ids.get(id);
    if (prior) err('duplicate-id', `Id "${id}" is used by both a ${prior} and a ${kind}. IDs must be unique across the mall.`, id);
    else ids.set(id, kind);
  };

  const levels = new Set<number>();
  for (const floor of mall.floors) {
    claim('floor', floor.id);
    if (levels.has(floor.level)) warn('duplicate-level', `More than one floor has level ${floor.level}.`, floor.id);
    levels.add(floor.level);
    if (!(Number.isFinite(floor.width) && floor.width > 0 && Number.isFinite(floor.depth) && floor.depth > 0)) {
      err('bad-floor-size', `Floor "${floor.id}" needs a positive width and depth.`, floor.id);
      continue;
    }
    const bounds = floorBounds(floor);
    if (floor.boundary !== undefined) {
      const problem = polygonProblem(floor.boundary);
      if (problem) err('bad-floor-boundary', `Floor "${floor.id}" boundary ${problem}.`, floor.id);
      else {
        const box = polygonBounds(floorOutline(floor)!);
        if (!(rectContains(bounds, { x: box.minX, z: box.minZ }, 1e-6) && rectContains(bounds, { x: box.maxX, z: box.maxZ }, 1e-6))) {
          warn('boundary-exceeds-size', `Floor "${floor.id}" boundary extends beyond its width/depth (check the floor origin).`, floor.id);
        }
      }
    }
    stats.stores += floor.stores.length;
    stats.checkpoints += floor.checkpoints.length;
    stats.connectors += floor.connectors.length;

    for (const s of floor.stores) {
      claim('store', s.id);
      if (s.floorId !== floor.id) err('wrong-floor', `Store "${s.id}" says floor "${s.floorId}" but is listed on "${floor.id}".`, s.id);
      if (!s.name?.trim()) warn('empty-name', `Store "${s.id}" has no name.`, s.id);
      if (s.polygon !== undefined) {
        const problem = polygonProblem(s.polygon);
        if (problem) { err('bad-store-polygon', `Store "${s.id}" polygon ${problem}.`, s.id); }
      }
      const outline = storeOutline(s);
      if (!outline && !(s.width > 0 && s.depth > 0)) { err('bad-store-size', `Store "${s.id}" needs a positive width and depth.`, s.id); continue; }
      const inside = outline
        ? outline.every(v => floorContains(floor, v, 1e-6))
        : (() => { const r = storeRect(s); return floorContains(floor, { x: r.minX, z: r.minZ }, 1e-9) && floorContains(floor, { x: r.maxX, z: r.maxZ }, 1e-9) && floorContains(floor, { x: r.minX, z: r.maxZ }, 1e-9) && floorContains(floor, { x: r.maxX, z: r.minZ }, 1e-9); })();
      if (!inside) err('store-out-of-bounds', `Store "${s.id}" extends outside floor "${floor.id}".`, s.id);
      // A concave floor outline can still hide a store edge crossing the wall even when every vertex is inside.
      else if (floorOutline(floor) && !storePolygon(s).every((v, i, all) => segmentInsideFloor(floor, v, all[(i + 1) % all.length]!))) {
        err('store-out-of-bounds', `Store "${s.id}" crosses the outer wall of floor "${floor.id}".`, s.id);
      }
    }
    for (let i = 0; i < floor.stores.length; i++) {
      for (let j = i + 1; j < floor.stores.length; j++) {
        const a = floor.stores[i]!;
        const b = floor.stores[j]!;
        const overlap = !storeOutline(a) && !storeOutline(b)
          ? rectsOverlap(storeRect(a), storeRect(b))
          : polygonsOverlap(storePolygon(a), storePolygon(b));
        // Touching walls (adjacent shops) are fine; overlapping interiors are not.
        if (overlap) warn('stores-overlap', `Stores "${a.id}" and "${b.id}" overlap.`, a.id);
      }
    }

    const insideStore = (p: { x: number; z: number }) => floor.stores.find(s => storeContainsStrict(s, p));
    for (const s of floor.stores) {
      if (s.entrance === undefined) continue;
      const e = s.entrance;
      if (!(e && Number.isFinite(e.x) && Number.isFinite(e.z))) { err('bad-entrance', `Store "${s.id}" entrance needs finite x and z.`, s.id); continue; }
      if (!floorContains(floor, e, 1e-9)) { err('entrance-out-of-bounds', `Store "${s.id}" entrance is outside floor "${floor.id}".`, s.id); continue; }
      const hit = insideStore(e);
      if (hit) { err('entrance-in-store', hit.id === s.id ? `Store "${s.id}" entrance is inside its own footprint; it must be on the walkable side.` : `Store "${s.id}" entrance is inside store "${hit.id}".`, s.id); continue; }
      if (distanceToPolygonBoundary(e, storePolygon(s)) > 3) warn('entrance-far-from-store', `Store "${s.id}" entrance is more than 3 m from its footprint.`, s.id);
    }
    for (const c of floor.checkpoints) {
      claim('checkpoint', c.id);
      if (c.floorId !== floor.id) err('wrong-floor', `Checkpoint "${c.id}" says floor "${c.floorId}" but is listed on "${floor.id}".`, c.id);
      if (!floorContains(floor, c.position)) err('checkpoint-out-of-bounds', `Checkpoint "${c.id}" is outside floor "${floor.id}".`, c.id);
      const hit = insideStore(c.position);
      if (hit) err('checkpoint-in-store', `Checkpoint "${c.id}" is inside store "${hit.id}"; checkpoints must be on walkable floor.`, c.id);
    }
    for (const c of floor.connectors) {
      claim(`${c.kind}`, c.id);
      if (c.floorId !== floor.id) err('wrong-floor', `Connector "${c.id}" says floor "${c.floorId}" but is listed on "${floor.id}".`, c.id);
      if (!floorContains(floor, c.position)) err('connector-out-of-bounds', `Connector "${c.id}" is outside floor "${floor.id}".`, c.id);
      const hit = insideStore(c.position);
      if (hit) err('connector-in-store', `Connector "${c.id}" is inside store "${hit.id}".`, c.id);
    }
    const n = floor.checkpoints.length;
    if (n < range.min || n > range.max) warn('checkpoint-count', `Floor "${floor.id}" has ${n} checkpoints; ${range.min}-${range.max} are expected.`, floor.id);
  }

  // Graph-level checks (link resolution, enclosed connectors) and reachability.
  const graph = buildNavGraph(mall, rules.nav);
  for (const w of graph.warnings) warn('graph', w);

  const all = mall.floors.flatMap(f => f.checkpoints);
  const hub = all[0];
  if (hub) {
    for (const c of all.slice(1)) {
      if (!findRoute(graph, { checkpointId: hub.id }, c.id).ok) {
        err('unreachable-checkpoint', `Checkpoint "${c.id}" cannot be reached from "${hub.id}". Check connectors and store placement.`, c.id);
      } else if (!findRoute(graph, { checkpointId: hub.id }, c.id, { accessible: true }).ok) {
        warn('not-step-free', `Checkpoint "${c.id}" has no step-free route from "${hub.id}" (needs an accessible lift link).`, c.id);
      }
    }
  }

  // A store entrance must lead somewhere: route from each entrance to a checkpoint on its floor.
  for (const floor of mall.floors) {
    const target = floor.checkpoints[0];
    if (!target) continue;
    for (const s of floor.stores) {
      if (s.entrance === undefined || issues.some(i => i.ref === s.id && i.severity === 'error')) continue;
      if (!findRoute(graph, { storeId: s.id }, target.id).ok) err('entrance-unreachable', `Store "${s.id}" entrance cannot reach checkpoint "${target.id}"; it may be walled in.`, s.id);
    }
  }

  return { ok: !issues.some(i => i.severity === 'error'), issues, stats };
}
