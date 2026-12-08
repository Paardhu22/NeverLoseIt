import type { Floor, Point, Store } from './schema';

export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };

/** Tolerance (metres) used so that sliding along a boundary is not treated as crossing it. */
export const EPS = 1e-7;

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function samePoint(a: Point, b: Point, tol = 1e-6): boolean {
  return Math.abs(a.x - b.x) <= tol && Math.abs(a.z - b.z) <= tol;
}

export function storeRect(s: Store): Rect {
  return {
    minX: s.center.x - s.width / 2,
    maxX: s.center.x + s.width / 2,
    minZ: s.center.z - s.depth / 2,
    maxZ: s.center.z + s.depth / 2,
  };
}

export function inflateRect(r: Rect, by: number): Rect {
  return { minX: r.minX - by, maxX: r.maxX + by, minZ: r.minZ - by, maxZ: r.maxZ + by };
}

export function floorBounds(floor: Pick<Floor, 'width' | 'depth' | 'origin'>): Rect {
  if (floor.origin === 'center') {
    return { minX: -floor.width / 2, maxX: floor.width / 2, minZ: -floor.depth / 2, maxZ: floor.depth / 2 };
  }
  return { minX: 0, maxX: floor.width, minZ: 0, maxZ: floor.depth };
}

export function rectContains(r: Rect, p: Point, tol = 0): boolean {
  return p.x >= r.minX - tol && p.x <= r.maxX + tol && p.z >= r.minZ - tol && p.z <= r.maxZ + tol;
}

/** True when p is strictly inside r (boundary points are NOT inside). */
export function rectContainsStrict(r: Rect, p: Point, eps = EPS): boolean {
  return p.x > r.minX + eps && p.x < r.maxX - eps && p.z > r.minZ + eps && p.z < r.maxZ - eps;
}

export function rectsOverlap(a: Rect, b: Rect, eps = EPS): boolean {
  return a.minX < b.maxX - eps && a.maxX > b.minX + eps && a.minZ < b.maxZ - eps && a.maxZ > b.minZ + eps;
}

export function clampToRect(p: Point, r: Rect): Point {
  return { x: Math.min(r.maxX, Math.max(r.minX, p.x)), z: Math.min(r.maxZ, Math.max(r.minZ, p.z)) };
}

/**
 * Does the segment a-b pass through the OPEN interior of r? Touching a corner or running along an edge is allowed
 * (that is how a path hugs an obstacle). Liang–Barsky clipping against the rectangle shrunk by `eps`.
 */
export function segmentCrossesRect(a: Point, b: Point, r: Rect, eps = EPS): boolean {
  const minX = r.minX + eps;
  const maxX = r.maxX - eps;
  const minZ = r.minZ + eps;
  const maxZ = r.maxZ - eps;
  if (minX >= maxX || minZ >= maxZ) return false;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, d: number, lo: number, hi: number): boolean => {
    if (Math.abs(d) < 1e-12) return p > lo && p < hi;
    let ta = (lo - p) / d;
    let tb = (hi - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    return t0 < t1;
  };
  if (!clip(a.x, b.x - a.x, minX, maxX)) return false;
  if (!clip(a.z, b.z - a.z, minZ, maxZ)) return false;
  return t1 - t0 > 1e-9;
}

export function polylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1]!, points[i]!);
  return total;
}

/** Remove consecutive duplicate points, then guarantee at least two points (repeat a lone point). */
export function cleanPolyline(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || !samePoint(last, p)) out.push({ x: p.x, z: p.z });
  }
  if (out.length === 1) out.push({ ...out[0]! });
  return out;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

// ---------------------------------------------------------------------------------------------------------------
// Polygons (v0.3): store footprints (`Store.polygon`) and floor outlines (`Floor.boundary`).
// Polygons are arrays of {x,z} vertices (no repeated closing vertex). Functions that need a winding expect the
// output of `normalizePolygon` (counter-clockwise in the x/z plane).
// ---------------------------------------------------------------------------------------------------------------

const cross3 = (o: Point, a: Point, b: Point): number => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);

export function rectPolygon(r: Rect): Point[] {
  return [{ x: r.minX, z: r.minZ }, { x: r.maxX, z: r.minZ }, { x: r.maxX, z: r.maxZ }, { x: r.minX, z: r.maxZ }];
}

