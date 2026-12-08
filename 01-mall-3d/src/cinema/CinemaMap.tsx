/**
 * Reusable interactive 3D CinemaMap for Lexus IMAX Multiplex (f4-imax).
 * 3D theatre rendering, seating geometry & camera rig adapted from
 * Codrops CinemaSeatPreview (MIT License, Copyright 2009 - 2026 Codrops).
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Canvas } from '@react-three/fiber';
import { WebGLErrorBoundary } from '../FallbackFloorSvg';
import { CinemaCameraRig } from './CinemaCameraRig';
import { CinemaCheckpoints } from './CinemaCheckpoints';
import { CinemaRoom } from './CinemaRoom';
import { CinemaRoutePath } from './CinemaRoutePath';
import { CinemaSeats } from './CinemaSeats';
import { FallbackCinemaSvg } from './FallbackCinemaSvg';
import { computeCinemaAisleRoute, createDefaultCinemaLayout } from './layout';
import type {
  CinemaCheckpoint,
  CinemaLayout,
  CinemaLayoutConfig,
  CinemaRoute,
  CinemaSeat,
  CinemaViewMode,
  CinemaZoneId,
} from './types';

export type CinemaMapProps = {
  /** Custom prebuilt layout. If omitted, built from `layoutConfig` (default 12×16 f4-imax). */
  layout?: CinemaLayout;
  /** Lightweight layout configuration (rows, seatsPerRow, venueId, IDs). */
  layoutConfig?: CinemaLayoutConfig;
  /** Controlled selected seat ID (e.g. "f4-imax-F08"). */
  selectedSeatId?: string;
  /** Controlled selected checkpoint ID (e.g. "f4-imax-cp-fl"). */
  selectedCheckpointId?: string;
  /** Called when a visitor clicks a seat. */
  onSeatSelect?: (seat: CinemaSeat, assignedCheckpoint: CinemaCheckpoint) => void;
  /** Called when a visitor clicks one of the 4 corner checkpoints. */
  onCheckpointSelect?: (checkpoint: CinemaCheckpoint) => void;
  /** Optional callback to return to the parent mall floor view (f4). */
  onExitCinema?: () => void;
  /** Optional callback to jump directly to another mall floor from inside cinema view. */
  onFloorSelect?: (floorId: string) => void;
  /** Optional list of mall floors to show in a compact floor switcher when wired by host app. */
  availableFloors?: Array<{ id: string; label: string }>;
  /** Initial camera mode: 'perspective' | 'overhead' | 'seat'. Defaults to 'perspective'. */
  initialViewMode?: CinemaViewMode;
  /** Optional lightweight video URL for screen playback (falls back to animated IMAX reel). */
  videoUrl?: string;
  /** Start screen playback automatically (default true). */
  autoPlayMovie?: boolean;
  height?: number | string;
  className?: string;
};

function hasWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

