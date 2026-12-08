// Walkable navigation graph + cross-floor routing.
//
// Model: each floor is a walkable region (a rectangle, or an arbitrary simple polygon via `Floor.boundary`, shrunk by
// a wall margin) with stores as SOLID obstacles (a rectangle, or a polygon via `Store.polygon`, inflated by
// `clearance`). The shortest path among polygonal obstacles only bends at obstacle vertices (and at reflex vertices
// of the floor outline), so we build an exact visibility graph over those vertices (+ connector positions) per
// floor, then join floors through connector links. Rectangular layouts take the same code path as before.
// Dijkstra runs over the union, costed in SECONDS (walking + connector transit), so lifts/stairs/escalators compete
// on time. Nothing here hard-codes coordinates: everything is derived from the `Mall` passed in.
import {
  EPS, cleanPolyline, clampToRect, closestPointOnPolygonBoundary, closestPointOnSegment, dist, edgeOutwardNormal,
  floorBounds, floorOutline, inflateRect, isReflexVertex, offsetPolygon, pointInPolygon, pointStrictlyInPolygon,
  polygonBounds, polygonProblem, polylineLength, rectContains, rectContainsStrict, round1, samePoint,
  segmentCrossesPolygon, segmentCrossesRect, segmentWithinPolygon, storeOutline, storeRect,
} from './geometry';
import type { Rect } from './geometry';
import { fail, ok } from './schema';
import type {
  Checkpoint, Connector, ConnectorKind, Floor, Mall, MallRoute, Point, Result, RouteSegment, Store,
} from './schema';

export type NavGraphOptions = {
  /** Keep-out margin around every store, metres. Default 0.4. */
  clearance?: number;
  /** Keep-out margin inside the floor walls, metres. Default 0.3. */
  boundsMargin?: number;
};

export type TransitCost = { base: number; perFloor: number };

export type RouteOptions = {
  /** Step-free only: use connectors with `accessible` true (default: lifts only). */
  accessible?: boolean;
  avoidConnectorKinds?: ConnectorKind[];
  /** Metres per second. Default 1.3. */
  walkingSpeedMps?: number;
  /** Seconds to use a connector: base + perFloor * floors travelled. */
  transitSeconds?: Partial<Record<ConnectorKind, TransitCost>>;
};

export const DEFAULT_WALKING_SPEED_MPS = 1.3;
export const DEFAULT_TRANSIT_SECONDS: Record<ConnectorKind, TransitCost> = {
  lift: { base: 25, perFloor: 8 }, // includes waiting
  stairs: { base: 5, perFloor: 18 },
  escalator: { base: 8, perFloor: 14 },
};

export type RouteOrigin =
  | { floorId: string; point: Point }
  | { storeId: string }
  | { checkpointId: string };

type NavNode = { floorIndex: number; point: Point; connectorId?: string };
type Edge = { to: number; metres: number };
type ConnectorLink = { a: string; b: string; kind: ConnectorKind; floorsTravelled: number };
/** A solid footprint: an axis-aligned rectangle (v0.1 stores) or a normalised polygon (`Store.polygon`). */
type Obstacle = { rect: Rect; poly?: Point[] };
type FloorNav = {
  floor: Floor;
  /** Bounding box of the walkable region (floor minus wall margin). */
  bounds: Rect;
  /** Walkable outline (floor boundary shrunk by the wall margin) when the floor has a polygon boundary. */
  region?: Point[];
  /** The floor's real outline (no margin) when it has a polygon boundary. */
  rawRegion?: Point[];
  /** Store footprints inflated by clearance (what paths must avoid). Parallel to floor.stores. */
  obstacles: Obstacle[];
  /** Raw store footprints (what a visible route must never enter). Parallel to floor.stores. */
  rawStores: Obstacle[];
  nodeIndices: number[];
};
type ConnectorInfo = { connector: Connector; floor: Floor; node: number };

