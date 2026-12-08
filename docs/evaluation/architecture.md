# Architecture and ownership

The web app owns selected IDs, active floor, route progression and layout application. The shared schema uses floor-local X/Z coordinates and stable IDs so that a store or checkpoint selected in the view resolves to the same entity for inventory and routing. The renderer can consume another layout without fetching private claim data. [App](../../03-web-app/src/App.tsx) · [Schema](../../02-recovery-logic/src/schema.ts) · [MallMap](../../01-mall-3d/src/MallMap.tsx)

The recovery workspace exposes separate public, server and fixture entry points. Routing and deterministic matching can run offline. The HTTP server owns uploads, private records, staff workflows and the Gemini adapter. Runtime import-boundary tests protect the browser entry. [Package exports](../../02-recovery-logic/package.json) · [Contract tests](../../02-recovery-logic/test/contract.test.ts)

The builder parses and validates geometry before application. Cinema aisles and food court table zones have local representations so the renderer can provide finer destinations while keeping mall checkpoint IDs stable. [Builder](../../01-mall-3d/src/builder/MallLayoutBuilder.tsx) · [Cinema layout](../../01-mall-3d/src/cinema/layout.ts) · [Food court layout](../../01-mall-3d/src/interiors/food-court/layout.ts)

### Frontend identity contract for backend integration

The default web entry uses Firebase email/password sign-in and restores the SDK session. The API adapter forwards a fresh Firebase ID token as a Bearer header to the configured HTTPS API or the local same-origin proxy, including private photo fetches. Staff navigation uses the authoritative role returned by GET /api/me. The server must verify the token and enforce ownership for every protected read and write. [AccountGate](../../03-web-app/src/AccountGate.tsx) · [Session headers](../../03-web-app/src/session.ts) · [API adapter](../../03-web-app/src/api.ts)

The browser uses GET /api/me/reports, GET /api/me/notifications and POST /api/me/notifications/:id/read for signed-in activity. POST /api/runs reserves a run and returns a short-lived ticket for EventSource. The POST response replays events, deduplicated by run ID and sequence. Studio publishes only by an explicit staff action. Signed-in sessions read the published layout from GET /api/mall. A guest can explore the bundled layout and synthetic journey without a backend identity. [Account inbox](../../03-web-app/src/AccountInbox.tsx) · [HTTP handlers](../../02-recovery-logic/server/http.ts)

The server's repository port supports memory and Firestore. An authenticated Chromium test exercised the real HTTP API backed by the two Firebase emulators, restarted the backend and reopened the customer's report and recovery notification. [Browser test](../../03-web-app/tests/recovery-browser.mjs) · [Repository adapter](../../02-recovery-logic/server/firestore-repository.ts)
