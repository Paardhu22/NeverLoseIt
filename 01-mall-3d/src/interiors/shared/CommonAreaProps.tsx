import { useMemo } from 'react';
import type { Point } from '@never-lose-it/recovery-logic';
import { ModelAsset, type AssetId } from '../../assets';
import type { PolygonFloor } from '../../geometry';
import { getWayfindingTotemTexture } from '../../scene/textures';
import { isClearConcoursePoint } from './placement';
import type { DetailLevel } from './types';

export type CommonAreaPropsConfig = {
  floor: PolygonFloor;
  detailLevel: DetailLevel;
  activeRoutePoints: Point[];
};

type PlacedAsset = {
  key: string;
  asset: AssetId;
  x: number;
  z: number;
  y?: number;
  rotationY?: number;
  scale?: number;
  tint?: string;
};

const FLOOR_TOTEM_COPY: Record<
  string,
  { title: string; line1: string; line2: string; accent: string }
> = {
  f1: { title: 'FLOOR 1', line1: '← FLAGSHIPS', line2: 'ATRIUM LIFTS →', accent: '#6366f1' },
  f2: { title: 'FLOOR 2', line1: '← ELECTRONICS', line2: 'RECOVERY HUB →', accent: '#0284c7' },
  f3: { title: 'FLOOR 3', line1: '← BOUTIQUES', line2: 'ESCALATORS →', accent: '#c75c7c' },
  f4: { title: 'FLOOR 4', line1: '← IMAX CINEMA', line2: 'FOOD HALL →', accent: '#d97706' },
};

function WayfindingTotem({
  position,
  rotationY = 0,
  floorId,
}: {
  position: Point;
  rotationY?: number;
  floorId: string;
}) {
  const copy = FLOOR_TOTEM_COPY[floorId] ?? FLOOR_TOTEM_COPY.f1;
  const signMap = useMemo(
    () => getWayfindingTotemTexture(copy.title, copy.line1, copy.line2, copy.accent),
    [copy],
  );

  return (
    <group position={[position.x, 0, position.z]} rotation={[0, rotationY, 0]}>
      {/* Brushed stone base */}
      <mesh position={[0, 0.08, 0]} castShadow>
        <boxGeometry args={[0.72, 0.16, 0.36]} />
        <meshStandardMaterial color="#d8d1c5" roughness={0.7} />
      </mesh>
      {/* Slim architectural monolith frame */}
      <mesh position={[0, 0.92, 0]} castShadow>
        <boxGeometry args={[0.62, 1.56, 0.14]} />
        <meshStandardMaterial color="#1e2433" roughness={0.4} metalness={0.3} />
      </mesh>
      {/* Double-sided illuminated directory display */}
      {signMap && (
        <>
          <mesh position={[0, 0.94, 0.075]}>
            <planeGeometry args={[0.54, 1.38]} />
            <meshBasicMaterial map={signMap} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.94, -0.075]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.54, 1.38]} />
            <meshBasicMaterial map={signMap} toneMapped={false} />
          </mesh>
        </>
      )}
    </group>
  );
}

/**
 * Shared common-area greenery, lounge seating, and directional wayfinding totems
 * across all floors, strictly filtered to stay clear of stores, checkpoints,
 * connectors, and active walking routes.
 */
