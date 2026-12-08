import type {
  Checkpoint,
  Connector,
  Mall,
  Point,
} from '@never-lose-it/recovery-logic';
import {
  doPolygonsOverlapInterior,
  getStoreBounds,
  getStorePolygon,
  isPointInsideStore,
  syncStoreRectFromPolygon,
  type PolygonFloor,
  type PolygonMall,
  type PolygonStore,
} from './geometry';

export type ValidationSeverity = 'error' | 'warning';

export type MallValidationIssue = {
  severity: ValidationSeverity;
  code:
    | 'INVALID_FLOOR_DIMENSIONS'
    | 'INVALID_POLYGON'
    | 'DUPLICATE_ID'
    | 'FLOOR_ID_MISMATCH'
    | 'OUT_OF_BOUNDS'
    | 'STORE_OVERLAP'
    | 'CHECKPOINT_INSIDE_STORE'
    | 'CONNECTOR_INSIDE_STORE'
    | 'BROKEN_CONNECTOR_LINK'
    | 'SELF_CONNECTOR_LINK'
    | 'ASYMMETRIC_CONNECTOR_LINK'
    | 'MISSING_CHECKPOINTS';
  floorId?: string;
  entityId?: string;
  message: string;
};

export type MallValidationResult = {
  valid: boolean;
  issues: MallValidationIssue[];
  errors: MallValidationIssue[];
  warnings: MallValidationIssue[];
};

const VALID_CONNECTOR_KINDS = new Set<Connector['kind']>([
  'stairs',
  'lift',
  'escalator',
]);

