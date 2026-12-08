// Shared schema. v0.1 types are preserved verbatim; everything marked "v0.2" is an OPTIONAL addition so
// existing producers/consumers (01-mall-3d, 03-web-app) keep compiling unchanged.
// Coordinates are floor-local metres in the X/Z plane. IDs are stable across layouts, inventory and routing.

export type Point = { x: number; z: number };

export type Store = {
  id: string;
  name: string;
  floorId: string;
  /** With `polygon`, use the centroid or bounding-box centre (labels / fallback only). */
  center: Point;
  /** With `polygon`, use the bounding-box width (x extent). */
  width: number;
  /** With `polygon`, use the bounding-box depth (z extent). */
  depth: number;
  /**
   * v0.3 optional. Footprint as vertices {x,z} in ABSOLUTE floor coordinates (the same frame as `center`), in order
   * around the outline (either winding; do not repeat the first vertex). At least 3 vertices, non-self-intersecting.
   * When present it is authoritative for collision and routing; `center/width/depth` are then only a fallback.
   * Adjacent stores may share walls (touching edges are fine; overlapping interiors are reported).
   */
  polygon?: Point[];
  /**
   * v0.3 optional. A point on the WALKABLE side of the store's entrance, in absolute floor coordinates, just outside
   * the polygon. Routes from this store start here instead of at the nearest edge of the footprint.
   */
  entrance?: Point;
};

export type Checkpoint = { id: string; name: string; floorId: string; position: Point };

export type ConnectorKind = 'stairs' | 'lift' | 'escalator';
export type Connector = {
  id: string;
  kind: ConnectorKind;
  floorId: string;
  position: Point;
  /**
   * IDs of the connectors this one links to on other floors (preferred), or floor IDs (resolved to the nearest
   * connector of the same kind on that floor). Links are treated as bidirectional.
   */
  connectsTo: string[];
  /** v0.2 optional display name, e.g. "Lift A". */
  name?: string;
  /** v0.2 optional step-free flag. Default: true for lifts, false for stairs/escalators. */
  accessible?: boolean;
};

export type Floor = {
  id: string;
  label: string;
  level: number;
  width: number;
  depth: number;
  stores: Store[];
  checkpoints: Checkpoint[];
  connectors: Connector[];
  /**
   * v0.2 optional. Where floor-local (0,0) sits. 'corner' (default, matches the v0.1 demo data) means the floor
   * spans x 0..width, z 0..depth. 'center' means x -width/2..width/2, z -depth/2..depth/2.
   */
  origin?: 'corner' | 'center';
  /**
   * v0.3 optional. Outer walkable outline as vertices {x,z} in absolute floor coordinates (either winding, may be
   * concave, at least 3 vertices, non-self-intersecting). When present, routing stays inside it and `width/depth` are
   * only the nominal bounding size. Without it the floor is the rectangle described by width/depth/origin.
   */
  boundary?: Point[];
};

export type Mall = { id: string; name: string; floors: Floor[] };

export type Category = 'bags' | 'phones' | 'electronics' | 'accessories' | 'other';
export const CATEGORIES: readonly Category[] = ['bags', 'phones', 'electronics', 'accessories', 'other'];

/**
 * v0.2 image evidence. Produced by a server-side ImageAnalyzer (never by the renderer). `source` makes simulated
 * evidence identifiable so the UI can label it; `mock` evidence is NOT computer vision.
 */
export type ImageEvidence = {
  labels?: string[];
  embedding?: number[];
  dominantColors?: string[];
  source?: 'mock' | 'manual' | 'google-vision' | 'gemini';
};

// Only non-sensitive summaries go to the public UI. Never put serials, IMEIs, ID numbers or hidden marks here.
export type FoundItem = {
  id: string;
  checkpointId: string;
  category: Category;
  title: string;
  foundAt: string;
  imageUrl?: string;
  status: 'available' | 'pending' | 'returned';
  /** v0.2 optional public description (colour, brand, size). Same privacy rules as `title`. */
  description?: string;
  /** v0.2 optional: store near which the item was found, if the finder said. */
  foundStoreId?: string;
  /** v0.2 optional: public-safe image analysis. */
  imageEvidence?: ImageEvidence;
};
export type ItemStatus = FoundItem['status'];

export type LostReport = {
  id: string;
  description: string;
  category: Category;
  lastSeenFloorId: string;
  lastSeenStoreId?: string;
  lastSeenAt?: string;
  /** v0.2 optional short title, e.g. "Black phone". */
  title?: string;
  /** v0.2 optional image of the lost item (or a similar one) and its analysis. */
  imageUrl?: string;
  imageEvidence?: ImageEvidence;
  /** v0.2 optional ISO time the report was filed. */
  createdAt?: string;
};

export type RouteTransition = {
  connectorId: string;
  toConnectorId: string;
  kind: ConnectorKind;
  toFloorId: string;
  direction: 'up' | 'down';
  floorsTravelled: number;
};
export type RouteSegment = {
  floorId: string;
  /** Always >= 2 points. A zero-length segment repeats its single point. */
  points: Point[];
  instruction?: string;
  /** v0.2 optional: walking length of this segment. */
  distanceMetres?: number;
  /** v0.2 optional: set when this segment ends by taking a connector to another floor. */
  transition?: RouteTransition;
};
export type MallRoute = {
  checkpointId: string;
  segments: RouteSegment[];
  /** v0.2 optional summary fields. */
  totalDistanceMetres?: number;
  estimatedSeconds?: number;
  accessible?: boolean;
  warnings?: string[];
};

/** Result type used by every fallible function: never throws on bad input. */
export type Failure = { code: string; message: string; field?: string };
export type Result<T, E = Failure> = { ok: true; value: T } | { ok: false; error: E };
export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}
export function fail(code: string, message: string, field?: string): { ok: false; error: Failure } {
  return { ok: false, error: field === undefined ? { code, message } : { code, message, field } };
}
