# @never-lose-it/recovery-logic: integration guide

Pure TypeScript, no network. Spatial layout is **input**: pass whichever `Mall` the app is showing (authoritative: `lexusMall` from
`@never-lose-it/mall-3d`; also any edited layout from the builder). This package never imports the 3D package.
`demoMall` is only a standalone seed. Rebuild the graph when the mall changes: `useMemo(() => buildNavGraph(mall), [mall])`.

```ts
import { buildNavGraph, findRoute, rankMatches, planRecovery, browseCheckpointItems, createLostReport } from '@never-lose-it/recovery-logic';
const graph = buildNavGraph(lexusMall);          // build ONCE per mall (useMemo); reuse for every call
```

Entry points: `.` (client-safe) · `./server` (private verification, adapters, in-memory service) · `./fixtures` (tests only).
Fallible functions return `Result<T>` = `{ok:true,value}` | `{ok:false,error:{code,message,field?}}` and never throw.

## Routing (cross-floor, step-free option)
```ts
findRoute(graph, from: RouteOrigin, checkpointId, options?: RouteOptions): Result<MallRoute>
routeCandidates(graph, from, checkpointId, options?): { profile: 'fastest'|'step-free'|'no-stairs'; label; route }[]
nearestCheckpoints(graph, from, limit?, options?): { checkpointId; floorId; seconds; distanceMetres }[]
// RouteOrigin = {storeId} | {checkpointId} | {floorId, point}     RouteOptions = {accessible?, avoidConnectorKinds?, walkingSpeedMps?}
```
Real output on the Lexus layout, `findRoute(graph, {storeId:'rare-rabbit'}, 'f2-cp1')`:
`segments = [ {floorId:'f3', points:[…], transition:{kind:'escalator', direction:'down', toFloorId:'f2'}}, {floorId:'f2', points:[…]} ]`,
`totalDistanceMetres: 39.3`, `estimatedSeconds: 52`, instructions:
"Leave Rare Rabbit. Walk about 26 m to the escalator on Floor 3, then take the escalator down to Floor 2." →
"Walk about 13 m to Central Atrium Recovery Hub on Floor 2."

Animate one segment at a time (`segment.floorId` = floor to show; every segment has ≥ 2 points). When a segment has `transition`,
switch the floor to `transition.toFloorId`; the next segment starts at the paired connector. Routes never cross a store.
Failure codes: `unknown-checkpoint | unknown-origin | origin-blocked | destination-blocked | unreachable`.

Nearest checkpoint by travel time (works across floors; add `{accessible:true}` for step-free):
```ts
nearestCheckpoints(graph, {storeId:'rare-rabbit'}, 3)   // real Lexus output: f3-cp1 4s, f3-cp3 28s, f3-cp2 30s
```

## Inventory
```ts
getCheckpointItems(items, checkpointId, category?)                        // v0.1, unchanged
browseCheckpointItems(items, checkpointId, {category?, query?, sort?, limit?, offset?}): {items,total,hasMore}
summarizeInventory(mall, items): CheckpointSummary[]    categoryCounts(items, checkpointId)
transitionItem(items, itemId, 'pending'|'available'|'returned'): Result<FoundItem[]>   // immutable
```

## Reporting, matching, workflow
```ts
createLostReport(input, {mall, now, existingIds?}): Result<LostReport, Failure[]>     // already used by workflows.tsx
createFoundItem(input, ctx): Result<{item, privateRecord?, warnings}, Failure[]>      // rejects IMEI/phone/email in PUBLIC fields
rankMatches(report, items, {mall, graph}, opts?): MatchResult[]   // {itemId, score, confidence, reasons, cautions, isProofOfOwnership:false, requiresHumanReview:true}
planRecovery({report, items, graph, origin?}): RecoveryPlan       // candidates + directions + step trace + disclaimer
validateMall(mall): {ok, issues[], stats}                          // run after layout import
```
Always show `plan.disclaimer`: a match is a suggestion, not proof of ownership.