/** Opaque-ish: treat as read-only. Build once per mall with buildNavGraph and reuse. */
export type NavGraph = {
  readonly mall: Mall;
  readonly clearance: number;
  /** Non-fatal layout problems found while building (unresolved links, enclosed connectors...). */
  readonly warnings: string[];
  readonly floors: FloorNav[];
  readonly floorIndexById: Map<string, number>;
  readonly nodes: NavNode[];
  readonly adjacency: Edge[][];
  readonly connectorsById: Map<string, ConnectorInfo>;
  readonly linksByNode: Map<number, { to: number; link: ConnectorLink }[]>;
  readonly links: ConnectorLink[];
  readonly checkpointsById: Map<string, { checkpoint: Checkpoint; floor: Floor }>;
  readonly storesById: Map<string, { store: Store; floor: Floor }>;
};

const NUDGE = 1e-6;

export function isConnectorAccessible(c: Connector): boolean {
  return c.accessible ?? c.kind === 'lift';
}

const NUDGE_POLY = 1e-5;

function inflateObstacle(o: Obstacle, by: number): Obstacle {
  return o.poly ? { rect: polygonBounds(offsetPolygon(o.poly, by)), poly: offsetPolygon(o.poly, by) } : { rect: inflateRect(o.rect, by) };
}
function obstacleContains(o: Obstacle, p: Point): boolean {
  if (!o.poly) return rectContainsStrict(o.rect, p);
  return rectContainsStrict(o.rect, p, -1e-9) && pointStrictlyInPolygon(p, o.poly);
}
function obstacleCrosses(o: Obstacle, a: Point, b: Point): boolean {
  return o.poly ? segmentCrossesPolygon(a, b, o.poly, EPS, o.rect) : segmentCrossesRect(a, b, o.rect);
}
function obstacleCorners(o: Obstacle): Point[] {
  if (o.poly) return o.poly;
  const r = o.rect;
  return [{ x: r.minX, z: r.minZ }, { x: r.maxX, z: r.minZ }, { x: r.maxX, z: r.maxZ }, { x: r.minX, z: r.maxZ }];
}
const inRegion = (fn: FloorNav, p: Point): boolean =>
  rectContains(fn.bounds, p, 1e-6) && (!fn.region || pointInPolygon(p, fn.region, 1e-6));

function isFree(fn: FloorNav, p: Point): boolean {
  if (!inRegion(fn, p)) return false;
  return !fn.obstacles.some(o => obstacleContains(o, p));
}

function visible(fn: FloorNav, a: Point, b: Point): boolean {
  if (fn.region && !segmentWithinPolygon(a, b, fn.region)) return false;
  for (const o of fn.obstacles) if (obstacleCrosses(o, a, b)) return false;
  return true;
}

/** Nearest walkable points to p (p itself when already walkable). Sorted nearest-first, deterministic. */
function snapCandidates(fn: FloorNav, p: Point): Point[] {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) return [];
  let q = clampToRect(p, fn.bounds);
  if (fn.region && !pointInPolygon(q, fn.region, 1e-6)) q = closestPointOnPolygonBoundary(q, fn.region).point;
  if (isFree(fn, q)) return [q];
  const out: Point[] = [];
  for (const o of fn.obstacles) {
    if (!obstacleContains(o, q)) continue;
    if (o.poly) {
      // Nearest point of each edge, nudged out of the footprint along that edge's normal.
      for (let i = 0; i < o.poly.length; i++) {
        const c = closestPointOnSegment(q, o.poly[i]!, o.poly[(i + 1) % o.poly.length]!);
        const n = edgeOutwardNormal(o.poly, i);
        const s = { x: c.x + n.x * NUDGE_POLY, z: c.z + n.z * NUDGE_POLY };
        if (isFree(fn, s)) out.push(s);
      }
      continue;
    }
    const r = o.rect;
    const sides: Point[] = [
      { x: r.minX - NUDGE, z: q.z }, { x: r.maxX + NUDGE, z: q.z },
      { x: q.x, z: r.minZ - NUDGE }, { x: q.x, z: r.maxZ + NUDGE },
    ];
    for (const s of sides) if (isFree(fn, s)) out.push(s);
  }
  out.sort((a, b) => dist(a, q) - dist(b, q) || a.x - b.x || a.z - b.z);
  return out.slice(0, 4);
}