export function polygonBounds(poly: Point[]): Rect {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of poly) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  return { minX, maxX, minZ, maxZ };
}

/** Signed area; positive for counter-clockwise (in x/z). */
export function polygonArea(poly: Point[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i]!; const q = poly[(i + 1) % poly.length]!; a += p.x * q.z - q.x * p.z; }
  return a / 2;
}

/** Copy with duplicate consecutive/closing vertices removed and counter-clockwise winding. */
export function normalizePolygon(poly: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of poly) { const last = out[out.length - 1]; if (!last || !samePoint(last, p, 1e-9)) out.push({ x: p.x, z: p.z }); }
  if (out.length > 1 && samePoint(out[0]!, out[out.length - 1]!, 1e-9)) out.pop();
  return polygonArea(out) < 0 ? out.reverse() : out;
}

function onSegment(p: Point, a: Point, b: Point, tol: number): boolean {
  return distToSegment(p, a, b) <= tol;
}

export function closestPointOnSegment(p: Point, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-18) return { x: a.x, z: a.z };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return { x: a.x + t * dx, z: a.z + t * dz };
}

function distToSegment(p: Point, a: Point, b: Point): number {
  return dist(p, closestPointOnSegment(p, a, b));
}

/** Do two closed segments touch or cross? */
function segmentsTouch(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross3(a, b, c), d2 = cross3(a, b, d), d3 = cross3(c, d, a), d4 = cross3(c, d, b);
  if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return true;
  return onSegment(c, a, b, 1e-7) || onSegment(d, a, b, 1e-7) || onSegment(a, c, d, 1e-7) || onSegment(b, c, d, 1e-7);
}

/** Why a polygon cannot be used, or undefined when it is fine (>= 3 finite vertices, real area, simple outline). */
export function polygonProblem(poly: unknown): string | undefined {
  if (!Array.isArray(poly)) return 'is not a list of vertices';
  if (!poly.every(p => p && Number.isFinite((p as Point).x) && Number.isFinite((p as Point).z))) return 'has a vertex without finite x and z';
  const pts = normalizePolygon(poly as Point[]);
  if (pts.length < 3) return 'needs at least 3 distinct vertices';
  if (Math.abs(polygonArea(pts)) < 1e-6) return 'has no area (collinear vertices)';
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue; // adjacent edges share a vertex
      if (segmentsTouch(pts[i]!, pts[(i + 1) % n]!, pts[j]!, pts[(j + 1) % n]!)) return 'crosses or touches itself';
    }
  }
  return undefined;
}

export const isValidPolygon = (poly: unknown): boolean => polygonProblem(poly) === undefined;

function rayInside(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if ((a.z > p.z) !== (b.z > p.z) && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

export function distanceToPolygonBoundary(p: Point, poly: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) best = Math.min(best, distToSegment(p, poly[i]!, poly[(i + 1) % poly.length]!));
  return best;
}

/** Inside OR within `tol` of the boundary. */
export function pointInPolygon(p: Point, poly: Point[], tol = EPS): boolean {
  return distanceToPolygonBoundary(p, poly) <= tol || rayInside(p, poly);
}

/** Strictly inside: boundary points (within `eps`) are NOT inside. */
export function pointStrictlyInPolygon(p: Point, poly: Point[], eps = EPS): boolean {
  return distanceToPolygonBoundary(p, poly) > eps && rayInside(p, poly);
}

/** Parameters t in (0,1) along a-b where it meets segment c-d (collinear overlaps contribute their end points). */
function edgeHits(a: Point, b: Point, c: Point, d: Point): number[] {
  const rx = b.x - a.x, rz = b.z - a.z, sx = d.x - c.x, sz = d.z - c.z;
  const den = rx * sz - rz * sx;
  const qx = c.x - a.x, qz = c.z - a.z;
  const rlen = Math.hypot(rx, rz);
  if (rlen < 1e-12) return [];
  if (Math.abs(den) < 1e-12) {
    if (Math.abs(qx * rz - qz * rx) / rlen > 1e-7) return [];
    const rr = rlen * rlen;
    return [(qx * rx + qz * rz) / rr, ((d.x - a.x) * rx + (d.z - a.z) * rz) / rr].filter(t => t > 0 && t < 1);
  }
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * rz - qz * rx) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return [];
  return [Math.min(1, Math.max(0, t))];
}

