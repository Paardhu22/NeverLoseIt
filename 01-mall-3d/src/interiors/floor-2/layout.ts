// Pure, deterministic Floor 2 interior layout (no React, no three.js). Given the floor layout it places furniture
// that stays inside each store polygon, leaves a clear aisle from the store's `entrance`, keeps every area reachable
// on foot, and puts recovery desks / lounge seating in the concourse without touching checkpoints, store entrances,
// connectors or store walls. Same input => same output.
import {
  boxDistanceToPolygon, boxInside, boxesOverlap, bounds, ccw, closestOnBoundary, corners, dist, inside,
  inwardNormal, rotToward, area,
} from './geo';
import type { Box, P } from './geo';
import { ARCHETYPES, ITEM_SIZE, presetFor } from './presets';
import type { Archetype, Identity, ItemKind } from './presets';

export type StoreInput = { id: string; name: string; center: P; width: number; depth: number; polygon?: P[]; entrance?: P };
export type FloorInput = {
  id: string; width: number; depth: number; boundary?: P[];
  stores: StoreInput[];
  checkpoints: { id: string; name: string; position: P }[];
  connectors: { id: string; position: P }[];
};

export type Item = Box & { id: string; kind: ItemKind; h: number; /** colour pick index into identity.goods */ tint: number; variant?: string };

export type StoreInterior = {
  storeId: string; name: string; archetype: Archetype; identity: Identity;
  polygon: P[]; entrance: P;
  frontage: { point: P; normal: P; tangent: P; edge: number; opening: [P, P]; depth: number };
  aisle: Box;
  items: Item[];
  /** Flat floor decoration (rugs); not part of collision/walkability. */
  decor: Item[];
  /** Brand name decal near the doorway, readable from the default top/isometric camera. */
  sign?: { x: number; z: number; w: number; d: number; text: string };
};
export type Floor2Layout = {
  floorId: string;
  stores: Record<string, StoreInterior>;
  /** Recovery desks, totems and lounge seating in the concourse. */
  concourse: Item[];
  /** Placement notes, e.g. a prop that could not be placed clear of walking routes. */
  warnings: string[];
};
export type LayoutOptions = {
  /** Points along real walking routes on this floor (see traffic.ts). Concourse props keep clear of them. */
  traffic?: P[];
  /** Build only one half (stores are the slow part; the concourse needs route traffic that arrives later). */
  only?: 'stores' | 'concourse';
};

const AISLE_HALF = 1.05;
const WALL_CLEAR = 0.02;
const ISLAND_CLEAR = 0.55;
const hash = (s: string): number => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
const unit = (p: P): P => { const l = Math.hypot(p.x, p.z) || 1; return { x: p.x / l, z: p.z / l }; };
const mk = (id: string, kind: ItemKind, x: number, z: number, rot: number, tint: number, variant?: string): Item => {
  const s = ITEM_SIZE[kind];
  const item: Item = { id, kind, x, z, rot, w: s.w, d: s.d, h: s.h, tint };
  if (variant) item.variant = variant;
  return item;
};

function storePolygon(s: StoreInput): P[] {
  if (s.polygon && s.polygon.length >= 3) return ccw(s.polygon);
  const hw = s.width / 2, hd = s.depth / 2;
  return ccw([{ x: s.center.x - hw, z: s.center.z - hd }, { x: s.center.x + hw, z: s.center.z - hd }, { x: s.center.x + hw, z: s.center.z + hd }, { x: s.center.x - hw, z: s.center.z + hd }]);
}

function boxPointTest(b: Box, p: P, grow: number): boolean {
  const dx = p.x - b.x, dz = p.z - b.z;
  const u = dx * Math.cos(b.rot) - dz * Math.sin(b.rot);
  const v = dx * Math.sin(b.rot) + dz * Math.cos(b.rot);
  return Math.abs(u) <= b.w / 2 + grow && Math.abs(v) <= b.d / 2 + grow;
}

// ---------------------------------------------------------------------------------------------------------------
// Store interiors
// ---------------------------------------------------------------------------------------------------------------

