// Floor 2 interiors: public entry. Antigravity wires `Floor2Interiors` into the shared renderer / package exports.
//
//   <Floor2Interiors floor={floor2} mall={lexusMall} selectedStoreId={selectedStoreId} activeStoreIds={nearStoreIds} />
//
// Render it inside the floor group of MallScene (floor-local coordinates), only for the floor whose id is 'f2'.
// While a Floor 2 store is selected, MallScene should skip (or lower to <= 0.3 m) that store's solid extrusion so the
// cutaway interior is visible; this module draws its own low walls and coloured floor for that store.
export { Floor2Interiors } from './Floor2Interiors';
export type { Floor2Detail, Floor2InteriorsProps } from './Floor2Interiors';
export { buildFloor2Layout, validateFloor2Layout } from './layout';
export type { FloorInput, Floor2Layout, Item, StoreInterior } from './layout';
export { sampleTraffic } from './traffic';
export { ARCHETYPES, FLOOR2_STORE_PRESETS, ITEM_SIZE, presetFor } from './presets';
export type { Archetype, Identity, ItemKind } from './presets';
