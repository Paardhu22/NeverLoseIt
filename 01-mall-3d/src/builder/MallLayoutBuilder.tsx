import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  Checkpoint,
  Connector,
  Mall,
  Point,
} from '@never-lose-it/recovery-logic';
import {
  clamp,
  cloneMall,
  getFloorBoundary,
  getPolygonVisualCenter,
  getStoreBounds,
  getStorePolygon,
  roundMetre,
  syncStoreRectFromPolygon,
  type PolygonFloor,
  type PolygonMall,
  type PolygonStore,
} from '../geometry';
import { createLexusMall } from '../lexusMall';
import { MallMap } from '../MallMap';
import {
  parseMallLayout,
  serializeMallLayout,
  validateMallLayout,
} from '../validation';

export type MallLayoutBuilderProps = {
  /** Controlled mall value. Omit for uncontrolled mode with internal state. */
  value?: Mall;
  /** Initial mall layout when uncontrolled. Defaults to Lexus Mall. */
  initialMall?: Mall;
  /** Called whenever the layout changes. */
  onChange?: (mall: Mall) => void;
  /** Optional explicit "Apply layout" callback for host app integration. */
  onApply?: (mall: Mall) => void;
  className?: string;
};

type SelectedEntity =
  | { type: 'store'; id: string }
  | { type: 'checkpoint'; id: string }
  | { type: 'connector'; id: string }
  | null;

type ToolMode =
  | 'select'
  | 'edit-boundary'
  | 'add-store'
  | 'add-checkpoint'
  | 'add-escalator'
  | 'add-lift'
  | 'add-stairs';

type ViewMode = 'split' | '2d' | '3d';

type DragState =
  | {
      kind: 'move-store';
      id: string;
      startPointer: Point;
      origCenter: Point;
      origPolygon?: Point[];
      origEntrance?: Point;
    }
  | {
      kind: 'move-store-vertex';
      id: string;
      vertexIndex: number;
    }
  | {
      kind: 'move-store-entrance';
      id: string;
    }
  | {
      kind: 'move-boundary-vertex';
      vertexIndex: number;
    }
  | {
      kind: 'resize-store';
      id: string;
      anchorMinX: number;
      anchorMinZ: number;
    }
  | {
      kind: 'move-checkpoint';
      id: string;
      offsetX: number;
      offsetZ: number;
    }
  | {
      kind: 'move-connector';
      id: string;
      offsetX: number;
      offsetZ: number;
    };

function makeUniqueId(prefix: string, existingIds: Set<string>): string {
  let n = 1;
  while (existingIds.has(`${prefix}-${n}`)) {
    n += 1;
  }
  return `${prefix}-${n}`;
}

