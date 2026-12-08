# Code quality

Can the renderer, routing service and web shell evolve independently while preserving saved layouts and entity IDs?

The public contracts live in [02-recovery-logic/src/schema.ts](../../02-recovery-logic/src/schema.ts) and [01-mall-3d/src/index.tsx](../../01-mall-3d/src/index.tsx). App owns selections and route progress. MallMap consumes the supplied floor and emits selections. MallLayoutBuilder applies validated JSON through a callback. See [01-mall-3d/src/builder/MallLayoutBuilder.tsx](../../01-mall-3d/src/builder/MallLayoutBuilder.tsx).

The three workspace typechecks passed. The recovery contract suite checks runtime imports from the public entry and polygon tests cover legacy rectangles. See [02-recovery-logic/test/contract.test.ts](../../02-recovery-logic/test/contract.test.ts) and [02-recovery-logic/test/polygon.test.ts](../../02-recovery-logic/test/polygon.test.ts).

Keep the distributed fixtures and floor previews until their consumers are checked. The README now documents signed-in startup, explicit demo mode and the test commands. No dependency was removed during this pass.
