import type { Floor, Mall, Point, Store } from '@never-lose-it/recovery-logic';

/**
 * Polygon-extended contracts compatible with @never-lose-it/recovery-logic v0.1/v0.2.
 * All rectangular fields remain populated for backward compatibility.
 */
export type PolygonStore = Store & {
  /** Optional polygon footprint vertices in absolute floor-local metres (X/Z). */
  polygon?: Point[];
  /** Optional walkable entrance point on the concourse side of the store doorway. */
  entrance?: Point;
};

export type PolygonFloor = Omit<Floor, 'stores'> & {
  /** Optional irregular outer floor boundary vertices in floor-local metres (X/Z). */
  boundary?: Point[];
  stores: PolygonStore[];
};

export type PolygonMall = Omit<Mall, 'floors'> & {
  floors: PolygonFloor[];
};

export type Bounds2D = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function roundMetre(value: number, step = 0.5): number {
  if (step <= 0) return Math.round(value * 100) / 100;
  return Math.round(value / step) * step;
}

export function distance2D(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function getPolygonBounds(points: Point[]): Bounds2D {
  if (points.length === 0) {
    return { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ };
}

export function getStorePolygon(store: PolygonStore): Point[] {
  if (store.polygon && store.polygon.length >= 3) {
    return store.polygon;
  }
  const hw = store.width / 2;
  const hd = store.depth / 2;
  return [
    { x: store.center.x - hw, z: store.center.z - hd },
    { x: store.center.x + hw, z: store.center.z - hd },
    { x: store.center.x + hw, z: store.center.z + hd },
    { x: store.center.x - hw, z: store.center.z + hd },
  ];
}

export function getFloorBoundary(floor: PolygonFloor): Point[] {
  if (floor.boundary && floor.boundary.length >= 3) {
    return floor.boundary;
  }
  return [
    { x: 0, z: 0 },
    { x: floor.width, z: 0 },
    { x: floor.width, z: floor.depth },
    { x: 0, z: floor.depth },
  ];
}

export function getStoreBounds(store: PolygonStore): Bounds2D {
  if (store.polygon && store.polygon.length >= 3) {
    return getPolygonBounds(store.polygon);
  }
  const halfW = store.width / 2;
  const halfD = store.depth / 2;
  return {
    minX: store.center.x - halfW,
    maxX: store.center.x + halfW,
    minZ: store.center.z - halfD,
    maxZ: store.center.z + halfD,
  };
}

export function distanceToSegment2D(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq <= 1e-9) return distance2D(p, a);
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / lenSq, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz));
}