function layoutStore(store: StoreInput, floorCentre: P): StoreInterior {
  const poly = storePolygon(store);
  const { archetype, identity } = presetFor(store.id, store.name);
  const cfg = ARCHETYPES[archetype];
  const seed = hash(store.id);

  // Entrance: the declared one, else the point just outside the polygon edge nearest the floor centre.
  let entrance = store.entrance;
  if (!entrance) {
    const c = closestOnBoundary(floorCentre, poly);
    const n = inwardNormal(poly, c.edge);
    entrance = { x: c.point.x - n.x * 1.5, z: c.point.z - n.z * 1.5 };
  }
  const front = closestOnBoundary(entrance, poly);
  const a = poly[front.edge]!, b = poly[(front.edge + 1) % poly.length]!;
  const tangent = unit({ x: b.x - a.x, z: b.z - a.z });
  const normal = inwardNormal(poly, front.edge);
  const F = front.point;

  // How deep can we walk straight in from the doorway?
  let depth = 0;
  while (depth < 40 && inside({ x: F.x + normal.x * (depth + 0.25), z: F.z + normal.z * (depth + 0.25) }, poly)) depth += 0.25;
  const aisleLen = Math.max(1.5, Math.min(6, depth - 0.6));
  const half = Math.min(1.3, dist(F, a), dist(F, b));
  const opening: [P, P] = [
    { x: F.x - tangent.x * Math.max(0.6, half), z: F.z - tangent.z * Math.max(0.6, half) },
    { x: F.x + tangent.x * Math.max(0.6, half), z: F.z + tangent.z * Math.max(0.6, half) },
  ];
  const nrot = rotToward(normal.x, normal.z);
  const aisle: Box = { x: F.x + normal.x * aisleLen / 2, z: F.z + normal.z * aisleLen / 2, w: AISLE_HALF * 2, d: aisleLen, rot: nrot };

  const items: Item[] = [];
  const clearOf = new Map<Item, number>();
  const tryAdd = (item: Item, clear: number, margin = 0.04): boolean => {
    if (!boxInside(item, poly, clear > 0.1 ? clear : 0, margin)) return false;
    if (boxesOverlap(item, aisle, clear, 0)) return false;
    // keep the threshold in front of the door open
    if (boxesOverlap(item, { x: F.x + normal.x * 0.7, z: F.z + normal.z * 0.7, w: 3.4, d: 1.4, rot: nrot }, 0, 0)) return false;
    for (const o of items) if (boxesOverlap(item, o, clear, clearOf.get(o) ?? 0)) return false;
    items.push(item);
    clearOf.set(item, clear);
    return true;
  };
  let n = 0;
  const nid = (k: ItemKind) => `${store.id}:${k}:${n++}`;

  // 1. Wall units along the perimeter (longest walls first), skipping the storefront edge.
  const edges = poly.map((_, i) => ({ i, len: dist(poly[i]!, poly[(i + 1) % poly.length]!) })).filter(e => e.i !== front.edge && e.len >= 1.6).sort((p, q) => q.len - p.len || p.i - q.i);
  let wallCount = 0;
  let kindCursor = seed % cfg.wall.length;
  for (const e of edges) {
    const p0 = poly[e.i]!, p1 = poly[(e.i + 1) % poly.length]!;
    const t = unit({ x: p1.x - p0.x, z: p1.z - p0.z });
    const nIn = inwardNormal(poly, e.i);
    const rot = rotToward(nIn.x, nIn.z);
    let cursor = 0.45;
    while (cursor < e.len - 0.6 && wallCount < cfg.maxWall) {
      const kind = cfg.wall[kindCursor % cfg.wall.length]!;
      const size = ITEM_SIZE[kind];
      const s = cursor + size.w / 2;
      if (s + size.w / 2 > e.len - 0.3) break;
      const item = mk(nid(kind), kind, p0.x + t.x * s + nIn.x * (size.d / 2 + 0.06), p0.z + t.z * s + nIn.z * (size.d / 2 + 0.06), rot, (kindCursor + wallCount) % identity.goods.length);
      if (tryAdd(item, WALL_CLEAR)) { wallCount++; kindCursor++; cursor += size.w + 0.08; } else cursor += 0.5;
    }
  }

  // 2. Checkout counter beside the aisle, facing it.
  const counterKind = cfg.counter;
  counter: for (const v of [2.2, 3.0, 3.8, 4.6]) {
    for (const side of [1, -1]) {
      const size = ITEM_SIZE[counterKind];
      const cx = F.x + tangent.x * side * (AISLE_HALF + 0.1 + size.d / 2) + normal.x * v;
      const cz = F.z + tangent.z * side * (AISLE_HALF + 0.1 + size.d / 2) + normal.z * v;
      const item = mk(nid(counterKind), counterKind, cx, cz, rotToward(-tangent.x * side, -tangent.z * side), seed % identity.goods.length);
      if (tryAdd(item, WALL_CLEAR)) break counter;
    }
  }

  // 3. Seating cluster (sofa facing a low table, armchair across), when the shop has room.
  const storeArea = Math.abs(area(poly));
  if (cfg.seating && storeArea >= 70) {
    cluster: for (const v of [2.6, 4.2, 5.8, 7.4]) {
      for (const u of [4.0, -4.0, 2.4, -2.4, 6.2, -6.2]) {
        for (const dir of [tangent, { x: -tangent.x, z: -tangent.z }, normal, { x: -normal.x, z: -normal.z }]) {
          const cx = F.x + tangent.x * u + normal.x * v, cz = F.z + tangent.z * u + normal.z * v;
          const perp = { x: -dir.z, z: dir.x };
          const sofa = mk(nid('sofa'), 'sofa', cx, cz, rotToward(dir.x, dir.z), 0);
          const table = mk(nid('coffee-table'), 'coffee-table', cx + dir.x * 1.15, cz + dir.z * 1.15, rotToward(dir.x, dir.z), 0);
          const chair = mk(nid('armchair'), 'armchair', table.x + perp.x * 1.3, table.z + perp.z * 1.3, rotToward(-perp.x, -perp.z), 0);
          const snapshot = items.length;
          if (tryAdd(sofa, ISLAND_CLEAR * 0.6) && tryAdd(table, 0.1) && tryAdd(chair, 0.15)) break cluster;
          items.length = snapshot; // all-or-nothing
          for (const k of [...clearOf.keys()]) if (!items.includes(k)) clearOf.delete(k);
        }
      }
    }
  }

  // 4. Island displays on a clearance grid (never in the aisle, always with walking room around them).
  let islands = 0;
  let isl = (seed >> 3) % cfg.island.length;
  const vMax = Math.max(depth, 8);
  for (let v = 2.8; v <= vMax + 3 && islands < cfg.maxIsland; v += 2.6) {
    for (const u of [0, 2.9, -2.9, 5.8, -5.8, 8.7, -8.7]) {
      if (islands >= cfg.maxIsland) break;
      const kind = cfg.island[isl % cfg.island.length]!;
      const cx = F.x + tangent.x * u + normal.x * v, cz = F.z + tangent.z * u + normal.z * v;
      const faceAisle = u === 0 ? normal : { x: -Math.sign(u) * tangent.x, z: -Math.sign(u) * tangent.z };
      const item = mk(nid(kind), kind, cx, cz, rotToward(faceAisle.x, faceAisle.z), (isl + islands) % identity.goods.length);
      if (tryAdd(item, ISLAND_CLEAR)) { islands++; isl++; }
    }
  }

  // 5. Plants in a few convex corners.
  let plants = 0;
  for (let i = 0; i < poly.length && plants < cfg.plants; i++) {
    const v = poly[i]!;
    const n0 = inwardNormal(poly, (i + poly.length - 1) % poly.length), n1 = inwardNormal(poly, i);
    const bis = unit({ x: n0.x + n1.x, z: n0.z + n1.z });
    if (dist(v, F) < 2.5) continue;
    if (tryAdd(mk(nid('plant'), 'plant', v.x + bis.x * 0.5, v.z + bis.z * 0.5, 0, plants), WALL_CLEAR)) plants++;
  }

  // 6. Walkability: every free area must stay reachable from the doorway. Drop the last-placed items until it is.
  const removable = () => items.filter(i => i.kind !== 'plant').reverse();
  for (let guard = 0; guard < 60; guard++) {
    if (reachableFraction(poly, items, { x: F.x + normal.x * 0.8, z: F.z + normal.z * 0.8 }) >= 0.9) break;
    const drop = removable().find(i => !cfg.wall.includes(i.kind) && i.kind !== counterKind) ?? removable()[0];
    if (!drop) break;
    items.splice(items.indexOf(drop), 1);
  }

  // 7. Flat decoration: a rug under the island area and a brand decal just inside the doorway.
  const decor: Item[] = [];
  if (items.length >= 4) {
    const islandsOnly = items.filter(i => !cfg.wall.includes(i.kind) && i.kind !== 'plant');
    const pts = islandsOnly.length >= 2 ? islandsOnly : items;
    const mx = pts.reduce((s, i) => s + i.x, 0) / pts.length, mz = pts.reduce((s, i) => s + i.z, 0) / pts.length;
    // Rugs are flat, so they may lie across the aisle; they only have to stay inside the room. Try the island centroid, then nudge.
    const ang = Math.atan2(normal.x, normal.z);
    search: for (const [rw, rd] of [[6.5, 4.5], [5, 3.6], [3.8, 2.8]] as const) {
      for (const [ox, oz] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2], [2.4, 0], [-2.4, 0], [0, 2.4], [0, -2.4]] as const) {
        for (const rot of [ang, ang + Math.PI / 2]) {
          const rug = { ...mk(`${store.id}:rug`, 'rug', mx + ox, mz + oz, rot, 0), w: rw, d: rd };
          if (boxInside(rug, poly, 0, 0.3)) { decor.push(rug); break search; }
        }
      }
    }
  }
  let sign: StoreInterior['sign'];
  const text = store.name.length > 22 ? store.name.slice(0, 21) + '…' : store.name;
  for (let v = 0.9; v <= Math.max(1.2, aisleLen - 0.4) && !sign; v += 0.7) {
    const sx = F.x + normal.x * v, sz = F.z + normal.z * v;
    const decal: Box = { x: sx, z: sz, w: 3.0, d: 0.95, rot: 0 };
    if (boxInside(decal, poly, 0, 0.12) && !items.some(i => boxesOverlap(decal, i, 0, 0))) sign = { x: sx, z: sz, w: 3.0, d: 0.95, text };
  }

  return { storeId: store.id, name: store.name, archetype, identity, polygon: poly, entrance, frontage: { point: F, normal, tangent, edge: front.edge, opening, depth }, aisle, items, decor, ...(sign ? { sign } : {}) };
}

