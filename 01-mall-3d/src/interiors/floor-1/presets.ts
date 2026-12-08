import type { PolygonFloor, PolygonStore } from '../../geometry';
import { LEXUS_STORE_CATEGORIES, type StoreCategoryVisual } from '../../lexusMall';
import {
  buildStoreLocalFrame,
  filterInsideStorePolygon,
  storeLocalToWorld,
  type InteriorPropPlacement,
} from '../shared';

function inferCategory(store: PolygonStore): StoreCategoryVisual {
  const mapped = LEXUS_STORE_CATEGORIES[store.id];
  if (mapped) return mapped;
  const n = store.name.toLowerCase();
  if (/coffee|starbucks|brioche|cafe|food|dining|matcha/.test(n)) return 'dining';
  if (/apple|dyson|sony|samsung|tech|pixel/.test(n)) return 'tech';
  if (/sephora|lush|aura|beauty|jewel/.test(n)) return 'beauty';
  if (/nike|adidas|puma|sport|foot|balance|trail/.test(n)) return 'sports';
  if (/department|home|anchor/.test(n)) return 'anchor';
  if (/zara|uniqlo|mango|rabbit|levis|superdry|coach|denim/.test(n)) return 'fashion';
  return 'lifestyle';
}

/**
 * Reusable category-based retail interior preset generator.
 * Places Kenney CC0 GLB displays, counters, seating, and plants inside any store
 * polygon using its entrance-oriented local frame, then filters strictly inside
 * polygon boundaries with wall clearance.
 */
