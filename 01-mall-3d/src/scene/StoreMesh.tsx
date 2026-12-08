import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { MapHtml } from './MapHtml';
import * as THREE from 'three';
import {
  distanceToSegment2D,
  getPolygonArea,
  getPolygonVisualCenter,
  getStoreEntrancePoint,
  getStorePolygon,
  type PolygonFloor,
  type PolygonStore,
} from '../geometry';
import { LEXUS_STORE_CATEGORIES, type StoreCategoryVisual } from '../lexusMall';
import { getStoreLabelTexture } from './textures';

type FacadeKind = 'boutique-canopy' | 'curtain-glass' | 'timber-portal';

type PastelStoreTheme = {
  body: string;
  interiorFloor: string;
  accent: string;
  outline: string;
  facade: FacadeKind;
};

const CATEGORY_COLORS: Record<StoreCategoryVisual, PastelStoreTheme> = {
  fashion: {
    body: '#f4bfd0',
    interiorFloor: '#fbf3f5',
    accent: '#c75c7c',
    outline: '#cb8da0',
    facade: 'boutique-canopy',
  },
  beauty: {
    body: '#d8c5f5',
    interiorFloor: '#f6f2fc',
    accent: '#825dc7',
    outline: '#aa93cf',
    facade: 'boutique-canopy',
  },
  sports: {
    body: '#bce5d0',
    interiorFloor: '#f1f9f5',
    accent: '#3e8f69',
    outline: '#86bda1',
    facade: 'curtain-glass',
  },
  lifestyle: {
    body: '#f7e1b8',
    interiorFloor: '#fcf7ee',
    accent: '#c4892e',
    outline: '#cfb381',
    facade: 'timber-portal',
  },
  dining: {
    body: '#f7cbb2',
    interiorFloor: '#fcf4ef',
    accent: '#cb6f45',
    outline: '#d19d80',
    facade: 'timber-portal',
  },
  tech: {
    body: '#badaf7',
    interiorFloor: '#f2f7fc',
    accent: '#3f80be',
    outline: '#86b0d6',
    facade: 'curtain-glass',
  },
  cinema: {
    body: '#c6caf7',
    interiorFloor: '#f2f3fc',
    accent: '#565ec2',
    outline: '#9499d4',
    facade: 'curtain-glass',
  },
  arcade: {
    body: '#b4e5ea',
    interiorFloor: '#f0fafa',
    accent: '#348c99',
    outline: '#7ebbc2',
    facade: 'curtain-glass',
  },
  anchor: {
    body: '#eadac6',
    interiorFloor: '#f8f4ee',
    accent: '#9c784d',
    outline: '#bfa98e',
    facade: 'timber-portal',
  },
};

const FALLBACK_PALETTE: PastelStoreTheme[] = [
  CATEGORY_COLORS.fashion,
  CATEGORY_COLORS.sports,
  CATEGORY_COLORS.beauty,
  CATEGORY_COLORS.lifestyle,
  CATEGORY_COLORS.tech,
  CATEGORY_COLORS.dining,
];

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function inferCategoryFromName(name: string): StoreCategoryVisual | undefined {
  const n = name.toLowerCase();
  if (/cinema|imax|movie|theatre|theater/.test(n)) return 'cinema';
  if (/fun city|arcade|bowl|game|play/.test(n)) return 'arcade';
  if (/food|cafe|coffee|starbucks|chai|dining|brioche|matcha/.test(n)) return 'dining';
  if (/apple|samsung|sony|bose|croma|oneplus|jbl|boat|digital|tech|dyson|imagine/.test(n)) return 'tech';
  if (/nike|adidas|puma|reebok|decathlon|skechers|sport|foot|trail|balance/.test(n)) return 'sports';
  if (/nykaa|sephora|body shop|lush|beauty|wellness|jewel|aurelia/.test(n)) return 'beauty';
  if (/westside|lifestyle|spar|department/.test(n)) return 'anchor';
  return undefined;
}

export function getStoreVisualStyle(store: PolygonStore): PastelStoreTheme & {
  height: number;
} {
  const category =
    LEXUS_STORE_CATEGORIES[store.id] ?? inferCategoryFromName(store.name);
  const hash = hashString(store.id);
  const colors = category
    ? CATEGORY_COLORS[category]
    : FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];

  const poly = getStorePolygon(store);
  const area = getPolygonArea(poly);

  let height = 1.34;
  if (area >= 320) height = 1.76;
  else if (area >= 180) height = 1.54;
  else if (area <= 115) height = 1.26;

  return { ...colors, height };
}

