// Tiny self-contained 2D geometry for the Floor 2 interior layout (floor-local metres, X/Z plane).
// Deliberately independent of the shared renderer's geometry module so this folder stays self-contained.
export type P = { x: number; z: number };

export const dist = (a: P, b: P): number => Math.hypot(a.x - b.x, a.z - b.z);

export function area(poly: P[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i]!, q = poly[(i + 1) % poly.length]!; a += p.x * q.z - q.x * p.z; }
  return a / 2;
}

/** Counter-clockwise copy (positive area in x/z). Inward normal of edge (dx,dz) is then (-dz, dx). */
export function ccw(poly: P[]): P[] {
  const out = poly.map(p => ({ x: p.x, z: p.z }));
  return area(out) < 0 ? out.reverse() : out;
}

export function closestOnSegment(p: P, a: P, b: P): P {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
  if (l2 < 1e-12) return { x: a.x, z: a.z };
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
  return { x: a.x + t * dx, z: a.z + t * dz };
}

export function distToBoundary(p: P, poly: P[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) best = Math.min(best, dist(p, closestOnSegment(p, poly[i]!, poly[(i + 1) % poly.length]!)));
  return best;
}

export function closestOnBoundary(p: P, poly: P[]): { point: P; edge: number; distance: number } {
  let best = { point: poly[0]!, edge: 0, distance: Infinity };
  for (let i = 0; i < poly.length; i++) {
    const c = closestOnSegment(p, poly[i]!, poly[(i + 1) % poly.length]!);
    const d = dist(p, c);
    if (d < best.distance) best = { point: c, edge: i, distance: d };
  }
  return best;
}

export function inside(p: P, poly: P[]): boolean {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if ((a.z > p.z) !== (b.z > p.z) && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) r = !r;
  }
  return r;
}

export function centroid(poly: P[]): P {
  let x = 0, z = 0;
  for (const p of poly) { x += p.x; z += p.z; }
  return { x: x / poly.length, z: z / poly.length };
}

export function bounds(poly: P[]) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of poly) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  return { minX, maxX, minZ, maxZ };
}

/** Unit inward normal of edge i of a counter-clockwise polygon. */
export function inwardNormal(poly: P[], i: number): P {
  const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  return { x: -dz / l, z: dx / l };
}

// ---- oriented rectangles ----

/** Item footprint: centre, size (w along local X, d along local Z) and rotation about Y (front = local +Z). */
export type Box = { x: number; z: number; w: number; d: number; rot: number };

export const axes = (rot: number) => ({ ax: { x: Math.cos(rot), z: -Math.sin(rot) }, az: { x: Math.sin(rot), z: Math.cos(rot) } });

export function corners(b: Box, grow = 0): P[] {
  const { ax, az } = axes(b.rot);
  const hw = b.w / 2 + grow, hd = b.d / 2 + grow;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => ({ x: b.x + ax.x * u! + az.x * v!, z: b.z + ax.z * u! + az.z * v! }));
}

/** Separating-axis overlap of two oriented rectangles, each grown by its own margin. */
export function boxesOverlap(a: Box, b: Box, growA = 0, growB = 0): boolean {
  const ca = corners(a, growA), cb = corners(b, growB);
  const ax = axes(a.rot), bx = axes(b.rot);
  for (const axis of [ax.ax, ax.az, bx.ax, bx.az]) {
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
    for (const p of ca) { const d = p.x * axis.x + p.z * axis.z; minA = Math.min(minA, d); maxA = Math.max(maxA, d); }
    for (const p of cb) { const d = p.x * axis.x + p.z * axis.z; minB = Math.min(minB, d); maxB = Math.max(maxB, d); }
    if (maxA <= minB || maxB <= minA) return false;
  }
  return true;
}

/** Is the (grown) box entirely inside the polygon, keeping `margin` away from its boundary? */
export function boxInside(b: Box, poly: P[], grow = 0, margin = 0.04): boolean {
  const pts = [...corners(b, grow), { x: b.x, z: b.z }];
  // edge midpoints catch a concave notch poking between two corners
  const c = corners(b, grow);
  for (let i = 0; i < 4; i++) pts.push({ x: (c[i]!.x + c[(i + 1) % 4]!.x) / 2, z: (c[i]!.z + c[(i + 1) % 4]!.z) / 2 });
  return pts.every(p => inside(p, poly) && distToBoundary(p, poly) >= margin);
}

/** Minimum distance from the box outline/centre to a polygon boundary or 0 when overlapping the polygon. */
export function boxDistanceToPolygon(b: Box, poly: P[]): number {
  const pts = [...corners(b), { x: b.x, z: b.z }];
  if (pts.some(p => inside(p, poly))) return 0;
  return Math.min(...pts.map(p => distToBoundary(p, poly)));
}

export const rotToward = (fx: number, fz: number): number => Math.atan2(fx, fz);