export function distanceToPolygonBoundary(point: Point, polygon: Point[]): number {
  let minD = Infinity;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const d = distanceToSegment2D(point, a, b);
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Ray-casting point-in-polygon check (strictly handles concave L-shapes & trapezoids).
 */
export function isPointInPolygon(point: Point, polygon: Point[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const xi = polygon[i].x;
    const zi = polygon[i].z;
    const xj = polygon[j].x;
    const zj = polygon[j].z;
    const intersect =
      zi > point.z !== zj > point.z &&
      point.x < ((xj - xi) * (point.z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInsideBounds(
  point: Point,
  bounds: Bounds2D,
  margin = 0,
): boolean {
  return (
    point.x >= bounds.minX - margin &&
    point.x <= bounds.maxX + margin &&
    point.z >= bounds.minZ - margin &&
    point.z <= bounds.maxZ + margin
  );
}

/**
 * Accurate store interior test supporting both polygon and rectangular footprints.
 */
export function isPointInsideStore(
  point: Point,
  store: PolygonStore,
  margin = 0,
): boolean {
  const bounds = getStoreBounds(store);
  if (!isPointInsideBounds(point, bounds, Math.max(margin, 0))) {
    return false;
  }
  if (!store.polygon || store.polygon.length < 3) {
    return isPointInsideBounds(point, bounds, margin);
  }
  const inside = isPointInPolygon(point, store.polygon);
  if (margin === 0) return inside;
  const edgeDist = distanceToPolygonBoundary(point, store.polygon);
  if (margin > 0) {
    return inside || edgeDist <= margin;
  }
  // Negative margin tests strictly inside away from boundary
  return inside && edgeDist > Math.abs(margin);
}

export function doBoundsOverlap(
  a: Bounds2D,
  b: Bounds2D,
  minGap = 0,
): boolean {
  return (
    a.minX < b.maxX + minGap &&
    a.maxX + minGap > b.minX &&
    a.minZ < b.maxZ + minGap &&
    a.maxZ + minGap > b.minZ
  );
}

function segmentsProperlyIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const orient = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const eps = 1e-4;
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  );
}

/**
 * Tests whether two store polygons overlap in their interiors.
 * Connected stores sharing an exact wall edge return `false` (valid wall-sharing).
 */
export function doPolygonsOverlapInterior(polyA: Point[], polyB: Point[]): boolean {
  const boundsA = getPolygonBounds(polyA);
  const boundsB = getPolygonBounds(polyB);
  const eps = 0.05;
  if (
    boundsA.maxX <= boundsB.minX + eps ||
    boundsB.maxX <= boundsA.minX + eps ||
    boundsA.maxZ <= boundsB.minZ + eps ||
    boundsB.maxZ <= boundsA.minZ + eps
  ) {
    return false;
  }

  // Check if any edges properly cross each other
  for (let i = 0; i < polyA.length; i += 1) {
    const a1 = polyA[i];
    const a2 = polyA[(i + 1) % polyA.length];
    for (let j = 0; j < polyB.length; j += 1) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      if (segmentsProperlyIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }

  // Check if any vertex or edge midpoint lies strictly inside the other polygon
  const strictlyInside = (pt: Point, poly: Point[]) =>
    isPointInPolygon(pt, poly) && distanceToPolygonBoundary(pt, poly) > 0.12;

  for (let i = 0; i < polyA.length; i += 1) {
    const cur = polyA[i];
    const next = polyA[(i + 1) % polyA.length];
    if (strictlyInside(cur, polyB)) return true;
    if (strictlyInside({ x: (cur.x + next.x) / 2, z: (cur.z + next.z) / 2 }, polyB)) {
      return true;
    }
  }
  for (let i = 0; i < polyB.length; i += 1) {
    const cur = polyB[i];
    const next = polyB[(i + 1) % polyB.length];
    if (strictlyInside(cur, polyA)) return true;
    if (strictlyInside({ x: (cur.x + next.x) / 2, z: (cur.z + next.z) / 2 }, polyA)) {
      return true;
    }
  }

  // Also test visual centers (handles identical or nested polygons)
  const centerA = getPolygonVisualCenter(polyA);
  const centerB = getPolygonVisualCenter(polyB);
  if (strictlyInside(centerA.point, polyB) || strictlyInside(centerB.point, polyA)) {
    return true;
  }

  return false;
}

export function getPolygonArea(polygon: Point[]): number {
  if (polygon.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Computes a guaranteed interior visual label point and usable horizontal radius
 * inside any convex or concave (L-shaped, C-shaped, trapezoidal) polygon.
 */
export function getPolygonVisualCenter(polygon: Point[]): {
  point: Point;
  inscribedRadius: number;
} {
  const bounds = getPolygonBounds(polygon);
  const mid: Point = {
    x: (bounds.minX + bounds.maxX) / 2,
    z: (bounds.minZ + bounds.maxZ) / 2,
  };

  if (polygon.length <= 4 && isPointInPolygon(mid, polygon)) {
    return {
      point: mid,
      inscribedRadius: distanceToPolygonBoundary(mid, polygon),
    };
  }

  // Sample a lightweight grid across the bounding box to find the deepest interior point
  const cols = 11;
  const rows = 11;
  let bestPt = mid;
  let bestDist = isPointInPolygon(mid, polygon)
    ? distanceToPolygonBoundary(mid, polygon)
    : -1;

  for (let gx = 1; gx < cols; gx += 1) {
    const x = bounds.minX + ((bounds.maxX - bounds.minX) * gx) / cols;
    for (let gz = 1; gz < rows; gz += 1) {
      const z = bounds.minZ + ((bounds.maxZ - bounds.minZ) * gz) / rows;
      const candidate = { x, z };
      if (!isPointInPolygon(candidate, polygon)) continue;
      const d = distanceToPolygonBoundary(candidate, polygon);
      if (d > bestDist) {
        bestDist = d;
        bestPt = candidate;
      }
    }
  }

  return {
    point: bestPt,
    inscribedRadius: Math.max(bestDist, 1.5),
  };
}

/**
 * Syncs backward-compatible rectangular bounding properties (`center`, `width`, `depth`)
 * from a store's `polygon` vertices.
 */
export function syncStoreRectFromPolygon(store: PolygonStore): PolygonStore {
  if (!store.polygon || store.polygon.length < 3) return store;
  const bounds = getPolygonBounds(store.polygon);
  return {
    ...store,
    center: {
      x: Math.round(((bounds.minX + bounds.maxX) / 2) * 100) / 100,
      z: Math.round(((bounds.minZ + bounds.maxZ) / 2) * 100) / 100,
    },
    width: Math.round((bounds.maxX - bounds.minX) * 100) / 100,
    depth: Math.round((bounds.maxZ - bounds.minZ) * 100) / 100,
  };
}

export type StoreFacing = 'north' | 'south' | 'east' | 'west';

export function getStoreFacing(store: PolygonStore, floor: PolygonFloor): StoreFacing {
  // If explicit entrance is provided, derive facing directly from entrance vs store center
  if (store.entrance) {
    const dx = store.entrance.x - store.center.x;
    const dz = store.entrance.z - store.center.z;
    if (Math.abs(dz) >= Math.abs(dx)) {
      return dz >= 0 ? 'south' : 'north';
    }
    return dx >= 0 ? 'east' : 'west';
  }

  const cx = floor.width / 2;
  const cz = floor.depth / 2;
  const bounds = getStoreBounds(store);
  const probeOffset = 2;

  const candidates: Array<{ facing: StoreFacing; point: Point }> = [
    { facing: 'south', point: { x: store.center.x, z: bounds.maxZ + probeOffset } },
    { facing: 'north', point: { x: store.center.x, z: bounds.minZ - probeOffset } },
    { facing: 'east', point: { x: bounds.maxX + probeOffset, z: store.center.z } },
    { facing: 'west', point: { x: bounds.minX - probeOffset, z: store.center.z } },
  ];

  const isClear = (pt: Point): boolean => {
    if (pt.x < 1 || pt.x > floor.width - 1 || pt.z < 1 || pt.z > floor.depth - 1) {
      return false;
    }
    return !floor.stores.some(
      (other) => other.id !== store.id && isPointInsideStore(pt, other, 0.25),
    );
  };

  const clearCandidates = candidates.filter((c) => isClear(c.point));
  const pool = clearCandidates.length > 0 ? clearCandidates : candidates;

  let best = pool[0];
  let bestDist = distance2D(best.point, { x: cx, z: cz });
  for (let i = 1; i < pool.length; i += 1) {
    const dist = distance2D(pool[i].point, { x: cx, z: cz });
    if (dist < bestDist) {
      best = pool[i];
      bestDist = dist;
    }
  }
  return best.facing;
}

export function getStoreEntrancePoint(
  store: PolygonStore,
  floor: PolygonFloor,
  offsetMetres = 2,
): Point {
  if (store.entrance) {
    return { ...store.entrance };
  }
  const facing = getStoreFacing(store, floor);
  const bounds = getStoreBounds(store);

  const raw: Point =
    facing === 'south'
      ? { x: store.center.x, z: bounds.maxZ + offsetMetres }
      : facing === 'north'
        ? { x: store.center.x, z: bounds.minZ - offsetMetres }
        : facing === 'east'
          ? { x: bounds.maxX + offsetMetres, z: store.center.z }
          : { x: bounds.minX - offsetMetres, z: store.center.z };

  return {
    x: clamp(raw.x, 1, Math.max(floor.width - 1, 1)),
    z: clamp(raw.z, 1, Math.max(floor.depth - 1, 1)),
  };
}

export function computePolylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += distance2D(points[i - 1], points[i]);
  }
  return total;
}

export type PolylineSample = {
  point: Point;
  angle: number;
};

export function samplePolyline(points: Point[], t: number): PolylineSample {
  if (points.length === 0) {
    return { point: { x: 0, z: 0 }, angle: 0 };
  }
  if (points.length === 1) {
    return { point: { ...points[0] }, angle: 0 };
  }

  const clampedT = clamp(t, 0, 1);
  const totalLength = computePolylineLength(points);
  if (totalLength <= 1e-6) {
    return { point: { ...points[0] }, angle: 0 };
  }

  const targetDist = clampedT * totalLength;
  let traversed = 0;

  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const segLen = distance2D(a, b);
    if (traversed + segLen >= targetDist || i === points.length - 1) {
      const localT = segLen > 1e-6 ? clamp((targetDist - traversed) / segLen, 0, 1) : 0;
      return {
        point: {
          x: a.x + (b.x - a.x) * localT,
          z: a.z + (b.z - a.z) * localT,
        },
        angle: Math.atan2(b.z - a.z, b.x - a.x),
      };
    }
    traversed += segLen;
  }

  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  return {
    point: { ...last },
    angle: Math.atan2(last.z - prev.z, last.x - prev.x),
  };
}

export function cloneMall<T extends Mall>(mall: T): PolygonMall {
  const polyMall = mall as unknown as PolygonMall;
  return {
    id: polyMall.id,
    name: polyMall.name,
    floors: polyMall.floors.map((floor) => ({
      ...floor,
      boundary: floor.boundary ? floor.boundary.map((p) => ({ ...p })) : undefined,
      stores: floor.stores.map((store) => ({
        ...store,
        center: { ...store.center },
        polygon: store.polygon ? store.polygon.map((p) => ({ ...p })) : undefined,
        entrance: store.entrance ? { ...store.entrance } : undefined,
      })),
      checkpoints: floor.checkpoints.map((cp) => ({
        ...cp,
        position: { ...cp.position },
      })),
      connectors: floor.connectors.map((conn) => ({
        ...conn,
        position: { ...conn.position },
        connectsTo: [...conn.connectsTo],
      })),
    })),
  };
}
