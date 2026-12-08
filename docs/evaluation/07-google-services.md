# Google services

Which Google capabilities execute, and what demonstrates successful execution?

| Service | Use | Evidence |
|---|---|---|
| Gemini (`@google/genai`) | Visual Intelligence, Matching and Verification agents; the coordinator labels each result `gemini`, `mock` or `rules` | Live check below; fake-client tests cover success, malformed output, failure and fallback |
| Firebase Authentication | Email/password accounts; the server verifies ID tokens and decides roles | Auth emulator: two test cases covering token verification, custom-claim roles, forged headers and anonymous accounts. The cloud project has Email/Password enabled ([setup record](../firebase-setup.md)); a cloud sign-in was not exercised from the backend |
| Cloud Firestore (Admin SDK, server only) | Layout, items, private records, reports, claims, tasks, users, notifications, runs | Firestore emulator: seeding, transactions, restart persistence. The real database is `(default)` in `neverloseit`; backend access needs credentials the owner has not supplied |
| Firebase Hosting | Static web bundle config only | Not deployed |

## Gemini

`createGeminiClient` ([adapter](../../02-recovery-logic/server/gemini.ts)) adds a per-call timeout, one retry for transient errors, an optional second model for 503/429 (`GEMINI_FALLBACK_MODEL`), a low thinking level for these short extraction calls and an hourly call budget ([limits](../../02-recovery-logic/server/limits.ts)). Agents and the coordinator: [agents](../../02-recovery-logic/server/agents.ts) · [coordinator](../../02-recovery-logic/server/coordinator.ts).

**Live run, 8 December 2026** (`npm run check:gemini -w 02-recovery-logic`, a generated synthetic phone image, no personal data):

1. `gemini-3.5-flash` answered a ping and analysed the image live earlier in the session: source `gemini`, objects and colours extracted.
2. Later the same model returned HTTP 429 (quota) and 503 (high demand). With the primary failing, `gemini-3.5-flash-lite` as fallback produced source `gemini`: "smartphone", black, blue, red, confidence 0.9. `gemini-2.5-flash` is no longer offered to this key (404) and `gemini-3.6-flash` was over quota, so those fell back to the mock and were reported as `mock`.
3. An authenticated end-to-end run on the emulators with that configuration reported `aiMode=live`, visual source `gemini`, a match score of 0.858, three private questions, staff approval and ID-checked handoff.

Free-tier quota and demand make the primary model intermittently unavailable. The app then shows `mock` or `mixed` rather than claiming live analysis. The tests use a substitute client, so they prove contracts and fallback, not model quality.

## Firestore

Collections are created by the first write; queries are bounded and index-free. Transactions guard claim start, answers, decision and handoff. Emulator evidence: [`firebase.test.ts`](../../02-recovery-logic/test/firebase.test.ts); [adapter](../../02-recovery-logic/server/firestore-repository.ts); [rules](../../firestore.rules). A live backend restart on the emulator preserved the claim, history and inventory without re-seeding.

## Owner actions

Backend credentials for the real project (user ADC via `gcloud auth application-default login`, or a service-account key stored outside the repository), staff provisioning (`STAFF_UIDS` or `role` custom claim), the Gemini key in the server environment and a decision on the backend host (Cloud Run needs Blaze). Nothing here enabled a paid service.
