import { demoItems, type FoundItem } from '@never-lose-it/recovery-logic';
import { mall } from './integration';

export type ItemArtKind = 'bag' | 'phone' | 'wallet' | 'earbuds' | 'watch' | 'glasses' | 'keys';
export type DemoItem = FoundItem & { art: ItemArtKind; tone: string };

// Curated hackathon mock belongings with local fast-loading WebP product imagery.
// Public descriptions only; no owner data or private evidence.
const examples: Omit<DemoItem, 'id' | 'checkpointId' | 'foundAt' | 'status'>[] = [
  {
    title: 'Black structured leather handbag',
    category: 'bags',
    description: 'Matte black structured tote handbag with gold clasp hardware.',
    imageUrl: '/mock-items/black-leather-handbag.webp',
    art: 'bag',
    tone: 'slate',
  },
  {
    title: 'Ice-blue pro smartphone',
    category: 'phones',
    description: 'Light blue triple-camera smartphone found near the concourse lounge.',
    imageUrl: '/mock-items/midnight-pro-smartphone.webp',
    art: 'phone',
    tone: 'blue',
  },
  {
    title: 'Textured leather bifold wallet',
    category: 'accessories',
    description: 'Dark textured leather bifold wallet. Contents are not displayed.',
    imageUrl: '/mock-items/tan-leather-wallet.webp',
    art: 'wallet',
    tone: 'tan',
  },
  {
    title: 'White wireless earbuds',
    category: 'electronics',
    description: 'White wireless earbuds in a pebble-shaped charging case.',
    imageUrl: '/mock-items/wireless-earbuds.webp',
    art: 'earbuds',
    tone: 'pearl',
  },
  {
    title: 'Silver chronograph wristwatch',
    category: 'accessories',
    description: 'Polished stainless steel link wristwatch with a dark dial.',
    imageUrl: '/mock-items/silver-wristwatch.webp',
    art: 'watch',
    tone: 'slate',
  },
  {
    title: 'Gold-frame aviator sunglasses',
    category: 'accessories',
    description: 'Slim gold wire aviator sunglasses with gradient blue-grey lenses.',
    imageUrl: '/mock-items/classic-sunglasses.webp',
    art: 'glasses',
    tone: 'sand',
  },
  {
    title: 'Pastel sky-blue designer handbag',
    category: 'bags',
    description: 'Structured pale-blue leather handbag with twin rolled handles.',
    imageUrl: '/mock-items/designer-shoulder-bag.webp',
    art: 'bag',
    tone: 'blue',
  },
  {
    title: 'Keyring with blue driving fob',
    category: 'other',
    description: 'Three silver keys on a split ring with a blue rectangular tag.',
    imageUrl: '/mock-items/car-keys-fob.webp',
    art: 'keys',
    tone: 'blue',
  },
  {
    title: 'Navy blue structured handbag',
    category: 'bags',
    description: 'Deep cobalt-navy structured leather tote with arched handles.',
    imageUrl: '/mock-items/blue-structured-handbag.webp',
    art: 'bag',
    tone: 'blue',
  },
  {
    title: 'Charcoal Android smartphone',
    category: 'phones',
    description: 'Dark charcoal smartphone with horizontal rear camera bar.',
    imageUrl: '/mock-items/dark-android-smartphone.webp',
    art: 'phone',
    tone: 'slate',
  },
  {
    title: 'Rose-gold black dial wristwatch',
    category: 'accessories',
    description: 'Dress watch with black sunray dial, rose-gold bezel, and leather strap.',
    imageUrl: '/mock-items/black-dial-watch.webp',
    art: 'watch',
    tone: 'tan',
  },
  {
    title: 'Silver over-ear headphones',
    category: 'electronics',
    description: 'Matte silver aluminum over-ear wireless headphones.',
    imageUrl: '/mock-items/silver-headphones.webp',
    art: 'earbuds',
    tone: 'pearl',
  },
  {
    title: 'Brown leather moonphase watch',
    category: 'accessories',
    description: 'Classic white-dial wristwatch with brown leather strap.',
    imageUrl: '/mock-items/brown-leather-watch.webp',
    art: 'watch',
    tone: 'tan',
  },
  {
    title: 'Rose-gold smartwatch',
    category: 'electronics',
    description: 'Square rose-gold smartwatch paired with a sand sport band.',
    imageUrl: '/mock-items/gold-smartwatch.webp',
    art: 'watch',
    tone: 'sand',
  },
  {
    title: 'Cream faux-leather mini backpack',
    category: 'bags',
    description: 'Structured off-white mini backpack with drawstring tassel closure.',
    imageUrl: '/mock-items/white-leather-backpack.webp',
    art: 'bag',
    tone: 'pearl',
  },
  {
    title: 'Brushed silver-grey smartphone',
    category: 'phones',
    description: 'Slim metallic silver-grey smartphone with triple camera array.',
    imageUrl: '/mock-items/slate-smartphone.webp',
    art: 'phone',
    tone: 'slate',
  },
  {
    title: 'Tortoiseshell browline sunglasses',
    category: 'accessories',
    description: 'Classic tortoiseshell half-rim sunglasses with olive lenses.',
    imageUrl: '/mock-items/black-sunglasses.webp',
    art: 'glasses',
    tone: 'tan',
  },
  {
    title: 'Compact 8-inch tablet',
    category: 'electronics',
    description: 'Lightweight starlight-edged tablet found near seating.',
    imageUrl: '/mock-items/compact-tablet.webp',
    art: 'phone',
    tone: 'lavender',
  },
  {
    title: 'Gold-link dress wristwatch',
    category: 'accessories',
    description: 'Polished gold-tone bracelet watch with deep navy dial.',
    imageUrl: '/mock-items/gold-dress-watch.webp',
    art: 'watch',
    tone: 'sand',
  },
  {
    title: 'White magnetic battery pack',
    category: 'electronics',
    description: 'Compact matte white clip-on wireless portable battery pack.',
    imageUrl: '/mock-items/magsafe-battery-pack.webp',
    art: 'earbuds',
    tone: 'pearl',
  },
  {
    title: 'Space-grey 14-inch laptop',
    category: 'electronics',
    description: 'Slim space-grey aluminum laptop found at a seating lounge.',
    imageUrl: '/mock-items/space-grey-laptop.webp',
    art: 'phone',
    tone: 'slate',
  },
  {
    title: 'Lime neckband wireless earphones',
    category: 'electronics',
    description: 'Bright citrus-yellow magnetic neckband wireless earphones.',
    imageUrl: '/mock-items/beats-wireless-earphones.webp',
    art: 'earbuds',
    tone: 'sand',
  },
  {
    title: 'Brushed steel automatic wristwatch',
    category: 'accessories',
    description: 'Minimalist brushed steel watch with matte dark dial.',
    imageUrl: '/mock-items/steel-automatic-watch.webp',
    art: 'watch',
    tone: 'slate',
  },
  {
    title: 'Emerald teardrop gold earring',
    category: 'accessories',
    description: 'Single faceted green crystal drop earring with gold setting.',
    imageUrl: '/mock-items/crystal-earrings.webp',
    art: 'wallet',
    tone: 'lavender',
  },
  {
    title: 'Black glass eau de parfum bottle',
    category: 'other',
    description: 'Unopened square black glass fragrance bottle.',
    imageUrl: '/mock-items/perfume-bottle.webp',
    art: 'bag',
    tone: 'slate',
  },
  {
    title: 'Stainless steel tiered lunch box',
    category: 'other',
    description: 'Three-tier brushed stainless steel insulated tiffin carrier.',
    imageUrl: '/mock-items/insulated-lunch-box.webp',
    art: 'keys',
    tone: 'pearl',
  },
];