export function buildNavGraph(mall: Mall, options: NavGraphOptions = {}): NavGraph {
  const clearance = options.clearance ?? 0.4;
  const margin = options.boundsMargin ?? 0.3;
  const warnings: string[] = [];
  const nodes: NavNode[] = [];
  const floorIndexById = new Map<string, number>();
  const connectorsById = new Map<string, ConnectorInfo>();
  const checkpointsById = new Map<string, { checkpoint: Checkpoint; floor: Floor }>();
  const storesById = new Map<string, { store: Store; floor: Floor }>();

  const floors: FloorNav[] = mall.floors.map((floor, index) => {
    if (floorIndexById.has(floor.id)) warnings.push(`Duplicate floor id "${floor.id}"; the first one is used.`);
    else floorIndexById.set(floor.id, index);
    const outline = floorOutline(floor);
    if (floor.boundary && !outline) warnings.push(`Floor "${floor.id}" has an unusable boundary (${polygonProblem(floor.boundary)}); its width/depth rectangle is used.`);
    let region = outline ? offsetPolygon(outline, -margin) : undefined;
    if (region && polygonProblem(region)) {
      warnings.push(`Floor "${floor.id}" boundary is too narrow for a ${margin} m wall margin somewhere; the margin is ignored on this floor.`);
      region = outline;
    }
    const bounds = region ? polygonBounds(region) : inflateRect(floorBounds(floor), -margin);
    const rawStores: Obstacle[] = floor.stores.map(st => {
      if (st.polygon && !storeOutline(st)) warnings.push(`Store "${st.id}" has an unusable polygon (${polygonProblem(st.polygon)}); its rectangle is used.`);
      const poly = storeOutline(st);
      return poly ? { rect: polygonBounds(poly), poly } : { rect: storeRect(st) };
    });
    return { floor, bounds, region, rawRegion: outline, rawStores, obstacles: rawStores.map(o => inflateObstacle(o, clearance)), nodeIndices: [] };
  });

  for (const fn of floors) {
    const floorIndex = floorIndexById.get(fn.floor.id)!;
    if (floors[floorIndex] !== fn) continue; // skip duplicate floor ids
    for (const s of fn.floor.stores) {
      if (storesById.has(s.id)) warnings.push(`Duplicate store id "${s.id}".`);
      else storesById.set(s.id, { store: s, floor: fn.floor });
    }
    for (const c of fn.floor.checkpoints) {
      if (checkpointsById.has(c.id)) warnings.push(`Duplicate checkpoint id "${c.id}".`);
      else checkpointsById.set(c.id, { checkpoint: c, floor: fn.floor });
    }
    // Corner nodes: inflated obstacle vertices that are inside the walls and not buried in another obstacle.
    const addNode = (p: Point, skip: number) => {
      if (!inRegion(fn, p)) return;
      if (fn.obstacles.some((o, j) => j !== skip && obstacleContains(o, p))) return;
      if (fn.nodeIndices.some(n => samePoint(nodes[n]!.point, p))) return;
      fn.nodeIndices.push(nodes.length);
      nodes.push({ floorIndex, point: p });
    };
    fn.obstacles.forEach((o, i) => { for (const p of obstacleCorners(o)) addNode(p, i); });
    // Reflex vertices of an irregular floor outline: paths bend around these wall corners.
    if (fn.region) fn.region.forEach((p, i) => { if (isReflexVertex(fn.region!, i)) addNode(p, -1); });
    // Connector nodes (snapped to the nearest walkable point).
    for (const c of fn.floor.connectors) {
      if (connectorsById.has(c.id)) { warnings.push(`Duplicate connector id "${c.id}".`); continue; }
      const snap = snapCandidates(fn, c.position)[0];
      let node = -1;
      if (snap) {
        node = nodes.length;
        nodes.push({ floorIndex, point: snap, connectorId: c.id });
        fn.nodeIndices.push(node);
      } else {
        warnings.push(`Connector "${c.id}" is enclosed by stores or outside the floor and cannot be used.`);
      }
      connectorsById.set(c.id, { connector: c, floor: fn.floor, node });
    }
  }

  // Intra-floor visibility edges.
  const adjacency: Edge[][] = nodes.map(() => []);
  for (const fn of floors) {
    const idx = fn.nodeIndices;
    for (let a = 0; a < idx.length; a++) {
      for (let b = a + 1; b < idx.length; b++) {
        const u = idx[a]!;
        const v = idx[b]!;
        const pu = nodes[u]!.point;
        const pv = nodes[v]!.point;
        if (!visible(fn, pu, pv)) continue;
        const metres = dist(pu, pv);
        adjacency[u]!.push({ to: v, metres });
        adjacency[v]!.push({ to: u, metres });
      }
    }
  }

  // Inter-floor connector links (symmetric, de-duplicated).
  const links: ConnectorLink[] = [];
  const linkKeys = new Set<string>();
  const linksByNode = new Map<number, { to: number; link: ConnectorLink }[]>();
  for (const info of connectorsById.values()) {
    const c = info.connector;
    for (const target of c.connectsTo) {
      let other = connectorsById.get(target);
      if (!other && floorIndexById.has(target)) {
        other = [...connectorsById.values()]
          .filter(o => o.floor.id === target && o.connector.kind === c.kind)
          .sort((p, q) => dist(p.connector.position, c.position) - dist(q.connector.position, c.position)
            || p.connector.id.localeCompare(q.connector.id))[0];
      }
      if (!other) { warnings.push(`Connector "${c.id}" links to unknown "${target}".`); continue; }
      if (other.connector.id === c.id) continue;
      if (other.floor.id === info.floor.id) { warnings.push(`Connector "${c.id}" links to "${other.connector.id}" on the same floor.`); continue; }
      if (other.connector.kind !== c.kind) { warnings.push(`Connector "${c.id}" (${c.kind}) links to "${other.connector.id}" (${other.connector.kind}); kinds must match.`); continue; }
      const key = [c.id, other.connector.id].sort().join('|');
      if (linkKeys.has(key)) continue;
      linkKeys.add(key);
      if (info.node < 0 || other.node < 0) continue;
      const link: ConnectorLink = {
        a: c.id, b: other.connector.id, kind: c.kind,
        floorsTravelled: Math.max(1, Math.abs(info.floor.level - other.floor.level)),
      };
      links.push(link);
      for (const [from, to] of [[info.node, other.node], [other.node, info.node]] as const) {
        const list = linksByNode.get(from) ?? [];
        list.push({ to, link });
        linksByNode.set(from, list);
      }
    }
  }

  return { mall, clearance, warnings, floors, floorIndexById, nodes, adjacency, connectorsById, linksByNode, links, checkpointsById, storesById };
}

