// DETERMINISTIC TEST FIXTURES (clearly synthetic). Import from "@never-lose-it/recovery-logic/fixtures".
// `fixtureMall` is a realistic 4-floor layout used to stress routing: 15 stores on normal floors, 3 large venues on the
// entertainment floor, 2 checkpoints per floor. It keeps the demo's stable ids (f1-cp1, rare-rabbit, lift-a-f1, ...).
// It is NOT the final Lexus layout; Antigravity supplies that.
import { standardConnectors } from './demo-data';
import type { Floor, FoundItem, LostReport, Mall, Store } from './schema';

const FLOORS = 4;
const pad = (n: number) => String(n).padStart(2, '0');

function shopFloor(level: number): Floor {
  const id = `f${level}`;
  const xs = [10, 27, 44, 61, 78]; // 14 m wide shops with 3 m cross-aisles
  const rows = [{ z: 8, depth: 12 }, { z: 32, depth: 10 }, { z: 57, depth: 12 }];
  const stores: Store[] = rows.flatMap((row, r) => xs.map((x, c): Store => {
    const n = r * 5 + c + 1;
    const rare = level === 3 && n === 1;
    return { id: rare ? 'rare-rabbit' : `fx-${id}-s${pad(n)}`, name: rare ? 'Rare Rabbit' : `Fixture Shop ${level}-${pad(n)}`, floorId: id, center: { x, z: row.z }, width: 14, depth: row.depth };
  }));
  return {
    id, label: `Floor ${level}`, level, width: 90, depth: 65, stores,
    checkpoints: [
      { id: `${id}-cp1`, name: 'Checkpoint 1', floorId: id, position: { x: 30, z: 20.5 } },
      { id: `${id}-cp2`, name: 'Checkpoint 2', floorId: id, position: { x: 60, z: 44 } },
    ],
    connectors: standardConnectors(level, FLOORS, { lift: { x: 87.5, z: 20.5 }, stairs: { x: 1.5, z: 44 }, escalator: { x: 45, z: 20.5 } }),
  };
}

function entertainmentFloor(level: number): Floor {
  const id = `f${level}`;
  const venue = (key: string, name: string, x: number, z: number, width: number, depth: number): Store => ({ id: `fx-${id}-${key}`, name, floorId: id, center: { x, z }, width, depth });
  return {
    id, label: `Floor ${level}`, level, width: 90, depth: 65,
    stores: [venue('cinema', 'Fixture Cinema', 23, 16, 38, 22), venue('arcade', 'Fixture Arcade', 67, 16, 38, 22), venue('bowling', 'Fixture Bowling', 45, 49, 78, 20)],
    checkpoints: [
      { id: `${id}-cp1`, name: 'Checkpoint 1', floorId: id, position: { x: 30, z: 33 } },
      { id: `${id}-cp2`, name: 'Checkpoint 2', floorId: id, position: { x: 60, z: 33 } },
    ],
    connectors: standardConnectors(level, FLOORS, { lift: { x: 87.5, z: 33 }, stairs: { x: 1.5, z: 33 }, escalator: { x: 45, z: 30 } }),
  };
}

export const fixtureMall: Mall = {
  id: 'fixture-mall', name: 'Fixture Mall (synthetic)',
  floors: [shopFloor(1), shopFloor(2), shopFloor(3), entertainmentFloor(4)],
};

/** Items at f2-cp1/f2-cp2 etc. Times are 2026-12-08 in IST. `fx-wallet` is already returned and must never match. */
export const fixtureItems: FoundItem[] = [
  { id: 'fx-phone-black', checkpointId: 'f2-cp1', category: 'phones', title: 'Black smartphone', description: 'Black phone in a clear case with a cracked corner', foundAt: '2026-12-08T11:00:00+05:30', status: 'available' },
  { id: 'fx-phone-white', checkpointId: 'f2-cp1', category: 'phones', title: 'White smartphone', description: 'White phone, no case', foundAt: '2026-12-08T11:05:00+05:30', status: 'available' },
  { id: 'fx-phone-old', checkpointId: 'f1-cp2', category: 'phones', title: 'Black smartphone', description: 'Black phone, found last week', foundAt: '2026-11-28T09:00:00+05:30', status: 'available' },
  { id: 'fx-bag-brown', checkpointId: 'f2-cp1', category: 'bags', title: 'Brown leather handbag', description: 'Brown handbag with a gold clasp', foundAt: '2026-12-08T10:15:00+05:30', status: 'available' },
  { id: 'fx-bag-black', checkpointId: 'f4-cp1', category: 'bags', title: 'Black backpack', description: 'Black backpack with a laptop pocket', foundAt: '2026-12-08T12:00:00+05:30', status: 'available' },
  { id: 'fx-earbuds', checkpointId: 'f3-cp2', category: 'electronics', title: 'White wireless earbuds', description: 'White earbuds in a charging case', foundAt: '2026-12-08T11:30:00+05:30', status: 'available' },
  { id: 'fx-watch', checkpointId: 'f1-cp1', category: 'accessories', title: 'Silver wristwatch', description: 'Silver watch with a metal strap', foundAt: '2026-12-08T09:30:00+05:30', status: 'available' },
  { id: 'fx-wallet', checkpointId: 'f2-cp2', category: 'accessories', title: 'Black leather wallet', foundAt: '2026-12-07T18:00:00+05:30', status: 'returned' },
];

export const fixtureReports: LostReport[] = [
  { id: 'fx-lost-phone', description: 'I lost my black phone in a clear case, the corner is cracked', category: 'phones', lastSeenFloorId: 'f3', lastSeenStoreId: 'rare-rabbit', lastSeenAt: '2026-12-08T10:30:00+05:30' },
  { id: 'fx-lost-bag', description: 'brown leather handbag with gold clasp', category: 'bags', lastSeenFloorId: 'f3', lastSeenStoreId: 'rare-rabbit', lastSeenAt: '2026-12-08T09:45:00+05:30' },
];
