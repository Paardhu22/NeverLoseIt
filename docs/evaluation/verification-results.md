# Verification results

Previously recorded on 8 December 2026 using Node 26.14.0 and headless Chromium on Linux. The final manual refinement did not rerun these checks.

| Check | Observed result |
|---|---|
| `npm run typecheck`, `npm run build`, `npm run build:demo` | All workspace typechecks and both production bundles passed. |
| `npm test --workspaces --if-present` inside Firebase emulators | Recovery **117/117** and frontend **15/15** passed. Both Firebase emulators used a disposable demo project. Earlier baseline was 116/116 and 14/14. The added cases cover published-layout access and cross-origin streaming. The backend tests cover authorization, claim ownership, staff roles, duplicate reservations and transactional recovery. |
| `npm run test:browser -w 03-web-app` | Passed HTTPS-origin Chromium smoke. Covered store search, floor changes, inventory, route playback, the mobile panel, keyboard cinema seat selection, table and seat report context, Escape, history and direct floor navigation. |
| axe-core on the landing map | **0 violations** at 1440 × 1100 in the SVG fallback. Scan uses WCAG A/AA rule tags through 2.2. The original four floor-button findings cleared. |
| `npm run test:recovery-browser -w 03-web-app` | Passed against an isolated loopback HTTP API using in-memory storage. Uploaded a synthetic photo, produced mock photo analysis and ranked results, observed initial claim refresh and loaded prompts, then approved and handed over the item as demo staff. |
| `npm run test:auth-browser -w 03-web-app` | Passed real Auth/Firestore emulator workflow. Signed in as staff and customer, saw role-appropriate navigation, completed ownership and handoff, restarted the API, restored the customer session and observed the saved report and returned-item notification. Marked the notification read. |
| Floor 2 placement validation | `node --import ./02-recovery-logic/test/register.mjs 01-mall-3d/src/interiors/floor-2/check-layout.ts` passed. 327 store placements and 722 routes with Floor 2 segments were checked. |
| WebGL spot check | Opened the Rare Rabbit cutaway on a 1100 × 760 Chromium viewport via ANGLE SwiftShader. Confirmed the textured clothing display and models rendered after wiring the missing shared palette. The median frame interval was about 83.4 ms on desktop and 33.4 ms at 390 × 844 over 24 browser animation frames per viewport. This is a software rendering sample with no mobile hardware baseline. |
| `npm audit --json` | Zero reported advisories for the installed dependency tree. |
| Live Gemini | Primary `gemini-3.5-flash` was intermittently over quota (429) or overloaded (503) during this pass. With `GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite`, `npm run check:gemini -w 02-recovery-logic` analysed a synthetic phone image live (source `gemini`, "smartphone", black/blue/red, confidence 0.9), and an authenticated end-to-end run reported `aiMode=live`. Details and failures: [Google services](07-google-services.md). |
| Backend authenticated workflow on emulators | A scripted run against the live local API (Auth + Firestore emulators, real ID tokens) passed 14 of 14 steps: sign-in, server-derived roles, rejection of forged staff headers, lost report with photo, live Gemini analysis, ranked match, durable notification, private questions, wrong-user 404, answers to review, staff task, approval, ID-gated handoff and history. After restarting the backend the claim, history and inventory were intact with no re-seeding. |
| Credential scan | Tracked files and all refs scanned without printing values; no private credential found. A Firebase web API key (public configuration) appears in `docs/firebase-setup.md`. [Security](02-security.md) |

## Production submission checks

- Built with the documented public Firebase web configuration and HTTPS recovery API origin. A real API health request returned HTTP 200 and reported Firebase authentication, Firestore persistence and configured Gemini.
- Served the production frontend files locally under the intended browser origin with Playwright interception. A provisioned customer completed real Firebase sign-in, forwarded their ID token to the real API, loaded the canonical-layout response, restored the session and signed out. This confirmed the API integration with local frontend files. This check preceded the public deployment. Later hosted results are below.
- Ran Chromium with ANGLE SwiftShader against the built frontend and inspected all four floors, Floor 2 Samsung, Floor 3 Rare Rabbit, imported GLB responses and portrait overflow. The check passed after moving mall labels to a stable HTML container.
- The post-release customer recovery sequence on the public Hosting site is tracked in [the Firebase handoff](../firebase-setup.md).

## Bundle measurements

Vite's gzip sizes are decimal kB. The lockfile passed `npm ci --dry-run --ignore-scripts --no-audit`. The previous main application chunk measured 416.52 kB gzip. The prior optimized demo shell measured 116.75 kB gzip. The final demo entry and App shell total 117.48 kB gzip before deferred 3D. This comparison concerns the initial SVG-capable app shell. WebGL adds the shared 243.01 kB chunk, the 30.71 kB canvas and the 26.79 kB model chunk. Cinema, food court and Studio each have a separate on-demand chunk at 10.86, 6.78 and 10.97 kB gzip respectively. The signed-in build loads a 36.84 kB gzip account chunk and then the application after sign-in. Vite still reports a large shared WebGL chunk.