export function validateMallLayout(mallInput: Mall | PolygonMall): MallValidationResult {
  const mall = mallInput as PolygonMall;
  const issues: MallValidationIssue[] = [];
  const floorIds = new Set<string>();
  const storeIds = new Set<string>();
  const checkpointIds = new Set<string>();
  const connectorById = new Map<string, Connector>();

  for (const floor of mall.floors) {
    if (floorIds.has(floor.id)) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_ID',
        floorId: floor.id,
        entityId: floor.id,
        message: `Duplicate floor ID "${floor.id}".`,
      });
    }
    floorIds.add(floor.id);

    if (
      !Number.isFinite(floor.width) ||
      floor.width < 10 ||
      !Number.isFinite(floor.depth) ||
      floor.depth < 10
    ) {
      issues.push({
        severity: 'error',
        code: 'INVALID_FLOOR_DIMENSIONS',
        floorId: floor.id,
        message: `Floor "${floor.label}" dimensions must be at least 10m x 10m.`,
      });
    }

    if (floor.boundary && floor.boundary.length < 3) {
      issues.push({
        severity: 'error',
        code: 'INVALID_POLYGON',
        floorId: floor.id,
        message: `Floor "${floor.label}" boundary must have at least 3 vertices.`,
      });
    }

    if (floor.checkpoints.length === 0) {
      issues.push({
        severity: 'warning',
        code: 'MISSING_CHECKPOINTS',
        floorId: floor.id,
        message: `Floor "${floor.label}" has no recovery checkpoints.`,
      });
    }

    // Validate stores (polygon-aware; wall-sharing adjacent stores are valid)
    const storePolys = floor.stores.map((store) => ({
      store,
      polygon: getStorePolygon(store),
      bounds: getStoreBounds(store),
    }));

    for (const { store, bounds } of storePolys) {
      if (storeIds.has(store.id)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_ID',
          floorId: floor.id,
          entityId: store.id,
          message: `Duplicate store ID "${store.id}".`,
        });
      }
      storeIds.add(store.id);

      if (store.floorId !== floor.id) {
        issues.push({
          severity: 'error',
          code: 'FLOOR_ID_MISMATCH',
          floorId: floor.id,
          entityId: store.id,
          message: `Store "${store.name}" references floorId "${store.floorId}" instead of "${floor.id}".`,
        });
      }

      if (store.polygon && store.polygon.length < 3) {
        issues.push({
          severity: 'error',
          code: 'INVALID_POLYGON',
          floorId: floor.id,
          entityId: store.id,
          message: `Store "${store.name}" polygon must have at least 3 vertices.`,
        });
      }

      if (
        store.width <= 0 ||
        store.depth <= 0 ||
        bounds.minX < -0.05 ||
        bounds.maxX > floor.width + 0.05 ||
        bounds.minZ < -0.05 ||
        bounds.maxZ > floor.depth + 0.05
      ) {
        issues.push({
          severity: 'error',
          code: 'OUT_OF_BOUNDS',
          floorId: floor.id,
          entityId: store.id,
          message: `Store "${store.name}" extends outside floor "${floor.label}" bounds (${floor.width}m x ${floor.depth}m).`,
        });
      }
    }

    // Check true interior polygon overlap (connected wall-sharing stores are permitted)
    for (let i = 0; i < storePolys.length; i += 1) {
      for (let j = i + 1; j < storePolys.length; j += 1) {
        const a = storePolys[i];
        const b = storePolys[j];
        if (doPolygonsOverlapInterior(a.polygon, b.polygon)) {
          issues.push({
            severity: 'error',
            code: 'STORE_OVERLAP',
            floorId: floor.id,
            entityId: a.store.id,
            message: `Store "${a.store.name}" overlaps "${b.store.name}" on ${floor.label}.`,
          });
        }
      }
    }

    // Validate checkpoints
    for (const cp of floor.checkpoints) {
      if (checkpointIds.has(cp.id)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_ID',
          floorId: floor.id,
          entityId: cp.id,
          message: `Duplicate checkpoint ID "${cp.id}".`,
        });
      }
      checkpointIds.add(cp.id);

      if (cp.floorId !== floor.id) {
        issues.push({
          severity: 'error',
          code: 'FLOOR_ID_MISMATCH',
          floorId: floor.id,
          entityId: cp.id,
          message: `Checkpoint "${cp.name}" references floorId "${cp.floorId}" instead of "${floor.id}".`,
        });
      }

      if (
        cp.position.x < 0 ||
        cp.position.x > floor.width ||
        cp.position.z < 0 ||
        cp.position.z > floor.depth
      ) {
        issues.push({
          severity: 'error',
          code: 'OUT_OF_BOUNDS',
          floorId: floor.id,
          entityId: cp.id,
          message: `Checkpoint "${cp.name}" is outside ${floor.label} bounds.`,
        });
      }

      const overlappingStore = floor.stores.find((s) =>
        isPointInsideStore(cp.position, s, 0.35),
      );
      if (overlappingStore) {
        issues.push({
          severity: 'error',
          code: 'CHECKPOINT_INSIDE_STORE',
          floorId: floor.id,
          entityId: cp.id,
          message: `Checkpoint "${cp.name}" overlaps store "${overlappingStore.name}" on ${floor.label}.`,
        });
      }
    }

    // Validate connectors
    for (const conn of floor.connectors) {
      if (connectorById.has(conn.id)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_ID',
          floorId: floor.id,
          entityId: conn.id,
          message: `Duplicate connector ID "${conn.id}".`,
        });
      }
      connectorById.set(conn.id, conn);

      if (conn.floorId !== floor.id) {
        issues.push({
          severity: 'error',
          code: 'FLOOR_ID_MISMATCH',
          floorId: floor.id,
          entityId: conn.id,
          message: `Connector "${conn.id}" references floorId "${conn.floorId}" instead of "${floor.id}".`,
        });
      }

      if (
        conn.position.x < 0 ||
        conn.position.x > floor.width ||
        conn.position.z < 0 ||
        conn.position.z > floor.depth
      ) {
        issues.push({
          severity: 'error',
          code: 'OUT_OF_BOUNDS',
          floorId: floor.id,
          entityId: conn.id,
          message: `Connector "${conn.id}" is outside ${floor.label} bounds.`,
        });
      }

      const overlappingStore = floor.stores.find((s) =>
        isPointInsideStore(conn.position, s, 0.35),
      );
      if (overlappingStore) {
        issues.push({
          severity: 'error',
          code: 'CONNECTOR_INSIDE_STORE',
          floorId: floor.id,
          entityId: conn.id,
          message: `Connector "${conn.id}" overlaps store "${overlappingStore.name}" on ${floor.label}.`,
        });
      }
    }
  }

  for (const conn of connectorById.values()) {
    for (const targetId of conn.connectsTo) {
      if (targetId === conn.id) {
        issues.push({
          severity: 'error',
          code: 'SELF_CONNECTOR_LINK',
          floorId: conn.floorId,
          entityId: conn.id,
          message: `Connector "${conn.id}" cannot connect to itself.`,
        });
        continue;
      }
      const target = connectorById.get(targetId);
      if (!target) {
        issues.push({
          severity: 'error',
          code: 'BROKEN_CONNECTOR_LINK',
          floorId: conn.floorId,
          entityId: conn.id,
          message: `Connector "${conn.id}" references unknown connector "${targetId}".`,
        });
      } else if (!target.connectsTo.includes(conn.id)) {
        issues.push({
          severity: 'warning',
          code: 'ASYMMETRIC_CONNECTOR_LINK',
          floorId: conn.floorId,
          entityId: conn.id,
          message: `Connector "${conn.id}" links to "${targetId}", which does not link back.`,
        });
      }
    }
  }

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  return {
    valid: errors.length === 0,
    issues,
    errors,
    warnings,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePoint(raw: unknown, label: string): Point {
  if (!isRecord(raw) || typeof raw.x !== 'number' || typeof raw.z !== 'number') {
    throw new Error(`${label} must be an object with numeric x and z coordinates.`);
  }
  if (!Number.isFinite(raw.x) || !Number.isFinite(raw.z)) {
    throw new Error(`${label} coordinates must be finite numbers.`);
  }
  return { x: raw.x, z: raw.z };
}

function parsePolygon(raw: unknown, label: string): Point[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length < 3) {
    throw new Error(`${label} must be an array of at least 3 {x, z} vertices.`);
  }
  return raw.map((pt, i) => parsePoint(pt, `${label}[${i}]`));
}

