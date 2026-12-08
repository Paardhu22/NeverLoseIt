import { Component, type ReactNode } from 'react';
import type { MallRoute } from '@never-lose-it/recovery-logic';
import {
  getFloorBoundary,
  getPolygonVisualCenter,
  getStorePolygon,
  type PolygonFloor,
} from './geometry';

export type FallbackFloorSvgProps = {
  floor: PolygonFloor;
  selectedStoreId?: string;
  selectedCheckpointId?: string;
  selectedConnectorId?: string;
  highlightedCheckpointIds?: string[];
  route?: MallRoute;
  showConnectors?: boolean;
  onStoreSelect: (id: string) => void;
  onCheckpointSelect: (id: string) => void;
  onConnectorSelect?: (id: string) => void;
};

const PASTEL_FILLS = ['#f4bfd0', '#bce5d0', '#d8c5f5', '#f7e1b8', '#badaf7', '#f7cbb2'];

export function FallbackFloorSvg({
  floor,
  selectedStoreId,
  selectedCheckpointId,
  selectedConnectorId,
  highlightedCheckpointIds,
  route,
  showConnectors = true,
  onStoreSelect,
  onCheckpointSelect,
  onConnectorSelect,
}: FallbackFloorSvgProps) {
  const highlightedSet = new Set(highlightedCheckpointIds ?? []);
  const activeSegments =
    route?.segments.filter((seg) => seg.floorId === floor.id) ?? [];

  const pad = 4;
  const boundaryPts = getFloorBoundary(floor)
    .map((p) => `${p.x},${p.z}`)
    .join(' ');

  return (
    <svg
      role="group"
      aria-label={`Interactive floorplan for ${floor.label}`}
      viewBox={`${-pad} ${-pad} ${floor.width + pad * 2} ${floor.depth + pad * 2}`}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        background: '#000000',
      }}
    >
      {/* Irregular warm ivory stone floorplate */}
      <polygon
        points={boundaryPts}
        fill="#f7f4ed"
        stroke="#d8d2c6"
        strokeWidth={0.65}
      />

      {/* Connected polygon pastel stores */}
      {floor.stores.map((store, idx) => {
        const isSelected = store.id === selectedStoreId;
        const poly = getStorePolygon(store);
        const pts = poly.map((p) => `${p.x},${p.z}`).join(' ');
        const center = getPolygonVisualCenter(poly).point;
        return (
          <g
            key={store.id}
            role="button"
            tabIndex={0}
            aria-pressed={isSelected}
            aria-label={`Store ${store.name}`}
            style={{ cursor: 'pointer' }}
            onClick={() => onStoreSelect(store.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onStoreSelect(store.id);
              }
            }}
          >
            <polygon
              points={pts}
              fill={isSelected ? '#c7d2fe' : PASTEL_FILLS[idx % PASTEL_FILLS.length]}
              stroke={isSelected ? '#4f46e5' : '#9c9488'}
              strokeWidth={isSelected ? 0.7 : 0.35}
            />
            <text
              x={center.x}
              textLength={store.name.length > 16 ? 18 : undefined}
              lengthAdjust="spacingAndGlyphs"
              y={center.z}
              fill="#111827"
              fontSize={2.0}
              fontWeight={700}
              textAnchor="middle"
              dominantBaseline="middle"
              style={{ pointerEvents: 'none', userSelect: 'none' }}
            >
              {store.name}
            </text>
          </g>
        );
      })}

      {/* Active route segments */}
      {activeSegments.map((seg, idx) => {
        if (seg.points.length < 2) return null;
        const pts = seg.points.map((p) => `${p.x},${p.z}`).join(' ');
        return (
          <g key={`route-${idx}`}>
            <polyline
              points={pts}
              fill="none"
              stroke="#ffffff"
              strokeWidth={2.0}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={pts}
              fill="none"
              stroke="#2563eb"
              strokeWidth={1.0}
              strokeDasharray="2 1.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      })}

      {/* Connectors */}
      {showConnectors &&
        floor.connectors.map((conn) => {
          const isSelected = conn.id === selectedConnectorId;
          const color =
            conn.kind === 'lift'
              ? '#3b82f6'
              : conn.kind === 'escalator'
                ? '#6366f1'
                : '#64748b';
          return (
            <g
              key={conn.id}
              role={onConnectorSelect ? 'button' : undefined}
              tabIndex={onConnectorSelect ? 0 : undefined}
              aria-label={conn.name ?? `${conn.kind} ${conn.id}`}
              aria-pressed={onConnectorSelect ? isSelected : undefined}
              onKeyDown={(event) => {
                if (onConnectorSelect && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault();
                  onConnectorSelect(conn.id);
                }
              }}
              style={{ cursor: onConnectorSelect ? 'pointer' : 'default' }}
              onClick={() => onConnectorSelect?.(conn.id)}
            >
              <rect
                x={conn.position.x - 1.6}
                y={conn.position.z - 1.6}
                width={3.2}
                height={3.2}
                rx={0.55}
                fill="#ffffff"
                stroke={isSelected ? '#2563eb' : color}
                strokeWidth={0.45}
              />
              <text
                x={conn.position.x}
                y={conn.position.z + 0.15}
                fill={color}
                fontSize={1.45}
                fontWeight={700}
                textAnchor="middle"
                dominantBaseline="middle"
                style={{ pointerEvents: 'none' }}
              >
                {conn.kind === 'lift' ? 'L' : conn.kind === 'escalator' ? 'E' : 'S'}
              </text>
            </g>
          );
        })}

      {/* Checkpoints */}
      {floor.checkpoints.map((cp) => {
        const isSelected = cp.id === selectedCheckpointId;
        const isDestination = route?.checkpointId === cp.id;
        const isHighlighted = highlightedSet.has(cp.id);
        const color =
          isSelected || isDestination
            ? '#059669'
            : isHighlighted
              ? '#d97706'
              : '#0d9488';
        return (
          <g
            key={cp.id}
            role="button"
            tabIndex={0}
            aria-pressed={isSelected}
            aria-label={`Checkpoint ${cp.name}`}
            style={{ cursor: 'pointer' }}
            onClick={() => onCheckpointSelect(cp.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onCheckpointSelect(cp.id);
              }
            }}
          >
            <circle
              cx={cp.position.x}
              cy={cp.position.z}
              r={isSelected || isDestination ? 2.4 : 1.9}
              fill={color}
              fillOpacity={0.2}
              stroke={color}
              strokeWidth={0.5}
            />
            <circle cx={cp.position.x} cy={cp.position.z} r={0.95} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}

type BoundaryProps = {
  fallback: ReactNode;
  children: ReactNode;
};

type BoundaryState = {
  hasError: boolean;
};

export class WebGLErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}
