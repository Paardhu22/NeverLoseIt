import type { PolygonFloor, PolygonStore } from '../../geometry';
import { buildCategoryInteriorProps } from '../floor-1/presets';
import {
  buildStoreLocalFrame,
  filterInsideStorePolygon,
  storeLocalToWorld,
  type InteriorPropPlacement,
} from '../shared';

/**
 * Curated Floor 3 flagship boutique interiors with distinct visual identities
 * for Rare Rabbit, Mango, Coach Leather, and contemporary fashion/jewellery shops.
 */
export function buildFloor3BoutiqueProps(
  store: PolygonStore,
  floor: PolygonFloor,
): InteriorPropPlacement[] {
  const frame = buildStoreLocalFrame(store, floor);
  const a = frame.facingAngle;
  const r = Math.min(frame.inscribedRadius, 5.2);
  const s = Math.max(r * 0.54, 1.55);
  const items: InteriorPropPlacement[] = [];

  const place = (
    suffix: string,
    asset: InteriorPropPlacement['asset'],
    right: number,
    forward: number,
    rotOffset = 0,
    scale = 1,
    tint?: string,
  ) => {
    const pt = storeLocalToWorld(frame, right, forward);
    items.push({
      id: `${store.id}-${suffix}`,
      asset,
      x: pt.x,
      z: pt.z,
      rotationY: a + rotOffset,
      scale,
      tint,
    });
  };

  // Bespoke Flagship 1: Rare Rabbit — Menswear tailored lounge, twin mannequins, fitting salon
  if (store.id === 'rare-rabbit') {
    place('rug', 'rugRectangle', 0, 0.1, 0, 1.25, '#eadac6');
    place('center-table', 'clothingTable', 0, 0.2, 0, 1.08, '#f5efe6');
    place('rack-west', 'clothingRack', -s * 1.02, 0.1, Math.PI / 2, 1.05);
    place('rack-east', 'clothingRack', s * 1.02, 0.1, -Math.PI / 2, 1.05);
    place('mannequin-w', 'mannequin', -s * 0.55, s * 1.0, 0.2, 1.08);
    place('mannequin-e', 'mannequin', s * 0.55, s * 1.0, -0.2, 1.08);
    // VIP fitting corner
    place('fitting-chair', 'loungeDesignChair', -s * 0.9, -s * 0.85, Math.PI / 4, 0.95);
    place('fitting-rack', 'coatRack', -s * 1.15, -s * 1.05, 0, 0.95);
    place('fitting-lamp', 'lampFloor', -s * 0.45, -s * 1.05, 0, 0.95);
    // Checkout & greenery
    place('checkout', 'cashRegister', s * 0.45, -s * 0.95, 0, 0.98);
    place('plant', 'pottedPlant', s * 1.05, -s * 0.95, 0, 0.72);
    return filterInsideStorePolygon(store, items, 0.82);
  }

  // Bespoke Flagship 2: Mango — Airy central island fashion pavilion
  if (store.id === 'f3-mango') {
    place('rug', 'rugRound', 0, 0, 0, 1.3, '#f7e1b8');
    place('table', 'clothingTable', 0, 0.1, 0, 1.05);
    place('rack-n', 'clothingRack', -s * 0.85, -0.5, Math.PI / 2, 1.0);
    place('rack-s', 'clothingRack', s * 0.85, -0.5, -Math.PI / 2, 1.0);
    place('mannequin', 'mannequin', 0, s * 0.95, 0, 1.05);
    place('bench', 'benchCushionLow', -s * 0.6, s * 0.65, Math.PI / 4, 0.92);
    place('flowers', 'displayFlowers', s * 0.75, s * 0.7, -Math.PI / 4, 0.9);
    place('checkout', 'cashRegister', 0, -s * 0.95, 0, 0.92);
    return filterInsideStorePolygon(store, items, 0.82);
  }

  // Bespoke Flagship 3: Coach Leather — Luxury handbag gallery & leather client salon
  if (store.id === 'f3-coach') {
    place('rug', 'rugRectangle', 0, 0, 0, 1.25, '#f4bfd0');
    place('sofa', 'loungeDesignSofa', -s * 0.75, 0.2, Math.PI / 2, 0.95);
    place('coffee', 'tableCoffeeGlass', 0, 0.2, 0, 0.95);
    place('bags-1', 'shelfBags', s * 0.95, 0.3, -Math.PI / 2, 1.02);
    place('bags-2', 'shelfBags', s * 0.95, -0.7, -Math.PI / 2, 1.02);
    place('pedestal', 'displaySmall', 0, s * 0.95, 0, 1.0);
    place('lamp', 'lampFloor', -s * 0.95, -s * 0.8, 0, 0.95);
    place('checkout', 'cashRegister', 0, -s * 0.9, 0, 0.95);
    return filterInsideStorePolygon(store, items, 0.82);
  }

  // Bespoke Flagship 4: Aurelia Fine Jewels — Velvet jewellery gallery
  if (store.id === 'f3-aurelia') {
    place('rug', 'rugRound', 0, 0, 0, 1.2, '#d8c5f5');
    place('case-1', 'tableCoffeeGlass', -s * 0.65, 0.25, 0, 1.0);
    place('case-2', 'tableCoffeeGlass', s * 0.65, 0.25, 0, 1.0);
    place('display', 'displaySmall', 0, -0.45, 0, 1.0);
    place('chair-1', 'chairModern', -s * 0.65, 1.15, Math.PI, 0.65);
    place('chair-2', 'chairModern', s * 0.65, 1.15, Math.PI, 0.65);
    place('checkout', 'desk', 0, -s * 0.95, 0, 0.9);
    place('plant', 'pottedPlant', s * 0.9, -s * 0.85, 0, 0.7);
    return filterInsideStorePolygon(store, items, 0.82);
  }

  // Fallback to shared category interior presets for remaining Floor 3 boutiques
  return buildCategoryInteriorProps(store, floor);
}
