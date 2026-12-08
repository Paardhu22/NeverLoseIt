# Code quality

Can the renderer, routing service and web shell evolve independently while preserving saved layouts and entity IDs?

The public contracts live in [02-recovery-logic/src/schema.ts](../../02-recovery-logic/src/schema.ts) and [01-mall-3d/src/index.tsx](../../01-mall-3d/src/index.tsx). App owns selections and route progress. MallMap consumes the supplied floor and emits selections. MallLayoutBuilder applies validated JSON through a callback. See [01-mall-3d/src/builder/MallLayoutBuilder.tsx](../../01-mall-3d/src/builder/MallLayoutBuilder.tsx).

The three workspace typechecks passed. The recovery contract suite checks runtime imports from the public entry and polygon tests cover legacy rectangles. See [02-recovery-logic/test/contract.test.ts](../../02-recovery-logic/test/contract.test.ts) and [02-recovery-logic/test/polygon.test.ts](../../02-recovery-logic/test/polygon.test.ts).

The root contains shared configuration and workspace scripts. Backend scripts and tests stay under the recovery workspace, and browser tests stay under the web app. Shared layout and route fixtures remain in integration/. The contracts and existing fixtures provide evidence for supported layouts. [Workspace scripts](../../package.json) · [Fixture contract](../../integration/README.md)

**Formatting (8 December 2026).** The web app source is formatted with Prettier (`03-web-app/.prettierrc.json`: print width 110, single quotes). Lines over 200 characters in `03-web-app/src` dropped from 167 to 1. `npx prettier@3 --check "03-web-app/src/**/*.{ts,tsx,css}"` passes. `App.tsx` remains a large component (about 1,700 lines after formatting); splitting it further is the next refactor.