## Verification and handoff (RecoveryService)
The client codes against the `RecoveryService` interface (types in the root entry). **Demo mode** only:
```ts
import { createInMemoryRecoveryService, demoPrivateRecords } from '@never-lose-it/recovery-logic/server';
const svc = createInMemoryRecoveryService({ mall: lexusMall, items, privateRecords: demoPrivateRecords });
```
Service methods (all `Promise<Result<…>>`, all take the same `staff: {id}` shape for staff calls):
`getInventory`, `getInventorySummary`, `getRoute`, `getRouteOptions`, `getNearestCheckpoints`, `submitLostReport`, `reportFoundItem`,
`startClaim`, `submitClaimAnswers`, `getClaim`, `listClaimsForReview`, `decideClaim`, `completeHandoff`,
`listTasks`, `assignTask`, `updateTask`. Layout edits: `svc.updateMall(newMall)` rebuilds routing and keeps inventory.

Flow: `submitLostReport` → `startClaim({itemId, claimantRef})` (returns questions, item becomes `pending`) →
`submitClaimAnswers` → outcome `submitted-for-review | try-again | locked` (never per-question feedback) →
staff: `listClaimsForReview` → `decideClaim` → `completeHandoff({idChecked:true})`. Staff id in the mock: `staff-demo`.
`claimantRef` is an opaque session id, not a name or contact. Expired/locked/rejected claims release the item.

### Staff recovery tasks
Created automatically: `review-claim` when a claimant's answers pass, then `prepare-handoff` (fetch the item at `task.checkpointId`,
check photo ID) once a reviewer approves. They close themselves on handoff/reject and cancel on lock/expiry.
```ts
svc.listTasks({staff:{id:'staff-demo'}, status?:'open'})         // → RecoveryTask[] {id, kind, itemId, checkpointId, title, status, assigneeId?}
svc.assignTask({taskId, staff})                                  // omit assigneeId = auto-assign least-loaded staff
svc.updateTask({taskId, staff, status:'in-progress'|'done'|'cancelled'})   // only the assignee may update
```
Status for the UI: claim `status` (`challenge → under-review → approved → handed-over`, or `rejected|locked|expired|cancelled`) and item
`status` (`available → pending → returned`). Staff ids default to `['staff-demo']`; pass `staffIds` to the service config for more.

Demo answers for `demo-01`: lock screen "golden retriever puppy", sticker "blue star sticker", last 4 digits "4821".
`demo-02`: "silver elephant charm", "dark green", "red lip balm". These live in `demo-private.ts` (fake, server entry only).

## Honest status
- Image analysis is a **mock** (`source:'mock'`, labels from the file name). No Google service is called; nothing here is live.
- Google plan: implement `ImageAnalyzer` (server-side, credentials from server env, never `VITE_*`), wrap with `withFallback` so mock mode survives outages.
- Importing `./server` in a browser bundle ships the fake demo secrets; acceptable for demo data only. Real data needs a server behind the same interface.
- Staff "auth" in the mock is an allow-list. A real server must authenticate staff.

Tests: `npm test -w @never-lose-it/recovery-logic` (needs Node ≥ 22.18). Typecheck: `npm run typecheck`.

---

# AI agents + HTTP API (Gemini)

Four agents run on a small server (`server/`): **Visual Intelligence** (photo → category, colours, brand, material, public description,
private distinguishing details), **Matching** (existing ranking algorithm; Gemini only *explains* the evidence), **Verification**
(private details → ownership questions; expected answers never leave the server) and the **Recovery Coordinator** (runs the others when
a lost report or found item is submitted: recommends checkpoints, starts verification on a strong match, creates staff tasks otherwise).
Final ownership approval stays with staff.

## Start
```sh
cd 02-recovery-logic
cp .env.example .env        # then set GEMINI_API_KEY (https://aistudio.google.com/apikey). Never commit .env. Never use a VITE_ prefix.
npm install                 # from the repo root once: adds @google/genai + @types/node
npm run serve               # → http://127.0.0.1:8787   (or: npm run serve -w @never-lose-it/recovery-logic)
```
No key (or `AI_MODE=mock`) → everything still works in **mock** mode. `GET /api/health` shows `ai.mode: "live" | "mock"`.
Vite: add `server.proxy = { '/api': 'http://127.0.0.1:8787' }` or call the origin directly (CORS allows `localhost:5173`; change with `CORS_ORIGINS`).

## Live vs mock: always label it
Every agent result and event carries `source`: `"gemini"` (real call succeeded) · `"mock"` (offline stand-in or fallback after a failed call) ·
`"rules"` (deterministic code, no AI). `CoordinatorResult.aiMode` is `live | mock | mixed | none`. Show a "Demo AI (mock)" badge whenever
`source === 'mock'`. Types: `AgentEvent`, `CoordinatorResult`, `VisualAnalysis`, `MatchExplanation` (all exported from the package root).

