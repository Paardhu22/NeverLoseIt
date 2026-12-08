import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Checkpoint, Mall, MallRoute, Point } from '@never-lose-it/recovery-logic';
import { ASSET_CATALOG } from '../assets';
import {
  clamp,
  distance2D,
  getFloorBoundary,
  getPolygonVisualCenter,
  getStoreBounds,
  getStorePolygon,
  isPointInsideStore,
  type PolygonFloor,
} from '../geometry';
import { Floor1Interiors } from '../interiors/floor-1';
import { Floor2Interiors, type ItemKind } from '../interiors/floor-2';
import { Floor3Interiors } from '../interiors/floor-3';
import { CommonAreaProps, type DetailLevel } from '../interiors/shared';
import { CameraRig, type CameraViewMode } from './CameraRig';
import { CheckpointMarker } from './CheckpointMarker';
import { ConnectorMesh } from './ConnectorMesh';
import { RoutePath } from './RoutePath';
import { buildPolygonExtrudeGeometry, StoreMesh } from './StoreMesh';
import { getFloorGridTexture, type FloorPatternStyle } from './textures';

export type MallSceneProps = {
  mall: Mall;
  floor: PolygonFloor;
  selectedStoreId?: string;
  raiseStoreFocus?: boolean;
  selectedCheckpointId?: string;
  selectedConnectorId?: string;
  highlightedCheckpointIds?: string[];
  route?: MallRoute;
  routePlaying: boolean;
  routeProgress?: number;
  reducedMotion?: boolean;
  showConnectors: boolean;
  showGrid: boolean;
  viewMode: CameraViewMode;
  resetCounter: number;
  zoomStep: { delta: number; counter: number };
  onStoreSelect: (id: string) => void;
  onCheckpointSelect: (id: string) => void;
  onConnectorSelect?: (id: string) => void;
  onFloorRequest?: (floorId: string) => void;
};

// Shared Kenney CC0 GLB URL mapping injected into Claude Code's Floor2Interiors module
const FLOOR2_ASSET_MAP: Partial<Record<ItemKind, string>> = {
  plant: ASSET_CATALOG.pottedPlant.url,
  sofa: ASSET_CATALOG.loungeDesignSofa.url,
  armchair: ASSET_CATALOG.loungeDesignChair.url,
  'coffee-table': ASSET_CATALOG.tableCoffeeGlass.url,
  'cafe-table': ASSET_CATALOG.tableRound.url,
  bookcase: ASSET_CATALOG.bookcaseOpen.url,
  'apparel-rack': ASSET_CATALOG.clothingRack.url,
  'shoe-bench': ASSET_CATALOG.benchCushionLow.url,
  stool: ASSET_CATALOG.stoolBar.url,
};

type FloorPersonality = {
  deckTint: string;
  pattern: FloorPatternStyle;
  plinthColor: string;
  spineColor: string;
  atriumColor: string;
  corridorColor: string;
  sunColor: string;
};

const FLOOR_PERSONALITIES: Record<string, FloorPersonality> = {
  f1: {
    deckTint: '#f7f3eb',
    pattern: 'travertine',
    plinthColor: '#d9d2c5',
    spineColor: '#ece5d8',
    atriumColor: '#e3dacb',
    corridorColor: '#efeae0',
    sunColor: '#fff8ee',
  },
  f2: {
    deckTint: '#f3f6fa',
    pattern: 'gallery',
    plinthColor: '#cfd6e0',
    spineColor: '#e5ecf4',
    atriumColor: '#dce5f0',
    corridorColor: '#eaf0f7',
    sunColor: '#f8fbff',
  },
  f3: {
    deckTint: '#f9f3ef',
    pattern: 'herringbone',
    plinthColor: '#dcd1cc',
    spineColor: '#efe5e0',
    atriumColor: '#e7dad4',
    corridorColor: '#f3eae6',
    sunColor: '#fff7f5',
  },
  f4: {
    deckTint: '#f6f0e8',
    pattern: 'terrace',
    plinthColor: '#d8cec0',
    spineColor: '#ece2d4',
    atriumColor: '#e4d6c3',
    corridorColor: '#efe7db',
    sunColor: '#fff5e6',
  },
};

