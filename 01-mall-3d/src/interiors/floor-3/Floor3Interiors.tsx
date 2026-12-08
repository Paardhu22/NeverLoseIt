import { useMemo } from 'react';
import { ModelAsset } from '../../assets';
import { isClearConcoursePoint, type FloorInteriorProps } from '../shared';
import { buildFloor3BoutiqueProps } from './boutiques';

/**
 * Floor 3 — Contemporary Fashion & Boutiques Interior Showcase.
 * Renders gallery lounge accents in common areas, progressive flagship previews when zoomed,
 * and full roofless cutaway boutique interiors (Rare Rabbit, Mango, Coach Leather, etc.) on selection.
 */
export function Floor3Interiors({
  floor,
  selectedStoreId,
  detailLevel,
  activeRoutePoints,
}: FloorInteriorProps) {
  const cx = floor.width / 2;
  const cz = floor.depth / 2;

  // Fashion-floor concourse gallery lounge accents (strictly non-obstructing)
  const galleryAccents = useMemo(() => {
    const spots: Array<{
      key: string;
      asset: Parameters<typeof ModelAsset>[0]['id'];
      x: number;
      z: number;
      rot?: number;
      scale?: number;
    }> = [
      { key: 'f3-gallery-chair-w', asset: 'loungeDesignChair', x: cx - 3.2, z: cz - 3.6, rot: Math.PI / 3, scale: 0.95 },
      { key: 'f3-gallery-chair-e', asset: 'loungeDesignChair', x: cx + 3.2, z: cz + 3.6, rot: -Math.PI * 0.75, scale: 0.95 },
      { key: 'f3-gallery-plant-n', asset: 'pottedPlant', x: cx - 3.6, z: 11.2, scale: 0.95 },
      { key: 'f3-gallery-plant-s', asset: 'pottedPlant', x: cx + 3.6, z: floor.depth - 11.2, scale: 0.95 },
    ];
    return spots.filter((sp) =>
      isClearConcoursePoint(floor, { x: sp.x, z: sp.z }, activeRoutePoints, 1.7, 3.4),
    );
  }, [floor, cx, cz, activeRoutePoints]);

  // Progressive boutique interiors
  const boutiqueProps = useMemo(() => {
    if (detailLevel === 'overview' && !selectedStoreId) return [];

    const targetStores = floor.stores.filter((store) => {
      if (store.id === selectedStoreId) return true;
      if (detailLevel === 'zoomed') {
        return ['rare-rabbit', 'f3-mango', 'f3-coach', 'f3-atelier-moda'].includes(store.id);
      }
      return false;
    });

    return targetStores.flatMap((store) => {
      const all = buildFloor3BoutiqueProps(store, floor);
      return store.id === selectedStoreId ? all : all.slice(0, 4);
    });
  }, [floor, selectedStoreId, detailLevel]);

  return (
    <group>
      {galleryAccents.map((item) => (
        <ModelAsset
          key={item.key}
          id={item.asset}
          position={[item.x, 0.05, item.z]}
          rotationY={item.rot ?? 0}
          scale={item.scale ?? 1}
        />
      ))}

      {boutiqueProps.map((prop) => (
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