/** Split a-b at every polygon edge hit and test the midpoint of each piece. */
function pieces(a: Point, b: Point, poly: Point[]): Point[] {
  const ts = [0, 1];
  for (let i = 0; i < poly.length; i++) ts.push(...edgeHits(a, b, poly[i]!, poly[(i + 1) % poly.length]!));
  ts.sort((x, y) => x - y);
  const mids: Point[] = [];
  for (let k = 0; k + 1 < ts.length; k++) {
    if (ts[k + 1]! - ts[k]! < 1e-9) continue;
    const t = (ts[k]! + ts[k + 1]!) / 2;
    mids.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  return mids;
}

/**
 * Does segment a-b pass through the OPEN interior of the polygon? Touching a vertex or running along an edge is
 * allowed (that is how a path hugs an obstacle, or runs along a wall shared by two stores).
 */
export function segmentCrossesPolygon(a: Point, b: Point, poly: Point[], eps = EPS, box: Rect = polygonBounds(poly)): boolean {
  if (Math.max(a.x, b.x) <= box.minX + eps || Math.min(a.x, b.x) >= box.maxX - eps) return false;
  if (Math.max(a.z, b.z) <= box.minZ + eps || Math.min(a.z, b.z) >= box.maxZ - eps) return false;
  return pieces(a, b, poly).some(m => pointStrictlyInPolygon(m, poly, eps));
}

/** Does segment a-b stay inside the polygon (boundary contact allowed)? Used for floor outlines. */
export function segmentWithinPolygon(a: Point, b: Point, poly: Point[], tol = 1e-6): boolean {
  return pointInPolygon(a, poly, tol) && pointInPolygon(b, poly, tol) && pieces(a, b, poly).every(m => pointInPolygon(m, poly, tol));
}

/**
 * Miter offset of a normalised (CCW) polygon: d > 0 grows it outward, d < 0 shrinks it. Spikes are capped at 4|d|.
 * For a rectangle this equals `inflateRect`.
 */
export function offsetPolygon(poly: Point[], d: number): Point[] {
  const n = poly.length;
  const normal = (p: Point, q: Point): Point => {
    const dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz) || 1;
    return { x: dz / len, z: -dx / len }; // outward for counter-clockwise
  };
  return poly.map((v, i) => {
    const n1 = normal(poly[(i + n - 1) % n]!, v);
    const n2 = normal(v, poly[(i + 1) % n]!);
    const k = 1 + n1.x * n2.x + n1.z * n2.z;
    let ox: number, oz: number;
    if (k < 1e-6) { ox = n1.x * d; oz = n1.z * d; }
    else { ox = ((n1.x + n2.x) * d) / k; oz = ((n1.z + n2.z) * d) / k; }
    const len = Math.hypot(ox, oz);
    const cap = 4 * Math.abs(d);
    if (len > cap && len > 0) { ox *= cap / len; oz *= cap / len; }
    return { x: v.x + ox, z: v.z + oz };
  });
}

/** Is vertex i a reflex (concave) vertex of a normalised polygon? */
export function isReflexVertex(poly: Point[], i: number): boolean {
  const n = poly.length;
  const a = poly[(i + n - 1) % n]!, b = poly[i]!, c = poly[(i + 1) % n]!;
  return cross3(a, b, c) < -1e-12;
}

export function closestPointOnPolygonBoundary(p: Point, poly: Point[]): { point: Point; edge: number; distance: number } {
  let best = { point: poly[0]!, edge: 0, distance: Infinity };
  for (let i = 0; i < poly.length; i++) {
    const c = closestPointOnSegment(p, poly[i]!, poly[(i + 1) % poly.length]!);
    const d = dist(p, c);
    if (d < best.distance) best = { point: c, edge: i, distance: d };
  }
  return best;
}

/** Unit normal pointing OUT of a normalised polygon along edge i. */
export function edgeOutwardNormal(poly: Point[], i: number): Point {
  const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
  return { x: dz / len, z: -dx / len };
}