/** Fraction of walkable cells (cell centre inside the store, outside every item grown by a person's radius) reachable from `start`. */
export function reachableFraction(poly: P[], items: Item[], start: P, cell = 0.4, body = 0.3): number {
  const bb = bounds(poly);
  const cols = Math.ceil((bb.maxX - bb.minX) / cell) + 1, rows = Math.ceil((bb.maxZ - bb.minZ) / cell) + 1;
  const free = new Uint8Array(cols * rows);
  let total = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = { x: bb.minX + c * cell, z: bb.minZ + r * cell };
      if (inside(p, poly) && !items.some(it => boxPointTest(it, p, body))) { free[r * cols + c] = 1; total++; }
    }
  }
  if (!total) return 1;
  const sc = Math.round((start.x - bb.minX) / cell), sr = Math.round((start.z - bb.minZ) / cell);
  // start from the nearest free cell to the doorway
  let seed = -1, best = Infinity;
  for (let r = Math.max(0, sr - 3); r <= Math.min(rows - 1, sr + 3); r++) for (let c = Math.max(0, sc - 3); c <= Math.min(cols - 1, sc + 3); c++) {
    if (free[r * cols + c] && (r - sr) ** 2 + (c - sc) ** 2 < best) { best = (r - sr) ** 2 + (c - sc) ** 2; seed = r * cols + c; }
  }
  if (seed < 0) return 0;
  const seen = new Uint8Array(cols * rows);
  const stack = [seed];
  seen[seed] = 1;
  let reached = 0;
  while (stack.length) {
    const k = stack.pop()!;
    reached++;
    const r = Math.floor(k / cols), c = k % cols;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
      const nk = rr * cols + cc;
      if (free[nk] && !seen[nk]) { seen[nk] = 1; stack.push(nk); }
    }
  }
  return reached / total;
}

