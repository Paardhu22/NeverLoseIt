// MOCK private verification records for demoItems. SERVER-SIDE ONLY (exported from `./server`).
// These "secrets" are fake demo data checked into source so the demo works with no backend. They are the answers a
// presenter uses to walk through verification; real deployments keep records in a server-side store, never in source.
import type { PrivateItemRecord } from './verification';

export const demoPrivateRecords: PrivateItemRecord[] = [
  {
    itemId: 'demo-01',
    storageNote: 'MOCK: shelf A, bag 1',
    secrets: [
      { id: 'wallpaper', prompt: 'What is on the lock screen?', answer: 'golden retriever puppy' },
      { id: 'sticker', prompt: 'Describe any sticker on the back of the phone.', answer: 'blue star sticker' },
      { id: 'pin-hint', prompt: 'Last 4 digits of the phone number', answer: '4821', kind: 'exact' },
    ],
  },
  {
    itemId: 'demo-02',
    storageNote: 'MOCK: shelf B, bag 2',
    secrets: [
      { id: 'charm', prompt: 'What is attached to the zip?', answer: 'silver elephant charm' },
      { id: 'lining', prompt: 'What colour is the inside lining?', answer: 'dark green' },
      { id: 'pocket', prompt: 'What is in the front pocket?', answer: 'red lip balm' },
    ],
  },
];