export function MallLayoutBuilder({
  value,
  initialMall,
  onChange,
  onApply,
  className,
}: MallLayoutBuilderProps) {
  const [internalMall, setInternalMall] = useState<PolygonMall>(() =>
    cloneMall(initialMall ?? createLexusMall()),
  );
  const mall = (value ?? internalMall) as PolygonMall;

  const [activeFloorId, setActiveFloorId] = useState<string>(
    () => mall.floors[0]?.id ?? 'f1',
  );
  const [selected, setSelected] = useState<SelectedEntity>(null);
  const [toolMode, setToolMode] = useState<ToolMode>('select');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [snapStep, setSnapStep] = useState<number>(0.5);
  const [showJsonPanel, setShowJsonPanel] = useState(false);
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const activeFloor: PolygonFloor | undefined = useMemo(
    () => mall.floors.find((f) => f.id === activeFloorId) ?? mall.floors[0],
    [mall.floors, activeFloorId],
  );

  const validation = useMemo(() => validateMallLayout(mall), [mall]);

  const errorEntityIds = useMemo(() => {
    const set = new Set<string>();
    for (const issue of validation.errors) {
      if (issue.entityId) set.add(issue.entityId);
    }
    return set;
  }, [validation.errors]);

  const commitMall = (updater: (draft: PolygonMall) => PolygonMall) => {
    const next = updater(cloneMall(mall));
    if (!value) {
      setInternalMall(next);
    }
    onChange?.(next);
  };

  const updateActiveFloor = (
    updater: (floor: PolygonFloor, allFloors: PolygonFloor[]) => void,
  ) => {
    if (!activeFloor) return;
    commitMall((draft) => {
      const floor = draft.floors.find((f) => f.id === activeFloor.id);
      if (floor) updater(floor, draft.floors);
      return draft;
    });
  };

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const allStoreIds = useMemo(
    () => new Set(mall.floors.flatMap((f) => f.stores.map((s) => s.id))),
    [mall.floors],
  );
  const allCheckpointIds = useMemo(
    () => new Set(mall.floors.flatMap((f) => f.checkpoints.map((c) => c.id))),
    [mall.floors],
  );
  const allConnectorIds = useMemo(
    () => new Set(mall.floors.flatMap((f) => f.connectors.map((c) => c.id))),
    [mall.floors],
  );

  const pointerToFloorPoint = (
    event: ReactPointerEvent<
      SVGSVGElement | SVGGElement | SVGRectElement | SVGCircleElement | SVGPolygonElement
    >,
  ): Point | null => {
    const svg = svgRef.current;
    if (!svg || !activeFloor) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const pad = 4;
    const vbWidth = activeFloor.width + pad * 2;
    const vbHeight = activeFloor.depth + pad * 2;

    const scale = Math.min(rect.width / vbWidth, rect.height / vbHeight);
    const renderedW = vbWidth * scale;
    const renderedH = vbHeight * scale;
    const offsetX = (rect.width - renderedW) / 2;
    const offsetY = (rect.height - renderedH) / 2;

    const localX = (event.clientX - rect.left - offsetX) / scale - pad;
    const localZ = (event.clientY - rect.top - offsetY) / scale - pad;

    return {
      x: clamp(roundMetre(localX, snapStep), 0, activeFloor.width),
      z: clamp(roundMetre(localZ, snapStep), 0, activeFloor.depth),
    };
  };

  const handleSvgPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!activeFloor) return;
    const pt = pointerToFloorPoint(event);
    if (!pt) return;

    if (toolMode === 'add-store') {
      const id = makeUniqueId(`${activeFloor.id}-store`, allStoreIds);
      const halfW = 5;
      const halfD = 4.5;
      const cx = clamp(pt.x, halfW, activeFloor.width - halfW);
      const cz = clamp(pt.z, halfD, activeFloor.depth - halfD);
      const newStore: PolygonStore = syncStoreRectFromPolygon({
        id,
        name: `New Store ${activeFloor.stores.length + 1}`,
        floorId: activeFloor.id,
        center: { x: cx, z: cz },
        width: halfW * 2,
        depth: halfD * 2,
        polygon: [
          { x: cx - halfW, z: cz - halfD },
          { x: cx + halfW, z: cz - halfD },
          { x: cx + halfW, z: cz + halfD },
          { x: cx - halfW, z: cz + halfD },
        ],
        entrance: { x: cx, z: clamp(cz + halfD + 1.5, 1, activeFloor.depth - 1) },
      });
      updateActiveFloor((floor) => {
        floor.stores.push(newStore);
      });
      setSelected({ type: 'store', id });
      setToolMode('select');
      return;
    }

    if (toolMode === 'add-checkpoint') {
      const id = makeUniqueId(`${activeFloor.id}-cp`, allCheckpointIds);
      const newCp: Checkpoint = {
        id,
        name: `Checkpoint ${activeFloor.checkpoints.length + 1}`,
        floorId: activeFloor.id,
        position: pt,
      };
      updateActiveFloor((floor) => {
        floor.checkpoints.push(newCp);
      });
      setSelected({ type: 'checkpoint', id });
      setToolMode('select');
      return;
    }

    if (
      toolMode === 'add-escalator' ||
      toolMode === 'add-lift' ||
      toolMode === 'add-stairs'
    ) {
      const kind: Connector['kind'] =
        toolMode === 'add-lift'
          ? 'lift'
          : toolMode === 'add-escalator'
            ? 'escalator'
            : 'stairs';
      const id = makeUniqueId(`${activeFloor.id}-${kind}`, allConnectorIds);
      const newConn: Connector = {
        id,
        kind,
        floorId: activeFloor.id,
        position: pt,
        connectsTo: [],
      };
      updateActiveFloor((floor) => {
        floor.connectors.push(newConn);
      });
      setSelected({ type: 'connector', id });
      setToolMode('select');
      return;
    }

    if (event.target === svgRef.current && toolMode === 'select') {
      setSelected(null);
    }
  };

  const handleSvgPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || !activeFloor) return;
    const pt = pointerToFloorPoint(event);
    if (!pt) return;

    if (drag.kind === 'move-store') {
      const rawDx = roundMetre(pt.x - drag.startPointer.x, snapStep);
      const rawDz = roundMetre(pt.z - drag.startPointer.z, snapStep);
      updateActiveFloor((floor) => {
        const idx = floor.stores.findIndex((s) => s.id === drag.id);
        if (idx < 0) return;
        const store = floor.stores[idx];
        if (drag.origPolygon && drag.origPolygon.length >= 3) {
          const origBounds = getStoreBounds({ ...store, polygon: drag.origPolygon });
          const dx = clamp(rawDx, -origBounds.minX, floor.width - origBounds.maxX);
          const dz = clamp(rawDz, -origBounds.minZ, floor.depth - origBounds.maxZ);
          const nextPoly = drag.origPolygon.map((v) => ({
            x: roundMetre(v.x + dx, snapStep),
            z: roundMetre(v.z + dz, snapStep),
          }));
          const nextEntrance = drag.origEntrance
            ? {
                x: clamp(roundMetre(drag.origEntrance.x + dx, snapStep), 0.5, floor.width - 0.5),
                z: clamp(roundMetre(drag.origEntrance.z + dz, snapStep), 0.5, floor.depth - 0.5),
              }
            : undefined;
          floor.stores[idx] = syncStoreRectFromPolygon({
            ...store,
            polygon: nextPoly,
            ...(nextEntrance ? { entrance: nextEntrance } : {}),
          });
        } else {
          const halfW = store.width / 2;
          const halfD = store.depth / 2;
          store.center.x = clamp(
            roundMetre(drag.origCenter.x + rawDx, snapStep),
            halfW,
            Math.max(floor.width - halfW, halfW),
          );
          store.center.z = clamp(
            roundMetre(drag.origCenter.z + rawDz, snapStep),
            halfD,
            Math.max(floor.depth - halfD, halfD),
          );
        }
      });
    } else if (drag.kind === 'move-store-vertex') {
      updateActiveFloor((floor) => {
        const idx = floor.stores.findIndex((s) => s.id === drag.id);
        if (idx < 0) return;
        const store = floor.stores[idx];
        const poly = getStorePolygon(store).map((v) => ({ ...v }));
        if (poly[drag.vertexIndex]) {
          poly[drag.vertexIndex] = { x: pt.x, z: pt.z };
          floor.stores[idx] = syncStoreRectFromPolygon({ ...store, polygon: poly });
        }
      });
    } else if (drag.kind === 'move-store-entrance') {
      updateActiveFloor((floor) => {
        const store = floor.stores.find((s) => s.id === drag.id);
        if (store) {
          store.entrance = { x: pt.x, z: pt.z };
        }
      });
    } else if (drag.kind === 'move-boundary-vertex') {
      updateActiveFloor((floor) => {
        const b = getFloorBoundary(floor).map((v) => ({ ...v }));
        if (b[drag.vertexIndex]) {
          b[drag.vertexIndex] = { x: pt.x, z: pt.z };
          floor.boundary = b;
        }
      });
    } else if (drag.kind === 'resize-store') {
      updateActiveFloor((floor) => {
        const store = floor.stores.find((s) => s.id === drag.id);
        if (!store) return;
        const nextMaxX = clamp(roundMetre(pt.x, snapStep), drag.anchorMinX + 3, floor.width);
        const nextMaxZ = clamp(roundMetre(pt.z, snapStep), drag.anchorMinZ + 3, floor.depth);
        store.width = roundMetre(nextMaxX - drag.anchorMinX, snapStep);
        store.depth = roundMetre(nextMaxZ - drag.anchorMinZ, snapStep);
        store.center.x = drag.anchorMinX + store.width / 2;
        store.center.z = drag.anchorMinZ + store.depth / 2;
      });
    } else if (drag.kind === 'move-checkpoint') {
      updateActiveFloor((floor) => {
        const cp = floor.checkpoints.find((c) => c.id === drag.id);
        if (!cp) return;
        cp.position.x = clamp(roundMetre(pt.x - drag.offsetX, snapStep), 0.5, floor.width - 0.5);
        cp.position.z = clamp(roundMetre(pt.z - drag.offsetZ, snapStep), 0.5, floor.depth - 0.5);
      });
    } else if (drag.kind === 'move-connector') {
      updateActiveFloor((floor) => {
        const conn = floor.connectors.find((c) => c.id === drag.id);
        if (!conn) return;
        conn.position.x = clamp(roundMetre(pt.x - drag.offsetX, snapStep), 0.5, floor.width - 0.5);
        conn.position.z = clamp(roundMetre(pt.z - drag.offsetZ, snapStep), 0.5, floor.depth - 0.5);
      });
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleAddFloor = () => {
    const nextLevel =
      mall.floors.reduce((max, f) => Math.max(max, f.level), 0) + 1;
    const existingIds = new Set(mall.floors.map((f) => f.id));
    const fallbackId = makeUniqueId('f', existingIds).replace('f-', 'f');
    const floorId = existingIds.has(`f${nextLevel}`) ? fallbackId : `f${nextLevel}`;
    const newFloor: PolygonFloor = {
      id: floorId,
      label: `Floor ${nextLevel}`,
      level: nextLevel,
      width: activeFloor?.width ?? 90,
      depth: activeFloor?.depth ?? 65,
      boundary: activeFloor?.boundary
        ? activeFloor.boundary.map((p) => ({ ...p }))
        : undefined,
      stores: [],
      checkpoints: [
        {
          id: `${floorId}-cp1`,
          name: `Floor ${nextLevel} Recovery Desk`,
          floorId,
          position: { x: 45, z: 32.5 },
        },
      ],
      connectors: [],
    };
    commitMall((draft) => {
      draft.floors.push(newFloor);
      return draft;
    });
    setActiveFloorId(newFloor.id);
    setSelected(null);
  };

  const handleDeleteFloor = () => {
    if (!activeFloor || mall.floors.length <= 1) return;
    const removedConnectorIds = new Set(activeFloor.connectors.map((c) => c.id));
    const remaining = mall.floors.filter((f) => f.id !== activeFloor.id);
    commitMall((draft) => {
      draft.floors = draft.floors.filter((f) => f.id !== activeFloor.id);
      for (const f of draft.floors) {
        for (const c of f.connectors) {
          c.connectsTo = c.connectsTo.filter((id) => !removedConnectorIds.has(id));
        }
      }
      return draft;
    });
    setActiveFloorId(remaining[0].id);
    setSelected(null);
  };

  const handleMirrorConnectorShaft = (connector: Connector) => {
    commitMall((draft) => {
      const suffix = connector.id.replace(/^[^-]+-/, '') || connector.kind;
      const shaftByFloor = new Map<string, Connector>();

      for (const f of draft.floors) {
        const existingAtPos = f.connectors.find(
          (c) =>
            c.kind === connector.kind &&
            Math.hypot(c.position.x - connector.position.x, c.position.z - connector.position.z) < 2,
        );
        if (existingAtPos) {
          shaftByFloor.set(f.id, existingAtPos);
        } else {
          const allIds = new Set(draft.floors.flatMap((fl) => fl.connectors.map((c) => c.id)));
          const desiredId = `${f.id}-${suffix}`;
          const id = allIds.has(desiredId)
            ? makeUniqueId(`${f.id}-${connector.kind}`, allIds)
            : desiredId;
          const created: Connector = {
            id,
            kind: connector.kind,
            floorId: f.id,
            position: {
              x: clamp(connector.position.x, 1, f.width - 1),
              z: clamp(connector.position.z, 1, f.depth - 1),
            },
            connectsTo: [],
          };
          f.connectors.push(created);
          shaftByFloor.set(f.id, created);
        }
      }

      const orderedFloors = [...draft.floors].sort((a, b) => a.level - b.level);
      orderedFloors.forEach((f, idx) => {
        const current = shaftByFloor.get(f.id);
        if (!current) return;
        const targets: string[] = [];
        if (connector.kind === 'lift') {
          orderedFloors.forEach((other) => {
            if (other.id !== f.id) {
              const target = shaftByFloor.get(other.id);
              if (target) targets.push(target.id);
            }
          });
        } else {
          const prev = orderedFloors[idx - 1];
          const next = orderedFloors[idx + 1];
          if (prev) {
            const target = shaftByFloor.get(prev.id);
            if (target) targets.push(target.id);
          }
          if (next) {
            const target = shaftByFloor.get(next.id);
            if (target) targets.push(target.id);
          }
        }
        current.connectsTo = Array.from(new Set([...current.connectsTo, ...targets]));
      });

      return draft;
    });
    flashStatus(`Mirrored ${connector.kind} shaft across all floors.`);
  };

  const handleCopyJson = async () => {
    const text = serializeMallLayout(mall, true);
    try {
      await navigator.clipboard.writeText(text);
      flashStatus('Copied layout JSON to clipboard.');
    } catch {
      setJsonDraft(text);
      setShowJsonPanel(true);
      flashStatus('Clipboard unavailable — JSON opened below.');
    }
  };

  const handleDownloadJson = () => {
    const text = serializeMallLayout(mall, true);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mall.id || 'mall'}-layout.json`;
    a.click();
    URL.revokeObjectURL(url);
    flashStatus(`Downloaded ${mall.id || 'mall'}-layout.json.`);
  };

  const handleFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const result = parseMallLayout(content);
      if (!result.ok) {
        setJsonError(result.error);
        setJsonDraft(content);
        setShowJsonPanel(true);
        return;
      }
      setJsonError(null);
      if (!value) setInternalMall(result.mall);
      onChange?.(result.mall);
      setActiveFloorId(result.mall.floors[0]?.id ?? 'f1');
      setSelected(null);
      flashStatus(`Imported "${result.mall.name}" (${result.mall.floors.length} floors).`);
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleApplyJsonDraft = () => {
    const result = parseMallLayout(jsonDraft);
    if (!result.ok) {
      setJsonError(result.error);
      return;
    }
    setJsonError(null);
    if (!value) setInternalMall(result.mall);
    onChange?.(result.mall);
    setActiveFloorId(result.mall.floors[0]?.id ?? 'f1');
    setSelected(null);
    setShowJsonPanel(false);
    flashStatus(`Loaded "${result.mall.name}" from JSON.`);
  };

  const selectedStore =
    selected?.type === 'store'
      ? activeFloor?.stores.find((s) => s.id === selected.id)
      : undefined;
  const selectedCheckpoint =
    selected?.type === 'checkpoint'
      ? activeFloor?.checkpoints.find((c) => c.id === selected.id)
      : undefined;
  const selectedConnector =
    selected?.type === 'connector'
      ? activeFloor?.connectors.find((c) => c.id === selected.id)
      : undefined;

  const otherFloorConnectors = useMemo(
    () =>
      mall.floors
        .filter((f) => f.id !== activeFloor?.id)
        .flatMap((f) => f.connectors.map((c) => ({ floorLabel: f.label, connector: c }))),
    [mall.floors, activeFloor?.id],
  );

  const panelStyle: CSSProperties = {
    background: '#151924',
    border: '1px solid #2a3144',
    borderRadius: 14,
    padding: 14,
  };

  const btnStyle = (
    active = false,
    tone: 'default' | 'primary' | 'danger' = 'default',
  ): CSSProperties => ({
    background:
      tone === 'danger'
        ? 'rgba(185, 28, 28, 0.24)'
        : active || tone === 'primary'
          ? '#6755c7'
          : '#222839',
    color: tone === 'danger' ? '#fca5a5' : '#f8fafc',
    border: `1px solid ${
      tone === 'danger'
        ? 'rgba(248, 113, 113, 0.45)'
        : active || tone === 'primary'
          ? '#a394ff'
          : '#384159'
    }`,
    borderRadius: 9,
    padding: '7px 11px',
    fontSize: 12.5,
    fontWeight: 600,
    cursor: 'pointer',
  });

  const inputStyle: CSSProperties = {
    width: '100%',
    background: '#0e121b',
    color: '#f8fafc',
    border: '1px solid #333c52',
    borderRadius: 8,
    padding: '6px 9px',
    fontSize: 13,
    boxSizing: 'border-box',
  };

  const labelStyle: CSSProperties = {
    display: 'block',
    fontSize: 11,
    fontWeight: 600,
    color: '#94a3b8',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  };

  const pad = 4;
  const activeBoundary = activeFloor ? getFloorBoundary(activeFloor) : [];

  return (
    <section
      aria-label="Mall 3D layout builder"
      className={className}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        color: '#f1f5f9',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {/* Top Header & JSON I/O Bar */}
      <div
        style={{
          ...panelStyle,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#a394ff', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
              Polygon Layout Builder
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <input
                aria-label="Mall name"
                value={mall.name}
                onChange={(e) =>
                  commitMall((draft) => {
                    draft.name = e.target.value;
                    return draft;
                  })
                }
                style={{ ...inputStyle, width: 190, fontWeight: 700, fontSize: 15 }}
              />
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: '4px 9px',
                  borderRadius: 999,
                  background: validation.valid
                    ? 'rgba(16, 185, 129, 0.16)'
                    : 'rgba(239, 68, 68, 0.2)',
                  color: validation.valid ? '#6ee7b7' : '#fca5a5',
                  border: `1px solid ${validation.valid ? 'rgba(52,211,153,0.4)' : 'rgba(248,113,113,0.45)'}`,
                }}
              >
                {validation.valid
                  ? `Valid (${mall.floors.length} floors)`
                  : `${validation.errors.length} error${validation.errors.length === 1 ? '' : 's'}`}
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <button type="button" style={btnStyle(viewMode === '2d')} onClick={() => setViewMode('2d')}>
            2D Blueprint
          </button>
          <button type="button" style={btnStyle(viewMode === 'split')} onClick={() => setViewMode('split')}>
            Split 2D + 3D
          </button>
          <button type="button" style={btnStyle(viewMode === '3d')} onClick={() => setViewMode('3d')}>
            3D Preview
          </button>

          <span style={{ width: 1, height: 22, background: '#2d3548', margin: '0 4px' }} />

          <button type="button" style={btnStyle()} onClick={handleCopyJson}>
            Copy JSON
          </button>
          <button type="button" style={btnStyle()} onClick={handleDownloadJson}>
            Export .json
          </button>
          <button type="button" style={btnStyle()} onClick={() => fileInputRef.current?.click()}>
            Import .json
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleFileUpload}
          />
          <button
            type="button"
            style={btnStyle(showJsonPanel)}
            onClick={() => {
              setJsonDraft(serializeMallLayout(mall, true));
              setJsonError(null);
              setShowJsonPanel((v) => !v);
            }}
          >
            JSON Editor
          </button>
          <button
            type="button"
            style={btnStyle()}
            onClick={() => {
              const reset = createLexusMall();
              if (!value) setInternalMall(reset);
              onChange?.(reset);
              setActiveFloorId(reset.floors[0].id);
              setSelected(null);
              flashStatus('Reset to default Lexus Mall layout.');
            }}
          >
            Reset Lexus
          </button>
          {onApply && (
            <button
              type="button"
              style={btnStyle(false, 'primary')}
              onClick={() => {
                onApply(cloneMall(mall));
                flashStatus('Applied layout to live map.');
              }}
            >
              Apply Layout
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          style={{
            background: 'rgba(56, 189, 248, 0.14)',
            border: '1px solid rgba(56, 189, 248, 0.4)',
            color: '#bae6fd',
            borderRadius: 10,
            padding: '8px 12px',
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {statusMessage}
        </div>
      )}

      {showJsonPanel && (
        <div style={panelStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 13.5 }}>Mall Layout JSON (with Polygons & Boundaries)</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" style={btnStyle(false, 'primary')} onClick={handleApplyJsonDraft}>
                Load JSON
              </button>
              <button type="button" style={btnStyle()} onClick={() => setShowJsonPanel(false)}>
                Close
              </button>
            </div>
          </div>
          {jsonError && (
            <div style={{ color: '#fca5a5', fontSize: 12.5, marginBottom: 8 }}>
              {jsonError}
            </div>
          )}
          <textarea
            aria-label="Mall layout JSON"
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
            rows={12}
            style={{
              ...inputStyle,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 12,
              lineHeight: 1.45,
              resize: 'vertical',
            }}
          />
        </div>
      )}

      {/* Floor Tabs + Placement Toolbar */}
      {activeFloor && (
        <div
          style={{
            ...panelStyle,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            {mall.floors.map((floor) => (
              <button
                key={floor.id}
                type="button"
                aria-pressed={floor.id === activeFloor.id}
                style={btnStyle(floor.id === activeFloor.id)}
                onClick={() => {
                  setActiveFloorId(floor.id);
                  setSelected(null);
                }}
              >
                {floor.label}
              </button>
            ))}
            <button type="button" style={btnStyle()} onClick={handleAddFloor}>
              + Floor
            </button>
            {mall.floors.length > 1 && (
              <button type="button" style={btnStyle(false, 'danger')} onClick={handleDeleteFloor}>
                Remove Floor
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            {(
              [
                ['select', 'Select / Edit'],
                ['edit-boundary', 'Floor Boundary'],
                ['add-store', '+ Store'],
                ['add-checkpoint', '+ Checkpoint'],
                ['add-escalator', '+ Escalator'],
                ['add-lift', '+ Lift'],
                ['add-stairs', '+ Stairs'],
              ] as Array<[ToolMode, string]>
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={toolMode === mode}
                style={btnStyle(toolMode === mode)}
                onClick={() => setToolMode(mode)}
              >
                {label}
              </button>
            ))}

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: '#cbd5e1',
                marginLeft: 6,
              }}
            >
              Snap
              <select
                aria-label="Grid snap increment"
                value={snapStep}
                onChange={(e) => setSnapStep(Number(e.target.value))}
                style={{ ...inputStyle, width: 72, padding: '4px 6px', fontSize: 12 }}
              >
                <option value={0.5}>0.5m</option>
                <option value={1}>1m</option>
                <option value={2}>2m</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {/* Main Editor Workspace */}
      {activeFloor && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) minmax(260px, 320px)',
            gap: 14,
            alignItems: 'start',
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                viewMode === 'split' ? 'repeat(auto-fit, minmax(320px, 1fr))' : '1fr',
              gap: 14,
            }}
          >
            {(viewMode === '2d' || viewMode === 'split') && (
              <div style={{ ...panelStyle, padding: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 8,
                    fontSize: 12,
                    color: '#94a3b8',
                  }}
                >
                  <span>
                    <strong style={{ color: '#e2e8f0' }}>2D Polygon Blueprint</strong> ·{' '}
                    {toolMode === 'edit-boundary'
                      ? 'Drag floor boundary vertices; click + midpoints to split edge; double-click vertex to remove'
                      : toolMode === 'select'
                        ? 'Drag shapes, polygon vertices, or green entrance pin; click + midpoint to add vertex'
                        : `Click floor to place ${toolMode.replace('add-', '')}`}
                  </span>
                  <span>
                    {activeFloor.width}m × {activeFloor.depth}m
                  </span>
                </div>

                <svg
                  ref={svgRef}
                  role="application"
                  aria-label={`${activeFloor.label} 2D editable polygon floorplan`}
                  viewBox={`${-pad} ${-pad} ${activeFloor.width + pad * 2} ${activeFloor.depth + pad * 2}`}
                  onPointerDown={handleSvgPointerDown}
                  onPointerMove={handleSvgPointerMove}
                  onPointerUp={endDrag}
                  onPointerLeave={endDrag}
                  style={{
                    width: '100%',
                    height: 460,
                    display: 'block',
                    background: '#080a10',
                    borderRadius: 10,
                    border: '1px solid #262e42',
                    cursor:
                      toolMode === 'select' || toolMode === 'edit-boundary'
                        ? 'default'
                        : 'crosshair',
                    touchAction: 'none',
                  }}
                >
                  {/* Metric 5m reference grid */}
                  {Array.from({ length: Math.floor(activeFloor.width / 5) }).map((_, i) => {
                    const x = (i + 1) * 5;
                    const major = x % 10 === 0;
                    return (
                      <line
                        key={`gx-${x}`}
                        x1={x}
                        y1={0}
                        x2={x}
                        y2={activeFloor.depth}
                        stroke={major ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.06)'}
                        strokeWidth={major ? 0.25 : 0.14}
                        style={{ pointerEvents: 'none' }}
                      />
                    );
                  })}
                  {Array.from({ length: Math.floor(activeFloor.depth / 5) }).map((_, i) => {
                    const z = (i + 1) * 5;
                    const major = z % 10 === 0;
                    return (
                      <line
                        key={`gz-${z}`}
                        x1={0}
                        y1={z}
                        x2={activeFloor.width}
                        y2={z}
                        stroke={major ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.06)'}
                        strokeWidth={major ? 0.25 : 0.14}
                        style={{ pointerEvents: 'none' }}
                      />
                    );
                  })}

                  {/* Irregular floor boundary polygon */}
                  <polygon
                    points={activeBoundary.map((p) => `${p.x},${p.z}`).join(' ')}
                    fill="#1a1f2d"
                    stroke={toolMode === 'edit-boundary' ? '#fbbf24' : '#64748b'}
                    strokeWidth={toolMode === 'edit-boundary' ? 0.7 : 0.45}
                    style={{ pointerEvents: 'none' }}
                  />

                  {/* Connected polygon stores */}
                  {activeFloor.stores.map((store) => {
                    const isSel = selected?.type === 'store' && selected.id === store.id;
                    const hasErr = errorEntityIds.has(store.id);
                    const poly = getStorePolygon(store);
                    const center = getPolygonVisualCenter(poly).point;
                    const minX = store.center.x - store.width / 2;
                    const minZ = store.center.z - store.depth / 2;

                    return (
                      <g key={store.id}>
                        <polygon
                          points={poly.map((p) => `${p.x},${p.z}`).join(' ')}
                          fill={isSel ? '#4c3f99' : '#2a3248'}
                          fillOpacity={0.92}
                          stroke={hasErr ? '#f87171' : isSel ? '#c4b5fd' : '#7a87a3'}
                          strokeWidth={hasErr || isSel ? 0.65 : 0.35}
                          strokeDasharray={hasErr ? '1.5 1' : undefined}
                          style={{ cursor: toolMode === 'select' ? 'grab' : 'default' }}
                          onPointerDown={(e) => {
                            if (toolMode !== 'select') return;
                            e.stopPropagation();
                            setSelected({ type: 'store', id: store.id });
                            const pt = pointerToFloorPoint(e);
                            if (pt) {
                              dragRef.current = {
                                kind: 'move-store',
                                id: store.id,
                                startPointer: pt,
                                origCenter: { ...store.center },
                                origPolygon: store.polygon
                                  ? store.polygon.map((v) => ({ ...v }))
                                  : undefined,
                                origEntrance: store.entrance
                                  ? { ...store.entrance }
                                  : undefined,
                              };
                            }
                          }}
                        />
                        <text
                          x={center.x}
                          y={center.z}
                          fill="#f1f5f9"
                          fontSize={1.9}
                          fontWeight={600}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          style={{ pointerEvents: 'none', userSelect: 'none' }}
                        >
                          {store.name.length > 15 ? `${store.name.slice(0, 14)}…` : store.name}
                        </text>

                        {/* Polygon vertex & midpoint handles when selected */}
                        {isSel && toolMode === 'select' && store.polygon && (
                          <>
                            {store.polygon.map((v, vi) => {
                              const next = store.polygon![(vi + 1) % store.polygon!.length];
                              const mx = (v.x + next.x) / 2;
                              const mz = (v.z + next.z) / 2;
                              return (
                                <g key={`v-${vi}`}>
                                  {/* Midpoint insert handle */}
                                  <circle
                                    cx={mx}
                                    cy={mz}
                                    r={0.85}
                                    fill="#1e293b"
                                    stroke="#94a3b8"
                                    strokeWidth={0.25}
                                    style={{ cursor: 'copy' }}
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      updateActiveFloor((floor) => {
                                        const idx = floor.stores.findIndex((s) => s.id === store.id);
                                        if (idx < 0 || !floor.stores[idx].polygon) return;
                                        const nextPoly = [...floor.stores[idx].polygon!];
                                        nextPoly.splice(vi + 1, 0, {
                                          x: roundMetre(mx, snapStep),
                                          z: roundMetre(mz, snapStep),
                                        });
                                        floor.stores[idx] = syncStoreRectFromPolygon({
                                          ...floor.stores[idx],
                                          polygon: nextPoly,
                                        });
                                      });
                                    }}
                                  />
                                  {/* Draggable polygon corner vertex (double-click to remove if > 3) */}
                                  <circle
                                    cx={v.x}
                                    cy={v.z}
                                    r={1.15}
                                    fill="#a394ff"
                                    stroke="#ffffff"
                                    strokeWidth={0.32}
                                    style={{ cursor: 'move' }}
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      dragRef.current = {
                                        kind: 'move-store-vertex',
                                        id: store.id,
                                        vertexIndex: vi,
                                      };
                                    }}
                                    onDoubleClick={(e) => {
                                      e.stopPropagation();
                                      if ((store.polygon?.length ?? 0) <= 3) return;
                                      updateActiveFloor((floor) => {
                                        const idx = floor.stores.findIndex((s) => s.id === store.id);
                                        if (idx < 0 || !floor.stores[idx].polygon) return;
                                        const nextPoly = floor.stores[idx].polygon!.filter(
                                          (_, i) => i !== vi,
                                        );
                                        floor.stores[idx] = syncStoreRectFromPolygon({
                                          ...floor.stores[idx],
                                          polygon: nextPoly,
                                        });
                                      });
                                    }}
                                  />
                                </g>
                              );
                            })}
                          </>
                        )}

                        {/* Draggable entrance point handle */}
                        {isSel && toolMode === 'select' && store.entrance && (
                          <circle
                            cx={store.entrance.x}
                            cy={store.entrance.z}
                            r={1.2}
                            fill="#34d399"
                            stroke="#ffffff"
                            strokeWidth={0.3}
                            style={{ cursor: 'move' }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              dragRef.current = {
                                kind: 'move-store-entrance',
                                id: store.id,
                              };
                            }}
                          />
                        )}

                        {/* Rectangular resize handle when store has no polygon */}
                        {isSel && toolMode === 'select' && !store.polygon && (
                          <rect
                            x={minX + store.width - 1.3}
                            y={minZ + store.depth - 1.3}
                            width={2.2}
                            height={2.2}
                            rx={0.4}
                            fill="#a394ff"
                            stroke="#ffffff"
                            strokeWidth={0.35}
                            style={{ cursor: 'nwse-resize' }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              dragRef.current = {
                                kind: 'resize-store',
                                id: store.id,
                                anchorMinX: minX,
                                anchorMinZ: minZ,
                              };
                            }}
                          />
                        )}
                      </g>
                    );
                  })}

                  {/* Editable floor boundary vertex handles */}
                  {toolMode === 'edit-boundary' &&
                    activeBoundary.map((v, vi) => {
                      const next = activeBoundary[(vi + 1) % activeBoundary.length];
                      const mx = (v.x + next.x) / 2;
                      const mz = (v.z + next.z) / 2;
                      return (
                        <g key={`bv-${vi}`}>
                          <circle
                            cx={mx}
                            cy={mz}
                            r={0.95}
                            fill="#1e293b"
                            stroke="#fbbf24"
                            strokeWidth={0.25}
                            style={{ cursor: 'copy' }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              updateActiveFloor((floor) => {
                                const b = [...getFloorBoundary(floor)];
                                b.splice(vi + 1, 0, {
                                  x: roundMetre(mx, snapStep),
                                  z: roundMetre(mz, snapStep),
                                });
                                floor.boundary = b;
                              });
                            }}
                          />
                          <circle
                            cx={v.x}
                            cy={v.z}
                            r={1.3}
                            fill="#fbbf24"
                            stroke="#111827"
                            strokeWidth={0.35}
                            style={{ cursor: 'move' }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              dragRef.current = {
                                kind: 'move-boundary-vertex',
                                vertexIndex: vi,
                              };
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (activeBoundary.length <= 3) return;
                              updateActiveFloor((floor) => {
                                floor.boundary = getFloorBoundary(floor).filter(
                                  (_, i) => i !== vi,
                                );
                              });
                            }}
                          />
                        </g>
                      );
                    })}

                  {/* Connectors */}
                  {activeFloor.connectors.map((conn) => {
                    const isSel = selected?.type === 'connector' && selected.id === conn.id;
                    const hasErr = errorEntityIds.has(conn.id);
                    const color =
                      conn.kind === 'lift'
                        ? '#38bdf8'
                        : conn.kind === 'escalator'
                          ? '#a78bfa'
                          : '#94a3b8';
                    return (
                      <g
                        key={conn.id}
                        style={{ cursor: toolMode === 'select' ? 'grab' : 'default' }}
                        onPointerDown={(e) => {
                          if (toolMode !== 'select') return;
                          e.stopPropagation();
                          setSelected({ type: 'connector', id: conn.id });
                          const pt = pointerToFloorPoint(e);
                          if (pt) {
                            dragRef.current = {
                              kind: 'move-connector',
                              id: conn.id,
                              offsetX: pt.x - conn.position.x,
                              offsetZ: pt.z - conn.position.z,
                            };
                          }
                        }}
                      >
                        <rect
                          x={conn.position.x - 1.8}
                          y={conn.position.z - 1.8}
                          width={3.6}
                          height={3.6}
                          rx={0.6}
                          fill={isSel ? '#312e81' : '#111827'}
                          stroke={hasErr ? '#f87171' : isSel ? '#fbbf24' : color}
                          strokeWidth={isSel || hasErr ? 0.65 : 0.45}
                        />
                        <text
                          x={conn.position.x}
                          y={conn.position.z + 0.15}
                          fill={color}
                          fontSize={1.55}
                          fontWeight={700}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          style={{ pointerEvents: 'none', userSelect: 'none' }}
                        >
                          {conn.kind === 'lift' ? 'L' : conn.kind === 'escalator' ? 'E' : 'S'}
                        </text>
                      </g>
                    );
                  })}

                  {/* Checkpoints */}
                  {activeFloor.checkpoints.map((cp) => {
                    const isSel = selected?.type === 'checkpoint' && selected.id === cp.id;
                    const hasErr = errorEntityIds.has(cp.id);
                    const color = hasErr ? '#f87171' : isSel ? '#10b981' : '#22d3ee';
                    return (
                      <g
                        key={cp.id}
                        style={{ cursor: toolMode === 'select' ? 'grab' : 'default' }}
                        onPointerDown={(e) => {
                          if (toolMode !== 'select') return;
                          e.stopPropagation();
                          setSelected({ type: 'checkpoint', id: cp.id });
                          const pt = pointerToFloorPoint(e);
                          if (pt) {
                            dragRef.current = {
                              kind: 'move-checkpoint',
                              id: cp.id,
                              offsetX: pt.x - cp.position.x,
                              offsetZ: pt.z - cp.position.z,
                            };
                          }
                        }}
                      >
                        <circle
                          cx={cp.position.x}
                          cy={cp.position.z}
                          r={isSel ? 2.5 : 2.0}
                          fill={color}
                          fillOpacity={0.25}
                          stroke={color}
                          strokeWidth={0.55}
                        />
                        <circle cx={cp.position.x} cy={cp.position.z} r={0.95} fill={color} />
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}

            {(viewMode === '3d' || viewMode === 'split') && (
              <div style={{ minWidth: 0, borderRadius: 14, overflow: 'hidden', border: '1px solid #2a3144' }}>
                <MallMap
                  mall={mall}
                  floorId={activeFloor.id}
                  selectedStoreId={selected?.type === 'store' ? selected.id : undefined}
                  selectedCheckpointId={selected?.type === 'checkpoint' ? selected.id : undefined}
                  selectedConnectorId={selected?.type === 'connector' ? selected.id : undefined}
                  onStoreSelect={(id) => setSelected({ type: 'store', id })}
                  onCheckpointSelect={(id) => setSelected({ type: 'checkpoint', id })}
                  onConnectorSelect={(id) => setSelected({ type: 'connector', id })}
                  onFloorRequest={(fid) => {
                    setActiveFloorId(fid);
                    setSelected(null);
                  }}
                  height={504}
                />
              </div>
            )}
          </div>

          {/* Right Inspector Panel */}
          <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={panelStyle}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong style={{ fontSize: 13 }}>Floor Settings ({activeFloor.id})</strong>
                <span style={{ fontSize: 11, color: '#94a3b8' }}>
                  {activeBoundary.length} boundary pts
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 78px', gap: 8, marginBottom: 8 }}>
                <div>
                  <label style={labelStyle}>Label</label>
                  <input
                    value={activeFloor.label}
                    onChange={(e) =>
                      updateActiveFloor((f) => {
                        f.label = e.target.value;
                      })
                    }
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Level</label>
                  <input
                    type="number"
                    value={activeFloor.level}
                    onChange={(e) =>
                      updateActiveFloor((f) => {
                        f.level = Number(e.target.value) || 1;
                      })
                    }
                    style={inputStyle}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={labelStyle}>Width (m)</label>
                  <input
                    type="number"
                    min={20}
                    max={250}
                    step={1}
                    value={activeFloor.width}
                    onChange={(e) =>
                      updateActiveFloor((f) => {
                        f.width = Math.max(10, Number(e.target.value) || 10);
                      })
                    }
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Depth (m)</label>
                  <input
                    type="number"
                    min={20}
                    max={250}
                    step={1}
                    value={activeFloor.depth}
                    onChange={(e) =>
                      updateActiveFloor((f) => {
                        f.depth = Math.max(10, Number(e.target.value) || 10);
                      })
                    }
                    style={inputStyle}
                  />
                </div>
              </div>
            </div>

            {selectedStore && (
              <div style={panelStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong style={{ fontSize: 13, color: '#c4b5fd' }}>
                    Store ({selectedStore.polygon ? `${selectedStore.polygon.length}-pt polygon` : 'rect'})
                  </strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      style={btnStyle()}
                      onClick={() => {
                        const copyId = makeUniqueId(`${activeFloor.id}-store`, allStoreIds);
                        const copyPoly = selectedStore.polygon?.map((p) => ({
                          x: clamp(p.x + 3, 0, activeFloor.width),
                          z: clamp(p.z + 3, 0, activeFloor.depth),
                        }));
                        const copy: PolygonStore = syncStoreRectFromPolygon({
                          ...selectedStore,
                          id: copyId,
                          name: `${selectedStore.name} Copy`,
                          center: {
                            x: clamp(selectedStore.center.x + 3, 2, activeFloor.width - 2),
                            z: clamp(selectedStore.center.z + 3, 2, activeFloor.depth - 2),
                          },
                          polygon: copyPoly,
                          entrance: selectedStore.entrance
                            ? {
                                x: clamp(selectedStore.entrance.x + 3, 1, activeFloor.width - 1),
                                z: clamp(selectedStore.entrance.z + 3, 1, activeFloor.depth - 1),
                              }
                            : undefined,
                        });
                        updateActiveFloor((f) => {
                          f.stores.push(copy);
                        });
                        setSelected({ type: 'store', id: copyId });
                      }}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      style={btnStyle(false, 'danger')}
                      onClick={() => {
                        updateActiveFloor((f) => {
                          f.stores = f.stores.filter((s) => s.id !== selectedStore.id);
                        });
                        setSelected(null);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div>
                    <label style={labelStyle}>Stable ID</label>
                    <input
                      value={selectedStore.id}
                      onChange={(e) => {
                        const nextId = e.target.value.trim();
                        if (!nextId) return;
                        updateActiveFloor((f) => {
                          const s = f.stores.find((item) => item.id === selectedStore.id);
                          if (s) s.id = nextId;
                        });
                        setSelected({ type: 'store', id: nextId });
                      }}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Store Name</label>
                    <input
                      value={selectedStore.name}
                      onChange={(e) =>
                        updateActiveFloor((f) => {
                          const s = f.stores.find((item) => item.id === selectedStore.id);
                          if (s) s.name = e.target.value;
                        })
                      }
                      style={inputStyle}
                    />
                  </div>

                  {!selectedStore.polygon && (
                    <button
                      type="button"
                      style={btnStyle()}
                      onClick={() =>
                        updateActiveFloor((f) => {
                          const idx = f.stores.findIndex((s) => s.id === selectedStore.id);
                          if (idx < 0) return;
                          f.stores[idx] = {
                            ...f.stores[idx],
                            polygon: getStorePolygon(f.stores[idx]),
                          };
                        })
                      }
                    >
                      Convert to Editable Polygon
                    </button>
                  )}

                  {/* Entrance point editor */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <label style={{ ...labelStyle, marginBottom: 0 }}>Walkable Entrance (m)</label>
                      {!selectedStore.entrance && (
                        <button
                          type="button"
                          style={{ ...btnStyle(), padding: '2px 7px', fontSize: 11 }}
                          onClick={() =>
                            updateActiveFloor((f) => {
                              const s = f.stores.find((item) => item.id === selectedStore.id);
                              if (s) {
                                s.entrance = {
                                  x: s.center.x,
                                  z: clamp(s.center.z + s.depth / 2 + 1.5, 1, f.depth - 1),
                                };
                              }
                            })
                          }
                        >
                          + Set
                        </button>
                      )}
                    </div>
                    {selectedStore.entrance && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <input
                          type="number"
                          step={0.5}
                          aria-label="Entrance X"
                          value={selectedStore.entrance.x}
                          onChange={(e) =>
                            updateActiveFloor((f) => {
                              const s = f.stores.find((item) => item.id === selectedStore.id);
                              if (s?.entrance) s.entrance.x = Number(e.target.value) || 0;
                            })
                          }
                          style={inputStyle}
                        />
                        <input
                          type="number"
                          step={0.5}
                          aria-label="Entrance Z"
                          value={selectedStore.entrance.z}
                          onChange={(e) =>
                            updateActiveFloor((f) => {
                              const s = f.stores.find((item) => item.id === selectedStore.id);
                              if (s?.entrance) s.entrance.z = Number(e.target.value) || 0;
                            })
                          }
                          style={inputStyle}
                        />
                      </div>
                    )}
                  </div>

                  {/* Bounding box / fallback rect display */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={labelStyle}>Center X (m)</label>
                      <input
                        type="number"
                        step={0.5}
                        disabled={Boolean(selectedStore.polygon)}
                        value={selectedStore.center.x}
                        onChange={(e) =>
                          updateActiveFloor((f) => {
                            const s = f.stores.find((item) => item.id === selectedStore.id);
                            if (s) s.center.x = Number(e.target.value) || 0;
                          })
                        }
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Center Z (m)</label>
                      <input
                        type="number"
                        step={0.5}
                        disabled={Boolean(selectedStore.polygon)}
                        value={selectedStore.center.z}
                        onChange={(e) =>
                          updateActiveFloor((f) => {
                            const s = f.stores.find((item) => item.id === selectedStore.id);
                            if (s) s.center.z = Number(e.target.value) || 0;
                          })
                        }
                        style={inputStyle}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {selectedCheckpoint && (
              <div style={panelStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong style={{ fontSize: 13, color: '#67e8f9' }}>Checkpoint Inspector</strong>
                  <button
                    type="button"
                    style={btnStyle(false, 'danger')}
                    onClick={() => {
                      updateActiveFloor((f) => {
                        f.checkpoints = f.checkpoints.filter((c) => c.id !== selectedCheckpoint.id);
                      });
                      setSelected(null);
                    }}
                  >
                    Delete
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div>
                    <label style={labelStyle}>Stable ID</label>
                    <input
                      value={selectedCheckpoint.id}
                      onChange={(e) => {
                        const nextId = e.target.value.trim();
                        if (!nextId) return;
                        updateActiveFloor((f) => {
                          const c = f.checkpoints.find((item) => item.id === selectedCheckpoint.id);
                          if (c) c.id = nextId;
                        });
                        setSelected({ type: 'checkpoint', id: nextId });
                      }}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Checkpoint Name</label>
                    <input
                      value={selectedCheckpoint.name}
                      onChange={(e) =>
                        updateActiveFloor((f) => {
                          const c = f.checkpoints.find((item) => item.id === selectedCheckpoint.id);
                          if (c) c.name = e.target.value;
                        })
                      }
                      style={inputStyle}
                    />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={labelStyle}>X (m)</label>
                      <input
                        type="number"
                        step={0.5}
                        value={selectedCheckpoint.position.x}
                        onChange={(e) =>
                          updateActiveFloor((f) => {
                            const c = f.checkpoints.find((item) => item.id === selectedCheckpoint.id);
                            if (c) c.position.x = Number(e.target.value) || 0;
                          })
                        }
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Z (m)</label>
                      <input
                        type="number"
                        step={0.5}
                        value={selectedCheckpoint.position.z}
                        onChange={(e) =>
                          updateActiveFloor((f) => {
                            const c = f.checkpoints.find((item) => item.id === selectedCheckpoint.id);
                            if (c) c.position.z = Number(e.target.value) || 0;
                          })
                        }
                        style={inputStyle}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {selectedConnector && (
              <div style={panelStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong style={{ fontSize: 13, color: '#fbbf24' }}>Connector Inspector</strong>
                  <button
                    type="button"
                    style={btnStyle(false, 'danger')}
                    onClick={() => {
                      const deletedId = selectedConnector.id;
                      commitMall((draft) => {
                        for (const f of draft.floors) {
                          f.connectors = f.connectors.filter((c) => c.id !== deletedId);
                          for (const c of f.connectors) {
                            c.connectsTo = c.connectsTo.filter((id) => id !== deletedId);
                          }
                        }
                        return draft;
                      });
                      setSelected(null);
                    }}
                  >
                    Delete
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div>
                    <label style={labelStyle}>Stable ID</label>
                    <input
                      value={selectedConnector.id}
                      onChange={(e) => {
                        const oldId = selectedConnector.id;
                        const nextId = e.target.value.trim();
                        if (!nextId) return;
                        commitMall((draft) => {
                          for (const f of draft.floors) {
                            for (const c of f.connectors) {
                              if (c.id === oldId) c.id = nextId;
                              c.connectsTo = c.connectsTo.map((id) => (id === oldId ? nextId : id));
                            }
                          }
                          return draft;
                        });
                        setSelected({ type: 'connector', id: nextId });
                      }}
                      style={inputStyle}
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Kind</label>
                    <select
                      value={selectedConnector.kind}
                      onChange={(e) =>
                        updateActiveFloor((f) => {
                          const c = f.connectors.find((item) => item.id === selectedConnector.id);
                          if (c) c.kind = e.target.value as Connector['kind'];
                        })
                      }
                      style={inputStyle}
                    >
                      <option value="escalator">Escalator</option>
                      <option value="lift">Lift</option>
                      <option value="stairs">Stairs</option>
                    </select>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={labelStyle}>X (m)</label>
                      <input
                        type="number"
                        step={0.5}
                        value={selectedConnector.position.x}
                        onChange={(e) =>
                          updateActiveFloor((f) => {
                            const c = f.connectors.find((item) => item.id === selectedConnector.id);
                            if (c) c.position.x = Number(e.target.value) || 0;
                          })
                        }
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Z (m)</label>
                      <input
                        type="number"
                        step={0.5}
                        value={selectedConnector.position.z}
                        onChange={(e) =>
                          updateActiveFloor((f) => {
                            const c = f.connectors.find((item) => item.id === selectedConnector.id);
                            if (c) c.position.z = Number(e.target.value) || 0;
                          })
                        }
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    style={btnStyle()}
                    onClick={() => handleMirrorConnectorShaft(selectedConnector)}
                  >
                    Mirror Vertical Shaft to All Floors
                  </button>

                  <div>
                    <label style={labelStyle}>Connects To ({selectedConnector.connectsTo.length})</label>
                    <div
                      style={{
                        maxHeight: 130,
                        overflowY: 'auto',
                        background: '#0e121b',
                        border: '1px solid #2b3347',
                        borderRadius: 8,
                        padding: 6,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      {otherFloorConnectors.length === 0 ? (
                        <span style={{ fontSize: 11.5, color: '#64748b' }}>
                          No connectors on other floors yet.
                        </span>
                      ) : (
                        otherFloorConnectors.map(({ floorLabel, connector: target }) => {
                          const checked = selectedConnector.connectsTo.includes(target.id);
                          return (
                            <label
                              key={target.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 12,
                                cursor: 'pointer',
                                color: checked ? '#f8fafc' : '#94a3b8',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const link = e.target.checked;
                                  commitMall((draft) => {
                                    const all = draft.floors.flatMap((f) => f.connectors);
                                    const src = all.find((c) => c.id === selectedConnector.id);
                                    const dst = all.find((c) => c.id === target.id);
                                    if (!src || !dst) return draft;
                                    if (link) {
                                      if (!src.connectsTo.includes(dst.id)) src.connectsTo.push(dst.id);
                                      if (!dst.connectsTo.includes(src.id)) dst.connectsTo.push(src.id);
                                    } else {
                                      src.connectsTo = src.connectsTo.filter((id) => id !== dst.id);
                                      dst.connectsTo = dst.connectsTo.filter((id) => id !== src.id);
                                    }
                                    return draft;
                                  });
                                }}
                              />
                              <span>
                                {floorLabel}: {target.id} ({target.kind})
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {!selected && (
              <div style={{ ...panelStyle, fontSize: 12.5, color: '#94a3b8', lineHeight: 1.45 }}>
                Click any store, checkpoint, or connector to edit properties or drag polygon vertices. Switch to <strong>Floor Boundary</strong> to reshape the outer mall silhouette.
              </div>
            )}

            {validation.issues.length > 0 && (
              <div style={panelStyle}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fca5a5', marginBottom: 6 }}>
                  Validation Issues ({validation.issues.length})
                </div>
                <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {validation.issues.slice(0, 8).map((issue, idx) => (
                    <li
                      key={`${issue.code}-${idx}`}
                      style={{ color: issue.severity === 'error' ? '#fca5a5' : '#fde68a' }}
                    >
                      {issue.message}
                    </li>
                  ))}
                  {validation.issues.length > 8 && (
                    <li style={{ color: '#94a3b8' }}>+{validation.issues.length - 8} more issues</li>
                  )}
                </ul>
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