// ---------------------------------------------------------------------------------------------------------------
// Concourse: recovery desks, info totems and a lounge
// ---------------------------------------------------------------------------------------------------------------

function layoutConcourse(floor: FloorInput, storePolys: P[][], traffic: P[], warnings: string[]): Item[] {
  const boundary = floor.boundary && floor.boundary.length >= 3 ? ccw(floor.boundary) : ccw([{ x: 0, z: 0 }, { x: floor.width, z: 0 }, { x: floor.width, z: floor.depth }, { x: 0, z: floor.depth }]);
  const placed: Item[] = [];
  const entrances = floor.stores.map(s => s.entrance).filter((e): e is P => !!e);

  type Fit = { wallGap: number; connectorGap: number; cpGap: number; entranceGap: number; skipCp?: string; ownStore?: number; trafficClear?: number; edgeGrow?: number };
  const fits = (box: Box, opts: Fit): boolean => {
    if (!boxInside(box, boundary, opts.edgeGrow ?? 0.7, opts.edgeGrow === 0 ? 0.1 : 0.4)) return false;
    if (storePolys.some((sp, i) => i !== opts.ownStore && boxDistanceToPolygon(box, sp) < opts.wallGap)) return false;
    const pts = [...corners(box), { x: box.x, z: box.z }];
    if (floor.connectors.some(c => Math.min(...pts.map(p => dist(p, c.position))) < opts.connectorGap || boxPointTest(box, c.position, opts.connectorGap))) return false;
    if (floor.checkpoints.some(c => c.id !== opts.skipCp && (Math.min(...pts.map(p => dist(p, c.position))) < opts.cpGap || boxPointTest(box, c.position, opts.cpGap)))) return false;
    if (entrances.some(e => Math.min(...pts.map(p => dist(p, e))) < opts.entranceGap || boxPointTest(box, e, opts.entranceGap))) return false;
    if (placed.some(o => boxesOverlap(box, o, 0.6, 0.6))) return false;
    if (traffic.some(t => boxPointTest(box, t, opts.trafficClear ?? 0.55))) return false;
    return true;
  };
  const wallHug = (box: Box): number => Math.min(...storePolys.map(sp => boxDistanceToPolygon(box, sp)));

  floor.checkpoints.forEach((cp, idx) => {
    const size = ITEM_SIZE['recovery-desk'];
    let best: { item: Item; score: number } | undefined;
    for (const r of [2.2, 2.8, 3.4, 4.2, 5, 6, 7]) {
      for (let k = 0; k < 32; k++) {
        const ang = (k / 32) * Math.PI * 2;
        const cx = cp.position.x + Math.cos(ang) * r, cz = cp.position.z + Math.sin(ang) * r;
        const rot = rotToward(cp.position.x - cx, cp.position.z - cz);
        const item = mk(`${floor.id}:desk:${cp.id}`, 'recovery-desk', cx, cz, rot, idx, idx === 0 ? 'hub' : /security/i.test(cp.name) ? 'security' : 'info');
        if (!fits(item, { wallGap: 1.3, connectorGap: 3.6, cpGap: 0.9, entranceGap: 1.8, skipCp: cp.id })) continue;
        const score = r + wallHug(item) * 0.1;
        if (!best || score < best.score - 1e-9) best = { item, score };
      }
    }
    // Busy corridor with no free floor: a slim wall-mounted console on the nearest store wall. Routes already keep
    // ~0.4 m off walls, so a 0.5 m deep console does not clip them.
    if (!best) {
      storePolys.forEach((poly, si) => {
        for (let e = 0; e < poly.length; e++) {
          const a = poly[e]!, b = poly[(e + 1) % poly.length]!;
          const len = dist(a, b);
          if (len < 3.2) continue;
          const nIn = inwardNormal(poly, e), out = { x: -nIn.x, z: -nIn.z };
          const t = unit({ x: b.x - a.x, z: b.z - a.z });
          for (let along = 1.3; along <= len - 1.3; along += 0.6) {
            const cx = a.x + t.x * along + out.x * 0.3, cz = a.z + t.z * along + out.z * 0.3;
            const dd = dist({ x: cx, z: cz }, cp.position);
            if (dd < 1.4 || dd > 9) continue;
            const item = { ...mk(`${floor.id}:desk:${cp.id}`, 'recovery-desk', cx, cz, rotToward(out.x, out.z), idx, 'wall'), w: 2.1, d: 0.5, h: 1.0 };
            if (!fits(item, { wallGap: 0.8, connectorGap: 3, cpGap: 1.0, entranceGap: 2.2, skipCp: cp.id, ownStore: si, trafficClear: 0.12, edgeGrow: 0 })) continue;
            if (!best || dd < best.score) best = { item, score: dd };
          }
        }
      });
    }
    if (!best) warnings.push(`No route-free spot for the recovery desk at ${cp.id}.`);
    if (best) {
      placed.push(best.item);
      // an info totem beside the desk
      const { ax } = { ax: { x: Math.cos(best.item.rot), z: -Math.sin(best.item.rot) } };
      for (const side of [1, -1]) {
        const totem = mk(`${floor.id}:totem:${cp.id}`, 'totem', best.item.x + ax.x * side * (size.w / 2 + 0.6), best.item.z + ax.z * side * (size.w / 2 + 0.6), best.item.rot, idx);
        if (fits(totem, { wallGap: 1.0, connectorGap: 3.0, cpGap: 0.9, entranceGap: 1.5, skipCp: cp.id })) { placed.push(totem); break; }
      }
    }
  });

  // Lounge seating near any checkpoint named like a lounge / waiting area.
  for (const cp of floor.checkpoints.filter(c => /lounge|waiting|seating/i.test(c.name))) {
    let best: { box: Box; score: number } | undefined;
    for (const r of [4.5, 6, 7.5, 9, 11, 13, 15.5]) {
      for (let k = 0; k < 32; k++) {
        const ang = (k / 32) * Math.PI * 2;
        const cx = cp.position.x + Math.cos(ang) * r, cz = cp.position.z + Math.sin(ang) * r;
        for (const rot of [0, Math.PI / 2]) {
          const box: Box = { x: cx, z: cz, w: 3.6, d: 3.0, rot };
          if (!fits(box, { wallGap: 1.3, connectorGap: 4, cpGap: 2.4, entranceGap: 2.5 })) continue;
          const score = wallHug(box) + r * 0.2;
          if (!best || score < best.score - 1e-9) best = { box, score };
        }
      }
    }
    if (!best) warnings.push(`No route-free spot for the lounge near ${cp.id}.`);
    if (best) {
      const { box } = best;
      const ax = { x: Math.cos(box.rot), z: -Math.sin(box.rot) }, az = { x: Math.sin(box.rot), z: Math.cos(box.rot) };
      const at = (u: number, v: number) => ({ x: box.x + ax.x * u + az.x * v, z: box.z + ax.z * u + az.z * v });
      const s1 = at(0, -0.9), s2 = at(0, 0.9), t = at(0, 0), pl1 = at(-1.55, 0), pl2 = at(1.55, 0);
      placed.push(
        { ...mk(`${floor.id}:lounge:rug:${cp.id}`, 'rug', box.x, box.z, box.rot, 1), w: 3.8, d: 3.2 },
        mk(`${floor.id}:lounge:sofa-a:${cp.id}`, 'sofa', s1.x, s1.z, rotToward(az.x, az.z), 0),
        mk(`${floor.id}:lounge:sofa-b:${cp.id}`, 'sofa', s2.x, s2.z, rotToward(-az.x, -az.z), 0),
        mk(`${floor.id}:lounge:table:${cp.id}`, 'coffee-table', t.x, t.z, box.rot, 0),
        mk(`${floor.id}:lounge:plant-a:${cp.id}`, 'plant', pl1.x, pl1.z, 0, 0),
        mk(`${floor.id}:lounge:plant-b:${cp.id}`, 'plant', pl2.x, pl2.z, 0, 1),
      );
    }
  }
  return placed;
}