/** A point strictly inside the polygon (centroid when possible, else a scan-line midpoint). */
export function interiorPoint(poly: Point[]): Point {
  let cx = 0, cz = 0;
  for (const p of poly) { cx += p.x; cz += p.z; }
  const c = { x: cx / poly.length, z: cz / poly.length };
  if (pointStrictlyInPolygon(c, poly)) return c;
  const zs = [...new Set(poly.map(p => p.z))].sort((a, b) => a - b);
  for (let k = 0; k + 1 < zs.length; k++) {
    if (zs[k + 1]! - zs[k]! < 1e-9) continue;
    const z = (zs[k]! + zs[k + 1]!) / 2;
    const xs: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
      if ((a.z > z) !== (b.z > z)) xs.push(a.x + ((z - a.z) * (b.x - a.x)) / (b.z - a.z));
    }
    xs.sort((p, q) => p - q);
    if (xs.length >= 2) { const m = { x: (xs[0]! + xs[1]!) / 2, z }; if (pointStrictlyInPolygon(m, poly)) return m; }
  }
  return poly[0]!;
}

/** Do the interiors of two normalised polygons overlap? Sharing walls or touching corners is NOT overlap. */
export function polygonsOverlap(a: Point[], b: Point[]): boolean {
  const ba = polygonBounds(a), bb = polygonBounds(b);
  if (!rectsOverlap(ba, bb)) return false;
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!, q = a[(i + 1) % a.length]!;
    for (let j = 0; j < b.length; j++) {
      const r = b[j]!, s = b[(j + 1) % b.length]!;
      const d1 = cross3(p, q, r), d2 = cross3(p, q, s), d3 = cross3(r, s, p), d4 = cross3(r, s, q);
      if (((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS))) return true;
    }
  }
  const mid = (poly: Point[]) => poly.map((p, i) => ({ x: (p.x + poly[(i + 1) % poly.length]!.x) / 2, z: (p.z + poly[(i + 1) % poly.length]!.z) / 2 }));
  const probes = (poly: Point[]) => [...poly, ...mid(poly), interiorPoint(poly)];
  return probes(a).some(p => pointStrictlyInPolygon(p, b)) || probes(b).some(p => pointStrictlyInPolygon(p, a));
}

// ---- Store / floor shape helpers (polygon when valid, otherwise the v0.1 rectangle) ----

/** The store's valid, normalised polygon, or undefined (no polygon, or an unusable one). */
export function storeOutline(s: Store): Point[] | undefined {
  return s.polygon && !polygonProblem(s.polygon) ? normalizePolygon(s.polygon) : undefined;
}
/** Footprint vertices: the polygon when valid, else the rectangle's four corners. */
export function storePolygon(s: Store): Point[] {
  return storeOutline(s) ?? rectPolygon(storeRect(s));
}
export function storeBounds(s: Store): Rect {
  const o = storeOutline(s);
  return o ? polygonBounds(o) : storeRect(s);
}
/** True when p is strictly inside the store's footprint (boundary does not count). */
export function storeContainsStrict(s: Store, p: Point, eps = EPS): boolean {
  const o = storeOutline(s);
  return o ? pointStrictlyInPolygon(p, o, eps) : rectContainsStrict(storeRect(s), p, eps);
}
/** The floor's valid, normalised outline, or undefined (no boundary, or an unusable one). */
export function floorOutline(f: Pick<Floor, 'boundary'>): Point[] | undefined {
  return f.boundary && !polygonProblem(f.boundary) ? normalizePolygon(f.boundary) : undefined;
}
/** Bounding box of the walkable outline (the boundary when valid, else the width/depth rectangle). */
export function floorBoundingBox(f: Pick<Floor, 'width' | 'depth' | 'origin' | 'boundary'>): Rect {
  const o = floorOutline(f);
  return o ? polygonBounds(o) : floorBounds(f);
}
/** Is p on the floor (inside the outline when present, else inside the rectangle)? */
export function floorContains(f: Pick<Floor, 'width' | 'depth' | 'origin' | 'boundary'>, p: Point, tol = 1e-9): boolean {
  const o = floorOutline(f);
  return o ? pointInPolygon(p, o, tol) : rectContains(floorBounds(f), p, tol);
}
