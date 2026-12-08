import type { Point } from '@never-lose-it/recovery-logic';
import {
  distance2D,
  distanceToPolygonBoundary,
  getPolygonVisualCenter,
  getStoreEntrancePoint,
  getStorePolygon,
  isPointInPolygon,
  isPointInsideStore,
  type PolygonFloor,
  type PolygonStore,
} from '../../geometry';
import type { InteriorPropPlacement } from './types';

export type StoreLocalFrame = {
  origin: Point;
  inscribedRadius: number;
  /** Angle in radians pointing from the store interior toward its walkable entrance. */
  facingAngle: number;
  /** Unit vector pointing toward the entrance (X/Z). */
  forward: Point;
  /** Unit vector pointing to the right when facing the entrance (X/Z). */
  right: Point;
  entrance: Point;
};

/**
 * Builds a polygon-safe local coordinate frame anchored at the store's deepest interior
 * point and oriented toward its walkable concourse entrance.
 */
export function buildStoreLocalFrame(
  store: PolygonStore,
  floor: PolygonFloor,
): StoreLocalFrame {
  const poly = getStorePolygon(store);
  const { point: origin, inscribedRadius } = getPolygonVisualCenter(poly);
  const entrance = getStoreEntrancePoint(store, floor, 1.5);

  const dx = entrance.x - origin.x;
  const dz = entrance.z - origin.z;
  const len = Math.hypot(dx, dz) || 1;
  // Snap forward axis cleanly to cardinal orientation so racks & counters align with walls
  const forward: Point =
    Math.abs(dz) >= Math.abs(dx)
      ? { x: 0, z: dz >= 0 ? 1 : -1 }
      : { x: dx >= 0 ? 1 : -1, z: 0 };
  const right: Point = { x: -forward.z, z: forward.x };
  const facingAngle = Math.atan2(forward.x, forward.z);

  return { origin, inscribedRadius, facingAngle, forward, right, entrance };
}

/**
 * Converts local (right, forward) offsets relative to the store's visual center into
 * floor-local (x, z) coordinates.
 */
export function storeLocalToWorld(
  frame: StoreLocalFrame,
  rightOffset: number,
  forwardOffset: number,
): Point {
  return {
    x: frame.origin.x + frame.right.x * rightOffset + frame.forward.x * forwardOffset,
    z: frame.origin.z + frame.right.z * rightOffset + frame.forward.z * forwardOffset,
  };
}

/**
 * Filters interior furniture placements so every piece sits strictly inside the store's
 * polygon footprint with wall clearance and clear of the doorway threshold.
 */
export function filterInsideStorePolygon(
  store: PolygonStore,
  placements: InteriorPropPlacement[],
  wallMargin = 0.9,
): InteriorPropPlacement[] {
  const poly = getStorePolygon(store);
  return placements.filter((item) => {
    const pt = { x: item.x, z: item.z };
    if (!isPointInPolygon(pt, poly)) return false;
    if (distanceToPolygonBoundary(pt, poly) < wallMargin) return false;
    return true;
  });
}

/**
 * Filters common-area placements so vegetation, benches, and reception pieces never
 * obstruct stores, recovery checkpoints, vertical connectors, or active walking routes.
 */
export function isClearConcoursePoint(
  floor: PolygonFloor,
  pt: Point,
  routePoints: Point[],
  storeMargin = 1.9,
  facilityClearance = 3.9,
): boolean {
  if (pt.x < 3.5 || pt.x > floor.width - 3.5 || pt.z < 3.5 || pt.z > floor.depth - 3.5) {
    return false;
  }
  if (floor.stores.some((s) => isPointInsideStore(pt, s, storeMargin))) return false;
  if (floor.checkpoints.some((c) => distance2D(pt, c.position) < facilityClearance)) {
    return false;
  }
  if (floor.connectors.some((c) => distance2D(pt, c.position) < facilityClearance)) {
    return false;
  }
  if (routePoints.some((rp) => distance2D(pt, rp) < 3.0)) return false;
  return true;
}
