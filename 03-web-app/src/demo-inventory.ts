import {demoItems, type FoundItem} from '@never-lose-it/recovery-logic';
import {mall} from './integration';

export type ItemArtKind = 'bag' | 'phone' | 'wallet' | 'earbuds' | 'watch' | 'glasses' | 'keys';
export type DemoItem = FoundItem & {art: ItemArtKind; tone: string};

// Invented belongings for the hackathon. Public descriptions only; no owner data or private evidence.
const examples: Omit<DemoItem, 'id' | 'checkpointId' | 'foundAt' | 'status'>[] = [
  {title:'Canvas weekend tote',category:'bags',description:'Sand-coloured canvas tote with dark handles.',art:'bag',tone:'sand'},
  {title:'Midnight smartphone',category:'phones',description:'Dark smartphone in a plain protective case.',art:'phone',tone:'slate'},
  {title:'Tan leather wallet',category:'accessories',description:'Small tan bifold wallet. Contents are not displayed.',art:'wallet',tone:'tan'},
  {title:'Wireless earbuds',category:'electronics',description:'White wireless earbuds in a pebble-shaped charging case.',art:'earbuds',tone:'pearl'},
  {title:'Silver wristwatch',category:'accessories',description:'Round silver watch with a dark face.',art:'watch',tone:'slate'},
  {title:'Tortoiseshell sunglasses',category:'accessories',description:'Brown framed sunglasses in a soft pouch.',art:'glasses',tone:'tan'},
  {title:'Lilac shoulder bag',category:'bags',description:'Compact lilac bag with a curved shoulder strap.',art:'bag',tone:'lavender'},
  {title:'Keys with a blue fob',category:'other',description:'A small keyring with a blue fabric fob.',art:'keys',tone:'blue'},
];

const seeded: DemoItem[] = demoItems.map(item => ({...item,art:item.category === 'bags' ? 'bag' : 'phone',tone:item.category === 'bags' ? 'tan' : 'slate'}));
export const syntheticInventory: DemoItem[] = [
  ...seeded,
  ...mall.floors.flatMap(floor => floor.checkpoints.flatMap((checkpoint, index) => {
    const selected = checkpoint.id === 'f2-cp1' ? [2,3,4,5] : [0,1,2,3].map(offset => (offset + index * 2 + floor.level) % examples.length);
    return selected.map((exampleIndex, position) => ({
      ...examples[exampleIndex], id:`synthetic-${checkpoint.id}-${position + 1}`, checkpointId:checkpoint.id,
      foundAt:`2026-12-08T${String(9 + (position + floor.level) % 7).padStart(2,'0')}:15:00+05:30`, status:'available' as const,
    }));
  })),
];
