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
- The pure functions and the in-memory service (`createInMemoryRecoveryService`) are offline mocks; the **HTTP server** under `server/` adds Gemini, Firebase Auth and Firestore (below).
- The offline `ImageAnalyzer` reads the file name only (`source:'mock'`); the server's Visual agent sends the real pixels to Gemini when a key is set.
- Importing `./server` in a browser bundle ships the fake demo secrets; acceptable for demo data only. Real data runs behind the HTTP server.

Tests: `npm test -w @never-lose-it/recovery-logic` (needs Node ≥ 22.18). Typecheck: `npm run typecheck`.

---

# AI agents + HTTP API (Gemini)

Four agents run on a small server (`server/`): **Visual Intelligence** (photo → category, colours, brand, material, public description,
private distinguishing details), **Matching** (existing ranking algorithm; Gemini only *explains* the evidence), **Verification**
(private details → ownership questions; expected answers never leave the server) and the **Recovery Coordinator** (runs the others when
a lost report or found item is submitted: recommends checkpoints, starts verification on a strong match, creates staff tasks otherwise).
Final ownership approval stays with staff.

## Start

Two explicit choices are required (there is no unsafe default; the server refuses to start without `AUTH_MODE`):

| Mode | Command | Use |
|---|---|---|
| Local demo, no accounts | `AUTH_MODE=demo PERSISTENCE=memory npm run serve` | Offline demo. Identities are **not verified**; allowed only on a loopback `HOST` and never with `NODE_ENV=production`. |
| Local, real sign-in, no cloud credentials | terminal 1 `npm run emulators`, terminal 2 `npm run seed:emulator-users && npm run serve:local` | Firebase Auth + Firestore **emulators** (Java required). Test accounts only. Data is lost when the emulators stop. |
| Real Firebase project | `AUTH_MODE=firebase PERSISTENCE=firestore FIREBASE_PROJECT_ID=… npm run serve` | Needs Firestore credentials (see [Google services](../docs/evaluation/07-google-services.md)). |

```sh
cd 02-recovery-logic
cp .env.example .env     # set GEMINI_API_KEY (https://aistudio.google.com/apikey). Never commit .env. Never use a VITE_ prefix.
npm install              # from the repo root once
```
No Gemini key (or `AI_MODE=mock`) → everything still works in **mock** mode. `GET /api/health` shows `ai.mode`, `auth.mode` and `persistence`.
The Vite dev server proxies `/api` to `http://127.0.0.1:8787` (CORS allows `localhost:5173`; change with `CORS_ORIGINS`).
Tests: `npm test` (memory, no Firebase needed) and `npm run test:emulators` (adds Firestore + Auth emulator suites).

## Authentication and authorisation contract

* **Customers and staff** send `Authorization: Bearer <Firebase ID token>` (`await user.getIdToken()`). The server verifies it with the Admin SDK on every request.
* **Roles are decided only by the server**: custom claim `role: "staff" | "admin"` (set with the Admin SDK) or the `STAFF_UIDS` / `ADMIN_UIDS` allow-lists. A client cannot assign itself a role; `x-staff-id` is ignored in `firebase` mode.
* Anonymous Firebase accounts are rejected unless `ALLOW_ANONYMOUS_CUSTOMERS=true`, and can never be staff.
* The caller's uid **is** the claimant/owner: `claimantRef` in a request body is ignored in `firebase` mode. Claims, reports, run streams and lost-item photos are readable only by their owner (and staff); other users get `404`.
* `demo` mode (loopback only): customers send `x-demo-user: <visitor id>`; staff send `x-staff-id` (must be in `STAFF_IDS`) plus `Authorization: Bearer $STAFF_TOKEN` when set.
* Errors: `401 unauthenticated|invalid-token` (no/bad credentials) · `403 unauthorized` (wrong role) · `404` (not yours / unknown) · `409 duplicate-claim` · `413 image-too-large` · `415 bad-image` · `429 rate-limited` · `503 storage-unavailable`.