const seeded: DemoItem[] = demoItems.map((item) => ({
  ...item,
  imageUrl:
    item.imageUrl ??
    (item.category === 'bags'
      ? '/mock-items/brown-leather-handbag.webp'
      : '/mock-items/black-smartphone.webp'),
  art: item.category === 'bags' ? 'bag' : 'phone',
  tone: item.category === 'bags' ? 'tan' : 'slate',
}));

const checkpoints = mall.floors.flatMap((floor) =>
  floor.checkpoints.map((checkpoint) => ({ floor, checkpoint })),
);

export const syntheticInventory: DemoItem[] = [
  ...seeded,
  ...checkpoints.flatMap(({ floor, checkpoint }, cpIndex) => {
    const indices =
      checkpoint.id === 'f2-cp1'
        ? [2, 3, 4, 11]
        : [0, 1, 2, 3].map((offset) => (cpIndex * 4 + offset) % examples.length);
    return indices.map((exampleIndex, position) => ({
      ...examples[exampleIndex],
      id: `synthetic-${checkpoint.id}-${position + 1}`,
      checkpointId: checkpoint.id,
      foundAt: `2026-12-08T${String(9 + ((position + floor.level + cpIndex) % 8)).padStart(2, '0')}:${String(10 + position * 12).padStart(2, '0')}:00+05:30`,
      status: 'available' as const,
    }));
  }),
];