// ---------------------------------------------------------------------------------------------------------------
// Origin resolution and shortest path
// ---------------------------------------------------------------------------------------------------------------

/**
 * Where a route from a store begins: its declared `entrance` (a point on the walkable side), when usable, else its
 * centre. An entrance that is unusable (not finite, off the floor, or inside any store footprint) is ignored.
 */
function storeStart(fn: FloorNav, store: Store): Point {
  const e = store.entrance;
  if (e && Number.isFinite(e.x) && Number.isFinite(e.z) && rawFree(fn, e)) return e;
  return store.center;
}

type ResolvedOrigin = { floorIndex: number; point: Point; label?: string; isStore: boolean };

function resolveOrigin(graph: NavGraph, from: RouteOrigin): Result<ResolvedOrigin> {
  if ('checkpointId' in from) {
    const cp = graph.checkpointsById.get(from.checkpointId);
    if (!cp) return fail('unknown-origin', `Unknown origin checkpoint "${from.checkpointId}".`);
    return ok({ floorIndex: graph.floorIndexById.get(cp.floor.id)!, point: cp.checkpoint.position, label: cp.checkpoint.name, isStore: false });
  }
  if ('storeId' in from) {
    const st = graph.storesById.get(from.storeId);
    if (!st) return fail('unknown-origin', `Unknown origin store "${from.storeId}".`);
    const floorIndex = graph.floorIndexById.get(st.floor.id)!;
    return ok({ floorIndex, point: storeStart(graph.floors[floorIndex]!, st.store), label: st.store.name, isStore: true });
  }
  const floorIndex = graph.floorIndexById.get(from.floorId);
  if (floorIndex === undefined) return fail('unknown-origin', `Unknown origin floor "${from.floorId}".`);
  if (!from.point || !Number.isFinite(from.point.x) || !Number.isFinite(from.point.z)) {
    return fail('unknown-origin', 'Origin point must have finite x and z.');
  }
  return ok({ floorIndex, point: from.point, isStore: false });
}

