// Mock hackathon seed inventory + fake server-side verification records for the live recovery API.
// Public item fields contain safe summaries only; private verification answers live strictly in seedPrivateRecords.
import { demoItems } from '../src/demo-data';
import { demoPrivateRecords } from '../src/demo-private';
import type { FoundItem } from '../src/schema';
import type { PrivateItemRecord } from '../src/verification';

type SeedEntry = {
  item: FoundItem;
  storageNote: string;
  secrets: PrivateItemRecord['secrets'];
};

const extraSeedEntries: SeedEntry[] = [
  {
    item: {
      id: 'mock-bag-01',
      checkpointId: 'f1-cp1',
      category: 'bags',
      title: 'Black structured leather handbag',
      description: 'Matte black structured tote handbag with gold clasp hardware.',
      foundStoreId: 'f1-zara',
      foundAt: '2026-12-08T09:20:00+05:30',
      imageUrl: '/mock-items/black-leather-handbag.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F1 South Desk, rack A1',
    secrets: [
      { id: 'tag', prompt: 'What colour luggage tag or keychain is inside?', answer: 'burgundy leather tag' },
      { id: 'item-inside', prompt: 'Name one personal item stored in the inner zip pocket.', answer: 'silver compact mirror' },
    ],
  },
  {
    item: {
      id: 'mock-phone-01',
      checkpointId: 'f1-cp1',
      category: 'phones',
      title: 'Ice-blue pro smartphone',
      description: 'Light blue triple-camera smartphone found near the south entrance lounge.',
      foundStoreId: 'f1-apple',
      foundAt: '2026-12-08T09:45:00+05:30',
      imageUrl: '/mock-items/midnight-pro-smartphone.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F1 South Desk, locker P2',
    secrets: [
      { id: 'lockscreen', prompt: 'Describe the lock screen photo.', answer: 'mountain sunset' },
      { id: 'last4', prompt: 'Last 4 digits of the SIM / recovery number.', answer: '7319', kind: 'exact' },
    ],
  },
  {
    item: {
      id: 'mock-watch-01',
      checkpointId: 'f1-cp1',
      category: 'accessories',
      title: 'Silver chronograph wristwatch',
      description: 'Polished stainless steel link wristwatch with dark chronograph dial.',
      foundStoreId: 'f1-nike',
      foundAt: '2026-12-08T10:10:00+05:30',
      imageUrl: '/mock-items/silver-wristwatch.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F1 South Desk, valuables tray 3',
    secrets: [
      { id: 'engraving', prompt: 'What initials or text appear on the caseback?', answer: 'A.K. 2024' },
      { id: 'clasp', prompt: 'Describe any mark near the clasp.', answer: 'small scratch on butterfly clasp' },
    ],
  },
  {
    item: {
      id: 'mock-wallet-01',
      checkpointId: 'f1-cp2',
      category: 'accessories',
      title: 'Textured leather bifold wallet',
      description: 'Dark textured leather bifold wallet. Contents are not displayed publicly.',
      foundStoreId: 'f1-starbucks',
      foundAt: '2026-12-08T10:25:00+05:30',
      imageUrl: '/mock-items/tan-leather-wallet.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F1 Atrium Desk, safe W1',
    secrets: [
      { id: 'card-colour', prompt: 'What colour is the metro or transit card inside?', answer: 'turquoise blue' },
      { id: 'receipt', prompt: 'Which cafe or store is a folded receipt from?', answer: 'starbucks' },
    ],
  },
  {
    item: {
      id: 'mock-elec-01',
      checkpointId: 'f1-cp2',
      category: 'electronics',
      title: 'White wireless earbuds in case',
      description: 'Compact white pebble charging case containing both wireless earbuds.',
      foundStoreId: 'f1-sephora',
      foundAt: '2026-12-08T10:40:00+05:30',
      imageUrl: '/mock-items/wireless-earbuds.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F1 Atrium Desk, bin E4',
    secrets: [
      { id: 'device-name', prompt: 'What Bluetooth device name appears when paired?', answer: 'Meera Pods' },
      { id: 'mark', prompt: 'Is there any mark inside the charging lid?', answer: 'tiny green dot sticker' },
    ],
  },
  {
    item: {
      id: 'mock-bag-02',
      checkpointId: 'f1-cp3',
      category: 'bags',
      title: 'Navy blue structured handbag',
      description: 'Deep cobalt-navy structured tote handbag with twin rounded handles.',
      foundStoreId: 'f1-lexus-dept',
      foundAt: '2026-12-08T11:05:00+05:30',
      imageUrl: '/mock-items/blue-structured-handbag.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F1 North Desk, shelf B2',
    secrets: [
      { id: 'book', prompt: 'What paperback book or notebook is inside?', answer: 'yellow spiral sketchbook' },
      { id: 'lining', prompt: 'What colour is the interior fabric lining?', answer: 'striped cream' },
    ],
  },
  {
    item: {
      id: 'mock-keys-01',
      checkpointId: 'f1-cp3',
      category: 'other',
      title: 'Keyring with blue driving fob',
      description: 'Three silver house keys on a split ring with a blue rectangular tag.',
      foundStoreId: 'f1-uniqlo',
      foundAt: '2026-12-08T11:18:00+05:30',
      imageUrl: '/mock-items/car-keys-fob.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F1 North Desk, key board hook 7',
    secrets: [
      { id: 'tag-text', prompt: 'What phrase is printed on the blue key tag?', answer: 'safe driving' },
      { id: 'key-count', prompt: 'How many metal keys are on the ring?', answer: '3', kind: 'exact' },
    ],
  },
  {
    item: {
      id: 'mock-watch-02',
      checkpointId: 'f2-cp1',
      category: 'accessories',
      title: 'Rose-gold black dial wristwatch',
      description: 'Dress wristwatch with black sunray dial, rose-gold bezel, and dark leather strap.',
      foundAt: '2026-12-08T10:35:00+05:30',
      imageUrl: '/mock-items/black-dial-watch.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F2 Central Hub, tray W2',
    secrets: [
      { id: 'buckle', prompt: 'What colour is the strap buckle?', answer: 'rose gold' },
      { id: 'hole', prompt: 'Which strap hole shows the most wear?', answer: 'third hole' },
    ],
  },
  {
    item: {
      id: 'mock-elec-02',
      checkpointId: 'f2-cp1',
      category: 'electronics',
      title: 'Silver over-ear headphones',
      description: 'Matte silver aluminum over-ear wireless headphones with mesh headband.',
      foundAt: '2026-12-08T10:50:00+05:30',
      imageUrl: '/mock-items/silver-headphones.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F2 Central Hub, shelf E1',
    secrets: [
      { id: 'bt-name', prompt: 'What name does it broadcast over Bluetooth?', answer: 'Arjun Max' },
      { id: 'earcup', prompt: 'Describe any mark on the left earcup.', answer: 'light scuff near crown dial' },
    ],
  },
  {
    item: {
      id: 'mock-glasses-01',
      checkpointId: 'f2-cp2',
      category: 'accessories',
      title: 'Gold-frame aviator sunglasses',
      description: 'Slim gold wire aviator sunglasses with gradient blue-grey lenses.',
      foundAt: '2026-12-08T11:12:00+05:30',
      imageUrl: '/mock-items/classic-sunglasses.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F2 West Desk, drawer G1',
    secrets: [
      { id: 'case', prompt: 'What colour microfibre pouch were they left in?', answer: 'olive green' },
      { id: 'nosepad', prompt: 'Is there any detail on the temple tip?', answer: 'tortoiseshell ear tips' },
    ],
  },
  {
    item: {
      id: 'mock-phone-02',
      checkpointId: 'f2-cp2',
      category: 'phones',
      title: 'Charcoal Android smartphone',
      description: 'Dark charcoal smartphone with horizontal rear camera bar.',
      foundAt: '2026-12-08T11:30:00+05:30',
      imageUrl: '/mock-items/dark-android-smartphone.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F2 West Desk, locker P4',
    secrets: [
      { id: 'wallpaper', prompt: 'What is shown on the lock screen?', answer: 'coastal lighthouse' },
      { id: 'last4', prompt: 'Last 4 digits of the emergency contact number.', answer: '2094', kind: 'exact' },
    ],
  },
  {
    item: {
      id: 'mock-elec-03',
      checkpointId: 'f2-cp3',
      category: 'electronics',
      title: 'Rose-gold smartwatch',
      description: 'Square rose-gold smartwatch paired with a warm sand ribbed sport strap.',
      foundAt: '2026-12-08T11:42:00+05:30',
      imageUrl: '/mock-items/gold-smartwatch.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F2 East Desk, valuables box 2',
    secrets: [
      { id: 'watchface', prompt: 'Which watch face style is active?', answer: 'activity rings dark face' },
      { id: 'pin', prompt: 'First digit of the screen passcode (for desk verification only).', answer: '6', kind: 'exact' },
    ],
  },
  {
    item: {
      id: 'mock-elec-04',
      checkpointId: 'f2-cp3',
      category: 'electronics',
      title: 'White magnetic battery pack',
      description: 'Compact matte white clip-on wireless portable battery pack.',
      foundAt: '2026-12-08T11:55:00+05:30',
      imageUrl: '/mock-items/magsafe-battery-pack.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F2 East Desk, bin E7',
    secrets: [
      { id: 'initials', prompt: 'What small marker initials are near the charging port?', answer: 'R.S.' },
      { id: 'cable', prompt: 'What colour short cable was coiled beside it?', answer: 'braided red' },
    ],
  },
  {
    item: {
      id: 'mock-bag-03',
      checkpointId: 'f3-cp1',
      category: 'bags',
      title: 'Pastel sky-blue designer handbag',
      description: 'Structured pale-blue leather handbag with triangular front emblem.',
      foundStoreId: 'rare-rabbit',
      foundAt: '2026-12-08T10:18:00+05:30',
      imageUrl: '/mock-items/designer-shoulder-bag.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F3 Central Desk, shelf B5',
    secrets: [
      { id: 'charm', prompt: 'What scarf or ribbon is tied on the inner handle?', answer: 'floral silk ribbon' },
      { id: 'pouch', prompt: 'What colour zip pouch is inside?', answer: 'blush pink' },
    ],
  },
  {
    item: {
      id: 'mock-watch-03',
      checkpointId: 'f3-cp1',
      category: 'accessories',
      title: 'Brown leather moonphase watch',
      description: 'Classic white-dial wristwatch with brown crocodile-embossed leather strap.',
      foundStoreId: 'f3-coach',
      foundAt: '2026-12-08T10:48:00+05:30',
      imageUrl: '/mock-items/brown-leather-watch.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F3 Central Desk, valuables tray 1',
    secrets: [
      { id: 'hands', prompt: 'What colour are the dial hands?', answer: 'blued steel' },
      { id: 'engraving', prompt: 'What year is engraved on the back?', answer: '2023', kind: 'exact' },
    ],
  },
  {
    item: {
      id: 'mock-other-01',
      checkpointId: 'f3-cp1',
      category: 'other',
      title: 'Black glass eau de parfum bottle',
      description: 'Unopened square black glass fragrance bottle found in a boutique shopping corridor.',
      foundStoreId: 'f3-mango',
      foundAt: '2026-12-08T11:22:00+05:30',
      imageUrl: '/mock-items/perfume-bottle.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F3 Central Desk, shelf M3',
    secrets: [
      { id: 'bag-colour', prompt: 'What colour gift bag was it left inside?', answer: 'ivory ribbon bag' },
      { id: 'note', prompt: 'What first name is on the gift card?', answer: 'Ananya' },
    ],
  },
  {
    item: {
      id: 'mock-bag-04',
      checkpointId: 'f3-cp2',
      category: 'bags',
      title: 'Cream faux-leather mini backpack',
      description: 'Structured off-white mini backpack with drawstring tassel closure.',
      foundStoreId: 'f3-aurelia',
      foundAt: '2026-12-08T11:38:00+05:30',
      imageUrl: '/mock-items/white-leather-backpack.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F3 South Desk, rack B8',
    secrets: [
      { id: 'bottle', prompt: 'What colour reusable cup or bottle is in the side pocket?', answer: 'mint green' },
      { id: 'pin', prompt: 'Describe the enamel pin on the strap.', answer: 'crescent moon pin' },
    ],
  },
  {
    item: {
      id: 'mock-jewel-01',
      checkpointId: 'f3-cp2',
      category: 'accessories',
      title: 'Emerald teardrop gold earring',
      description: 'Single faceted green crystal drop earring with gold setting.',
      foundStoreId: 'f3-aurelia',
      foundAt: '2026-12-08T12:02:00+05:30',
      imageUrl: '/mock-items/crystal-earrings.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F3 South Desk, jewellery envelope J2',
    secrets: [
      { id: 'backing', prompt: 'What style of clasp or hook does it use?', answer: 'gold leverback clasp' },
      { id: 'pouch', prompt: 'Was it found loose or in a velvet pouch?', answer: 'small navy velvet pouch' },
    ],
  },
  {
    item: {
      id: 'mock-watch-04',
      checkpointId: 'f3-cp3',
      category: 'accessories',
      title: 'Gold-link dress wristwatch',
      description: 'Polished gold-tone stainless steel bracelet watch with deep navy face.',
      foundAt: '2026-12-08T12:10:00+05:30',
      imageUrl: '/mock-items/gold-dress-watch.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F3 North Desk, valuables tray 4',
    secrets: [
      { id: 'links', prompt: 'Are extra links in a small zip pouch with it?', answer: 'two spare gold links' },
      { id: 'hands', prompt: 'What colour is the second hand?', answer: 'red tip' },
    ],
  },
  {
    item: {
      id: 'mock-glasses-02',
      checkpointId: 'f3-cp3',
      category: 'accessories',
      title: 'Tortoiseshell browline sunglasses',
      description: 'Classic tortoiseshell half-rim sunglasses with dark olive lenses.',
      foundAt: '2026-12-08T12:24:00+05:30',
      imageUrl: '/mock-items/black-sunglasses.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F3 North Desk, drawer G4',
    secrets: [
      { id: 'cloth', prompt: 'What pattern is on the cleaning cloth?', answer: 'checkered grey' },
      { id: 'hinge', prompt: 'Which arm hinge is slightly loose?', answer: 'right temple hinge' },
    ],
  },
  {
    item: {
      id: 'mock-elec-05',
      checkpointId: 'f4-cp1',
      category: 'electronics',
      title: 'Compact 8-inch tablet',
      description: 'Lightweight starlight-edged tablet found near the cinema lounge seating.',
      foundStoreId: 'f4-imax',
      foundAt: '2026-12-08T11:45:00+05:30',
      imageUrl: '/mock-items/compact-tablet.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F4 Cinema Desk, locker T1',
    secrets: [
      { id: 'wallpaper', prompt: 'Describe the lock screen artwork.', answer: 'abstract pastel waves' },
      { id: 'stylus', prompt: 'Was a magnetic stylus attached to the side?', answer: 'white stylus with blue grip' },
    ],
  },
  {
    item: {
      id: 'mock-phone-03',
      checkpointId: 'f4-cp1',
      category: 'phones',
      title: 'Brushed silver-grey smartphone',
      description: 'Slim metallic silver-grey smartphone with rectangular triple camera array.',
      foundStoreId: 'f4-imax',
      foundAt: '2026-12-08T12:15:00+05:30',
      imageUrl: '/mock-items/slate-smartphone.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F4 Cinema Desk, locker P6',
    secrets: [
      { id: 'seat', prompt: 'Which cinema row was it left near?', answer: 'row F' },
      { id: 'wallpaper', prompt: 'What image is on the lock screen?', answer: 'black cat on windowsill' },
    ],
  },
  {
    item: {
      id: 'mock-elec-06',
      checkpointId: 'f4-cp1',
      category: 'electronics',
      title: 'Lime neckband wireless earphones',
      description: 'Bright citrus-yellow magnetic neckband wireless earphones.',
      foundStoreId: 'f4-arcade',
      foundAt: '2026-12-08T12:30:00+05:30',
      imageUrl: '/mock-items/beats-wireless-earphones.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F4 Cinema Desk, bin E9',
    secrets: [
      { id: 'tips', prompt: 'What colour are the replacement ear tips in the pouch?', answer: 'black silicone' },
      { id: 'bt-name', prompt: 'What Bluetooth name do they pair under?', answer: 'Kabir Flex' },
    ],
  },
  {
    item: {
      id: 'mock-elec-07',
      checkpointId: 'f4-cp2',
      category: 'electronics',
      title: 'Space-grey 14-inch laptop',
      description: 'Slim space-grey aluminum laptop found at a food court dining table.',
      foundStoreId: 'f4-dining',
      foundAt: '2026-12-08T12:05:00+05:30',
      imageUrl: '/mock-items/space-grey-laptop.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F4 Dining Desk, safe L1',
    secrets: [
      { id: 'sleeve', prompt: 'What colour zip sleeve was it stored inside?', answer: 'charcoal felt sleeve' },
      { id: 'sticker', prompt: 'Describe the sticker next to the trackpad.', answer: 'tiny rocket decal' },
    ],
  },
  {
    item: {
      id: 'mock-watch-05',
      checkpointId: 'f4-cp2',
      category: 'accessories',
      title: 'Brushed steel automatic wristwatch',
      description: 'Minimalist brushed steel watch with matte dark dial and luminous indices.',
      foundStoreId: 'f4-dining',
      foundAt: '2026-12-08T12:20:00+05:30',
      imageUrl: '/mock-items/steel-automatic-watch.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F4 Dining Desk, valuables tray 2',
    secrets: [
      { id: 'date', prompt: 'What date number was stuck in the dial window?', answer: '8', kind: 'exact' },
      { id: 'strap-fit', prompt: 'Was it placed inside a travel pouch?', answer: 'grey suede watch roll' },
    ],
  },
  {
    item: {
      id: 'mock-other-02',
      checkpointId: 'f4-cp2',
      category: 'other',
      title: 'Stainless steel tiered lunch box',
      description: 'Three-tier brushed stainless steel insulated tiffin carrier with locking handle.',
      foundStoreId: 'f4-dining',
      foundAt: '2026-12-08T12:38:00+05:30',
      imageUrl: '/mock-items/insulated-lunch-box.webp',
      status: 'available',
    },
    storageNote: 'MOCK: F4 Dining Desk, shelf M1',
    secrets: [
      { id: 'utensil', prompt: 'What colour cloth napkin was tucked under the lid?', answer: 'navy polka dot' },
      { id: 'bottom', prompt: 'What initials are marked on the base?', answer: 'P.N.' },
    ],
  },
];

export const seedItems: FoundItem[] = [
  ...demoItems,
  ...extraSeedEntries.map(entry => entry.item),
];

export const seedPrivateRecords: PrivateItemRecord[] = [
  ...demoPrivateRecords,
  ...extraSeedEntries.map(entry => ({
    itemId: entry.item.id,
    storageNote: entry.storageNote,
    secrets: entry.secrets,
  })),
];
