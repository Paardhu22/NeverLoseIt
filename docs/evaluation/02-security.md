# Security

Can a visitor report a loss without obtaining private answers, staff privileges or model credentials?

## Authentication and roles

`AUTH_MODE` has no default. `firebase` verifies Firebase ID tokens on authenticated requests with the Admin SDK and derives the role on the server from a custom claim or the `STAFF_UIDS` / `ADMIN_UIDS` allow-lists; a client cannot name itself staff, and `x-staff-id` is ignored. Anonymous accounts are refused unless explicitly allowed and are never staff. `demo` accepts unverified identities, so it refuses to start unless `HOST` is loopback and `NODE_ENV` is not `production`. [Auth](../../02-recovery-logic/server/auth.ts) · [Tests](../../02-recovery-logic/test/security.test.ts) · [Firebase-token tests](../../02-recovery-logic/test/firebase.test.ts)

## Authorization

| Control | Where |
|---|---|
| Anonymous requests to the covered sensitive routes return 401 | [HTTP security tests](../../02-recovery-logic/test/security.test.ts) |
| Layout replacement, found-item intake, Gemini ping, staff tasks, decisions and handoff require staff or admin | [`http.ts`](../../02-recovery-logic/server/http.ts) `staffOnly` |
| Customer claim reads and answer submissions bind to the verified claimant. Staff use separate review endpoints. Reports, run streams and lost-item photos have their own owner and staff checks | `getClaim`/`submitClaimAnswers` take `claimantRef` and the server passes the verified uid; `runViewer`, `/api/reports/:id`, `/api/images/:id` |
| `claimantRef` from the request body is ignored when a verified identity exists | `http.ts` passes `me.uid` |
| Found-item photos are staff-only; the in-memory vault is bounded by count, bytes and age | [`limits.ts`](../../02-recovery-logic/server/limits.ts) |
| Event streams: a run id belongs to the first signed-in user who uses it; `EventSource` uses a short-lived HMAC ticket valid for one run | `claimRun`, `createTicketSigner` |
| Duplicate claims (409), a per-user cap on open claims, and atomic item reservation under contention | [`repo-service.ts`](../../02-recovery-logic/src/repo-service.ts) `startClaim`; five simultaneous claimants on Firestore produced one winner |
| Approval and handoff remain separate staff steps; handoff needs an in-person ID check | [`verification.ts`](../../02-recovery-logic/src/verification.ts) |

## Data and credentials

* The Gemini key and Firebase Admin credentials are read from server environment variables only. `.env*` is git-ignored; `.env.example` holds placeholders; no service-account JSON exists in the repository.
* `firestore.rules` denies every browser read and write. Private verification answers live in `privateRecords`, which no endpoint returns. [Rules](../../firestore.rules)
* Logs contain error codes and redacted messages only: no tokens, request bodies, answers or keys (`describeError`, the storage error handler).
* Inputs: 10 MiB body cap, decoded image cap (`MAX_IMAGE_BYTES`, default 6 MB, checked before base64 decoding), JPEG/PNG/WebP/GIF by file signature, text clipped and control characters stripped, ids restricted to a safe character set.
* Abuse limits: per-IP request rate, a stricter per-user budget on AI routes metered **before** the upload is read, and an hourly Gemini call budget that degrades to the offline mock. [Limits](../../02-recovery-logic/server/limits.ts)
* Prompt injection: photo and text are passed as data; model output is validated, clipped, category-checked and stripped of identifiers; a verification question that contains its own answer is replaced. These measures reduce risk and do not prove resistance to instructions embedded in an image.

## Production exposure

The API is served from the owner's machine through an ngrok HTTPS tunnel (`https://lily-headfirst-player.ngrok-free.dev`) and binds to `127.0.0.1`. It runs with `AUTH_MODE=firebase`, `NODE_ENV=production` (demo mode cannot start) and `TRUST_PROXY=true`. CORS allows only `https://neverloseit.web.app`, `https://neverloseit.firebaseapp.com` and local Vite origins; a request from another origin receives no CORS headers. Anonymous staff and layout calls through the tunnel returned 401.

Hosting enforces a Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy, a camera-only Permissions-Policy and `Cross-Origin-Opener-Policy: same-origin-allow-popups`. The policy was tried in Chromium against the deployed bundle before it was enforced. It needed `https://apis.google.com` (Firebase Auth) and `wasm-unsafe-eval` (a WebAssembly module); `connect-src` lists the tunnel origin and the Google identity endpoints. The deployed site then signed in and loaded the 3D view with no CSP errors. [Hosting config](../../firebase.json)

## Credential scan (8 December 2026)

Patterns: Google API keys, PEM private keys, service-account JSON markers and non-empty `GEMINI_API_KEY=` assignments, over tracked files and every commit and local ref (values never printed).

* Tracked files: one match, [`agents.test.ts`](../../02-recovery-logic/test/agents.test.ts), which is the fake key used to test redaction.
* History: only that fixture, plus `docs/firebase-setup.md` in a local checkpoint ref and the working tree. That file holds the **Firebase web API key** for the `neverloseit` web app. The key is public client configuration, not a secret, and is not the Gemini key (compared by value). Restrict it by HTTP referrer in Google Cloud Console before publishing the site. The final frontend submission includes the public web configuration.
* The Gemini key in the local `.env` appears nowhere in tracked files or history. Untracked `.mcp.json` contains no credentials; do not stage unrelated untracked files. Nothing required revocation.

## Open items

Per-process limiters and image vault: use one instance or a shared limiter for a multi-instance deployment. Uploaded photos are not persisted. The backend uses the owner's user Application Default Credentials, which carry the owner's full project rights; a dedicated least-privilege service account would be safer for a long-lived host. The public Firebase web API key is not yet restricted by HTTP referrer. The public judge account can create reports and claims in the real database. The tunnel is up only while the owner's machine and processes run. See [issues by owner](remaining-issues.md).