function parseStore(raw: unknown, floorId: string, index: number): PolygonStore {
  if (!isRecord(raw)) {
    throw new Error(`Store #${index + 1} on floor "${floorId}" must be an object.`);
  }
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new Error(`Store #${index + 1} on floor "${floorId}" is missing a valid id.`);
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new Error(`Store "${raw.id}" is missing a valid name.`);
  }

  const polygon = parsePolygon(raw.polygon, `Store "${raw.id}" polygon`);
  const entrance =
    raw.entrance !== undefined
      ? parsePoint(raw.entrance, `Store "${raw.id}" entrance`)
      : undefined;

  let center: Point;
  let width: number;
  let depth: number;

  if (
    raw.center !== undefined &&
    typeof raw.width === 'number' &&
    raw.width > 0 &&
    typeof raw.depth === 'number' &&
    raw.depth > 0
  ) {
    center = parsePoint(raw.center, `Store "${raw.id}" center`);
    width = raw.width;
    depth = raw.depth;
  } else if (polygon) {
    const synced = syncStoreRectFromPolygon({
      id: raw.id.trim(),
      name: raw.name.trim(),
      floorId: typeof raw.floorId === 'string' && raw.floorId.trim() ? raw.floorId.trim() : floorId,
      center: { x: 0, z: 0 },
      width: 1,
      depth: 1,
      polygon,
      entrance,
    });
    return synced;
  } else {
    throw new Error(
      `Store "${raw.id}" must have positive width/depth & center, or a valid polygon.`,
    );
  }

  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    floorId: typeof raw.floorId === 'string' && raw.floorId.trim() ? raw.floorId.trim() : floorId,
    center,
    width,
    depth,
    ...(polygon ? { polygon } : {}),
    ...(entrance ? { entrance } : {}),
  };
}

function parseCheckpoint(raw: unknown, floorId: string, index: number): Checkpoint {
  if (!isRecord(raw)) {
    throw new Error(`Checkpoint #${index + 1} on floor "${floorId}" must be an object.`);
  }
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new Error(`Checkpoint #${index + 1} on floor "${floorId}" is missing a valid id.`);
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new Error(`Checkpoint "${raw.id}" is missing a valid name.`);
  }
  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    floorId: typeof raw.floorId === 'string' && raw.floorId.trim() ? raw.floorId.trim() : floorId,
    position: parsePoint(raw.position, `Checkpoint "${raw.id}" position`),
  };
}

function parseConnector(raw: unknown, floorId: string, index: number): Connector {
  if (!isRecord(raw)) {
    throw new Error(`Connector #${index + 1} on floor "${floorId}" must be an object.`);
  }
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new Error(`Connector #${index + 1} on floor "${floorId}" is missing a valid id.`);
  }
  if (typeof raw.kind !== 'string' || !VALID_CONNECTOR_KINDS.has(raw.kind as Connector['kind'])) {
    throw new Error(`Connector "${raw.id}" kind must be "stairs", "lift", or "escalator".`);
  }
  const connectsTo = Array.isArray(raw.connectsTo)
    ? raw.connectsTo.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : [];
  return {
    id: raw.id.trim(),
    kind: raw.kind as Connector['kind'],
    floorId: typeof raw.floorId === 'string' && raw.floorId.trim() ? raw.floorId.trim() : floorId,
    position: parsePoint(raw.position, `Connector "${raw.id}" position`),
    connectsTo,
  };
}

