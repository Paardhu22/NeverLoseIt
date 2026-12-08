// Store identities and category-based interior presets for Floor 2. Keyed by the existing lexusMall store ids.
// Colours are soft pastels so the interiors sit inside the black/pastel architectural style.
export type ItemKind =
  | 'display-table' | 'device-stand' | 'wall-shelf' | 'tv-wall' | 'speaker-plinth' | 'listening-chair'
  | 'shoe-wall' | 'shoe-bench' | 'apparel-rack' | 'counter' | 'sofa' | 'armchair' | 'coffee-table' | 'stool'
  | 'cafe-table' | 'plant' | 'bookcase' | 'book-table' | 'watch-case' | 'brick-table' | 'brick-bin'
  | 'luggage-stack' | 'luggage-wall' | 'gear-rack' | 'tent' | 'plush-bin' | 'recovery-desk' | 'totem' | 'rug';

export type Archetype =
  | 'electronics' | 'audio' | 'footwear' | 'toys' | 'books' | 'watches' | 'outdoor' | 'luggage' | 'tea' | 'lifestyle';

export type Identity = {
  /** Interior floor tint. */
  floor: string;
  /** Wall / cutaway shell colour. */
  wall: string;
  /** Brand-ish accent used on counters, trims and signage. */
  accent: string;
  /** Furniture body colour. */
  body: string;
  /** Product colours (cycled over displayed goods). */
  goods: string[];
};

export type ArchetypeConfig = {
  /** Wall units, cycled along the perimeter. */
  wall: ItemKind[];
  maxWall: number;
  /** Island displays on the clearance grid, cycled. */
  island: ItemKind[];
  maxIsland: number;
  counter: ItemKind;
  /** Optional waiting cluster (sofa + table + armchair) when the shop is big enough. */
  seating: boolean;
  plants: number;
};

export const ARCHETYPES: Record<Archetype, ArchetypeConfig> = {
  electronics: { wall: ['tv-wall', 'wall-shelf', 'wall-shelf'], maxWall: 12, island: ['display-table', 'device-stand', 'display-table', 'device-stand'], maxIsland: 10, counter: 'counter', seating: true, plants: 2 },
  audio: { wall: ['wall-shelf', 'tv-wall'], maxWall: 10, island: ['speaker-plinth', 'listening-chair', 'display-table', 'speaker-plinth'], maxIsland: 9, counter: 'counter', seating: true, plants: 2 },
  footwear: { wall: ['shoe-wall', 'shoe-wall', 'apparel-rack'], maxWall: 14, island: ['shoe-bench', 'apparel-rack', 'shoe-bench', 'display-table'], maxIsland: 8, counter: 'counter', seating: true, plants: 1 },
  toys: { wall: ['wall-shelf', 'brick-bin'], maxWall: 10, island: ['brick-table', 'brick-bin', 'brick-table', 'brick-bin'], maxIsland: 9, counter: 'counter', seating: false, plants: 1 },
  books: { wall: ['bookcase', 'bookcase', 'bookcase'], maxWall: 16, island: ['book-table', 'bookcase', 'book-table'], maxIsland: 6, counter: 'counter', seating: true, plants: 3 },
  watches: { wall: ['wall-shelf', 'watch-case'], maxWall: 8, island: ['watch-case', 'display-table', 'watch-case'], maxIsland: 6, counter: 'counter', seating: true, plants: 1 },
  outdoor: { wall: ['gear-rack', 'wall-shelf', 'gear-rack'], maxWall: 14, island: ['tent', 'gear-rack', 'apparel-rack', 'display-table'], maxIsland: 8, counter: 'counter', seating: false, plants: 3 },
  luggage: { wall: ['luggage-wall', 'luggage-wall', 'wall-shelf'], maxWall: 14, island: ['luggage-stack', 'luggage-stack', 'display-table'], maxIsland: 8, counter: 'counter', seating: false, plants: 1 },
  tea: { wall: ['wall-shelf', 'wall-shelf'], maxWall: 8, island: ['cafe-table', 'cafe-table', 'cafe-table'], maxIsland: 8, counter: 'counter', seating: true, plants: 4 },
  lifestyle: { wall: ['wall-shelf', 'wall-shelf', 'plush-bin'], maxWall: 14, island: ['plush-bin', 'display-table', 'plush-bin', 'display-table'], maxIsland: 10, counter: 'counter', seating: true, plants: 2 },
};

