# Floor 2 interiors: integration notes (for Antigravity)

`<Floor2Interiors floor={floor2} mall={lexusMall} detail selectedStoreId activeStoreIds cutaway baseY />` is already mounted in `MallScene` and works as is.

- **Assets:** the module imports the shared library (`../../assets`, `ASSET_CATALOG`) itself and fits every model to a real-world size
  (see `assets.ts`). Catalog `defaultScale` values are tuned for the food court, so they are NOT used here.
  The `assets` prop is now optional: a URL there only fills item kinds that `assets.ts` has no spec for (e.g. `bookcase`, `apparel-rack`).
  `FLOOR2_ASSET_MAP` in `MallScene` can stay or be deleted; sofa/armchair/coffee-table/plant/stool/shoe-bench entries are ignored in favour of `assets.ts`.
- **Cutaway:** the module draws its own floor tint, low walls and doorway gap; `StoreMesh`'s `delegateCutawayShell` path is the right hook.
- **Cost:** 3 merged meshes per rendered store, no lights, shared materials. Layout for all 15 stores builds in about 200 ms (once).
- **Models must face +Z** (Kenney kits do). Failed/missing GLBs fall back to procedural props or are skipped.
- Dev-only harnesses live in `preview/` (`index.html`, `real.html` = real MallMap, `gallery.html` = catalog sizes). Not part of the package.
