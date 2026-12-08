import type {
  Connector,
  MallRoute,
  Point,
} from '@never-lose-it/recovery-logic';
import {
  cloneMall,
  syncStoreRectFromPolygon,
  type PolygonFloor,
  type PolygonMall,
  type PolygonStore,
} from './geometry';

export type FloorZoneRect = {
  id: string;
  label: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

/**
 * Shared walkable concourse corridors for polygon-based Lexus Mall (90m x 65m).
 * All perimeter wings share walls; these corridors and central atrium lanes remain
 * completely unobstructed across Floors 1-3 (and connect the vertical shafts on Floor 4).
 */
export const LEXUS_CORRIDOR_ZONES: FloorZoneRect[] = [
  { id: 'north-concourse', label: 'North Concourse', minX: 14, maxX: 76, minZ: 13.5, maxZ: 23.5 },
  { id: 'south-concourse', label: 'South Concourse', minX: 14, maxX: 76, minZ: 41.5, maxZ: 51.5 },
  { id: 'west-concourse', label: 'West Concourse', minX: 13.5, maxX: 26.5, minZ: 14, maxZ: 51 },
  { id: 'east-concourse', label: 'East Concourse', minX: 63.5, maxX: 76.5, minZ: 14, maxZ: 51 },
  { id: 'central-atrium', label: 'Grand Central Atrium', minX: 39.5, maxX: 50.5, minZ: 3.5, maxZ: 61.5 },
];

export type FloorVisualMeta = {
  subtitle: string;
  accentColor: string;
  deckTint: string;
};

export const LEXUS_FLOOR_META: Record<string, FloorVisualMeta> = {
  f1: {
    subtitle: 'Grand Concourse & Flagships',
    accentColor: '#7c6ef6',
    deckTint: '#f7f4ed',
  },
  f2: {
    subtitle: 'Tech, Lifestyle & Footwear',
    accentColor: '#38bdf8',
    deckTint: '#f7f4ed',
  },
  f3: {
    subtitle: 'Contemporary Fashion & Boutiques',
    accentColor: '#a78bfa',
    deckTint: '#f7f4ed',
  },
  f4: {
    subtitle: 'IMAX Cinema, Arcade & Skyline Dining',
    accentColor: '#f59e0b',
    deckTint: '#f7f4ed',
  },
};

export type StoreCategoryVisual =
  | 'fashion'
  | 'tech'
  | 'beauty'
  | 'dining'
  | 'sports'
  | 'lifestyle'
  | 'cinema'
  | 'arcade'
  | 'anchor';

export const LEXUS_STORE_CATEGORIES: Record<string, StoreCategoryVisual> = {
  // Floor 1
  'f1-lexus-dept': 'anchor',
  'f1-sephora': 'beauty',
  'f1-apple': 'tech',
  'f1-starbucks': 'dining',
  'f1-zara': 'fashion',
  'f1-dyson': 'tech',
  'f1-brioche': 'dining',
  'f1-muji': 'lifestyle',
  'f1-uniqlo': 'fashion',
  'f1-lush': 'beauty',
  'f1-optica': 'lifestyle',
  'f1-nike': 'sports',
  'f1-hm-home': 'anchor',
  'f1-chrono': 'lifestyle',
  'f1-aura': 'beauty',
  // Floor 2
  'f2-sony': 'anchor',
  'f2-bose': 'tech',
  'f2-adidas': 'sports',
  'f2-lego': 'lifestyle',
  'f2-samsung': 'tech',
  'f2-puma': 'sports',
  'f2-new-balance': 'sports',
  'f2-pixel-lab': 'tech',
  'f2-footlocker': 'sports',
  'f2-crossword': 'lifestyle',
  'f2-fossil': 'lifestyle',
  'f2-trail-peak': 'sports',
  'f2-samsonite': 'anchor',
  'f2-matcha': 'dining',
  'f2-kawaii': 'beauty',
  // Floor 3
  'f3-atelier-moda': 'anchor',
  'rare-rabbit': 'fashion',
  'f3-massimo': 'fashion',
  'f3-cos': 'fashion',
  'f3-levis': 'fashion',
  'f3-superdry': 'anchor',
  'f3-third-wave': 'dining',
  'f3-aurelia': 'beauty',
  'f3-coach': 'fashion',
  'f3-charles-keith': 'beauty',
  'f3-artisan-loom': 'lifestyle',
  'f3-studio-denim': 'fashion',
  'f3-aldo': 'fashion',
  'f3-mango': 'fashion',
  'f3-silk-linen': 'lifestyle',
  // Floor 4
  'f4-imax': 'cinema',
  'f4-arcade': 'arcade',
  'f4-dining': 'dining',
};

/**
 * Irregular architectural chamfered mall footprint (16 vertices, 90m x 65m envelope)
 * with angled corner wings and recessed North & South arrival plazas.
 */
export const LEXUS_FLOOR_BOUNDARY: Point[] = [
  { x: 0, z: 12 },
  { x: 12, z: 0 },
  { x: 38, z: 0 },
  { x: 40, z: 3 },
  { x: 50, z: 3 },
  { x: 52, z: 0 },
  { x: 78, z: 0 },
  { x: 90, z: 12 },
  { x: 90, z: 53 },
  { x: 78, z: 65 },
  { x: 52, z: 65 },
  { x: 50, z: 62 },
  { x: 40, z: 62 },
  { x: 38, z: 65 },
  { x: 12, z: 65 },
  { x: 0, z: 53 },
];

const FLOOR_IDS = ['f1', 'f2', 'f3', 'f4'] as const;

function polyStore(
  id: string,
  name: string,
  floorId: string,
  polygon: Point[],
  entrance: Point,
): PolygonStore {
  return syncStoreRectFromPolygon({
    id,
    name,
    floorId,
    center: { x: 0, z: 0 },
    width: 1,
    depth: 1,
    polygon,
    entrance,
  });
}

function buildFloorConnectors(floorIndex: number): Connector[] {
  const floorId = FLOOR_IDS[floorIndex];
  const prevFloorId = floorIndex > 0 ? FLOOR_IDS[floorIndex - 1] : undefined;
  const nextFloorId =
    floorIndex < FLOOR_IDS.length - 1 ? FLOOR_IDS[floorIndex + 1] : undefined;

  const adjacentLinks = (suffix: string): string[] => {
    const links: string[] = [];
    if (prevFloorId) links.push(`${prevFloorId}-${suffix}`);
    if (nextFloorId) links.push(`${nextFloorId}-${suffix}`);
    return links;
  };

  const allOtherFloorLinks = (suffix: string): string[] =>
    FLOOR_IDS.filter((id) => id !== floorId).map((id) => `${id}-${suffix}`);

  return [
    {
      id: `${floorId}-esc-north`,
      kind: 'escalator',
      floorId,
      position: { x: 45, z: 25 },
      connectsTo: adjacentLinks('esc-north'),
    },
    {
      id: `${floorId}-esc-south`,
      kind: 'escalator',
      floorId,
      position: { x: 45, z: 40 },
      connectsTo: adjacentLinks('esc-south'),
    },
    {
      id: `${floorId}-lift-west`,
      kind: 'lift',
      floorId,
      position: { x: 21, z: 32.5 },
      connectsTo: allOtherFloorLinks('lift-west'),
    },
    {
      id: `${floorId}-lift-east`,
      kind: 'lift',
      floorId,
      position: { x: 69, z: 32.5 },
      connectsTo: allOtherFloorLinks('lift-east'),
    },
    {
      id: `${floorId}-stairs-north`,
      kind: 'stairs',
      floorId,
      position: { x: 45, z: 15.5 },
      connectsTo: adjacentLinks('stairs-north'),
    },
    {
      id: `${floorId}-stairs-south`,
      kind: 'stairs',
      floorId,
      position: { x: 45, z: 49.5 },
      connectsTo: adjacentLinks('stairs-south'),
    },
  ];
}

/**
 * Floor 1 — Connected wall-sharing perimeter retail wings (L-shaped anchors,
 * trapezoidal corner shops, adjoining inline shops) + 2 chamfered central retail islands.
 */
const floor1: PolygonFloor = {
  id: 'f1',
  label: 'Floor 1',
  level: 1,
  width: 90,
  depth: 65,
  boundary: LEXUS_FLOOR_BOUNDARY.map((p) => ({ ...p })),
  stores: [
    // NW L-shaped flagship anchor hugging NW chamfer
    polyStore(
      'f1-lexus-dept',
      'Lexus Department',
      'f1',
      [
        { x: 1, z: 12 },
        { x: 12, z: 1 },
        { x: 20, z: 1 },
        { x: 20, z: 13 },
        { x: 13, z: 13 },
        { x: 13, z: 26 },
        { x: 1, z: 26 },
      ],
      { x: 15, z: 15.5 },
    ),
    // Connected North-West inline + trapezoidal entry corner
    polyStore(
      'f1-sephora',
      'Sephora',
      'f1',
      [
        { x: 20, z: 1 },
        { x: 30, z: 1 },
        { x: 30, z: 13 },
        { x: 20, z: 13 },
      ],
      { x: 25, z: 14.5 },
    ),
    polyStore(
      'f1-apple',
      'Apple Store',
      'f1',
      [
        { x: 30, z: 1 },
        { x: 38, z: 1 },
        { x: 39.5, z: 3.5 },
        { x: 39.5, z: 13 },
        { x: 30, z: 13 },
      ],
      { x: 35, z: 14.5 },
    ),
    // Connected North-East trapezoidal entry corner + inline + NE L-shaped flagship
    polyStore(
      'f1-starbucks',
      'Starbucks Reserve',
      'f1',
      [
        { x: 50.5, z: 3.5 },
        { x: 52, z: 1 },
        { x: 61, z: 1 },
        { x: 61, z: 13 },
        { x: 50.5, z: 13 },
      ],
      { x: 55.5, z: 14.5 },
    ),
    polyStore(
      'f1-zara',
      'Zara Flagship',
      'f1',
      [
        { x: 61, z: 1 },
        { x: 71, z: 1 },
        { x: 71, z: 13 },
        { x: 61, z: 13 },
      ],
      { x: 66, z: 14.5 },
    ),
    polyStore(
      'f1-dyson',
      'Dyson Studio',
      'f1',
      [
        { x: 71, z: 1 },
        { x: 78, z: 1 },
        { x: 89, z: 12 },
        { x: 89, z: 26 },
        { x: 77, z: 26 },
        { x: 77, z: 13 },
        { x: 71, z: 13 },
      ],
      { x: 75, z: 15.5 },
    ),
    // West & East Mid-Wing connected shops (sharing walls with North & South L-anchors)
    polyStore(
      'f1-brioche',
      'Maison Brioche',
      'f1',
      [
        { x: 1, z: 26 },
        { x: 13, z: 26 },
        { x: 13, z: 39 },
        { x: 1, z: 39 },
      ],
      { x: 14.5, z: 32.5 },
    ),
    polyStore(
      'f1-muji',
      'MUJI Living',
      'f1',
      [
        { x: 77, z: 26 },
        { x: 89, z: 26 },
        { x: 89, z: 39 },
        { x: 77, z: 39 },
      ],
      { x: 75.5, z: 32.5 },
    ),
    // SW L-shaped anchor + connected South-West inline & trapezoidal entry corner
    polyStore(
      'f1-uniqlo',
      'Uniqlo',
      'f1',
      [
        { x: 1, z: 39 },
        { x: 13, z: 39 },
        { x: 13, z: 52 },
        { x: 22, z: 52 },
        { x: 22, z: 64 },
        { x: 12, z: 64 },
        { x: 1, z: 53 },
      ],
      { x: 15, z: 49.5 },
    ),
    polyStore(
      'f1-lush',
      'Lush Botanicals',
      'f1',
      [
        { x: 22, z: 52 },
        { x: 31, z: 52 },
        { x: 31, z: 64 },
        { x: 22, z: 64 },
      ],
      { x: 26.5, z: 50.5 },
    ),
    polyStore(
      'f1-optica',
      'Optica Atelier',
      'f1',
      [
        { x: 31, z: 52 },
        { x: 39.5, z: 52 },
        { x: 39.5, z: 61.5 },
        { x: 38, z: 64 },
        { x: 31, z: 64 },
      ],
      { x: 35, z: 50.5 },
    ),
    // South-East connected flagship + SE L-shaped anchor
    polyStore(
      'f1-nike',
      'Nike Rise',
      'f1',
      [
        { x: 50.5, z: 52 },
        { x: 68, z: 52 },
        { x: 68, z: 64 },
        { x: 52, z: 64 },
        { x: 50.5, z: 61.5 },
      ],
      { x: 59, z: 50.5 },
    ),
    polyStore(
      'f1-hm-home',
      'H&M Home',
      'f1',
      [
        { x: 68, z: 52 },
        { x: 77, z: 52 },
        { x: 77, z: 39 },
        { x: 89, z: 39 },
        { x: 89, z: 53 },
        { x: 78, z: 64 },
        { x: 68, z: 64 },
      ],
      { x: 75, z: 49.5 },
    ),
    // Two sculpted Central Retail Islands flanking the Grand Atrium
    polyStore(
      'f1-chrono',
      'Chrono Swiss',
      'f1',
      [
        { x: 28.5, z: 24 },
        { x: 37.5, z: 24 },
        { x: 39, z: 26 },
        { x: 39, z: 39 },
        { x: 37.5, z: 41 },
        { x: 28.5, z: 41 },
        { x: 27, z: 39 },
        { x: 27, z: 26 },
      ],
      { x: 33, z: 22.5 },
    ),
    polyStore(
      'f1-aura',
      'Aura Wellness',
      'f1',
      [
        { x: 52.5, z: 24 },
        { x: 61.5, z: 24 },
        { x: 63, z: 26 },
        { x: 63, z: 39 },
        { x: 61.5, z: 41 },
        { x: 52.5, z: 41 },
        { x: 51, z: 39 },
        { x: 51, z: 26 },
      ],
      { x: 57, z: 22.5 },
    ),
  ],
  checkpoints: [
    { id: 'f1-cp1', name: 'North Atrium Lost & Found', floorId: 'f1', position: { x: 33, z: 18.5 } },
    { id: 'f1-cp2', name: 'South Main Concierge', floorId: 'f1', position: { x: 57, z: 46.5 } },
    { id: 'f1-cp3', name: 'West Promenade Security', floorId: 'f1', position: { x: 18, z: 22 } },
  ],
  connectors: buildFloorConnectors(0),
};

/**
 * Floor 2 — Connected wall-sharing tech & sport wings + split central boutique island.
 * Preserves stable checkpoint ID `f2-cp1` in the Grand Central Atrium.
 */
const floor2: PolygonFloor = {
  id: 'f2',
  label: 'Floor 2',
  level: 2,
  width: 90,
  depth: 65,
  boundary: LEXUS_FLOOR_BOUNDARY.map((p) => ({ ...p })),
  stores: [
    polyStore(
      'f2-sony',
      'Sony Experience',
      'f2',
      [
        { x: 1, z: 12 },
        { x: 12, z: 1 },
        { x: 22, z: 1 },
        { x: 22, z: 13 },
        { x: 13, z: 13 },
        { x: 13, z: 25 },
        { x: 1, z: 25 },
      ],
      { x: 16, z: 15.5 },
    ),
    polyStore(
      'f2-bose',
      'Bose Sound Bar',
      'f2',
      [
        { x: 22, z: 1 },
        { x: 31, z: 1 },
        { x: 31, z: 13 },
        { x: 22, z: 13 },
      ],
      { x: 26.5, z: 14.5 },
    ),
    polyStore(
      'f2-adidas',
      'Adidas Originals',
      'f2',
      [
        { x: 31, z: 1 },
        { x: 38, z: 1 },
        { x: 39.5, z: 3.5 },
        { x: 39.5, z: 13 },
        { x: 31, z: 13 },
      ],
      { x: 35, z: 14.5 },
    ),
    polyStore(
      'f2-lego',
      'LEGO Discovery',
      'f2',
      [
        { x: 50.5, z: 3.5 },
        { x: 52, z: 1 },
        { x: 60, z: 1 },
        { x: 60, z: 13 },
        { x: 50.5, z: 13 },
      ],
      { x: 55, z: 14.5 },
    ),
    polyStore(
      'f2-samsung',
      'Samsung Galaxy Hub',
      'f2',
      [
        { x: 60, z: 1 },
        { x: 72, z: 1 },
        { x: 72, z: 13 },
        { x: 60, z: 13 },
      ],
      { x: 66, z: 14.5 },
    ),
    polyStore(
      'f2-puma',
      'Puma Studio',
      'f2',
      [
        { x: 72, z: 1 },
        { x: 78, z: 1 },
        { x: 89, z: 12 },
        { x: 89, z: 27 },
        { x: 77, z: 27 },
        { x: 77, z: 13 },
        { x: 72, z: 13 },
      ],
      { x: 75, z: 16 },
    ),
    polyStore(
      'f2-new-balance',
      'New Balance Lab',
      'f2',
      [
        { x: 1, z: 25 },
        { x: 13, z: 25 },
        { x: 13, z: 40 },
        { x: 1, z: 40 },
      ],
      { x: 14.5, z: 32.5 },
    ),
    polyStore(
      'f2-pixel-lab',
      'Pixel Tech Lab',
      'f2',
      [
        { x: 77, z: 27 },
        { x: 89, z: 27 },
        { x: 89, z: 40 },
        { x: 77, z: 40 },
      ],
      { x: 75.5, z: 33.5 },
    ),
    polyStore(
      'f2-footlocker',
      'Foot Locker',
      'f2',
      [
        { x: 1, z: 40 },
        { x: 13, z: 40 },
        { x: 13, z: 52 },
        { x: 21, z: 52 },
        { x: 21, z: 64 },
        { x: 12, z: 64 },
        { x: 1, z: 53 },
      ],
      { x: 15, z: 49.5 },
    ),
    polyStore(
      'f2-crossword',
      'Crossword Books',
      'f2',
      [
        { x: 21, z: 52 },
        { x: 31, z: 52 },
        { x: 31, z: 64 },
        { x: 21, z: 64 },
      ],
      { x: 26, z: 50.5 },
    ),
    polyStore(
      'f2-fossil',
      'Fossil Watch Co.',
      'f2',
      [
        { x: 31, z: 52 },
        { x: 39.5, z: 52 },
        { x: 39.5, z: 61.5 },
        { x: 38, z: 64 },
        { x: 31, z: 64 },
      ],
      { x: 35, z: 50.5 },
    ),
    polyStore(
      'f2-trail-peak',
      'Trail & Peak Gear',
      'f2',
      [
        { x: 50.5, z: 52 },
        { x: 67, z: 52 },
        { x: 67, z: 64 },
        { x: 52, z: 64 },
        { x: 50.5, z: 61.5 },
      ],
      { x: 58.5, z: 50.5 },
    ),
    polyStore(
      'f2-samsonite',
      'Samsonite Travel',
      'f2',
      [
        { x: 67, z: 52 },
        { x: 77, z: 52 },
        { x: 77, z: 40 },
        { x: 89, z: 40 },
        { x: 89, z: 53 },
        { x: 78, z: 64 },
        { x: 67, z: 64 },
      ],
      { x: 75, z: 49.5 },
    ),
    // Two sculpted Central Retail Islands (angled boutique pavilions)
    polyStore(
      'f2-matcha',
      'Kyoto Matcha House',
      'f2',
      [
        { x: 27, z: 25.5 },
        { x: 29, z: 24 },
        { x: 39, z: 24 },
        { x: 39, z: 41 },
        { x: 29, z: 41 },
        { x: 27, z: 39.5 },
      ],
      { x: 33, z: 22.5 },
    ),
    polyStore(
      'f2-kawaii',
      'Miniso Goods',
      'f2',
      [
        { x: 51, z: 24 },
        { x: 61, z: 24 },
        { x: 63, z: 25.5 },
        { x: 63, z: 39.5 },
        { x: 61, z: 41 },
        { x: 51, z: 41 },
      ],
      { x: 57, z: 42.5 },
    ),
  ],
  checkpoints: [
    // Stable ID 'f2-cp1' in the Grand Central Atrium
    { id: 'f2-cp1', name: 'Central Atrium Recovery Hub', floorId: 'f2', position: { x: 45, z: 32.5 } },
    { id: 'f2-cp2', name: 'East Gallery Security Desk', floorId: 'f2', position: { x: 66, z: 18.5 } },
    { id: 'f2-cp3', name: 'South Lounge Info Desk', floorId: 'f2', position: { x: 57, z: 46.5 } },
  ],
  connectors: buildFloorConnectors(1),
};

/**
 * Floor 3 — Contemporary Fashion & Boutiques.
 * Preserves stable store ID `rare-rabbit` ("Rare Rabbit") with a clear concourse entrance.
 */
const floor3: PolygonFloor = {
  id: 'f3',
  label: 'Floor 3',
  level: 3,
  width: 90,
  depth: 65,
  boundary: LEXUS_FLOOR_BOUNDARY.map((p) => ({ ...p })),
  stores: [
    polyStore(
      'f3-atelier-moda',
      'Atelier Moda',
      'f3',
      [
        { x: 1, z: 12 },
        { x: 12, z: 1 },
        { x: 19, z: 1 },
        { x: 19, z: 13 },
        { x: 13, z: 13 },
        { x: 13, z: 26 },
        { x: 1, z: 26 },
      ],
      { x: 15, z: 15.5 },
    ),
    // Preserved flagship demo store: Rare Rabbit (shares walls with Atelier Moda & Massimo Dutti)
    polyStore(
      'rare-rabbit',
      'Rare Rabbit',
      'f3',
      [
        { x: 19, z: 1 },
        { x: 30, z: 1 },
        { x: 30, z: 13 },
        { x: 19, z: 13 },
      ],
      { x: 24.5, z: 14.5 },
    ),
    polyStore(
      'f3-massimo',
      'Massimo Dutti',
      'f3',
      [
        { x: 30, z: 1 },
        { x: 38, z: 1 },
        { x: 39.5, z: 3.5 },
        { x: 39.5, z: 13 },
        { x: 30, z: 13 },
      ],
      { x: 34.5, z: 14.5 },
    ),
    polyStore(
      'f3-cos',
      'COS Minimal',
      'f3',
      [
        { x: 50.5, z: 3.5 },
        { x: 52, z: 1 },
        { x: 61, z: 1 },
        { x: 61, z: 13 },
        { x: 50.5, z: 13 },
      ],
      { x: 55.5, z: 14.5 },
    ),
    polyStore(
      'f3-levis',
      "Levi's Tailor Shop",
      'f3',
      [
        { x: 61, z: 1 },
        { x: 71, z: 1 },
        { x: 71, z: 13 },
        { x: 61, z: 13 },
      ],
      { x: 66, z: 14.5 },
    ),
    polyStore(
      'f3-superdry',
      'Superdry',
      'f3',
      [
        { x: 71, z: 1 },
        { x: 78, z: 1 },
        { x: 89, z: 12 },
        { x: 89, z: 26 },
        { x: 77, z: 26 },
        { x: 77, z: 13 },
        { x: 71, z: 13 },
      ],
      { x: 75, z: 15.5 },
    ),
    polyStore(
      'f3-third-wave',
      'Third Wave Coffee',
      'f3',
      [
        { x: 1, z: 26 },
        { x: 13, z: 26 },
        { x: 13, z: 39 },
        { x: 1, z: 39 },
      ],
      { x: 14.5, z: 32.5 },
    ),
    polyStore(
      'f3-aurelia',
      'Aurelia Fine Jewels',
      'f3',
      [
        { x: 77, z: 26 },
        { x: 89, z: 26 },
        { x: 89, z: 39 },
        { x: 77, z: 39 },
      ],
      { x: 75.5, z: 32.5 },
    ),
    polyStore(
      'f3-coach',
      'Coach Leather',
      'f3',
      [
        { x: 1, z: 39 },
        { x: 13, z: 39 },
        { x: 13, z: 52 },
        { x: 22, z: 52 },
        { x: 22, z: 64 },
        { x: 12, z: 64 },
        { x: 1, z: 53 },
      ],
      { x: 15, z: 49.5 },
    ),
    polyStore(
      'f3-charles-keith',
      'Charles & Keith',
      'f3',
      [
        { x: 22, z: 52 },
        { x: 31, z: 52 },
        { x: 31, z: 64 },
        { x: 22, z: 64 },
      ],
      { x: 26.5, z: 50.5 },
    ),
    polyStore(
      'f3-artisan-loom',
      'Artisan Loom',
      'f3',
      [
        { x: 31, z: 52 },
        { x: 39.5, z: 52 },
        { x: 39.5, z: 61.5 },
        { x: 38, z: 64 },
        { x: 31, z: 64 },
      ],
      { x: 35, z: 50.5 },
    ),
    polyStore(
      'f3-studio-denim',
      'Studio Denim',
      'f3',
      [
        { x: 50.5, z: 52 },
        { x: 67, z: 52 },
        { x: 67, z: 64 },
        { x: 52, z: 64 },
        { x: 50.5, z: 61.5 },
      ],
      { x: 58.5, z: 50.5 },
    ),
    polyStore(
      'f3-aldo',
      'Aldo Footwear',
      'f3',
      [
        { x: 67, z: 52 },
        { x: 77, z: 52 },
        { x: 77, z: 39 },
        { x: 89, z: 39 },
        { x: 89, z: 53 },
        { x: 78, z: 64 },
        { x: 67, z: 64 },
      ],
      { x: 75, z: 49.5 },
    ),
    // Two sculpted Central Retail Islands on Floor 3
    polyStore(
      'f3-mango',
      'Mango',
      'f3',
      [
        { x: 28.5, z: 24 },
        { x: 37.5, z: 24 },
        { x: 39, z: 26 },
        { x: 39, z: 39 },
        { x: 37.5, z: 41 },
        { x: 28.5, z: 41 },
        { x: 27, z: 39 },
        { x: 27, z: 26 },
      ],
      { x: 33, z: 22.5 },
    ),
    polyStore(
      'f3-silk-linen',
      'Silk & Linen',
      'f3',
      [
        { x: 52.5, z: 24 },
        { x: 61.5, z: 24 },
        { x: 63, z: 26 },
        { x: 63, z: 39 },
        { x: 61.5, z: 41 },
        { x: 52.5, z: 41 },
        { x: 51, z: 39 },
        { x: 51, z: 26 },
      ],
      { x: 57, z: 22.5 },
    ),
  ],
  checkpoints: [
    { id: 'f3-cp1', name: 'West Fashion Concourse Desk', floorId: 'f3', position: { x: 24.5, z: 18.5 } },
    { id: 'f3-cp2', name: 'Central Atrium Desk', floorId: 'f3', position: { x: 57, z: 18.5 } },
    { id: 'f3-cp3', name: 'South Terrace Security', floorId: 'f3', position: { x: 33, z: 46.5 } },
  ],
  connectors: buildFloorConnectors(2),
};

/**
 * Floor 4 — Entertainment & Cinema Floor with 3 sculpted irregular polygon flagship venues
 * wrapping the chamfered outer walls and framing the open Grand Atrium & IMAX lobby.
 */
const floor4: PolygonFloor = {
  id: 'f4',
  label: 'Floor 4',
  level: 4,
  width: 90,
  depth: 65,
  boundary: LEXUS_FLOOR_BOUNDARY.map((p) => ({ ...p })),
  stores: [
    // C-shaped flagship cinema complex wrapping the West Lift Lobby
    polyStore(
      'f4-imax',
      'Lexus IMAX Multiplex',
      'f4',
      [
        { x: 1, z: 12 },
        { x: 12, z: 1 },
        { x: 28, z: 1 },
        { x: 28, z: 15 },
        { x: 17, z: 19 },
        { x: 17, z: 46 },
        { x: 28, z: 50 },
        { x: 28, z: 64 },
        { x: 12, z: 64 },
        { x: 1, z: 53 },
      ],
      { x: 21, z: 23 },
    ),
    // Angled NE Bowling & Arcade pavilion
    polyStore(
      'f4-arcade',
      'StrikeZone Bowling & Arcade',
      'f4',
      [
        { x: 50.5, z: 3.5 },
        { x: 52, z: 1 },
        { x: 78, z: 1 },
        { x: 89, z: 12 },
        { x: 89, z: 26 },
        { x: 73, z: 26 },
        { x: 64, z: 21 },
        { x: 50.5, z: 21 },
      ],
      { x: 59, z: 23 },
    ),
    // Angled SE Food Hall & Skyline Lounge
    polyStore(
      'f4-dining',
      'Skyline Food Hall & Lounge',
      'f4',
      [
        { x: 50.5, z: 44 },
        { x: 64, z: 44 },
        { x: 73, z: 39 },
        { x: 89, z: 39 },
        { x: 89, z: 53 },
        { x: 78, z: 64 },
        { x: 52, z: 64 },
        { x: 50.5, z: 61.5 },
      ],
      { x: 59, z: 42 },
    ),
  ],
  checkpoints: [
    { id: 'f4-cp1', name: 'IMAX Lobby Recovery Desk', floorId: 'f4', position: { x: 31, z: 26 } },
    { id: 'f4-cp2', name: 'Skyline Atrium Concierge', floorId: 'f4', position: { x: 58, z: 32.5 } },
  ],
  connectors: buildFloorConnectors(3),
};

export const lexusMall: PolygonMall = {
  id: 'lexus',
  name: 'Lexus Mall',
  floors: [floor1, floor2, floor3, floor4],
};

export function createLexusMall(): PolygonMall {
  return cloneMall(lexusMall);
}

/**
 * Sample cross-floor walkable route:
 * Rare Rabbit (Floor 3) -> Central Escalator North -> Central Atrium Recovery Hub (f2-cp1, Floor 2).
 */
export const LEXUS_DEMO_ROUTE: MallRoute = {
  checkpointId: 'f2-cp1',
  segments: [
    {
      floorId: 'f3',
      points: [
        { x: 24.5, z: 14.5 },
        { x: 24.5, z: 19.5 },
        { x: 45, z: 19.5 },
        { x: 45, z: 25 },
      ],
      instruction:
        'Walk east along the North Concourse from Rare Rabbit to Central Escalator North, then descend to Floor 2.',
    },
    {
      floorId: 'f2',
      points: [
        { x: 45, z: 25 },
        { x: 45, z: 32.5 },
      ],
      instruction:
        'Step off Central Escalator North on Floor 2 and continue straight to Central Atrium Recovery Hub.',
    },
  ],
};