type Endpoint = { floorIndex: number; original: Point; snapped: Point };

type PathResult = { nodes: number[]; temps: Endpoint[]; start: Endpoint; end: Endpoint };

function transitFor(kind: ConnectorKind, options: RouteOptions): TransitCost {
  return options.transitSeconds?.[kind] ?? DEFAULT_TRANSIT_SECONDS[kind];
}

function connectorUsable(c: Connector, options: RouteOptions): boolean {
  if (options.avoidConnectorKinds?.includes(c.kind)) return false;
  if (options.accessible && !isConnectorAccessible(c)) return false;
  return true;
}

function shortestPath(graph: NavGraph, starts: Endpoint[], ends: Endpoint[], options: RouteOptions): PathResult | undefined {
  const speed = options.walkingSpeedMps && options.walkingSpeedMps > 0 ? options.walkingSpeedMps : DEFAULT_WALKING_SPEED_MPS;
  const n = graph.nodes.length;
  const temps = [...starts, ...ends];
  const total = n + temps.length;
  const extra: Edge[][] = Array.from({ length: total }, () => []);
  const pointOf = (i: number): Point => (i < n ? graph.nodes[i]!.point : temps[i - n]!.snapped);
  const addEdge = (u: number, v: number, metres: number) => { extra[u]!.push({ to: v, metres }); extra[v]!.push({ to: u, metres }); };

  temps.forEach((t, k) => {
    const ti = n + k;
    const fn = graph.floors[t.floorIndex]!;
    for (const u of fn.nodeIndices) {
      const pu = graph.nodes[u]!.point;
      if (visible(fn, t.snapped, pu)) addEdge(ti, u, dist(t.snapped, pu));
    }
  });
  for (let s = 0; s < starts.length; s++) {
    for (let e = 0; e < ends.length; e++) {
      const a = starts[s]!;
      const b = ends[e]!;
      if (a.floorIndex !== b.floorIndex) continue;
      if (visible(graph.floors[a.floorIndex]!, a.snapped, b.snapped)) addEdge(n + s, n + starts.length + e, dist(a.snapped, b.snapped));
    }
  }

  const cost = new Array<number>(total).fill(Infinity);
  const prev = new Array<number>(total).fill(-1);
  const done = new Array<boolean>(total).fill(false);
  for (let s = 0; s < starts.length; s++) cost[n + s] = 0;
  const isEnd = (i: number) => i >= n + starts.length;

  for (;;) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < total; i++) if (!done[i] && cost[i]! < best) { best = cost[i]!; u = i; }
    if (u < 0) return undefined;
    done[u] = true;
    if (isEnd(u)) {
      const path: number[] = [];
      for (let at = u; at >= 0; at = prev[at]!) path.push(at);
      path.reverse();
      return { nodes: path, temps, start: temps[path[0]! - n]!, end: temps[u - n]! };
    }
    const relax = (v: number, c: number) => {
      if (!done[v] && c < cost[v]! - 1e-12) { cost[v] = c; prev[v] = u; }
    };
    if (u < n) for (const e of graph.adjacency[u]!) relax(e.to, best + e.metres / speed);
    for (const e of extra[u]!) relax(e.to, best + e.metres / speed);
    if (u < n) {
      for (const l of graph.linksByNode.get(u) ?? []) {
        const a = graph.connectorsById.get(l.link.a)!.connector;
        const b = graph.connectorsById.get(l.link.b)!.connector;
        if (!connectorUsable(a, options) || !connectorUsable(b, options)) continue;
        const t = transitFor(l.link.kind, options);
        relax(l.to, best + t.base + t.perFloor * l.link.floorsTravelled);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Route assembly
// ---------------------------------------------------------------------------------------------------------------

const KIND_LABEL: Record<ConnectorKind, string> = { lift: 'the lift', stairs: 'the stairs', escalator: 'the escalator' };

function connectorLabel(c: Connector): string {
  return c.name ?? KIND_LABEL[c.kind];
}

function rawFree(fn: FloorNav, p: Point): boolean {
  const onFloor = fn.rawRegion ? pointInPolygon(p, fn.rawRegion, EPS) : rectContains(floorBounds(fn.floor), p, EPS);
  return onFloor && !fn.rawStores.some(o => obstacleContains(o, p));
}

function rawClear(fn: FloorNav, a: Point, b: Point): boolean {
  if (fn.rawRegion && !segmentWithinPolygon(a, b, fn.rawRegion)) return false;
  return !fn.rawStores.some(o => obstacleCrosses(o, a, b));
}

type Draft = { floorIndex: number; points: Point[]; transition?: NonNullable<RouteSegment['transition']> };

function assemble(
  graph: NavGraph, checkpointId: string, path: PathResult, origin: ResolvedOrigin, options: RouteOptions,
): MallRoute {
  const n = graph.nodes.length;
  const speed = options.walkingSpeedMps && options.walkingSpeedMps > 0 ? options.walkingSpeedMps : DEFAULT_WALKING_SPEED_MPS;
  const pointOf = (i: number): Point => (i < n ? graph.nodes[i]!.point : path.temps[i - n]!.snapped);
  const floorOf = (i: number): number => (i < n ? graph.nodes[i]!.floorIndex : path.temps[i - n]!.floorIndex);

  const drafts: Draft[] = [];
  let cur: Draft = { floorIndex: floorOf(path.nodes[0]!), points: [pointOf(path.nodes[0]!)] };
  for (let k = 1; k < path.nodes.length; k++) {
    const u = path.nodes[k - 1]!;
    const v = path.nodes[k]!;
    if (floorOf(u) !== floorOf(v)) {
      const from = graph.connectorsById.get(graph.nodes[u]!.connectorId!)!;
      const to = graph.connectorsById.get(graph.nodes[v]!.connectorId!)!;
      cur.transition = {
        connectorId: from.connector.id, toConnectorId: to.connector.id, kind: from.connector.kind,
        toFloorId: to.floor.id, direction: to.floor.level > from.floor.level ? 'up' : 'down',
        floorsTravelled: Math.max(1, Math.abs(to.floor.level - from.floor.level)),
      };
      drafts.push(cur);
      cur = { floorIndex: floorOf(v), points: [pointOf(v)] };
    } else {
      cur.points.push(pointOf(v));
    }
  }
  drafts.push(cur);

  const warnings: string[] = [];
  const checkpoint = graph.checkpointsById.get(checkpointId)!;

  // Restore the exact requested endpoints when doing so cannot cut through a store.
  const first = drafts[0]!;
  const firstFn = graph.floors[first.floorIndex]!;
  if (!samePoint(path.start.original, path.start.snapped)) {
    if (rawFree(firstFn, path.start.original) && rawClear(firstFn, path.start.original, first.points[0]!)) {
      first.points.unshift(path.start.original);
    } else if (!rawFree(firstFn, path.start.original)) {
      warnings.push(origin.isStore
        ? `Route starts at the nearest walkable edge of ${origin.label ?? 'the store'}.`
        : 'The start point is inside a store footprint; the route starts at the nearest walkable point.');
    }
  }
  const last = drafts[drafts.length - 1]!;
  const lastFn = graph.floors[last.floorIndex]!;
  if (!samePoint(path.end.original, path.end.snapped)) {
    if (rawFree(lastFn, path.end.original) && rawClear(lastFn, path.end.original, last.points[last.points.length - 1]!)) {
      last.points.push(path.end.original);
    } else if (!rawFree(lastFn, path.end.original)) {
      warnings.push(`Checkpoint "${checkpointId}" lies inside a store footprint in the layout; the route ends at the nearest walkable point.`);
    }
  }

  let walkMetres = 0;
  let transitSeconds = 0;
  let stepFree = true;
  const segments: RouteSegment[] = drafts.map((d, i) => {
    const points = cleanPolyline(d.points);
    const metres = polylineLength(points);
    walkMetres += metres;
    const floor = graph.floors[d.floorIndex]!.floor;
    let text: string;
    if (d.transition) {
      const c = graph.connectorsById.get(d.transition.connectorId)!.connector;
      const toFloor = graph.floors[graph.floorIndexById.get(d.transition.toFloorId)!]!.floor;
      const t = transitFor(c.kind, options);
      transitSeconds += t.base + t.perFloor * d.transition.floorsTravelled;
      if (!isConnectorAccessible(c)) stepFree = false;
      const take = `take ${KIND_LABEL[c.kind]} ${d.transition.direction} to ${toFloor.label}.`;
      text = metres < 2 ? `${take[0]!.toUpperCase()}${take.slice(1)}` : `Walk about ${Math.round(metres)} m to ${connectorLabel(c)} on ${floor.label}, then ${take}`;
    } else {
      text = metres < 2
        ? `You have arrived at ${checkpoint.checkpoint.name} on ${floor.label}.`
        : `Walk about ${Math.round(metres)} m to ${checkpoint.checkpoint.name} on ${floor.label}.`;
    }
    if (i === 0 && origin.isStore && origin.label) text = `Leave ${origin.label}. ${text}`;
    const seg: RouteSegment = { floorId: floor.id, points, instruction: text, distanceMetres: round1(metres) };
    if (d.transition) seg.transition = d.transition;
    return seg;
  });

  const route: MallRoute = {
    checkpointId,
    segments,
    totalDistanceMetres: round1(walkMetres),
    estimatedSeconds: Math.round(walkMetres / speed + transitSeconds),
    accessible: stepFree,
  };
  if (warnings.length) route.warnings = warnings;
  return route;
}

// ---------------------------------------------------------------------------------------------------------------
// Public routing API
// ---------------------------------------------------------------------------------------------------------------

function endpointsFor(graph: NavGraph, floorIndex: number, point: Point): Endpoint[] {
  return snapCandidates(graph.floors[floorIndex]!, point).map(snapped => ({ floorIndex, original: point, snapped }));
}

/**
 * Best route from `from` to a checkpoint, possibly across floors. Never throws. Failure codes:
 * unknown-checkpoint | unknown-origin | origin-blocked | destination-blocked | unreachable.
 * Starting from a store begins the route at the store's nearest walkable edge (stores are never walked through).
 */
export function findRoute(graph: NavGraph, from: RouteOrigin, checkpointId: string, options: RouteOptions = {}): Result<MallRoute> {
  const target = graph.checkpointsById.get(checkpointId);
  if (!target) return fail('unknown-checkpoint', `Unknown checkpoint "${checkpointId}".`);
  const origin = resolveOrigin(graph, from);
  if (!origin.ok) return origin;
  const starts = endpointsFor(graph, origin.value.floorIndex, origin.value.point);
  if (!starts.length) return fail('origin-blocked', 'The starting point is enclosed or outside the floor.');
  const ends = endpointsFor(graph, graph.floorIndexById.get(target.floor.id)!, target.checkpoint.position);
  if (!ends.length) return fail('destination-blocked', `Checkpoint "${checkpointId}" is enclosed or outside the floor.`);
  const path = shortestPath(graph, starts, ends, options);
  if (!path) {
    return fail('unreachable', options.accessible
      ? 'No step-free route exists between these points.'
      : 'No walkable route exists between these points.');
  }
  return ok(assemble(graph, checkpointId, path, origin.value, options));
}

export type RouteProfile = 'fastest' | 'step-free' | 'no-stairs';
export type RouteCandidate = { profile: RouteProfile; label: string; route: MallRoute };

const PROFILES: { profile: RouteProfile; label: string; apply: (o: RouteOptions) => RouteOptions }[] = [
  { profile: 'fastest', label: 'Fastest', apply: o => o },
  { profile: 'step-free', label: 'Step-free (lifts only)', apply: o => ({ ...o, accessible: true }) },
  { profile: 'no-stairs', label: 'No stairs', apply: o => ({ ...o, avoidConnectorKinds: [...(o.avoidConnectorKinds ?? []), 'stairs'] }) },
];

/**
 * Route selection: the fastest route plus meaningful alternatives. Profiles that fail, or that produce the same
 * connector sequence as an earlier profile, are omitted, so a list of length 1 is normal.
 */
export function routeCandidates(graph: NavGraph, from: RouteOrigin, checkpointId: string, options: RouteOptions = {}): RouteCandidate[] {
  const out: RouteCandidate[] = [];
  const seen = new Set<string>();
  for (const p of PROFILES) {
    const r = findRoute(graph, from, checkpointId, p.apply(options));
    if (!r.ok) continue;
    const signature = r.value.segments.map(s => s.transition?.connectorId ?? '-').join('>');
    if (seen.has(signature)) continue;
    seen.add(signature);
    out.push({ profile: p.profile, label: p.label, route: r.value });
  }
  return out;
}

export function estimateTravelSeconds(graph: NavGraph, from: RouteOrigin, checkpointId: string, options: RouteOptions = {}): number | undefined {
  const r = findRoute(graph, from, checkpointId, options);
  return r.ok ? r.value.estimatedSeconds : undefined;
}

export type NearbyCheckpoint = { checkpointId: string; floorId: string; seconds: number; distanceMetres: number };

/** Reachable checkpoints ordered by travel time from `from` (ties by id). */
export function nearestCheckpoints(graph: NavGraph, from: RouteOrigin, limit = 3, options: RouteOptions = {}): NearbyCheckpoint[] {
  const out: NearbyCheckpoint[] = [];
  for (const { checkpoint, floor } of graph.checkpointsById.values()) {
    const r = findRoute(graph, from, checkpoint.id, options);
    if (r.ok) out.push({ checkpointId: checkpoint.id, floorId: floor.id, seconds: r.value.estimatedSeconds ?? 0, distanceMetres: r.value.totalDistanceMetres ?? 0 });
  }
  out.sort((a, b) => a.seconds - b.seconds || a.checkpointId.localeCompare(b.checkpointId));
  return out.slice(0, Math.max(0, limit));
}
