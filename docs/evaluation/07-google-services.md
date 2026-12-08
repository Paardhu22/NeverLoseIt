# Google services

Which Google capabilities execute, and what demonstrates successful execution?

| Service | Use | Evidence |
|---|---|---|
| Gemini (`@google/genai`) | Visual Intelligence, Matching and Verification agents; the coordinator labels each result `gemini`, `mock` or `rules` | Live check below; fake-client tests cover success, malformed output, failure and fallback |
| Firebase Authentication | Email/password accounts; the server verifies ID tokens and decides roles | Emulator: two test cases covering token verification, custom-claim roles, forged headers and anonymous accounts. Real project `neverloseit`: four synthetic accounts were provisioned with the Admin SDK, customers and staff signed in through the public site, and the backend verified their tokens (`npm run provision:accounts`) |
| Cloud Firestore (Admin SDK, server only) | Layout, items, private records, reports, claims, tasks, users, notifications, runs | Emulator: seeding, transactions, restart persistence. Real `(default)` database in `neverloseit` via the owner's Application Default Credentials: a full recovery run wrote and read all of those collections, and after a backend restart the claim, history and inventory were intact with no re-seeding |
| Firebase Hosting | Serves the production web bundle | Deployed to `https://neverloseit.web.app` with SPA rewrite, immutable asset caching and enforced security headers. Signed-in customer and staff sessions loaded it in Chromium and called the hosted API (not localhost) |

## Gemini

`createGeminiClient` ([adapter](../../02-recovery-logic/server/gemini.ts)) adds a per-call timeout, one retry for transient errors, an optional second model for 503/429 (`GEMINI_FALLBACK_MODEL`), a low thinking level for these short extraction calls and an hourly call budget ([limits](../../02-recovery-logic/server/limits.ts)). Agents and the coordinator: [agents](../../02-recovery-logic/server/agents.ts) · [coordinator](../../02-recovery-logic/server/coordinator.ts).

**Live run, 8 December 2026** (`npm run check:gemini -w 02-recovery-logic`, a generated synthetic phone image, no personal data):

1. `gemini-3.5-flash` answered a ping and analysed the image live earlier in the session: source `gemini`, objects and colours extracted.
2. Later the same model returned HTTP 429 (quota) and 503 (high demand). With the primary failing, `gemini-3.5-flash-lite` as fallback produced source `gemini`: "smartphone", black, blue, red, confidence 0.9. `gemini-2.5-flash` is no longer offered to this key (404) and `gemini-3.6-flash` was over quota, so those fell back to the mock and were reported as `mock`.
3. An authenticated end-to-end run on the emulators with that configuration reported `aiMode=live`, visual source `gemini`, a match score of 0.858, three private questions, staff approval and ID-checked handoff.

Free-tier quota and demand make the primary model intermittently unavailable. The app then shows `mock` or `mixed` rather than claiming live analysis. The tests use a substitute client, so they prove contracts and fallback, not model quality.

## Firestore

Collections are created by the first write; queries are bounded and index-free. Transactions guard claim start, answers, decision and handoff. Emulator evidence: [`firebase.test.ts`](../../02-recovery-logic/test/firebase.test.ts); [adapter](../../02-recovery-logic/server/firestore-repository.ts); [rules](../../firestore.rules). A live backend restart on the emulator preserved the claim, history and inventory without re-seeding.

## Implementation references

The web Firebase SDK initializes Auth in AccountGate. The backend verifies ID tokens using the Admin SDK. Hosting setup and production API details are maintained in the deployment record. [AccountGate](../../03-web-app/src/AccountGate.tsx) · [Server auth](../../02-recovery-logic/server/auth.ts) · [Firebase setup](../firebase-setup.md)

## Real-project verification (8 December 2026)

* Credentials: the owner's user ADC file (`authorized_user`, quota project `neverloseit`) in the home directory, outside the repository. No emulator variables were set. A direct probe read `items` and listed Auth users before the backend started.
* Backend: `AUTH_MODE=firebase PERSISTENCE=firestore FIREBASE_PROJECT_ID=neverloseit`, then 16 of 16 scripted steps locally and 18 of 18 through the public tunnel (live Gemini, `aiMode=live`).
* Restart: after restarting the process the claim was `handed-over`, six history events remained, another user still received 404 and the item total was unchanged (21 available or pending).
* Layout: `GET /api/mall` returned the layout (`published=false`, 4 floors) to a signed-in customer and 401 anonymously; publishing is staff-only and covered by an automated test. Nothing was published to the real project during verification.
* Hosted UI: the judge customer account signed in on `https://neverloseit.web.app`, uploaded a synthetic phone image and saw "Live Gemini" analysis, streamed events, ranked candidates and an unread notification. A 1×1 pixel image was refused by Gemini and the UI showed `Demo AI (mock)` with the failure reason.
* Spark plan unchanged; no paid service was enabled.