function getRenderCheckpoint(cp: Checkpoint, floor: PolygonFloor): Checkpoint {
  const overlappingConn = floor.connectors.find(
    (conn) => distance2D(cp.position, conn.position) < 3.2,
  );
  if (!overlappingConn) return cp;

  const dx = floor.width / 2 - cp.position.x;
  const dz = floor.depth / 2 - cp.position.z;
  const candidates: Point[] = [
    { x: clamp(cp.position.x + (dx >= 0 ? 4.2 : -4.2), 2, floor.width - 2), z: cp.position.z },
    { x: cp.position.x, z: clamp(cp.position.z + (dz >= 0 ? 4.2 : -4.2), 2, floor.depth - 2) },
  ];
  const clear = candidates.find(
    (pt) => !floor.stores.some((s) => isPointInsideStore(pt, s, 0.5)),
  );
  if (!clear) return cp;
  return { ...cp, position: clear };
}

const ZOOMED_CUTAWAY_STORE_IDS = new Set([
  // Floor 1 flagships
  'f1-lexus-dept',
  'f1-apple',
  'f1-zara',
  'f1-starbucks',
  'f1-nike',
  // Floor 2 flagships (handled via Floor2Interiors activeStoreIds)
  'f2-sony',
  'f2-samsung',
  'f2-adidas',
  'f2-lego',
  'f2-matcha',
  // Floor 3 flagship boutiques
  'rare-rabbit',
  'f3-mango',
  'f3-coach',
  'f3-atelier-moda',
]);

const F2_ZOOMED_ACTIVE_IDS = ['f2-sony', 'f2-samsung', 'f2-adidas', 'f2-lego', 'f2-matcha'];