export function CinemaMap({
  layout: providedLayout,
  layoutConfig,
  selectedSeatId: controlledSeatId,
  selectedCheckpointId: controlledCheckpointId,
  onSeatSelect,
  onCheckpointSelect,
  onExitCinema,
  onFloorSelect,
  availableFloors,
  initialViewMode = 'perspective',
  videoUrl,
  autoPlayMovie = true,
  height = '100%',
  className,
}: CinemaMapProps) {
  const layout = useMemo(
    () => providedLayout ?? createDefaultCinemaLayout(layoutConfig),
    [
      providedLayout,
      layoutConfig?.venueId,
      layoutConfig?.venueName,
      layoutConfig?.floorId,
      layoutConfig?.rows,
      layoutConfig?.seatsPerRow,
      layoutConfig?.seatPitch,
      layoutConfig?.rowPitch,
      layoutConfig?.rowRise,
      layoutConfig?.centerAisleWidth,
      layoutConfig?.sideAisleWidth,
      layoutConfig?.seatIdPrefix,
      layoutConfig?.checkpointIdPrefix,
    ],
  );

  const [uncontrolledSeatId, setUncontrolledSeatId] = useState<string | undefined>();
  const [uncontrolledCheckpointId, setUncontrolledCheckpointId] = useState<string | undefined>();
  const [hoveredSeatId, setHoveredSeatId] = useState<string | null>(null);
  const [hoveredCheckpointId, setHoveredCheckpointId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<CinemaViewMode>(initialViewMode);
  const [moviePlaying, setMoviePlaying] = useState<boolean>(autoPlayMovie);
  const [routePlaying, setRoutePlaying] = useState<boolean>(true);
  const [resetCounter, setResetCounter] = useState(0);
  const [webglOk, setWebglOk] = useState<boolean>(() => hasWebGL());
  const [entered, setEntered] = useState(false);

  // Smooth fade/scale entrance transition when opening CinemaMap from the mall
  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // Accessible Escape key exit back to parent mall floor
  useEffect(() => {
    if (!onExitCinema) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onExitCinema();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onExitCinema]);

  const selectedSeatId = controlledSeatId ?? uncontrolledSeatId;
  const selectedCheckpointId = controlledCheckpointId ?? uncontrolledCheckpointId;

  const selectedSeat = useMemo(
    () => layout.seats.find((s) => s.id === selectedSeatId),
    [layout.seats, selectedSeatId],
  );

  const selectedCheckpoint = useMemo(
    () => layout.checkpoints.find((c) => c.id === selectedCheckpointId),
    [layout.checkpoints, selectedCheckpointId],
  );

  // Assigned checkpoint & active recovery zone derive from selected seat (or selected checkpoint)
  const assignedCheckpointId = selectedSeat?.checkpointId;
  const effectiveCheckpointId = selectedCheckpointId ?? assignedCheckpointId;
  const activeZoneId: CinemaZoneId | null =
    selectedSeat?.zoneId ?? selectedCheckpoint?.zoneId ?? null;

  const activeZone = useMemo(
    () => layout.zones.find((z) => z.id === activeZoneId),
    [layout.zones, activeZoneId],
  );

  const activeCheckpoint = useMemo(
    () => layout.checkpoints.find((c) => c.id === effectiveCheckpointId),
    [layout.checkpoints, effectiveCheckpointId],
  );

  const route: CinemaRoute | null = useMemo(() => {
    if (!selectedSeat) return null;
    return computeCinemaAisleRoute(layout, selectedSeat.id, effectiveCheckpointId);
  }, [layout, selectedSeat, effectiveCheckpointId]);

  useEffect(() => {
    if (route) setRoutePlaying(true);
  }, [route?.seatId, route?.checkpointId]);

  const handleSeatSelect = (seat: CinemaSeat) => {
    const assigned = layout.checkpoints.find((c) => c.id === seat.checkpointId)!;
    if (controlledSeatId === undefined) setUncontrolledSeatId(seat.id);
    if (controlledCheckpointId === undefined) setUncontrolledCheckpointId(assigned.id);
    onSeatSelect?.(seat, assigned);
  };

  const handleCheckpointSelect = (checkpoint: CinemaCheckpoint) => {
    if (controlledCheckpointId === undefined) setUncontrolledCheckpointId(checkpoint.id);
    onCheckpointSelect?.(checkpoint);
  };

  const hudBtn = (active = false): CSSProperties => ({
    background: active ? 'rgba(103, 85, 199, 0.94)' : 'rgba(15, 19, 32, 0.86)',
    color: '#f8fafc',
    border: `1px solid ${active ? '#a394ff' : 'rgba(148, 163, 184, 0.28)'}`,
    borderRadius: 9,
    padding: '6px 10px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    lineHeight: 1.1,
    backdropFilter: 'blur(8px)',
  });

  const fallbackView = (
    <FallbackCinemaSvg
      layout={layout}
      selectedSeatId={selectedSeatId}
      selectedCheckpointId={effectiveCheckpointId}
      activeZoneId={activeZoneId}
      route={route}
      onSeatSelect={handleSeatSelect}
      onCheckpointSelect={handleCheckpointSelect}
    />
  );

  return (
    <section
      aria-label={`${layout.venueName} interactive 3D cinema recovery map`}
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: typeof height === 'number' ? `${height}px` : height,
        minHeight: 340,
        overflow: 'hidden',
        background: '#000000',
        opacity: entered ? 1 : 0,
        transform: entered ? 'scale(1)' : 'scale(0.985)',
        transition: 'opacity 260ms ease-out, transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
      }}
    >
      {/* 3D Auditorium Viewport */}
      {webglOk ? (
        <WebGLErrorBoundary fallback={fallbackView}>
          <Canvas
            dpr={[1, 2]}
            camera={{
              fov: 46,
              near: 0.25,
              far: 200,
              position: [0, 14.5, layout.hallDepth + 3.5],
            }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => {
              gl.domElement.addEventListener(
                'webglcontextlost',
                (ev) => {
                  ev.preventDefault();
                  setWebglOk(false);
                },
                false,
              );
            }}
          >
            <color attach="background" args={['#090c14']} />
            <fog attach="fog" args={['#090c14', 44, 105]} />

            {/* Balanced cinema ambient + warm architectural fill */}
            <ambientLight intensity={0.62} color="#cbd5e1" />
            <hemisphereLight args={['#a5b4fc', '#0f172a', 0.45]} />
            <directionalLight position={[12, 24, 22]} intensity={0.55} color="#fde68a" />
            <directionalLight position={[-12, 18, 8]} intensity={0.35} color="#93c5fd" />

            <CinemaCameraRig
              layout={layout}
              viewMode={viewMode}
              selectedSeat={selectedSeat}
              resetCounter={resetCounter}
            />

            <CinemaRoom
              layout={layout}
              activeZoneId={activeZoneId}
              moviePlaying={moviePlaying}
              videoUrl={videoUrl}
            />

            <CinemaSeats
              layout={layout}
              selectedSeatId={selectedSeatId}
              hoveredSeatId={hoveredSeatId}
              activeZoneId={activeZoneId}
              onSeatSelect={handleSeatSelect}
              onSeatHoverChange={setHoveredSeatId}
            />

            <CinemaCheckpoints
              checkpoints={layout.checkpoints}
              assignedCheckpointId={assignedCheckpointId}
              selectedCheckpointId={effectiveCheckpointId}
              hoveredCheckpointId={hoveredCheckpointId}
              onCheckpointSelect={handleCheckpointSelect}
              onCheckpointHoverChange={setHoveredCheckpointId}
            />

            {route && (
              <CinemaRoutePath
                route={route}
                color={activeZone?.glowColor ?? '#38bdf8'}
                playing={routePlaying}
              />
            )}
          </Canvas>
        </WebGLErrorBoundary>
      ) : (
        fallbackView
      )}

      {/* Top-Left Venue Header */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          maxWidth: 'calc(100% - 260px)',
        }}
      >
        {onExitCinema && (
          <button
            type="button"
            aria-label="Return to mall Floor 4"
            onClick={onExitCinema}
            style={{
              ...hudBtn(false),
              padding: '8px 12px',
              background: 'rgba(18, 22, 34, 0.92)',
              borderColor: 'rgba(163, 148, 255, 0.45)',
            }}
          >
            ← Back to Mall
          </button>
        )}
        {availableFloors && availableFloors.length > 0 && onFloorSelect && (
          <div
            role="group"
            aria-label="Jump to mall floor"
            style={{ display: 'flex', gap: 4 }}
          >
            {availableFloors.map((fl) => (
              <button
                key={fl.id}
                type="button"
                aria-label={`Switch to ${fl.label}`}
                onClick={() => onFloorSelect(fl.id)}
                style={{ ...hudBtn(fl.id === layout.floorId), padding: '7px 9px' }}
              >
                {fl.label.replace(/^Floor\s+/i, 'F')}
              </button>
            ))}
          </div>
        )}
        <div
          style={{
            background: 'rgba(13, 17, 28, 0.86)',
            border: '1px solid rgba(148, 163, 184, 0.24)',
            borderRadius: 12,
            padding: '7px 11px',
            backdropFilter: 'blur(8px)',
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc', lineHeight: 1.2 }}>
            {layout.venueName}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
            {layout.rows} rows × {layout.seatsPerRow} seats · 4 recovery zones
          </div>
        </div>
      </div>

      {/* Top-Right Camera & Screen Controls */}
      <div
        role="toolbar"
        aria-label="Cinema view controls"
        style={{
          position: 'absolute',
          top: 12,
          right: 12,
          zIndex: 10,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          gap: 6,
        }}
      >
        <button
          type="button"
          aria-pressed={viewMode === 'perspective'}
          onClick={() => setViewMode('perspective')}
          style={hudBtn(viewMode === 'perspective')}
        >
          3D Hall
        </button>
        <button
          type="button"
          aria-pressed={viewMode === 'overhead'}
          onClick={() => setViewMode('overhead')}
          style={hudBtn(viewMode === 'overhead')}
        >
          Overhead
        </button>
        <button
          type="button"
          aria-pressed={viewMode === 'seat'}
          onClick={() => setViewMode('seat')}
          style={hudBtn(viewMode === 'seat')}
        >
          Seat POV
        </button>
        <button
          type="button"
          aria-pressed={moviePlaying}
          onClick={() => setMoviePlaying((p) => !p)}
          style={hudBtn(false)}
        >
          {moviePlaying ? 'Pause Screen' : 'Play Screen'}
        </button>
        <button
          type="button"
          onClick={() => setResetCounter((c) => c + 1)}
          style={hudBtn(false)}
        >
          Reset
        </button>
      </div>

      {/* Bottom HUD: Recovery Zone Legend + Active Seat / Aisle Route Guidance */}
      <div
        style={{
          position: 'absolute',
          bottom: 12,
          left: 12,
          right: 12,
          zIndex: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        {/* Selected seat & animated route banner */}
        {(selectedSeat || activeCheckpoint) && (
          <div
            role="status"
            aria-live="polite"
            style={{
              pointerEvents: 'auto',
              background: 'rgba(13, 18, 32, 0.92)',
              border: `1px solid ${activeZone?.color ?? '#38bdf8'}88`,
              borderRadius: 12,
              padding: '9px 12px',
              backdropFilter: 'blur(10px)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ minWidth: 0, flex: '1 1 240px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 7 }}>
                {selectedSeat && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 999,
                      background: `${activeZone?.color ?? '#38bdf8'}26`,
                      color: activeZone?.glowColor ?? '#e0f2fe',
                      border: `1px solid ${activeZone?.color ?? '#38bdf8'}66`,
                    }}
                  >
                    Seat {selectedSeat.label} ({selectedSeat.id})
                  </span>
                )}
                {activeCheckpoint && (
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: '#f8fafc' }}>
                    → {activeCheckpoint.name}
                  </span>
                )}
                {route && (
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>
                    · {route.distanceMetres}m via aisles
                  </span>
                )}
              </div>
              {route && (
                <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4, lineHeight: 1.35 }}>
                  {route.instruction}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {route && (
                <button
                  type="button"
                  onClick={() => setRoutePlaying((p) => !p)}
                  style={hudBtn(false)}
                >
                  {routePlaying ? 'Pause Route' : 'Play Route'}
                </button>
              )}
              {selectedSeat && viewMode !== 'seat' && (
                <button
                  type="button"
                  onClick={() => setViewMode('seat')}
                  style={hudBtn(true)}
                >
                  Preview Seat View
                </button>
              )}
              {selectedSeat && controlledSeatId === undefined && (
                <button
                  type="button"
                  onClick={() => {
                    setUncontrolledSeatId(undefined);
                    setUncontrolledCheckpointId(undefined);
                    if (viewMode === 'seat') setViewMode('perspective');
                  }}
                  style={hudBtn(false)}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* 4 Colour-Coded Recovery Zone Legend & Quick Corner Checkpoint Buttons */}
        <div
          style={{
            pointerEvents: 'auto',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {layout.zones.map((zone) => {
            const cp = layout.checkpoints.find((c) => c.id === zone.checkpointId);
            const active = activeZoneId === zone.id;
            return (
              <button
                key={zone.id}
                type="button"
                aria-pressed={active}
                onClick={() => cp && handleCheckpointSelect(cp)}
                style={{
                  background: active ? `${zone.color}33` : 'rgba(13, 17, 28, 0.84)',
                  color: active ? '#ffffff' : '#cbd5e1',
                  border: `1px solid ${active ? zone.glowColor : `${zone.color}55`}`,
                  borderRadius: 999,
                  padding: '4px 10px',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  backdropFilter: 'blur(8px)',
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: zone.color,
                    boxShadow: active ? `0 0 8px ${zone.glowColor}` : undefined,
                  }}
                />
                <span>{zone.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