export function buildPolygonExtrudeGeometry(
  polygon: Array<{ x: number; z: number }>,
  height: number,
  bevel = 0.04,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  polygon.forEach((pt, idx) => {
    if (idx === 0) shape.moveTo(pt.x, -pt.z);
    else shape.lineTo(pt.x, -pt.z);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export type StoreMeshProps = {
  store: PolygonStore;
  floor: PolygonFloor;
  isSelected: boolean;
  isHovered: boolean;
  /** Opens a roofless architectural cutaway so interior furniture is cleanly visible. */
  isCutaway?: boolean;
  /** When true (e.g. Floor 2 module draws its own cutaway shell), skips cutaway walls/floor to avoid double-rendering while keeping hit-target & label. */
  delegateCutawayShell?: boolean;
  onSelect: (id: string) => void;
  onHoverChange: (id: string | null) => void;
};

type WallSegment = {
  midX: number;
  midZ: number;
  length: number;
  angle: number;
  isEntranceEdge: boolean;
};

export function StoreMesh({
  store,
  floor,
  isSelected,
  isHovered,
  isCutaway = false,
  delegateCutawayShell = false,
  onSelect,
  onHoverChange,
}: StoreMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const solidGroupRef = useRef<THREE.Group>(null);

  const polygon = useMemo(() => getStorePolygon(store), [store]);
  const style = useMemo(() => getStoreVisualStyle(store), [store]);
  const visualCenter = useMemo(() => getPolygonVisualCenter(polygon), [polygon]);
  const entrancePoint = useMemo(() => getStoreEntrancePoint(store, floor, 1.5), [store, floor]);

  const visualState: 'idle' | 'hovered' | 'selected' = isSelected
    ? 'selected'
    : isHovered
      ? 'hovered'
      : 'idle';

  const labelTexture = useMemo(
    () => getStoreLabelTexture(store.name, style.accent, visualState),
    [store.name, style.accent, visualState],
  );

  const { extrudeGeo, cutawayFloorGeo, edgesGeo } = useMemo(() => {
    const geo = buildPolygonExtrudeGeometry(polygon, style.height, 0.03);
    const floorPad = buildPolygonExtrudeGeometry(polygon, 0.05, 0);
    const edges = new THREE.EdgesGeometry(geo, 24);
    return { extrudeGeo: geo, cutawayFloorGeo: floorPad, edgesGeo: edges };
  }, [polygon, style.height]);

  useEffect(() => {
    return () => {
      extrudeGeo.dispose();
      cutawayFloorGeo.dispose();
      edgesGeo.dispose();
    };
  }, [extrudeGeo, cutawayFloorGeo, edgesGeo]);

  const { wallSegments, storefrontEdge } = useMemo(() => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      const d = distanceToSegment2D(entrancePoint, a, b);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    const segments: WallSegment[] = [];
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      segments.push({
        midX: (a.x + b.x) / 2,
        midZ: (a.z + b.z) / 2,
        length: len,
        angle: -Math.atan2(dz, dx),
        isEntranceEdge: i === bestIdx,
      });
    }

    const a = polygon[bestIdx];
    const b = polygon[(bestIdx + 1) % polygon.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    let edge = null;
    if (len >= 2.2) {
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;
      let nx = -dz / len;
      let nz = dx / len;
      if ((entrancePoint.x - midX) * nx + (entrancePoint.z - midZ) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      edge = {
        x: midX + nx * 0.08,
        z: midZ + nz * 0.08,
        length: Math.min(len * 0.72, 10.5),
        angle: -Math.atan2(dz, dx),
      };
    }

    return { wallSegments: segments, storefrontEdge: edge };
  }, [polygon, entrancePoint]);

  useFrame((_, delta) => {
    const grp = groupRef.current;
    const solid = solidGroupRef.current;
    const targetY = isCutaway ? 0 : isSelected ? 0.22 : isHovered ? 0.12 : 0;
    const targetScaleY = isHovered && !isCutaway ? 1.04 : 1.0;

    const ySettled = !grp || Math.abs(grp.position.y - targetY) < 0.0005;
    const scaleSettled = !solid || Math.abs(solid.scale.y - targetScaleY) < 0.0005;
    if (ySettled && scaleSettled) return;

    const dt = Math.min(delta, 0.05);
    if (grp && !ySettled) {
      grp.position.y = THREE.MathUtils.lerp(grp.position.y, targetY, 1 - Math.exp(-12 * dt));
    }
    if (solid && !scaleSettled) {
      solid.scale.y = THREE.MathUtils.lerp(solid.scale.y, targetScaleY, 1 - Math.exp(-10 * dt));
    }
  });

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onHoverChange(store.id);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onHoverChange(null);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = 'auto';
    }
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect(store.id);
  };

  const bodyColor = isSelected ? '#dce3ff' : isHovered ? '#ffffff' : style.body;
  const labelW = Math.min(Math.max(visualCenter.inscribedRadius * 1.75, 4.9), 11.2);
  const labelH = labelW * 0.44;

  return (
    <group ref={groupRef}>
      {isCutaway ? (
        delegateCutawayShell ? (
          /* Invisible floor hit-target when external module (e.g. Floor2Interiors) renders its own cutaway shell */
          <mesh
            geometry={cutawayFloorGeo}
            position={[0, 0.05, 0]}
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
            onClick={handleClick}
          >
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        ) : (
          /* Roofless Architectural Cutaway View exposing curated interior furniture */
          <group>
            <mesh
              geometry={cutawayFloorGeo}
              position={[0, 0.04, 0]}
              receiveShadow
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={handleClick}
            >
              <meshStandardMaterial color={style.interiorFloor} roughness={0.82} />
            </mesh>

            {wallSegments.map((seg, idx) => {
              if (seg.isEntranceEdge && seg.length > 3.2) {
                // Split entrance wall cleanly around an open central doorway
                const jambLen = (seg.length - 2.6) / 2;
                const cosA = Math.cos(-seg.angle);
                const sinA = Math.sin(-seg.angle);
                const off = jambLen / 2 + 1.3;
                return (
                  <group key={`wall-${idx}`}>
                    {[-1, 1].map((dir) => (
                      <mesh
                        key={dir}
                        position={[
                          seg.midX + cosA * off * dir,
                          style.height * 0.46 + 0.04,
                          seg.midZ + sinA * off * dir,
                        ]}
                        rotation={[0, seg.angle, 0]}
                        castShadow
                        receiveShadow
                      >
                        <boxGeometry args={[jambLen, style.height * 0.9, 0.2]} />
                        <meshStandardMaterial
                          color={isSelected ? style.accent : style.body}
                          roughness={0.62}
                        />
                      </mesh>
                    ))}
                    {/* Warm timber/accent threshold mat */}
                    <mesh
                      position={[seg.midX, 0.055, seg.midZ]}
                      rotation={[0, seg.angle, 0]}
                    >
                      <boxGeometry args={[2.4, 0.03, 0.55]} />
                      <meshStandardMaterial color={style.accent} roughness={0.65} />
                    </mesh>
                  </group>
                );
              }
              return (
                <mesh
                  key={`wall-${idx}`}
                  position={[seg.midX, style.height * 0.46 + 0.04, seg.midZ]}
                  rotation={[0, seg.angle, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[seg.length, style.height * 0.9, 0.2]} />
                  <meshStandardMaterial
                    color={isSelected ? style.accent : style.body}
                    roughness={0.62}
                  />
                </mesh>
              );
            })}
          </group>
        )
      ) : (
        /* Solid shallow architectural pastel polygon volume + distinct category shopfront */
        <group ref={solidGroupRef}>
          <mesh
            geometry={extrudeGeo}
            position={[0, 0.03, 0]}
            castShadow
            receiveShadow
            onPointerOver={handlePointerOver}
            onPointerOut={handlePointerOut}
            onClick={handleClick}
          >
            <meshStandardMaterial
              color={bodyColor}
              roughness={0.68}
              metalness={0.03}
            />
          </mesh>

          <lineSegments geometry={edgesGeo} position={[0, 0.035, 0]}>
            <lineBasicMaterial
              color={isSelected ? '#4f46e5' : style.outline}
              transparent
              opacity={isSelected ? 0.95 : 0.78}
            />
          </lineSegments>

          {/* Distinct Shopfront Architectural Treatments along the entrance wall */}
          {storefrontEdge && (
            <group
              position={[storefrontEdge.x, 0.04, storefrontEdge.z]}
              rotation={[0, storefrontEdge.angle, 0]}
            >
              {style.facade === 'boutique-canopy' && (
                <>
                  {/* Twin boutique display windows + warm brass center doorway */}
                  <mesh position={[0, style.height * 0.42, 0]}>
                    <boxGeometry args={[storefrontEdge.length, style.height * 0.68, 0.09]} />
                    <meshStandardMaterial
                      color="#e4eff7"
                      emissive="#fff5e6"
                      emissiveIntensity={0.28}
                      roughness={0.16}
                      metalness={0.25}
                    />
                  </mesh>
                  {/* Projecting architectural boutique canopy awning */}
                  <mesh position={[0, style.height * 0.78, 0.24]} rotation={[0.14, 0, 0]} castShadow>
                    <boxGeometry args={[storefrontEdge.length + 0.3, 0.11, 0.52]} />
                    <meshStandardMaterial color={isSelected ? '#4f46e5' : style.accent} roughness={0.55} />
                  </mesh>
                  {/* Recessed boutique entry mat */}
                  <mesh position={[0, 0.03, 0.18]}>
                    <boxGeometry args={[Math.min(storefrontEdge.length * 0.36, 2.2), 0.05, 0.38]} />
                    <meshStandardMaterial color={style.accent} roughness={0.6} />
                  </mesh>
                </>
              )}

              {style.facade === 'curtain-glass' && (
                <>
                  {/* Wide frameless crystal curtain-wall with dark anodized mullions */}
                  <mesh position={[0, style.height * 0.46, 0]}>
                    <boxGeometry args={[storefrontEdge.length, style.height * 0.76, 0.1]} />
                    <meshStandardMaterial
                      color="#c9e2f6"
                      emissive="#e0f2fe"
                      emissiveIntensity={0.32}
                      roughness={0.1}
                      metalness={0.4}
                    />
                  </mesh>
                  {[-0.32, 0, 0.32].map((f, idx) => (
                    <mesh key={idx} position={[storefrontEdge.length * f, style.height * 0.46, 0.05]}>
                      <boxGeometry args={[0.07, style.height * 0.76, 0.05]} />
                      <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.5} />
                    </mesh>
                  ))}
                  <mesh position={[0, style.height * 0.86, 0.12]}>
                    <boxGeometry args={[storefrontEdge.length + 0.2, 0.1, 0.24]} />
                    <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.45} />
                  </mesh>
                </>
              )}

              {style.facade === 'timber-portal' && (
                <>
                  {/* Warm oak architectural portal frame + sunlit café/lifestyle glazing */}
                  <mesh position={[0, style.height * 0.44, 0]}>
                    <boxGeometry args={[storefrontEdge.length, style.height * 0.7, 0.09]} />
                    <meshStandardMaterial
                      color="#e8decb"
                      emissive="#fef3c7"
                      emissiveIntensity={0.3}
                      roughness={0.22}
                    />
                  </mesh>
                  {/* Warm oak timber portal architrave */}
                  <mesh position={[0, style.height * 0.8, 0.15]} castShadow>
                    <boxGeometry args={[storefrontEdge.length + 0.28, 0.14, 0.34]} />
                    <meshStandardMaterial color="#b98e63" roughness={0.62} />
                  </mesh>
                  {[-1, 1].map((side) => (
                    <mesh
                      key={side}
                      position={[(storefrontEdge.length / 2) * side, style.height * 0.42, 0.12]}
                    >
                      <boxGeometry args={[0.18, style.height * 0.76, 0.26]} />
                      <meshStandardMaterial color="#b98e63" roughness={0.65} />
                    </mesh>
                  ))}
                </>
              )}
            </group>
          )}

          {/* Horizontally readable architectural store plaque */}
          {labelTexture && (
            <mesh
              position={[
                visualCenter.point.x,
                style.height + 0.095,
                visualCenter.point.z,
              ]}
              rotation={[-Math.PI / 2, 0, 0]}
              onPointerOver={handlePointerOver}
              onPointerOut={handlePointerOut}
              onClick={handleClick}
            >
              <planeGeometry args={[labelW, labelH]} />
              <meshBasicMaterial
                map={labelTexture}
                transparent
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          )}
        </group>
      )}

      {/* Floating callout on hover or selected cutaway */}
      {(isHovered || isSelected) && (
        <MapHtml
          position={[
            visualCenter.point.x,
            style.height + (isCutaway ? 1.75 : 1.25),
            visualCenter.point.z,
          ]}
          center
          style={{ pointerEvents: 'none' }}
        >
          <div
            style={{
              background: isSelected
                ? 'rgba(79, 70, 229, 0.96)'
                : 'rgba(255, 255, 255, 0.96)',
              color: isSelected ? '#ffffff' : '#0f172a',
              border: `1px solid ${isSelected ? '#818cf8' : style.accent}`,
              borderRadius: 9,
              padding: '4px 10px',
              fontSize: 11.5,
              fontWeight: 700,
              fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
              whiteSpace: 'nowrap',
              boxShadow: '0 6px 18px rgba(0, 0, 0, 0.3)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: isSelected ? '#ffffff' : style.accent,
              }}
            />
            <span>{store.name}</span>
          </div>
        </MapHtml>
      )}
    </group>
  );
}