## Real-time agent events (SSE)
Pick a `runId` (8–64 chars `[A-Za-z0-9_-]`), open the stream, then POST with header `x-run-id`:
```ts
const runId = `run-${crypto.randomUUID()}`;
const es = new EventSource(`/api/runs/${runId}/events`);          // replays past events, closes itself on `end`
es.addEventListener('agent', e => addEvent(JSON.parse(e.data)));   // AgentEvent {seq, agent, type, source, message, data?}
es.addEventListener('end', () => es.close());
const res = await fetch('/api/lost-reports', { method: 'POST', headers: { 'x-run-id': runId }, body: formData });
```
The POST response also contains the full `events` array, so you can skip SSE and replay it. Agents: `coordinator | visual | matching | verification`;
types: `started | progress | completed | fallback | failed`. `data` holds counts/ids only, never private details.

## Endpoints
All responses are `{ok:true,value}` or `{ok:false,error:{code,message,field?}}` (report forms may return `error` as an array). Uploads: multipart field
`image` (JPEG/PNG/WebP/GIF, ≤ 10 MB, checked by file signature) or JSON `imageBase64`.

| Method & path | Body | Returns |
|---|---|---|
| `GET /api/health` | | `{ai:{mode,model}, staffAuth, mallId}` |
| `POST /api/ai/ping` | | live test call to Gemini: `{live, model, reply \| message}` |
| `PUT /api/mall` | Mall JSON (send `lexusMall` once at app start) | `{report}` layout validation; `422` if it has errors |
| `GET /api/inventory/summary` | | per-checkpoint counts by category |
| `GET /api/checkpoints/:id/items?category=&q=&sort=&limit=&offset=` | | `{items,total,hasMore,categoryCounts}` |
| `POST /api/route` · `/api/route/options` | `{from, checkpointId, options?}` | `MallRoute` · alternatives (fastest/step-free/no-stairs) |
| `POST /api/nearest` | `{from, limit?, options?}` | nearest checkpoints by travel time |
| `POST /api/analyze-image` | multipart `image`, `hint?` | Visual agent preview: `{visual, events, aiMode, runId}` |
| `POST /api/lost-reports` | multipart/JSON: `description, category (or "auto"), lastSeenFloorId, lastSeenStoreId?, lastSeenAt?, title?, claimantRef?, image?` | `CoordinatorResult` (201): `report, plan{candidates+routes}, explanations, recommendedCheckpoints, verification?, tasks, events` |
| `POST /api/found-items` | multipart/JSON: `checkpointId? (omit + foundStoreId = nearest), category, title?, description?, foundAt?, foundStoreId?, privateDetails? (JSON), image?` | `CoordinatorResult` (201): `item, visual, potentialOwners, tasks, events` |
| `POST /api/claims` | `{itemId, claimantRef, reportId?}` | `{claim, prompts}` (questions only) |
| `POST /api/claims/:id/answers` | `{answers:{[promptId]:string}}` | `{claim, outcome}` (`submitted-for-review \| try-again \| locked`) |
| `GET /api/claims/:id` | | `{claim, prompts?}` |
| `GET /api/runs/:runId/events` | | SSE stream; `GET /api/runs/:runId` = JSON replay |

Staff (`Authorization: Bearer $STAFF_TOKEN` when set, plus `x-staff-id`, default `staff-demo`):

| Method & path | Body | Returns |
|---|---|---|
| `GET /api/staff/claims` | | review packets (per-question results, never expected answers) |
| `POST /api/staff/claims/:id/decision` | `{decision:'approve'\|'reject', note?}` | claim view |
| `POST /api/staff/claims/:id/handoff` | `{idChecked:true, note?}` | claim view (`handed-over`) |
| `GET /api/staff/tasks?status=&assignee=` | | `RecoveryTask[]` (`review-claim`, `prepare-handoff`, `search-for-item`, `notify-reporter`) |
| `POST /api/staff/tasks/:id/assign` | `{assigneeId?}` (omit = least-loaded) | task |
| `POST /api/staff/tasks/:id/status` | `{status:'in-progress'\|'done'\|'cancelled'}` | task |
| `GET /api/staff/images/:id` | | the uploaded photo for item/report id (staff only) |