## Source changes

- 3D entry points, WebGL loading, store framing, cutaway placement and palette packaging. [Mall workspace](../../01-mall-3d/package.json) · [MallMap](../../01-mall-3d/src/MallMap.tsx) · [MallCanvas](../../01-mall-3d/src/scene/MallCanvas.tsx) · [CameraRig](../../01-mall-3d/src/scene/CameraRig.tsx) · [MallScene](../../01-mall-3d/src/scene/MallScene.tsx) · [Floor 1](../../01-mall-3d/src/interiors/floor-1/Floor1Interiors.tsx) · [Floor 3](../../01-mall-3d/src/interiors/floor-3/Floor3Interiors.tsx) · [Palette](../../01-mall-3d/src/assets/models/market/Textures/colormap.png) · [Vite config](../../03-web-app/vite.config.ts)
- Signed-in entry, role-aware controls, report history, notifications, upload and claim status. [App](../../03-web-app/src/App.tsx) · [AccountGate](../../03-web-app/src/AccountGate.tsx) · [AccountInbox](../../03-web-app/src/AccountInbox.tsx) · [Session](../../03-web-app/src/session.ts) · [Visitor reference](../../03-web-app/src/visitorReference.ts) · [API adapter](../../03-web-app/src/api.ts) · [Backend hook](../../03-web-app/src/useRecoveryBackend.ts) · [Report and claim UI](../../03-web-app/src/LiveRecovery.tsx) · [Staff desk](../../03-web-app/src/StaffDesk.tsx)
- Accessibility and browser evidence. [Cinema fallback](../../01-mall-3d/src/cinema/FallbackCinemaSvg.tsx) · [Food court](../../01-mall-3d/src/interiors/food-court/FoodCourtMap.tsx) · [Interior navigation](../../03-web-app/src/InteriorNavigation.tsx) · [Browser smoke](../../03-web-app/tests/browser-smoke.mjs) · [Browser recovery](../../03-web-app/tests/recovery-browser.mjs) · [Integration tests](../../03-web-app/tests/integration.test.mjs)
- Startup and workspace dependencies. [README](../../README.md) · [Scripts](../../package.json) · [Web scripts](../../03-web-app/package.json) · [Environment template](../../03-web-app/.env.example) · [Lockfile](../../package-lock.json)

## Production verification (backend and hosting, 8 December 2026)

| Check | Observed result |
|---|---|
| Real Firestore and Auth via ADC | Backend started with `AUTH_MODE=firebase PERSISTENCE=firestore` on `neverloseit`; scripted flow passed 16 of 16 locally and 18 of 18 through `https://lily-headfirst-player.ngrok-free.dev`, including live Gemini and an event stream opened with a run ticket. |
| Restart persistence (real project) | Claim, history, inventory and owner-binding survived a process restart. |
| Hosted API exposure | CORS preflight from `https://neverloseit.web.app` allowed; from another origin no CORS headers; anonymous `/api/staff/tasks` and `PUT /api/mall` returned 401. ngrok's browser warning page blocks API calls from browsers unless `ngrok-skip-browser-warning` is sent; the frontend sends it. |
| Firebase Hosting | `https://neverloseit.web.app` serves the production bundle built with the hosted API origin (no localhost reference in the bundle). Headers observed: CSP, `X-Frame-Options: DENY`, COOP, `no-cache` on the page, one-year immutable caching on hashed assets. |
| Public site sign-in | Chromium signed in as a customer and as staff and loaded the map and `/api/me`, `/api/mall`, inventory and notification calls on the hosted API. Console showed only WebGL performance messages. |
| Public site AI investigation | A lost report with a synthetic phone image produced live Gemini analysis, streamed events, three ranked candidates and one unread notification. |

Not verified: a hardware GPU or phone browser, long-running availability of the tunnel, and an account other than the synthetic ones. A headless-Chromium harness driven by raw CDP failed to sign in intermittently while a Playwright run against the same deployment succeeded every time. The cause was not isolated, so intermittent sign-in under that harness is unexplained.

## Rerun after the first-run story, formatting and accessibility pass (8 December 2026)

Only the web app changed; backend tests were not rerun. `tsc -p 03-web-app` passed, `npm test -w 03-web-app` passed 15/15, and the production build succeeded. `npm run test:recovery-browser -w 03-web-app` passed in demo mode, and with `AUTH_TEST_PORT=9099 FIRESTORE_TEST_PORT=8080` it passed the signed-in customer and staff workflow with restart persistence on the emulators. That signed-in run had been failing because the test hard-coded a different emulator project; it now defaults to `demo-neverloseit` (override with `FIREBASE_TEST_PROJECT`). A Chromium walkthrough on the live project showed the new sign-in story, the "Lost something?" prompt, plain-language search progress, the "Most likely yours" result and the map jumping to the matching floor.