type StorePreset = { archetype: Archetype; identity: Identity };

const id = (floor: string, wall: string, accent: string, body: string, goods: string[]): Identity => ({ floor, wall, accent, body, goods });

/** One entry per existing Floor 2 store id (all 15). Unknown ids fall back by name in `presetFor`. */
export const FLOOR2_STORE_PRESETS: Record<string, StorePreset> = {
  'f2-sony': { archetype: 'electronics', identity: id('#d6e0f0', '#eef2fa', '#2f4f9d', '#f4f6fb', ['#2f4f9d', '#111827', '#9db7e8', '#e5e7eb']) },
  'f2-bose': { archetype: 'audio', identity: id('#e3dccf', '#f6f1e8', '#3b3b3b', '#f2ece1', ['#2b2b2b', '#c9b99a', '#8a8a8a', '#f4efe6']) },
  'f2-adidas': { archetype: 'footwear', identity: id('#dde3ea', '#f3f5f8', '#2d3340', '#ffffff', ['#ffffff', '#2d3340', '#8fb3d9', '#e8c7c0']) },
  'f2-lego': { archetype: 'toys', identity: id('#fbeab8', '#fff6d6', '#e0a516', '#ffffff', ['#e45858', '#f2c230', '#4a86d9', '#58b36a', '#ffffff']) },
  'f2-samsung': { archetype: 'electronics', identity: id('#cfe0f4', '#eaf2fb', '#1f5fae', '#f7f9fc', ['#1f5fae', '#0b1220', '#bcd3ee', '#ffffff']) },
  'f2-puma': { archetype: 'footwear', identity: id('#f1d9d6', '#faecea', '#b3433c', '#fdf6f5', ['#b3433c', '#111827', '#f1d9d6', '#ffffff']) },
  'f2-new-balance': { archetype: 'footwear', identity: id('#dfe4e8', '#f2f4f6', '#6b7480', '#f7f8f9', ['#9aa3ad', '#e7ebef', '#4a5560', '#b9d4e8']) },
  'f2-pixel-lab': { archetype: 'electronics', identity: id('#d9ebe3', '#edf7f2', '#2f8f6b', '#f7fbf9', ['#2f8f6b', '#f2f4f3', '#b3d9c9', '#1d2733']) },
  'f2-footlocker': { archetype: 'footwear', identity: id('#e6e0e8', '#f5f1f7', '#5c3d7a', '#f6f3f8', ['#5c3d7a', '#111111', '#d9c9e6', '#ffffff']) },
  'f2-crossword': { archetype: 'books', identity: id('#ecdcc6', '#f8efe2', '#a4553a', '#e9d3b4', ['#a4553a', '#3d6a8f', '#6f8f5a', '#d9a441', '#7a4f8a']) },
  'f2-fossil': { archetype: 'watches', identity: id('#e8e0d2', '#f7f2e8', '#8a6a35', '#f4ede0', ['#8a6a35', '#2b2b2b', '#c9b48a', '#d9d9d9']) },
  'f2-trail-peak': { archetype: 'outdoor', identity: id('#d6e4d0', '#eaf3e5', '#3f7a4a', '#efe6d3', ['#3f7a4a', '#d9822b', '#4a6a8f', '#8a6a4a']) },
  'f2-samsonite': { archetype: 'luggage', identity: id('#d3dde6', '#e9eff5', '#33506b', '#f3f6f9', ['#33506b', '#c25a4a', '#8fb0c8', '#2b2b2b', '#e3c36a']) },
  'f2-matcha': { archetype: 'tea', identity: id('#dcebd3', '#eef6e8', '#5f8f3f', '#f4efe0', ['#5f8f3f', '#a8c98a', '#f4efe0', '#7a5a3a']) },
  'f2-kawaii': { archetype: 'lifestyle', identity: id('#f6dce6', '#fcedf2', '#d4608a', '#ffffff', ['#f08aae', '#8fc7e8', '#f7d56a', '#a8d99a', '#c9a8e8']) },
};