export function buildCategoryInteriorProps(
  store: PolygonStore,
  floor: PolygonFloor,
  overrideCategory?: StoreCategoryVisual,
): InteriorPropPlacement[] {
  const category = overrideCategory ?? inferCategory(store);
  const frame = buildStoreLocalFrame(store, floor);
  const a = frame.facingAngle;
  const r = Math.min(frame.inscribedRadius, 5.2);
  const s = Math.max(r * 0.52, 1.5);
  const items: InteriorPropPlacement[] = [];

  const place = (
    suffix: string,
    asset: InteriorPropPlacement['asset'],
    right: number,
    forward: number,
    rotOffset = 0,
    scale = 1,
    tint?: string,
    y?: number,
  ) => {
    const pt = storeLocalToWorld(frame, right, forward);
    items.push({
      id: `${store.id}-${suffix}`,
      asset,
      x: pt.x,
      z: pt.z,
      y,
      rotationY: a + rotOffset,
      scale,
      tint,
    });
  };

  if (category === 'fashion') {
    place('rug', 'rugRectangle', 0, 0.2, 0, 1.15, '#f4bfd0');
    place('table-center', 'clothingTable', 0, 0.2, 0, 1.05);
    place('rack-l', 'clothingRack', -s, -0.3, Math.PI / 2, 1.0);
    place('rack-r', 'clothingRack', s, -0.3, -Math.PI / 2, 1.0);
    place('mannequin-l', 'mannequin', -s * 0.55, s * 0.85, 0, 1.05);
    place('mannequin-r', 'mannequin', s * 0.55, s * 0.85, 0, 1.05);
    place('checkout', 'cashRegister', 0, -s * 0.9, 0, 0.95);
    place('plant', 'pottedPlant', -s * 0.9, -s * 0.85, 0, 0.72);
  } else if (category === 'tech') {
    place('table-main', 'table', 0, 0.35, 0, 1.15);
    place('laptop-1', 'laptop', -0.62, 0.35, 0, 0.95, undefined, 0.96);
    place('laptop-2', 'laptop', 0.62, 0.35, Math.PI, 0.95, undefined, 0.96);
    place('table-l', 'tableCoffeeGlass', -s * 0.9, -0.2, 0, 1.0);
    place('screen-stand', 'sideTable', s * 0.9, -0.7, -Math.PI / 4, 1.05);
    place('screen-r', 'televisionModern', s * 0.9, -0.7, -Math.PI / 4, 0.95, undefined, 0.98);
    place('speaker', 'speaker', -s * 0.9, -s * 0.8, 0, 1.0);
    place('checkout', 'cashRegisterSelf', 0, -s * 0.9, 0, 1.0);
    place('stool-1', 'stoolBar', -0.85, 1.25, 0, 0.9);
    place('stool-2', 'stoolBar', 0.85, 1.25, 0, 0.9);
  } else if (category === 'beauty') {
    place('rug', 'rugRound', 0, 0.2, 0, 1.15, '#d8c5f5');
    place('display-center', 'displaySmall', 0, 0.25, 0, 1.05);
    place('flowers-l', 'displayFlowers', -s * 0.9, 0.4, Math.PI / 2, 0.95);
    place('bags-r', 'shelfBags', s * 0.9, -0.2, -Math.PI / 2, 0.95);
    place('checkout', 'cashRegister', 0, -s * 0.9, 0, 0.95);
    place('chair', 'loungeChair', -s * 0.8, -s * 0.85, Math.PI / 5, 0.9);
    place('plant', 'plantSmall1', s * 0.8, -s * 0.85, 0, 0.95);
  } else if (category === 'dining') {
    place('counter', 'kitchenCabinet', 0, -s * 0.9, 0, 1.15);
    place('bakery', 'displayBread', -s * 0.85, -s * 0.85, 0, 0.95);
    place('drinks', 'displayCans', s * 0.85, -s * 0.85, 0, 0.95);
    place('tbl-1', 'tableRound', -s * 0.62, 0.55, 0, 0.72);
    place('ch-1a', 'chairModern', -s * 0.62 - 0.95, 0.55, Math.PI / 2, 0.65);
    place('ch-1b', 'chairModern', -s * 0.62 + 0.95, 0.55, -Math.PI / 2, 0.65);
    place('tbl-2', 'tableRound', s * 0.62, 0.55, 0, 0.72);
    place('ch-2a', 'chairModern', s * 0.62 - 0.95, 0.55, Math.PI / 2, 0.65);
    place('ch-2b', 'chairModern', s * 0.62 + 0.95, 0.55, -Math.PI / 2, 0.65);
    place('plant', 'pottedPlant', 0, s * 0.8, 0, 0.72);
  } else if (category === 'sports') {
    place('bench', 'benchCushionLow', 0, 0.5, 0, 1.05);
    place('shelves-l', 'shelfBoxes', -s, -0.2, Math.PI / 2, 1.0);
    place('shelves-r', 'shelfBoxes', s, -0.2, -Math.PI / 2, 1.0);
    place('mannequin', 'mannequin', 0, s * 0.95, 0, 1.05);
    place('display', 'displaySmall', -s * 0.7, -s * 0.85, 0, 0.95);
    place('checkout', 'cashRegister', s * 0.5, -s * 0.9, 0, 0.95);
  } else if (category === 'anchor') {
    place('rug', 'rugRectangle', 0, 0, 0, 1.35, '#eadac6');
    place('sofa', 'loungeDesignSofa', -s * 0.8, 0.2, Math.PI / 2, 1.0);
    place('coffee', 'tableCoffeeGlass', 0, 0.2, 0, 1.0);
    place('rack-1', 'clothingRack', s * 0.95, 0.4, -Math.PI / 2, 1.0);
    place('table-cloth', 'clothingTable', 0, s * 0.95, 0, 1.0);
    place('bookcase', 'bookcaseOpen', -s * 0.85, -s * 0.9, 0, 1.0);
    place('checkout', 'cashRegister', s * 0.6, -s * 0.9, 0, 1.0);
    place('plant', 'pottedPlant', s * 1.1, -s * 0.85, 0, 0.75);
  } else {
    // Lifestyle / Watches / Books / Goods
    place('rug', 'rugRound', 0, 0.1, 0, 1.1, '#f7e1b8');
    place('display', 'displaySmall', 0, 0.1, 0, 1.05);
    place('shelf-l', 'bookcaseOpenLow', -s * 0.9, -0.2, Math.PI / 2, 1.0);
    place('shelf-r', 'shelfEnd', s * 0.9, -0.2, -Math.PI / 2, 1.0);
    place('checkout', 'cashRegister', 0, -s * 0.9, 0, 0.95);
    place('plant', 'pottedPlant', -s * 0.85, s * 0.8, 0, 0.72);
  }

  return filterInsideStorePolygon(store, items, 0.85);
}
