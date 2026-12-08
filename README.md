# Never Lose It — Lexus Mall

Six-hour hackathon scaffold for a software-only, visual indoor lost-and-found experience. One Git repository, three npm workspaces, one web app. Node 20.19+ (Node 22 recommended).

```sh
npm install
npm run dev
```

Open the local URL Vite prints (normally http://localhost:5173). Run `npm run typecheck` and `npm run build` from the root before the demo. If starting from the distributed ZIP, use `git init -b main` (the ZIP intentionally excludes Git metadata).

## Parallel ownership

| Folder | Agent | Deliverable |
|---|---|---|
| `01-mall-3d` | Antigravity | Responsive 3D floor map, reusable layout builder, floor transitions, route animation |
| `02-recovery-logic` | Claude Code | Data schema, checkpoint inventory, cross-floor graph routing, matching, verification and agent workflow |
| `03-web-app` | Codex | App shell, responsive screens, reporting, checkpoint categories, integration and deployment |

Each agent should open the **root** and read its folder's `AGENTS.md` before editing. Work in assigned folders only; coordinate shared interface changes. For simultaneous Git work, use separate worktrees/branches or separate copies, then merge. Do not switch branches in a shared working directory while another agent edits it. Install dependencies once at the root. Do not commit secrets.

## Integration

`02-recovery-logic/src/index.ts` exports the shared types and mock data. `01-mall-3d/src/index.tsx` exports `MallMap` and its props. `03-web-app` consumes both. Mall layout data is independent of rendering; dimensions and coordinates are floor-local metres (X/Z). The final map must consume data, not depend on hard-coded mesh coordinates. IDs stay stable across floor plans, inventories and routing. The map uses `onStoreSelect` and `onCheckpointSelect`; app state owns the selected floor, store, checkpoint and route. The renderer must not fetch private inventory or secrets. Keep any future Google credentials and private verification data server-side.

## Demo acceptance

A visitor selects floor 3 and Rare Rabbit, sees a candidate item at a checkpoint on floor 2, selects the checkpoint, follows a cross-floor animated route and browses items by category. Demonstrate ownership verification and recovery handoff with mock data or clearly identified live services. Final layout: four floors, roughly 15 stores each on typical floors; theater/entertainment floors may have only three large venues. Provide 2–3 checkpoints per floor. The builder should allow editable floor dimensions, store footprints, names, checkpoints and connectors, with JSON import/export. Do not require Blender or custom hardware at runtime.

## Current state

Scaffold only: a placeholder map, four sample floors, one store, eight checkpoints and two sample found items. The actual 3D scene, layout builder, routing, AI agents, private verification and Google integration remain to be implemented. Dependency installation and browser verification may be needed on the development machine.