export function MallScene({
  mall,
  floor,
  selectedStoreId,
  raiseStoreFocus,
  selectedCheckpointId,
  selectedConnectorId,
  highlightedCheckpointIds,
  route,
  routePlaying,
  routeProgress,
  reducedMotion = false,
  showConnectors,
  showGrid,
  viewMode,
  resetCounter,
  zoomStep,
  onStoreSelect,
  onCheckpointSelect,
  onConnectorSelect,
  onFloorRequest,
}: MallSceneProps) {
  const [hoveredStoreId, setHoveredStoreId] = useState<string | null>(null);
  const [hoveredCheckpointId, setHoveredCheckpointId] = useState<string | null>(null);
  const [hoveredConnectorId, setHoveredConnectorId] = useState<string | null>(null);
  const [detailLevel, setDetailLevel] = useState<DetailLevel>('overview');


  const floorGroupRef = useRef<THREE.Group>(null);
  const ghostStackRefs = useRef<Array<THREE.Group | null>>([]);
  const ghostMatRefs = useRef<Array<THREE.LineBasicMaterial | null>>([]);
  const prevLevelRef = useRef<number>(floor.level);
  const transitionOffsetRef = useRef<number>(0);
  const explodeAlphaRef = useRef<number>(0);

  useEffect(() => {
    const deltaLevel = floor.level - prevLevelRef.current;
    if (deltaLevel !== 0) {
      if (!reducedMotion) {
        transitionOffsetRef.current = deltaLevel > 0 ? -5.0 : 5.0;
        explodeAlphaRef.current = 1.0;
      } else {
        transitionOffsetRef.current = 0;
        explodeAlphaRef.current = 0;
      }
      prevLevelRef.current = floor.level;
    }
    setHoveredStoreId(null);
    setHoveredCheckpointId(null);
    setHoveredConnectorId(null);
  }, [floor.id, floor.level, reducedMotion]);

  // Brief exploded-floor architectural stack animation when switching levels
  const otherFloors = useMemo(
    () => mall.floors.filter((f) => f.id !== floor.id),
    [mall.floors, floor.id],
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (floorGroupRef.current) {
      transitionOffsetRef.current = THREE.MathUtils.lerp(
        transitionOffsetRef.current,
        0,
        1 - Math.exp(-8.0 * dt),
      );
      floorGroupRef.current.position.y = transitionOffsetRef.current;
    }

    if (explodeAlphaRef.current > 0.005) {
      explodeAlphaRef.current = Math.max(0, explodeAlphaRef.current - dt * 1.35);
      const ease = explodeAlphaRef.current * explodeAlphaRef.current;
      otherFloors.forEach((of, idx) => {
        const grp = ghostStackRefs.current[idx];
        const mat = ghostMatRefs.current[idx];
        const levelDiff = of.level - floor.level;
        if (grp) {
          const spread = 5.5 + (1 - ease) * 3.5;
          grp.position.y = levelDiff * spread + transitionOffsetRef.current * 0.5;
          grp.visible = ease > 0.01;
        }
        if (mat) {
          mat.opacity = ease * 0.42;
        }
      });
    } else {
      otherFloors.forEach((_, idx) => {
        const grp = ghostStackRefs.current[idx];
        if (grp && grp.visible) grp.visible = false;
      });
    }
  });

  const personality = FLOOR_PERSONALITIES[floor.id] ?? FLOOR_PERSONALITIES.f1;

  const boundary = useMemo(() => getFloorBoundary(floor), [floor]);
  const { plinthGeo, deckGeo, rimEdgesGeo } = useMemo(() => {
    const plinth = buildPolygonExtrudeGeometry(boundary, 1.25, 0.08);
    const deck = buildPolygonExtrudeGeometry(boundary, 0.06, 0);
    const rim = new THREE.EdgesGeometry(deck, 20);
    return { plinthGeo: plinth, deckGeo: deck, rimEdgesGeo: rim };
  }, [boundary]);

  useEffect(() => {
    return () => {
      plinthGeo.dispose();
      deckGeo.dispose();
      rimEdgesGeo.dispose();
    };
  }, [plinthGeo, deckGeo, rimEdgesGeo]);

  const floorTexture = useMemo(
    () =>
      showGrid
        ? getFloorGridTexture(floor.width, floor.depth, personality.deckTint, personality.pattern)
        : null,
    [floor.width, floor.depth, showGrid, personality.deckTint, personality.pattern],
  );

  const highlightedSet = useMemo(
    () => new Set(highlightedCheckpointIds ?? []),
    [highlightedCheckpointIds],
  );

  const connectorFloorLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of mall.floors) {
      for (const c of f.connectors) {
        map.set(c.id, f.label);
      }
    }
    return map;
  }, [mall.floors]);

  const activeRouteSegments = useMemo(() => {
    if (!route) return [];
    return route.segments
      .map((segment, index) => ({ segment, index }))
      .filter((entry) => entry.segment.floorId === floor.id);
  }, [route, floor.id]);

  const activeRoutePoints = useMemo(
    () => activeRouteSegments.flatMap((entry) => entry.segment.points),
    [activeRouteSegments],
  );

  const routeActiveConnectorIds = useMemo(() => {
    const set = new Set<string>();
    if (!route || activeRouteSegments.length === 0) return set;
    for (const { segment } of activeRouteSegments) {
      if (segment.points.length === 0) continue;
      const endpoints = [segment.points[0], segment.points[segment.points.length - 1]];
      for (const conn of floor.connectors) {
        if (endpoints.some((pt) => distance2D(pt, conn.position) <= 4.5)) {
          set.add(conn.id);
        }
      }
    }
    return set;
  }, [route, activeRouteSegments, floor.connectors]);

  const activeStore = floor.stores.find(store => store.id === selectedStoreId);
  const activeStoreBounds = activeStore ? getStoreBounds(activeStore) : undefined;

  const focusPoint = useMemo<Point | null>(() => {
    if (selectedCheckpointId) {
      const cp = floor.checkpoints.find((c) => c.id === selectedCheckpointId);
      if (cp) return cp.position;
    }
    if (activeStore) return getPolygonVisualCenter(getStorePolygon(activeStore)).point;
    if (selectedConnectorId) {
      const conn = floor.connectors.find((c) => c.id === selectedConnectorId);
      if (conn) return conn.position;
    }
    return null;
  }, [
    floor.checkpoints,
    activeStore,
    floor.connectors,
    selectedCheckpointId,
    selectedConnectorId,
  ]);

  const floorLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of mall.floors) map.set(f.id, f.label);
    return map;
  }, [mall.floors]);

  const hasSelectedStoreOnFloor = Boolean(
    selectedStoreId && floor.stores.some((s) => s.id === selectedStoreId),
  );
  const effectiveDetailLevel: DetailLevel = hasSelectedStoreOnFloor
    ? 'selected'
    : detailLevel;

  const floorSupportsCutaway =
    floor.id === 'f1' || floor.id === 'f2' || floor.id === 'f3';
  const shadowSpan = Math.max(floor.width, floor.depth) * 0.72;

  return (
    <>
      <color attach="background" args={['#000000']} />

      <ambientLight intensity={0.68} color="#fffcf7" />
      <hemisphereLight args={['#ffffff', '#e6dfd3', 0.94]} />
      <directionalLight
        position={[floor.width * 0.85, 95, floor.depth * 0.92]}
        intensity={0.9}
        color={personality.sunColor}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0006}
        shadow-camera-left={-shadowSpan}
        shadow-camera-right={shadowSpan}
        shadow-camera-top={shadowSpan}
        shadow-camera-bottom={-shadowSpan}
        shadow-camera-near={10}
        shadow-camera-far={240}
      />
      <directionalLight
        position={[-38, 60, -25]}
        intensity={0.38}
        color="#dbeafe"
      />

      <CameraRig
        floorWidth={floor.width}
        floorDepth={floor.depth}
        viewMode={viewMode}
        focusPoint={focusPoint}
        raiseStoreFocus={raiseStoreFocus}
        selectedStoreSize={activeStoreBounds ? {
          width:activeStoreBounds.maxX-activeStoreBounds.minX,
          depth:activeStoreBounds.maxZ-activeStoreBounds.minZ,
        } : undefined}
        hasSelectedStore={hasSelectedStoreOnFloor}
        reducedMotion={reducedMotion}
        resetCounter={resetCounter}
        zoomStep={zoomStep}
        onDetailLevelChange={setDetailLevel}
      />

      {/* Brief exploded-floor wireframe silhouettes visible only during level switches */}
      {otherFloors.map((of, idx) => (
        <group
          key={`exploded-${of.id}`}
          ref={(el) => {
            ghostStackRefs.current[idx] = el;
          }}
          visible={false}
        >
          <lineSegments geometry={rimEdgesGeo}>
            <lineBasicMaterial
              ref={(el) => {
                ghostMatRefs.current[idx] = el;
              }}
              color="#cbd5e1"
              transparent
              opacity={0}
              depthWrite={false}
            />
          </lineSegments>
        </group>
      ))}

      <group ref={floorGroupRef}>
        {/* Extruded irregular architectural floorplate plinth */}
        <mesh geometry={plinthGeo} position={[0, -1.26, 0]} receiveShadow>
          <meshStandardMaterial color={personality.plinthColor} roughness={0.86} />
        </mesh>

        {/* Extruded floor deck with floor-specific architectural stone/parquet pattern */}
        <mesh geometry={deckGeo} position={[0, -0.02, 0]} receiveShadow>
          <meshStandardMaterial
            color={floorTexture ? '#ffffff' : personality.deckTint}
            map={floorTexture ?? undefined}
            roughness={0.85}
            metalness={0.02}
          />
        </mesh>

        {/* Crisp white architectural perimeter edge trim */}
        <lineSegments geometry={rimEdgesGeo} position={[0, 0.05, 0]}>
          <lineBasicMaterial color="#ffffff" transparent opacity={0.85} />
        </lineSegments>

        {/* Visually defined shopping corridors & Grand Central Atrium inlay */}
        <group position={[floor.width / 2, 0.052, floor.depth / 2]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[10.5, floor.depth - 7]} />
            <meshStandardMaterial color={personality.spineColor} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[11.2, 18.5]} />
            <meshStandardMaterial color={personality.atriumColor} roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.002, -14]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[floor.width - 28, 7.6]} />
            <meshStandardMaterial color={personality.corridorColor} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.002, 14]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[floor.width - 28, 7.6]} />
            <meshStandardMaterial color={personality.corridorColor} roughness={0.85} />
          </mesh>
        </group>

        {/* Shared CC0 GLB vegetation, concourse benches & wayfinding totems */}
        <CommonAreaProps
          floor={floor}
          detailLevel={effectiveDetailLevel}
          activeRoutePoints={activeRoutePoints}
        />

        {/* Floor 1: Grand Concourse canopies, reception & category store interiors */}
        {floor.id === 'f1' && (
          <Floor1Interiors
            floor={floor}
            selectedStoreId={selectedStoreId}
            detailLevel={effectiveDetailLevel}
            activeRoutePoints={activeRoutePoints}
          />
        )}

        {/* Floor 2: Integrated Claude Code electronics, footwear & lifestyle interiors */}
        {floor.id === 'f2' && (
          <Floor2Interiors
            floor={floor}
            mall={mall}
            detail={effectiveDetailLevel}
            selectedStoreId={selectedStoreId}
            activeStoreIds={
              effectiveDetailLevel === 'zoomed' ? F2_ZOOMED_ACTIVE_IDS : undefined
            }
            assets={FLOOR2_ASSET_MAP}
            cutaway={true}
            baseY={0.055}
          />
        )}

        {/* Floor 3: Contemporary fashion & bespoke boutique interiors */}
        {floor.id === 'f3' && (
          <Floor3Interiors
            floor={floor}
            selectedStoreId={selectedStoreId}
            detailLevel={effectiveDetailLevel}
            activeRoutePoints={activeRoutePoints}
          />
        )}

        {/* Connected wall-sharing polygon pastel stores with distinct facades & cutaway */}
        {floor.stores.map((store) => {
          const isSelected = selectedStoreId === store.id;
          const isCutaway =
            floorSupportsCutaway &&
            (isSelected ||
              (effectiveDetailLevel === 'zoomed' &&
                ZOOMED_CUTAWAY_STORE_IDS.has(store.id)));
          return (
            <StoreMesh
              key={store.id}
              store={store}
              floor={floor}
              isSelected={isSelected}
              isHovered={hoveredStoreId === store.id}
              isCutaway={isCutaway}
              delegateCutawayShell={floor.id === 'f2'}
              onSelect={onStoreSelect}
              onHoverChange={setHoveredStoreId}
            />
          );
        })}

        {/* Staffed concierge recovery checkpoints */}
        {floor.checkpoints.map((cp) => (
          <CheckpointMarker
            key={cp.id}
            checkpoint={showConnectors ? getRenderCheckpoint(cp, floor) : cp}
            isSelected={selectedCheckpointId === cp.id}
            isHighlighted={highlightedSet.has(cp.id)}
            isRouteDestination={route?.checkpointId === cp.id}
            isHovered={hoveredCheckpointId === cp.id}
            detailed={effectiveDetailLevel !== 'overview'}
            onSelect={onCheckpointSelect}
            onHoverChange={setHoveredCheckpointId}
          />
        ))}

        {/* Animated escalators, panoramic lifts & grand staircases */}
        {showConnectors &&
          floor.connectors.map((connector) => {
            const targetLabels = Array.from(
              new Set(
                connector.connectsTo
                  .map((id) => connectorFloorLabelById.get(id))
                  .filter((label): label is string => Boolean(label)),
              ),
            );
            return (
              <ConnectorMesh
                key={connector.id}
                connector={connector}
                isSelected={selectedConnectorId === connector.id}
                isHovered={hoveredConnectorId === connector.id}
                isRouteActive={routeActiveConnectorIds.has(connector.id)}
                reducedMotion={reducedMotion}
                targetFloorLabels={targetLabels}
                onSelect={onConnectorSelect}
                onHoverChange={setHoveredConnectorId}
              />
            );
          })}

        {/* Smooth animated navigation path */}
        {route &&
          activeRouteSegments.map(({ segment, index }) => {
            const nextSegment = route.segments[index + 1];
            const nextFloorLabel = nextSegment
              ? floorLabelById.get(nextSegment.floorId) ?? nextSegment.floorId
              : undefined;
            return (
              <RoutePath
                key={`${segment.floorId}-${index}`}
                segment={segment}
                isFirstSegment={index === 0}
                isLastSegment={index === route.segments.length - 1}
                nextFloorId={nextSegment?.floorId}
                nextFloorLabel={nextFloorLabel}
                onFloorRequest={onFloorRequest}
                playing={routePlaying}
                reducedMotion={reducedMotion}
                externalProgress={routeProgress}
              />
            );
          })}
      </group>
    </>
  );
}