| Route class | Who |
|---|---|
| `GET /api/health`, inventory summary/items, routes, nearest | public (no identities, no private data) |
| `GET /api/me`, `/api/me/reports`, `/api/me/notifications`, `/api/me/history`, `POST /api/me/notifications/:id/read` | signed-in user (own data only) |
| `POST /api/analyze-image`, `/api/lost-reports`, `/api/claims`, `/api/claims/:id/answers`, `GET /api/claims/:id`, `GET /api/reports/:id`, `POST /api/runs`, run events | signed-in user, bound to the owner |
| `PUT /api/mall`, `POST /api/found-items`, `POST /api/ai/ping`, everything under `/api/staff/*`, `GET /api/images/:id` for found items | staff / admin |

## Persistence (Firestore)

`PERSISTENCE=firestore` stores everything through the Firebase Admin SDK (server only; `firestore.rules` denies all browser access). Collections are created by the first write:
`meta` (layout, seed markers), `items`, `privateRecords` (**never returned by any endpoint**), `reports`, `claims`, `tasks`, `users` + `users/{uid}/events` (history and notifications), `runs`.
Claim start (item reservation), answers, approval and handoff run in Firestore **transactions**, so two people cannot both reserve an item and tasks/notifications never lag the claim state. Demo data is inserted once (a `meta/seed-demo-v1` marker). Every query is bounded (`limit`) and needs no composite index.
Uploaded photos are **not** stored in Firestore (Spark plan, no Cloud Storage): they stay in server memory for `IMAGE_RETENTION_HOURS` (default 24), capped by count and total bytes.

## Live vs mock: always label it
Every agent result and event carries `source`: `"gemini"` (real call succeeded) · `"mock"` (offline stand-in or fallback after a failed call) ·
`"rules"` (deterministic code, no AI). `CoordinatorResult.aiMode` is `live | mock | mixed | none`. Show a "Demo AI (mock)" badge whenever
`source === 'mock'`. Types: `AgentEvent`, `CoordinatorResult`, `VisualAnalysis`, `MatchExplanation` (all exported from the package root).
Reliability: each call has a timeout (`GEMINI_TIMEOUT_MS`), one retry on transient errors (`GEMINI_MAX_RETRIES`), an optional second model (`GEMINI_FALLBACK_MODEL`) for 503/429, a low thinking level for speed, and an hourly call budget (`GEMINI_MAX_CALLS_PER_HOUR`). If everything fails the agent falls back to the offline mock and says so.

## Real-time agent events (SSE)
A browser `EventSource` cannot send headers, so reserve the run first (signed in) and use the returned short-lived ticket:
```ts
const { runId, eventsUrl } = (await api('POST', '/api/runs')).value;      // eventsUrl includes ?ticket=… valid for this run only
const es = new EventSource(eventsUrl);                                     // replays past events, closes itself on `end`
es.addEventListener('agent', e => addEvent(JSON.parse(e.data)));           // AgentEvent {seq, agent, type, source, message, data?}
es.addEventListener('end', () => es.close());
await api('POST', '/api/lost-reports', formData, { 'x-run-id': runId });   // a run id belongs to the first user who uses it
```
The POST response also contains the full `events` array, so you can skip SSE and replay it. Agents: `coordinator | visual | matching | verification`;
types: `started | progress | completed | fallback | failed`. `data` holds counts/ids only, never private details. Finished runs are stored with their owner (`GET /api/runs/:id`).

## Endpoints
All responses are `{ok:true,value}` or `{ok:false,error:{code,message,field?}}` (report forms may return `error` as an array). Uploads: multipart field
`image` (JPEG/PNG/WebP/GIF, decoded size ≤ `MAX_IMAGE_BYTES` = 6 MB, request ≤ 10 MB, checked by file signature) or JSON `imageBase64`.

