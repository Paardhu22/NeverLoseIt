import { lazy, Suspense, useMemo, useState, type CSSProperties } from 'react';
import type { Mall, MallRoute } from '@never-lose-it/recovery-logic';
import { FallbackFloorSvg, WebGLErrorBoundary } from './FallbackFloorSvg';
import type { CameraViewMode } from './scene/CameraRig';
import { usePrefersReducedMotion } from './scene/usePrefersReducedMotion';

const MallCanvas = lazy(() => import('./scene/MallCanvas'));

export type MallMapProps = {
  mall: Mall;
  floorId: string;
  selectedStoreId?: string;
  raiseStoreFocus?: boolean;
  selectedCheckpointId?: string;
  route?: MallRoute;
  onStoreSelect: (id: string) => void;
  onCheckpointSelect: (id: string) => void;
  // Optional non-breaking enhancements for richer integration
  highlightedCheckpointIds?: string[];
  selectedConnectorId?: string;
  onConnectorSelect?: (id: string) => void;
  onFloorRequest?: (floorId: string) => void;
  routeProgress?: number;
  showConnectors?: boolean;
  showGrid?: boolean;
  height?: number | string;
  className?: string;
};

function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

export function MallMap({
  mall,
  floorId,
  selectedStoreId,
  raiseStoreFocus,
  selectedCheckpointId,
  route,
  onStoreSelect,
  onCheckpointSelect,
  highlightedCheckpointIds,
  selectedConnectorId,
  onConnectorSelect,
  onFloorRequest,
  routeProgress,
  showConnectors = true,
  showGrid = true,
  height = '100%',
  className,
}: MallMapProps) {
  const [viewMode, setViewMode] = useState<CameraViewMode>('isometric');
  const [resetCounter, setResetCounter] = useState(0);
  const [zoomStep, setZoomStep] = useState({ delta: 0, counter: 0 });
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() =>
    detectWebGLSupport(),
  );
  const reducedMotion = usePrefersReducedMotion();

  const floor = useMemo(
    () => mall.floors.find((f) => f.id === floorId),
    [mall.floors, floorId],
  );

  const resolvedHeight = typeof height === 'number' ? `${height}px` : height;

  if (!floor) {
    return (
      <div
        role="region"
        aria-label="Mall 3D map"
        className={className}
        style={{
          width: '100%',
          height: resolvedHeight,
          margin: 0,
          padding: 0,
          background: '#000000',
          color: '#cbd5e1',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <p style={{ margin: 0 }}>Floor unavailable.</p>
      </div>
    );
  }

  const fallbackView = (
    <FallbackFloorSvg
      floor={floor}
      selectedStoreId={selectedStoreId}
      selectedCheckpointId={selectedCheckpointId}
      selectedConnectorId={selectedConnectorId}
      highlightedCheckpointIds={highlightedCheckpointIds}
      route={route}
      showConnectors={showConnectors}
      onStoreSelect={onStoreSelect}
      onCheckpointSelect={onCheckpointSelect}
      onConnectorSelect={onConnectorSelect}
    />
  );

  const hudButtonStyle = (active = false): CSSProperties => ({
    background: active ? 'rgba(255, 255, 255, 0.92)' : 'rgba(20, 22, 28, 0.86)',
    color: active ? '#0f172a' : '#f1f5f9',
    border: `1px solid ${active ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.2)'}`,
    borderRadius: 8,
    minWidth: 32,
    minHeight: 32,
    padding: '6px 10px',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    lineHeight: 1.1,
    backdropFilter: 'blur(8px)',
  });

  const selectedStoreName = selectedStoreId
    ? floor.stores.find((s) => s.id === selectedStoreId)?.name
    : undefined;
  const selectedCheckpointName = selectedCheckpointId
    ? floor.checkpoints.find((c) => c.id === selectedCheckpointId)?.name
    : undefined;

  return (
    <section
      aria-label={`${mall.name} ${floor.label} interactive 3D map`}
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: resolvedHeight,
        margin: 0,
        padding: 0,
        overflow: 'hidden',
        border: 'none',
        borderRadius: 0,
        boxShadow: 'none',
        background: '#000000',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
      }}
    >
      {/* Screen-reader live region announcing floor & selection changes without visual HUD clutter */}
      <div
        role="status"
        aria-live="polite"
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          padding: 0,
          margin: -1,
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
          border: 0,
        }}
      >
        {`${floor.label}${selectedStoreName ? `, selected store ${selectedStoreName}` : ''}${selectedCheckpointName ? `, selected checkpoint ${selectedCheckpointName}` : ''}`}
      </div>

      {/* Architectural miniature floating on pure #000000 canvas */}
      {webglAvailable ? (
        <WebGLErrorBoundary fallback={fallbackView}>
          <Suspense fallback={fallbackView}>
            <MallCanvas
              onContextLost={()=>setWebglAvailable(false)}
              mall={mall}
              floor={floor}
              selectedStoreId={selectedStoreId}
              raiseStoreFocus={raiseStoreFocus}
              selectedCheckpointId={selectedCheckpointId}
              selectedConnectorId={selectedConnectorId}
              highlightedCheckpointIds={highlightedCheckpointIds}
              route={route}
              routePlaying={!reducedMotion}
              routeProgress={routeProgress}
              reducedMotion={reducedMotion}
              showConnectors={showConnectors}
              showGrid={showGrid}
              viewMode={viewMode}
              resetCounter={resetCounter}
              zoomStep={zoomStep}
              onStoreSelect={onStoreSelect}
              onCheckpointSelect={onCheckpointSelect}
              onConnectorSelect={onConnectorSelect}
              onFloorRequest={onFloorRequest}
            />
          </Suspense>
        </WebGLErrorBoundary>
      ) : (
        fallbackView
      )}

      {/* Essential Camera Controls Only */}
      <div
        role="toolbar"
        aria-label="Map view controls"
        style={{
          position: 'absolute',
          top: 12,
          right: 12,
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          gap: 5,
        }}
      >
        <button
          type="button"
          aria-pressed={viewMode === 'isometric'}
          aria-label="Isometric 3D view"
          onClick={() => setViewMode('isometric')}
          style={hudButtonStyle(viewMode === 'isometric')}
        >
          Isometric
        </button>
        <button
          type="button"
          aria-pressed={viewMode === 'top'}
          aria-label="Top-down map view"
          onClick={() => setViewMode('top')}
          style={hudButtonStyle(viewMode === 'top')}
        >
          Top
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => setZoomStep((z) => ({ delta: -1, counter: z.counter + 1 }))}
          style={hudButtonStyle(false)}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => setZoomStep((z) => ({ delta: 1, counter: z.counter + 1 }))}
          style={hudButtonStyle(false)}
        >
          −
        </button>
        <button
          type="button"
          aria-label="Reset camera view"
          onClick={() => setResetCounter((c) => c + 1)}
          style={hudButtonStyle(false)}
        >
          Reset
        </button>
      </div>
    </section>
  );
}