const BY_NAME: [RegExp, Archetype][] = [
  [/book|read|library/i, 'books'], [/watch|jewel|fossil/i, 'watches'], [/luggage|travel|samsonite/i, 'luggage'],
  [/lego|toy|play/i, 'toys'], [/trail|gear|outdoor|camp/i, 'outdoor'], [/matcha|tea|coffee|cafe/i, 'tea'],
  [/sound|audio|bose|speaker/i, 'audio'], [/shoe|foot|sport|nike|adidas|puma|balance/i, 'footwear'],
  [/sony|samsung|pixel|tech|digital|mobile|phone|apple/i, 'electronics'],
];

const DEFAULT_IDENTITY = id('#e6e2da', '#f4f1ea', '#7a7f8a', '#f5f3ee', ['#c9b6a0', '#9db7c9', '#b7c9a0', '#e0c0c0']);

export function presetFor(storeId: string, storeName: string): StorePreset {
  const known = FLOOR2_STORE_PRESETS[storeId];
  if (known) return known;
  const archetype = BY_NAME.find(([re]) => re.test(storeName))?.[1] ?? 'lifestyle';
  return { archetype, identity: DEFAULT_IDENTITY };
}

/** Default footprints and heights (metres): w across, d deep, h tall. Front faces local +Z. */
export const ITEM_SIZE: Record<ItemKind, { w: number; d: number; h: number }> = {
  'display-table': { w: 1.8, d: 0.9, h: 0.9 }, 'device-stand': { w: 0.55, d: 0.55, h: 1.15 },
  'wall-shelf': { w: 1.5, d: 0.45, h: 2.0 }, 'tv-wall': { w: 3.0, d: 0.2, h: 1.7 },
  'speaker-plinth': { w: 0.7, d: 0.7, h: 1.2 }, 'listening-chair': { w: 0.85, d: 0.85, h: 0.9 },
  'shoe-wall': { w: 1.8, d: 0.4, h: 2.0 }, 'shoe-bench': { w: 1.5, d: 0.8, h: 0.55 },
  'apparel-rack': { w: 1.4, d: 0.5, h: 1.6 }, counter: { w: 2.4, d: 0.8, h: 1.05 },
  sofa: { w: 1.9, d: 0.9, h: 0.8 }, armchair: { w: 0.85, d: 0.85, h: 0.8 }, 'coffee-table': { w: 0.9, d: 0.9, h: 0.4 },
  stool: { w: 0.4, d: 0.4, h: 0.65 }, 'cafe-table': { w: 0.85, d: 0.85, h: 0.75 }, plant: { w: 0.6, d: 0.6, h: 1.3 },
  bookcase: { w: 1.4, d: 0.4, h: 2.0 }, 'book-table': { w: 1.6, d: 1.0, h: 0.85 }, 'watch-case': { w: 1.4, d: 0.6, h: 1.05 },
  'brick-table': { w: 1.8, d: 1.2, h: 0.55 }, 'brick-bin': { w: 0.9, d: 0.9, h: 0.8 },
  'luggage-stack': { w: 1.2, d: 0.7, h: 1.1 }, 'luggage-wall': { w: 1.8, d: 0.5, h: 1.9 },
  'gear-rack': { w: 1.4, d: 0.6, h: 1.8 }, tent: { w: 1.7, d: 1.7, h: 1.3 }, 'plush-bin': { w: 1.0, d: 1.0, h: 0.8 },
  'recovery-desk': { w: 2.8, d: 1.0, h: 1.1 }, totem: { w: 0.5, d: 0.25, h: 1.9 }, rug: { w: 3.6, d: 3.0, h: 0.02 },
};
