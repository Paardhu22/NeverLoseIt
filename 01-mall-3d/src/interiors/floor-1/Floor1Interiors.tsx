import { useMemo } from 'react';
import { ModelAsset } from '../../assets';
import { isClearConcoursePoint, type FloorInteriorProps } from '../shared';
import { buildCategoryInteriorProps } from './presets';

/**
 * Floor 1 — Grand Concourse Entrance Experience, Atrium Reception & Category Store Interiors.
 * Renders arrival canopies + reception lounge at overview/zoomed LOD, and full cutaway
 * retail interiors when zoomed in or when a Floor 1 store is selected.
 */
export function Floor1Interiors({
  floor,
  selectedStoreId,
  detailLevel,
  activeRoutePoints,
}: FloorInteriorProps) {
  const cx = floor.width / 2;
  const cz = floor.depth / 2;

  // Reception lounge & grand entrance decorative furniture (strictly non-obstructing)
  const receptionAssets = useMemo(() => {
    const spots: Array<{
      key: string;
      asset: Parameters<typeof ModelAsset>[0]['id'];
      x: number;
      z: number;
      rot?: number;
      scale?: number;
    }> = [
      // South Main Entrance welcome desk + flanked greenery
      { key: 'f1-welcome-desk', asset: 'desk', x: cx - 3.2, z: floor.depth - 9.2, rot: Math.PI / 2, scale: 0.95 },
      { key: 'f1-welcome-plant-1', asset: 'bushSmall', x: cx - 4.4, z: floor.depth - 4.4, scale: 0.9 },
      { key: 'f1-welcome-plant-2', asset: 'bushSmall', x: cx + 4.4, z: floor.depth - 4.4, scale: 0.9 },
      // North Arrival greenery accents
      { key: 'f1-north-bush-1', asset: 'bushSmall', x: cx - 4.4, z: 4.4, scale: 0.9 },
      { key: 'f1-north-bush-2', asset: 'bushSmall', x: cx + 4.4, z: 4.4, scale: 0.9 },
      // Central Atrium lounge seating vignette
      { key: 'f1-atrium-sofa', asset: 'loungeDesignSofa', x: cx, z: cz + 1.8, rot: Math.PI, scale: 0.95 },
      { key: 'f1-atrium-table', asset: 'tableCoffeeGlass', x: cx, z: cz, scale: 0.95 },
      { key: 'f1-atrium-chair', asset: 'loungeDesignChair', x: cx, z: cz - 1.8, rot: 0, scale: 0.92 },
    ];

    return spots.filter((sp) =>
      isClearConcoursePoint(floor, { x: sp.x, z: sp.z }, activeRoutePoints, 1.6, 3.3),
    );
  }, [floor, cx, cz, activeRoutePoints]);

  // Progressive store interior props:
  // - overview: none (clean architectural overview)
  // - zoomed: light interiors for flagship stores + selected store
  // - selected: full detailed interior for the selected store
  const storeProps = useMemo(() => {
    if (detailLevel === 'overview' && !selectedStoreId) return [];

    const targetStores = floor.stores.filter((store) => {
      if (store.id === selectedStoreId) return true;
      if (detailLevel === 'zoomed') {
        return ['f1-lexus-dept', 'f1-apple', 'f1-zara', 'f1-starbucks', 'f1-nike'].includes(
          store.id,
        );
      }
      return false;
    });

    return targetStores.flatMap((store) => {
      const all = buildCategoryInteriorProps(store, floor);
      return store.id === selectedStoreId ? all : all.slice(0, 4);
    });
  }, [floor, selectedStoreId, detailLevel]);

  return (
    <group>
      {/* Sleek translucent architectural arrival canopy portals (overhead at y = 2.4m, zero route obstruction) */}
      {[
        { z: 3.1, key: 'north-canopy' },
        { z: floor.depth - 3.1, key: 'south-canopy' },
      ].map((portal) => (
        <group key={portal.key} position={[cx, 0, portal.z]}>
          <mesh position={[0, 2.35, 0]} castShadow>
            <boxGeometry args={[9.2, 0.14, 1.8]} />
            <meshStandardMaterial
              color="#dceaf4"
              transparent
              opacity={0.72}
              roughness={0.2}
              metalness={0.25}
            />
          </mesh>
          {[-4.35, 4.35].map((px, idx) => (
            <mesh key={idx} position={[px, 1.18, 0]} castShadow>
              <cylinderGeometry args={[0.14, 0.16, 2.35, 10]} />
              <meshStandardMaterial color="#c4b299" roughness={0.45} metalness={0.35} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Grand Concourse reception & lounge furniture */}
      {receptionAssets.map((item) => (
        <ModelAsset
          key={item.key}
          id={item.asset}
          position={[item.x, 0.05, item.z]}
          rotationY={item.rot ?? 0}
          scale={item.scale ?? 1}
        />
      ))}

      {/* Progressive Floor 1 retail store interiors */}
      {storeProps.map((prop) => (
        <ModelAsset
          key={prop.id}
          id={prop.asset}
          position={[prop.x, prop.y ?? 0.091, prop.z]}
          rotationY={prop.rotationY ?? 0}
          scale={prop.scale ?? 1}
          tint={prop.tint}
        />
      ))}
    </group>
  );
}
