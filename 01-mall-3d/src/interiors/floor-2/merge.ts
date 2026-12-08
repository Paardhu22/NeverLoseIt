// Merges Part lists into a handful of vertex-coloured geometries (one draw call each) so a whole store interior costs
// three meshes: opaque, emissive ("glow") and glass. three.js only.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { P } from './geo';
import type { Part } from './parts';

export type Merged = { opaque?: THREE.BufferGeometry; glow?: THREE.BufferGeometry; glass?: THREE.BufferGeometry };

const colorCache = new Map<string, THREE.Color>();
const color = (hex: string): THREE.Color => { let c = colorCache.get(hex); if (!c) { c = new THREE.Color(hex); colorCache.set(hex, c); } return c; };

function geometryFor(p: Part): THREE.BufferGeometry {
  switch (p.s) {
    case 'box': return new THREE.BoxGeometry(p.a, p.b, p.c);
    case 'cyl': return new THREE.CylinderGeometry(p.a, p.a, p.b, p.segments ?? 12);
    case 'cone': return new THREE.CylinderGeometry(0, p.a, p.b, p.segments ?? 10);
    default: return new THREE.SphereGeometry(p.a, 12, 9);
  }
}

/** A placed group of parts: world transform = translate(x,z) * rotateY(rot). */
export type Placed = { parts: Part[]; x: number; z: number; rot: number };

export function mergeParts(placed: Placed[], baseY = 0): Merged {
  const buckets: Record<'opaque' | 'glow' | 'glass', THREE.BufferGeometry[]> = { opaque: [], glow: [], glass: [] };
  const m = new THREE.Matrix4(), local = new THREE.Matrix4(), world = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
  for (const pl of placed) {
    world.compose(new THREE.Vector3(pl.x, baseY, pl.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), pl.rot), s);
    for (const p of pl.parts) {
      const geo = geometryFor(p).toNonIndexed();
      local.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.ry ?? 0), s);
      geo.applyMatrix4(m.multiplyMatrices(world, local));
      const c = color(p.col);
      const count = geo.getAttribute('position').count;
      const arr = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      geo.deleteAttribute('uv');
      buckets[p.fx ?? 'opaque'].push(geo);
    }
  }
  const out: Merged = {};
  for (const k of ['opaque', 'glow', 'glass'] as const) {
    if (!buckets[k].length) continue;
    out[k] = mergeGeometries(buckets[k], false) ?? undefined;
    for (const g of buckets[k]) g.dispose();
  }
  return out;
}

/** Cutaway shell: low walls around the polygon with a doorway gap, as wall parts (world coordinates, rot 0). */
export function shellParts(poly: P[], opening: [P, P], frontEdge: number, wallCol: string, trimCol: string, height = 0.62): Part[] {
  const parts: Part[] = [];
  const T = 0.14;
  const seg = (a: P, b: P, col: string, h: number, y0: number) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.05) return;
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    // inward offset so the wall sits inside the footprint (polygon is counter-clockwise: inward normal = (-dz, dx))
    const mx = (a.x + b.x) / 2 - dz * (T / 2), mz = (a.z + b.z) / 2 + dx * (T / 2);
    parts.push({ s: 'box', x: mx, y: y0 + h / 2, z: mz, a: len, b: h, c: T, col, ry: Math.atan2(-dz, dx) });
  };
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    if (i !== frontEdge) { seg(a, b, wallCol, height, 0); seg(a, b, trimCol, 0.05, height); return; }
    // split the storefront edge around the doorway
    const [o0, o1] = opening;
    const d0 = Math.hypot(o0.x - a.x, o0.z - a.z), d1 = Math.hypot(o1.x - a.x, o1.z - a.z);
    const [near, far] = d0 <= d1 ? [o0, o1] : [o1, o0];
    seg(a, near, wallCol, height, 0); seg(a, near, trimCol, 0.05, height);
    seg(far, b, wallCol, height, 0); seg(far, b, trimCol, 0.05, height);
  });
  return parts;
}