const MAX_LAYOUT_JSON_BYTES = 512 * 1024;
const MAX_FLOORS = 24;
const MAX_ENTITIES_PER_FLOOR = 300;
const MAX_FLOOR_SPAN_METRES = 2000;

function parseFloor(raw: unknown, index: number): PolygonFloor {
  if (!isRecord(raw)) {
    throw new Error(`Floor #${index + 1} must be an object.`);
  }
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new Error(`Floor #${index + 1} is missing a valid id.`);
  }
  const floorId = raw.id.trim().slice(0, 80);
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 120) : `Floor ${index + 1}`;
  const level = typeof raw.level === 'number' && Number.isFinite(raw.level) ? raw.level : index + 1;
  if (
    typeof raw.width !== 'number' ||
    !Number.isFinite(raw.width) ||
    raw.width <= 0 ||
    raw.width > MAX_FLOOR_SPAN_METRES ||
    typeof raw.depth !== 'number' ||
    !Number.isFinite(raw.depth) ||
    raw.depth <= 0 ||
    raw.depth > MAX_FLOOR_SPAN_METRES
  ) {
    throw new Error(`Floor "${floorId}" must have finite width and depth between 1m and ${MAX_FLOOR_SPAN_METRES}m.`);
  }
  if (
    (Array.isArray(raw.stores) && raw.stores.length > MAX_ENTITIES_PER_FLOOR) ||
    (Array.isArray(raw.checkpoints) && raw.checkpoints.length > MAX_ENTITIES_PER_FLOOR) ||
    (Array.isArray(raw.connectors) && raw.connectors.length > MAX_ENTITIES_PER_FLOOR)
  ) {
    throw new Error(`Floor "${floorId}" exceeds the ${MAX_ENTITIES_PER_FLOOR}-entity safety limit.`);
  }
  const boundary = parsePolygon(raw.boundary, `Floor "${floorId}" boundary`);
  const stores = Array.isArray(raw.stores)
    ? raw.stores.map((s, i) => parseStore(s, floorId, i))
    : [];
  const checkpoints = Array.isArray(raw.checkpoints)
    ? raw.checkpoints.map((c, i) => parseCheckpoint(c, floorId, i))
    : [];
  const connectors = Array.isArray(raw.connectors)
    ? raw.connectors.map((c, i) => parseConnector(c, floorId, i))
    : [];

  return {
    id: floorId,
    label,
    level,
    width: raw.width,
    depth: raw.depth,
    ...(boundary ? { boundary } : {}),
    stores,
    checkpoints,
    connectors,
  };
}

export type ParseMallResult =
  | { ok: true; mall: PolygonMall; validation: MallValidationResult }
  | { ok: false; error: string };

export function parseMallLayout(jsonText: string): ParseMallResult {
  if (typeof jsonText !== 'string' || jsonText.length > MAX_LAYOUT_JSON_BYTES ||
      new TextEncoder().encode(jsonText).byteLength > MAX_LAYOUT_JSON_BYTES) {
    return {
      ok: false,
      error: `Layout JSON exceeds maximum allowed size (${Math.round(MAX_LAYOUT_JSON_BYTES / 1024)} KB).`,
    };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON syntax: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  try {
    if (!isRecord(raw)) {
      throw new Error('Root layout must be a JSON object.');
    }
    if (typeof raw.id !== 'string' || !raw.id.trim()) {
      throw new Error('Mall layout is missing a valid string "id".');
    }
    if (typeof raw.name !== 'string' || !raw.name.trim()) {
      throw new Error('Mall layout is missing a valid string "name".');
    }
    if (!Array.isArray(raw.floors) || raw.floors.length === 0) {
      throw new Error('Mall layout must contain a non-empty "floors" array.');
    }
    if (raw.floors.length > MAX_FLOORS) {
      throw new Error(`Mall layout cannot exceed ${MAX_FLOORS} floors.`);
    }

    const mall: PolygonMall = {
      id: raw.id.trim().slice(0, 80),
      name: raw.name.trim().slice(0, 140),
      floors: raw.floors.map((floor, index) => parseFloor(floor, index)),
    };

    const validation = validateMallLayout(mall);
    return { ok: true, mall, validation };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function serializeMallLayout(mall: Mall | PolygonMall, pretty = true): string {
  return JSON.stringify(mall, null, pretty ? 2 : 0);
}