Coordinator rules: strong match (score ≥ 0.75) **and** a `claimantRef` → verification starts automatically (item becomes `pending`, questions returned);
score 0.5–0.75 → "review and start verification"; below 0.5 → a `search-for-item` staff task at the nearest checkpoint. A new found item that matches
an open report creates `notify-reporter` tasks.

## Privacy and honesty notes
- **Uploaded photos are private**: they are never served publicly (an item photo could reveal the very details used as verification questions). Staff can fetch them; `FoundItem.imageUrl` is not set.
- Private distinguishing details and expected answers live only in server memory; they are absent from events and every non-staff response (asserted in tests).
- When live, photos and descriptions are sent to Google's Gemini API. Use demo data only until that is acceptable for real visitors.
- Model output is validated and clipped; identifiers (emails, phone/serial numbers) are stripped from public text; a generated question that contains its own answer is replaced by a safe template.
- State is in memory (restart = reset) and staff auth is a shared token + allow-list. This is a demo server, not production auth/storage.
- **Verified**: typecheck, 92 tests (fake Gemini client, multipart upload, SSE, fallback, staff flow) and a real server run in which the real SDK reached Google and handled an invalid-key rejection with per-agent fallback.
  **Not verified**: a *successful* live Gemini response; that needs a valid key. If the default model id (`gemini-3.5-flash`) is unavailable to your key, set `GEMINI_MODEL`; use `POST /api/ai/ping` to check.


---

# Polygon floorplans (v0.3, all optional)

Exact property names agreed for Antigravity's layout export. All coordinates are **absolute floor coordinates in the same frame as
`Store.center` / `Checkpoint.position`** (metres, X/Z; see `Floor.origin`). Layouts that omit these fields behave exactly as before.

| Field | Type | Meaning |
|---|---|---|
| `Store.polygon?` | `{x,z}[]` | Footprint vertices in order around the outline, either winding, no repeated closing vertex, >= 3 vertices, simple (no self-crossing). Authoritative for collision and routing. Keep `center/width/depth` as the centroid / bounding-box size (fallback only). |
| `Floor.boundary?` | `{x,z}[]` | Outer walkable outline (may be concave, e.g. L-shaped). Routes never leave it. `width/depth` stay as the nominal size. |
| `Store.entrance?` | `{x,z}` | Point on the **walkable side** of the store's entrance, just outside the polygon. Routes starting at this store begin here (otherwise they begin at the nearest edge of the footprint). |

Behaviour:
- **Shared walls**: stores whose edges touch (fully or partly) are treated as one solid. Nothing can walk between them; touching is *not* an overlap, overlapping interiors are a `stores-overlap` warning.
- **Collision**: a route segment may touch a polygon's corner or run along its wall but never passes through its interior. Stores keep a 0.4 m clearance (mitred offset) and floor walls a 0.3 m margin, same as rectangles.
- **Walkable graph**: nodes are the inflated polygon vertices plus the reflex (inward) corners of the floor outline; edges are exact line-of-sight links, so routes bend only at real corners. A rectangle given as a 4-vertex polygon routes identically to the v0.1 rectangle (tested).
- **Bad data degrades, not crashes**: an unusable polygon/boundary falls back to the rectangle / width x depth and adds `graph.warnings`; `validateMall` reports it as an error.
- `validateMall` adds: `bad-store-polygon`, `bad-floor-boundary`, `boundary-exceeds-size` (warning), `store-out-of-bounds` (incl. crossing a concave wall), `bad-entrance`, `entrance-out-of-bounds`, `entrance-in-store`, `entrance-far-from-store` (warning, > 3 m), `entrance-unreachable`, and polygon-aware `checkpoint-/connector-out-of-bounds` and `-in-store`.
- Helpers exported from the package root: `pointInPolygon`, `pointStrictlyInPolygon`, `segmentCrossesPolygon`, `segmentWithinPolygon`, `polygonsOverlap`, `normalizePolygon`, `polygonProblem`, `isValidPolygon`, `storePolygon`, `storeContainsStrict`, `floorOutline`, `floorContains`.
- Known limits: very narrow corridors (< 2 x margin) or notches narrower than 2 x clearance can make the offset outline self-intersect (the margin is dropped for that floor, with a warning); no holes in floors or stores; the API and Gemini agents are unchanged.