| Method & path | Body | Returns |
|---|---|---|
| `GET /api/health` | | `{ai:{mode,model}, auth:{mode}, persistence, mallId}` |
| `POST /api/ai/ping` (staff) | | live test call to Gemini: `{live, model, reply \| message}` |
| `PUT /api/mall` (staff) | Mall JSON | `{report}` layout validation; `422` if it has errors |
| `GET /api/inventory/summary` | | per-checkpoint counts by category |
| `GET /api/checkpoints/:id/items?category=&q=&sort=&limit=&offset=` | | `{items,total,hasMore,categoryCounts}` |
| `POST /api/route` · `/api/route/options` | `{from, checkpointId, options?}` | `MallRoute` · alternatives (fastest/step-free/no-stairs) |
| `POST /api/nearest` | `{from, limit?, options?}` | nearest checkpoints by travel time |
| `POST /api/runs` | optional `x-run-id` | `{runId, ticket, eventsUrl, expiresInSec}` |
| `POST /api/analyze-image` | multipart `image`, `hint?` | Visual agent preview: `{visual, events, aiMode, runId}` |
| `POST /api/lost-reports` | multipart/JSON: `description, category (or "auto"), lastSeenFloorId, lastSeenStoreId?, lastSeenAt?, title?, image?` | `CoordinatorResult` (201): `report, plan{candidates+routes}, explanations, recommendedCheckpoints, verification?, tasks, events` |
| `POST /api/found-items` (staff) | multipart/JSON: `checkpointId? (omit + foundStoreId = nearest), category, title?, description?, foundAt?, foundStoreId?, privateDetails? (JSON), image?` | `CoordinatorResult` (201): `item, visual, potentialOwners, tasks, events` |
| `POST /api/claims` | `{itemId, reportId?}` | `{claim, prompts}` (questions only) |
| `POST /api/claims/:id/answers` | `{answers:{[promptId]:string}}` | `{claim, outcome}` (`submitted-for-review \| try-again \| locked`) |
| `GET /api/claims/:id` | | `{claim, prompts?}` (claimant only) |
| `GET /api/reports/:id` · `/api/me/reports` | | the caller's report(s) |
| `GET /api/me/notifications?unread=true` · `/api/me/history` | | `{events:[{id,kind,title,body,notify,createdAt,readAt?,reportId?,itemId?,claimId?,checkpointId?}], unread}`; `POST /api/me/notifications/:id/read` |
| `GET /api/runs/:runId/events?ticket=` | | SSE stream; `GET /api/runs/:runId` = JSON replay (owner or staff) |
| `GET /api/images/:id` | | uploaded photo: staff for any; the uploader for their own lost-item photo |

Staff only (`/api/staff/*`):

| Method & path | Body | Returns |
|---|---|---|
| `GET /api/staff/claims` | | review packets (per-question results, never expected answers) |
| `POST /api/staff/claims/:id/decision` | `{decision:'approve'\|'reject', note?}` | claim view |
| `POST /api/staff/claims/:id/handoff` | `{idChecked:true, note?}` | claim view (`handed-over`) |
| `GET /api/staff/tasks?status=&assignee=` | | `RecoveryTask[]` (`review-claim`, `prepare-handoff`, `search-for-item`, `notify-reporter`) |
| `POST /api/staff/tasks/:id/assign` | `{assigneeId?}` (omit = least-loaded) | task |
| `POST /api/staff/tasks/:id/status` | `{status:'in-progress'\|'done'\|'cancelled'}` | task |

Coordinator rules: strong match (score ≥ 0.75) → verification starts automatically for the signed-in reporter (item becomes `pending`, questions returned);
score 0.5–0.75 → "review and start verification"; below 0.5 → a `search-for-item` staff task at the nearest checkpoint. A convincing match writes a durable in-app
notification for the reporter; a new found item that matches an open report notifies that reporter and creates `notify-reporter` tasks. Claim progress
(under review, approved, rejected, locked, expired, returned) also notifies the claimant. Notifications are **in-app only**: no email, SMS or push is sent.

## Privacy and honesty notes
- **Uploaded photos are private**: never served publicly (an item photo could reveal the very details used as verification questions). `FoundItem.imageUrl` is not set.
- Private distinguishing details and expected answers live only in server storage (`privateRecords`); they are absent from events, notifications and every non-staff response (asserted in tests).
- When live, photos and descriptions are sent to Google's Gemini API. Use demo data only until that is acceptable for real visitors.
- Model output is validated and clipped; identifiers (emails, phone/serial numbers) are stripped from public text; a generated question that contains its own answer is replaced by a safe template. User text and images are passed as data, never as instructions.
- The in-memory vault and rate limiters are per process. Run one instance, or add a shared limiter in front, for a multi-instance deployment.
- Verification evidence and known limits: see [security](../docs/evaluation/02-security.md), [Google services](../docs/evaluation/07-google-services.md) and [testing](../docs/evaluation/04-testing.md).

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