export function CommonAreaProps({
  floor,
  detailLevel,
  activeRoutePoints,
}: CommonAreaPropsConfig) {
  const { items, totems } = useMemo(() => {
    const cx = floor.width / 2;
    const cz = floor.depth / 2;
    const out: PlacedAsset[] = [];
    const totemOut: Array<{ key: string; pt: Point; rot: number }> = [];

    const tryAdd = (
      key: string,
      asset: AssetId,
      pt: Point,
      opts?: { y?: number; rotationY?: number; scale?: number; tint?: string; clear?: number },
    ) => {
      if (isClearConcoursePoint(floor, pt, activeRoutePoints, 1.8, opts?.clear ?? 3.8)) {
        out.push({ key, asset, x: pt.x, z: pt.z, ...opts });
      }
    };

    // Floor-personality tree species selection
    const primaryTree: AssetId =
      floor.id === 'f3'
        ? 'treeSimple'
        : floor.id === 'f4'
          ? 'treeOak'
          : 'treeSmall';

    const treeSpots: Array<{ pt: Point; asset: AssetId; scale: number }> = [
      { pt: { x: cx - 3.9, z: 6.2 }, asset: primaryTree, scale: 0.92 },
      { pt: { x: cx + 3.9, z: 6.2 }, asset: primaryTree, scale: 0.92 },
      { pt: { x: cx - 3.9, z: floor.depth - 6.2 }, asset: primaryTree, scale: 0.92 },
      { pt: { x: cx + 3.9, z: floor.depth - 6.2 }, asset: primaryTree, scale: 0.92 },
      { pt: { x: 19.5, z: 18.5 }, asset: 'treeSimple', scale: 0.86 },
      { pt: { x: 70.5, z: 18.5 }, asset: 'treeSimple', scale: 0.86 },
      { pt: { x: 19.5, z: 46.5 }, asset: 'treeSimple', scale: 0.86 },
      { pt: { x: 70.5, z: 46.5 }, asset: 'treeSimple', scale: 0.86 },
    ];

    treeSpots.forEach((spot, idx) => {
      if (isClearConcoursePoint(floor, spot.pt, activeRoutePoints, 1.8, 3.8)) {
        out.push({
          key: `pot-${idx}`,
          asset: 'potLarge',
          x: spot.pt.x,
          z: spot.pt.z,
          scale: 0.95,
        });
        out.push({
          key: `tree-${idx}`,
          asset: spot.asset,
          x: spot.pt.x,
          z: spot.pt.z,
          y: 0.32,
          scale: spot.scale,
          rotationY: idx * 1.1,
        });
      }
    });

    // Cushioned architectural benches along Grand Atrium & Floor 4 Plaza
    tryAdd('atrium-bench-w', 'benchCushion', { x: cx - 3.6, z: cz }, { rotationY: Math.PI / 2, scale: 0.95 });
    tryAdd('atrium-bench-e', 'benchCushion', { x: cx + 3.6, z: cz }, { rotationY: -Math.PI / 2, scale: 0.95 });

    if (floor.id === 'f4') {
      // Extra skyline entertainment terrace seating & palms on Floor 4
      tryAdd('f4-lounge-sofa-1', 'loungeDesignSofa', { x: 37.5, z: 32.5 }, { rotationY: Math.PI / 2, scale: 0.92 });
      tryAdd('f4-lounge-table-1', 'tableCoffeeGlass', { x: 39.2, z: 32.5 }, { scale: 0.88 });
      tryAdd('f4-plaza-plant-1', 'pottedPlant', { x: 31, z: 39 }, { scale: 0.95 });
      tryAdd('f4-plaza-plant-2', 'pottedPlant', { x: 52, z: 26 }, { scale: 0.95 });
    }

    // Directional wayfinding directory totems at North & South atrium thresholds
    const totemCandidates: Array<{ key: string; pt: Point; rot: number }> = [
      { key: 'totem-n', pt: { x: cx + 3.8, z: 18.5 }, rot: 0 },
      { key: 'totem-s', pt: { x: cx - 3.8, z: 46.5 }, rot: 0 },
    ];
    for (const tc of totemCandidates) {
      if (isClearConcoursePoint(floor, tc.pt, activeRoutePoints, 2.0, 4.0)) {
        totemOut.push(tc);
      }
    }

    if (detailLevel !== 'overview') {
      tryAdd('concourse-plant-nw', 'pottedPlant', { x: 25.5, z: 23.2 }, { scale: 0.88, clear: 2.8 });
      tryAdd('concourse-plant-ne', 'pottedPlant', { x: 64.5, z: 23.2 }, { scale: 0.88, clear: 2.8 });
      tryAdd('concourse-plant-sw', 'pottedPlant', { x: 25.5, z: 41.8 }, { scale: 0.88, clear: 2.8 });
      tryAdd('concourse-plant-se', 'pottedPlant', { x: 64.5, z: 41.8 }, { scale: 0.88, clear: 2.8 });
    }

    return { items: out, totems: totemOut };
  }, [floor, detailLevel, activeRoutePoints]);

  return (
    <group>
      {items.map((item) => (
        <ModelAsset
          key={item.key}
          id={item.asset}
          position={[item.x, item.y ?? 0.05, item.z]}
          rotationY={item.rotationY ?? 0}
          scale={item.scale ?? 1}
          tint={item.tint}
        />
      ))}
      {totems.map((t) => (
        <WayfindingTotem
          key={t.key}
          position={t.pt}
          rotationY={t.rot}
          floorId={floor.id}
        />
      ))}
    </group>
  );
}