export function buildFloor2Layout(floor: FloorInput, options: LayoutOptions = {}): Floor2Layout {
  const floorCentre = { x: floor.width / 2, z: floor.depth / 2 };
  const stores: Record<string, StoreInterior> = {};
  if (options.only !== 'concourse') for (const s of floor.stores) stores[s.id] = layoutStore(s, floorCentre);
  const warnings: string[] = [];
  const concourse = options.only === 'stores' ? [] : layoutConcourse(floor, floor.stores.map(storePolygon), options.traffic ?? [], warnings);
  return { floorId: floor.id, stores, concourse, warnings };
}

/** Human-readable problems (empty = valid). Used by the check script; cheap enough to run in dev. */
export function validateFloor2Layout(floor: FloorInput, layout: Floor2Layout): string[] {
  const problems: string[] = [];
  for (const si of Object.values(layout.stores)) {
    const its = si.items;
    its.forEach((it, i) => {
      if (!boxInside(it, si.polygon, 0, 0)) problems.push(`${si.storeId}: ${it.id} leaves the store polygon`);
      if (boxesOverlap(it, si.aisle)) problems.push(`${si.storeId}: ${it.id} blocks the entry aisle`);
      for (let j = i + 1; j < its.length; j++) if (boxesOverlap(it, its[j]!)) problems.push(`${si.storeId}: ${it.id} overlaps ${its[j]!.id}`);
      if (boxPointTest(it, si.entrance, 0.5)) problems.push(`${si.storeId}: ${it.id} covers the entrance`);
    });
    const frac = reachableFraction(si.polygon, its, { x: si.frontage.point.x + si.frontage.normal.x * 0.8, z: si.frontage.point.z + si.frontage.normal.z * 0.8 });
    if (frac < 0.9) problems.push(`${si.storeId}: only ${(frac * 100).toFixed(0)}% of the floor space is reachable`);
  }
  const polys = floor.stores.map(storePolygon);
  const boundary = floor.boundary && floor.boundary.length >= 3 ? ccw(floor.boundary) : undefined;
  for (const it of layout.concourse) {
    const minGap = it.variant === 'wall' ? 0.01 : 0.5; // wall-mounted consoles may sit flush against a wall
    if (polys.some(p => boxDistanceToPolygon(it, p) < minGap)) problems.push(`concourse ${it.id} ${it.variant === 'wall' ? 'overlaps' : 'touches'} a store`);
    if (boundary && !boxInside(it, boundary, 0, 0)) problems.push(`concourse ${it.id} leaves the floor outline`);
    for (const cp of floor.checkpoints) if (boxPointTest(it, cp.position, 0.5)) problems.push(`concourse ${it.id} covers checkpoint ${cp.id}`);
    for (const e of floor.stores) if (e.entrance && boxPointTest(it, e.entrance, 0.8)) problems.push(`concourse ${it.id} blocks the entrance of ${e.id}`);
    for (const c of floor.connectors) if (boxPointTest(it, c.position, 2.5)) problems.push(`concourse ${it.id} sits on connector ${c.id}`);
  }
  return problems;
}


