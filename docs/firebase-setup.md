# Firebase setup — Never Lose It

Owner of this file: Firebase infrastructure session. Last verified: 2026-12-08. Nothing here contains secrets.
Everything marked **verified** was checked against the live project; everything else is **not tested**.

## Project

| | |
|---|---|
| Project ID / number | `neverloseit` / `190497792555` |
| Plan | Spark (no billing). Do not upgrade without the owner. |
| Do not touch | `digitalizetelangana`, `digitalizetelangana-2ab3d` (unrelated projects on the same account) |
| Default CLI project | `.firebaserc` → `default: neverloseit`. Always pass `--project neverloseit` on cloud-changing commands. |

## Public web app config (safe to ship in the browser bundle)

Web app `NeverLoseIt-Web`, app ID `1:190497792555:web:48e3a6a9cfd657bb51806e` (created, verified).

```
VITE_FIREBASE_API_KEY=AIzaSyCGu6hpdAypYaa8A3K29NbjEx8YyNxzhN4
VITE_FIREBASE_AUTH_DOMAIN=neverloseit.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=neverloseit
VITE_FIREBASE_APP_ID=1:190497792555:web:48e3a6a9cfd657bb51806e
```

These are exactly the `VITE_*` names `03-web-app/src` reads. A Firebase web API key identifies the project; it is not a secret.
Put the values in `03-web-app/.env.local` (git-ignored via `.env.*`), not in source. Optional extras if ever needed:
`messagingSenderId=190497792555`, `storageBucket=neverloseit.firebasestorage.app` (Storage is not used).
Recommended owner follow-up: restrict this key to the hosting domains in Google Cloud Console → APIs & Services → Credentials (HTTP referrers) once the final domain is known.

## Authentication

- **Email/Password: enabled** (deployed with `firebase deploy --only auth`; verified by a sign-in probe that now returns `INVALID_LOGIN_CREDENTIALS` instead of `CONFIGURATION_NOT_FOUND`).
- No other provider is enabled. Anonymous sign-in is **off**; the backend only accepts anonymous tokens when `ALLOW_ANONYMOUS_CUSTOMERS=true`, so leave that unset (or enable the provider deliberately).
- Authorized domains currently: `neverloseit.firebaseapp.com`, `neverloseit.web.app`. Add any custom domain in Console → Authentication → Settings. (`localhost` is not listed; Email/Password does not need it, popup/redirect providers would.)
- **Roles are server-side only.** The backend (`02-recovery-logic/server/auth.ts`) derives `staff` / `admin` from the `STAFF_UIDS` / `ADMIN_UIDS` allow-lists or a `role` custom claim set with the Admin SDK. Client sign-up always yields `customer`. There is no client path to self-assign staff.
- Provisioning a staff member (owner/backend session, trusted machine, after credentials below):
  1. Staff signs up normally in the app; read their UID in Console → Authentication.
  2. Add the UID to `STAFF_UIDS` on the backend host, **or** run once with the Admin SDK: `getAuth().setCustomUserClaims(uid, { role: 'staff' })` (the user must get a fresh ID token afterwards).
- Optional hardening for the backend session: `CHECK_TOKEN_REVOCATION=true`, and consider email verification / disabling open sign-up for staff-facing accounts.

## Firestore

- Database: `(default)`, Standard edition, Firestore Native (verified). Existing data preserved; no collections or sample records were created by this session.
- Rules (`firestore.rules`, **deployed and verified**): deny all client reads/writes. The Admin SDK bypasses rules, so the backend is unaffected. Browsers must use the backend API.
- Indexes (`firestore.indexes.json`, deployed): none. The backend's queries (`firestore-repository.ts`) use single-field equality/`in` filters or a single `orderBy`, which need no composite index. If the backend session adds `where(...)` + `orderBy(...)` on different fields, add the index here and run `firebase deploy --only firestore --project neverloseit`.
- Collections the backend creates on first write: `items`, `privateRecords`, `reports`, `claims`, `tasks`, `users` (+ `users/{uid}/events`), `runs`, `meta`. Image uploads are handled in-request by the backend; Cloud Storage is **not** enabled or needed.

## Backend credentials (Firebase Admin SDK)

Verified state of this machine: no `gcloud`, no Application Default Credentials, `GOOGLE_APPLICATION_CREDENTIALS` unset. The Firebase CLI login is **not** usable by the Admin SDK. So Firestore access from the backend currently has **no credentials**.
(ID-token verification itself needs only `FIREBASE_PROJECT_ID`, no credentials.)

Options, safest first:

1. **Local emulators (no credentials at all).** Java is installed. `firebase emulators:start --only auth,firestore --project neverloseit` (configured in `firebase.json`), then run the backend with `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIREBASE_PROJECT_ID=neverloseit`. The frontend reads `VITE_AUTH_EMULATOR_PORT=9099`. **Not tested.**
2. **User ADC against the real project (no key file in any repo).** Manual action for the project owner:
   ```
   sudo pacman -S google-cloud-cli
   gcloud auth application-default login
   gcloud auth application-default set-quota-project neverloseit
   ```
   Credentials land in `~/.config/gcloud/application_default_credentials.json`, outside the repo. The Admin SDK then picks them up automatically (`firebase.ts` already supports ADC). Requires the signed-in Google account to have Firestore access on `neverloseit` (it is the project owner).
3. **Service-account key (only for a non-Google host, see deployment).** Console → Project settings → Service accounts → Generate new private key. Store it outside the repo (e.g. `~/.config/never-lose-it/sa.json`, `chmod 600`) and set `GOOGLE_APPLICATION_CREDENTIALS` to that path. Long-lived key; use only if option 2 is impossible, and rotate it if it ever leaks.

`.gitignore` now excludes `.env`, `.env.*` (except `.env.example`), `.firebase/`, `firebase-debug*.log`, `*firebase-adminsdk*.json`, `service-account*.json`, `serviceAccount*.json`, `application_default_credentials.json` (verified with `git check-ignore`).

## Backend environment variables (names only — set in `02-recovery-logic/.env` locally or the host's secret store)

| Variable | Purpose |
|---|---|
| `FIREBASE_PROJECT_ID` | `neverloseit` |
| `AUTH_MODE` | `firebase` for real accounts (`demo` only on loopback, never production) |
| `PERSISTENCE` | `firestore` (default `memory`) |
| `STAFF_UIDS`, `ADMIN_UIDS` | comma-separated UIDs allowed staff/admin |
| `GEMINI_API_KEY` | secret; server only. `AI_MODE=mock` to run without it |
| `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_RETRIES`, `GEMINI_MAX_CALLS_PER_HOUR` | optional tuning |
| `CORS_ORIGINS` | comma-separated allowed browser origins, e.g. `https://neverloseit.web.app,https://neverloseit.firebaseapp.com` |
| `HOST`, `PORT` | bind address / port (`HOST=0.0.0.0` on a hosted container; `PORT` from the host) |
| `NODE_ENV` | `production` when deployed |
| `MAX_IMAGE_BYTES` | optional upload cap (default 6 MB; request cap 10 MB) |
| `CHECK_TOKEN_REVOCATION`, `ALLOW_ANONYMOUS_CUSTOMERS` | optional (see Authentication) |
| `GOOGLE_APPLICATION_CREDENTIALS` | path to a key file, only for option 3 |
| `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST` | emulator use only |

Frontend build/dev: the four `VITE_FIREBASE_*` values above; `RECOVERY_API_ORIGIN` (Vite dev/preview proxy target, default `http://127.0.0.1:8787`). `STAFF_TOKEN` / `STAFF_IDS` belong to demo mode only and must not be set in production.

## Hosting

- Site: `neverloseit` → `https://neverloseit.web.app` (verified present). **Nothing has been deployed.**
- `firebase.json` serves `03-web-app/dist` (the real Vite output; build with `npm run build`), SPA rewrite `** → /index.html`.
- Caching: `/assets/**` and `*.glb` are immutable for one year (Vite content-hashes filenames); `/mock-items/**` one day; `index.html` is `no-cache`. GLB is served as `model/gltf-binary`.
- Headers: `nosniff`, `X-Frame-Options: DENY`, strict referrer policy, `Permissions-Policy` (camera on self only; no geolocation/microphone), COOP. A **`Content-Security-Policy-Report-Only`** is set, not enforced, because it has not been tried in a real browser (three.js, the Firebase SDK and the future API origin must be checked first). **Before enforcing it, add the backend origin to `connect-src`**.
- Not yet checked: that `dist/` is fresh. Run `npm run build` first. `firebase.json` itself was validated as JSON only; the Hosting section has not been exercised by a deploy.

## Full-stack deployment (investigated, not provisioned)

Hosting is static only. The backend needs a long-lived Node process (SSE streams, Gemini calls up to 120 s, 10 MB uploads).

**Frontend change required (Codex):** `03-web-app/src/api.ts` hard-codes relative URLs (`/api/...`, including the `EventSource`). In production the frontend needs a configurable API origin, e.g. `VITE_API_BASE_URL` prefixed to those calls (empty in dev so the Vite proxy keeps working). Until then a Hosting-only deploy cannot reach any backend. I did not touch `03-web-app/`.

| Option | Spark-compatible | Notes |
|---|---|---|
| Cloud Run (container) + Hosting `/api/**` rewrite | **No** — needs a billing account (Blaze) | Best fit technically: same origin (no CORS), ADC for Firestore with no key file, SSE supported, scales to zero. Do **not** enable without the owner's approval. |
| Cloud Functions / App Hosting | **No** — Blaze | Functions are a poor fit for SSE and long Gemini calls; App Hosting targets Next/Angular. |
| Free non-Google Node host (e.g. Render or similar free web-service tier) | Yes, as far as I know; **pricing and limits not verified, check before relying on it** | Needs option 3 service-account key stored as a host secret, `CORS_ORIGINS` set, cold starts after idle. Backend is on a different origin → needs the frontend API-base change and a CSP `connect-src` entry. |
| Local backend + tunnel (e.g. `cloudflared`) for a demo | Yes | Zero cost, no key leaves this machine (ADC option 2); the URL changes per session unless a named tunnel is configured. Fine for a demo, not production. |

Recommendation: keep Spark for now. For a real hosted demo, choose between (a) a free non-Google host with a service-account key, or (b) asking the owner to approve Blaze with a budget alert for Cloud Run. This needs an owner decision; nothing was created.

## Proposed commands (do not run until backend authorization and frontend integration are finished and the owner approves)

```
# local development with no cloud credentials
firebase emulators:start --only auth,firestore --project neverloseit

# config that is safe and already applied
firebase deploy --only auth,firestore --project neverloseit

# first public release (NOT yet)
npm run build
firebase hosting:channel:deploy preview --project neverloseit   # private-ish preview URL first
firebase deploy --only hosting --project neverloseit            # live site
```

## Outstanding

1. Backend credentials: owner action — option 1 (emulators) or 2 (`gcloud` ADC) above. Without one, `PERSISTENCE=firestore` cannot reach Firestore from this machine.
2. Decide the backend host (table above); Blaze is required for any Google-managed option.
3. Frontend: configurable API base URL; then finish the CSP and enforce it.
4. Backend session: confirm no composite indexes are needed; decide on staff provisioning (`STAFF_UIDS` vs custom claim).
5. Gemini API key: owner supplies it to the backend environment; never in the repo or the browser bundle.
6. Restrict the web API key by HTTP referrer once the domain is final.
7. Not tested end to end: sign-up/sign-in from the app, token verification against the live project, Firestore reads/writes by the backend, any Hosting deploy.

## Frontend release handoff

The web build now accepts VITE_API_BASE_URL as an HTTPS origin, optionally ending in /api. Leave it empty for a same-origin /api proxy. JSON, multipart uploads, authenticated photo fetches and EventSource all use that origin. The browser obtains a short-lived stream ticket from POST /api/runs and puts only that ticket in the stream URL. Include the actual Hosting origin in CORS_ORIGINS and the API origin in the Hosting CSP connect-src list before enforcing it.

Signed-in sessions load the layout from GET /api/mall when the response reports published: true. Guests can explore the bundled mall and a synthetic, local recovery journey without an account. Guests do not connect to the API or get staff controls.

**Infrastructure action** — Record the chosen production API origin here when its health endpoint is ready. The build with the documented public Firebase web configuration is generated at 03-web-app/dist. The production build was regenerated with the documented ngrok origin and real public Firebase web config. The production API health check returned HTTP 200 with Firebase authentication and Firestore persistence. The browser uses a header-capable streaming fetch on ngrok, preserving the run ticket and POST replay. The dist directory is ready for the infrastructure session to deploy. Separate demo builds go into 03-web-app/dist-demo.

**Git coordination** — Codex is preparing a frontend, 3D and docs commit plus the npm lockfile. Backend source, Firebase infrastructure configuration and local tooling files will stay with their owning sessions. The lockfile includes the Firebase Admin dependency already declared by the recovery workspace.

## Production backend (decided and verified 8 December 2026)

**Host: the project owner's machine behind an ngrok tunnel.** It is free, HTTPS, supports uploads and SSE, keeps Firestore access on local Application Default Credentials (nothing uploaded) and Spark stays unchanged. Every Google-managed host needs Blaze billing and a free Node host needs a service-account key plus account registration. Limitation: the API is reachable only while this machine, the backend process and the tunnel are running.

| | |
|---|---|
| Public API origin | `https://lily-headfirst-player.ngrok-free.dev` (a stable ngrok dev domain, the same after restarts) |
| Backend mode | `AUTH_MODE=firebase PERSISTENCE=firestore FIREBASE_PROJECT_ID=neverloseit NODE_ENV=production TRUST_PROXY=true`, bound to `127.0.0.1` (only the tunnel reaches it) |
| CORS | exactly `https://neverloseit.web.app`, `https://neverloseit.firebaseapp.com` and the local Vite origins |
| Demo mode | cannot start with `NODE_ENV=production`, so no unverified identity is accepted publicly |

**Frontend contract (Codex):** build with `VITE_API_BASE_URL=https://lily-headfirst-player.ngrok-free.dev` and send the request header `ngrok-skip-browser-warning: 1` on every API call. ngrok's free tier otherwise returns an HTML warning page to browsers (`ERR_NGROK_6024`), which fails CORS; the backend already allows that header. The web app uses a streaming fetch on this tunnel to send the header. The POST response replays all events.

Start the production backend and tunnel (two terminals, from `02-recovery-logic`):

```
npm run serve:prod-local          # reads the git-ignored .env for GEMINI_* and CORS_ORIGINS
ngrok http 127.0.0.1:8787
```

Test accounts for the real project are created by `FIREBASE_PROJECT_ID=neverloseit npm run provision:accounts -w 02-recovery-logic`. Passwords are random and stored only in `~/.config/never-lose-it/test-accounts.json` (mode 600).

## Deployment status (verified 8 December 2026) — supersedes "Outstanding" above

| | |
|---|---|
| Public product | `https://neverloseit.web.app` (Firebase Hosting, Spark plan). Deployed from `03-web-app/dist` built with `VITE_API_BASE_URL=https://lily-headfirst-player.ngrok-free.dev`. |
| Hosted API | `https://lily-headfirst-player.ngrok-free.dev` → backend on the owner's machine, real `neverloseit` Firestore through the owner's ADC, live Gemini (`gemini-3.5-flash`, fallback `gemini-3.5-flash-lite`). |
| Hosting config | `firebase.json`: SPA rewrite, immutable caching for `/assets/**` and `*.glb`, `no-cache` for the page, enforced Content-Security-Policy and security headers. The CSP is tied to the API origin above: if the tunnel domain changes, edit `connect-src` and redeploy. |
| Redeploy | `npm run build -w 03-web-app && npx firebase-tools@15 deploy --only hosting --project neverloseit` |

**Judge walkthrough (customer).** Ask the owner for the judge password (kept only in `~/.config/never-lose-it/test-accounts.json`). Open the product URL, sign in as `judge@neverloseit-test.example`, choose **Report** → *I lost something*, attach any photo of a phone, describe it ("black smartphone", category Phones or Detect from photo) and submit. Watch the agent events, the ranked matches, the recommended checkpoint and the private questions. The seeded phone's answers are a golden retriever puppy lock screen, a blue star sticker and the last four digits 4821 (fake demo data). **My reports** shows the in-app notifications. Staff approval and handoff need the staff account (`staff1@neverloseit-test.example`, same file); share it only with judges who need that step.

**Before judging:** start `npm run serve:prod-local -w 02-recovery-logic` and `ngrok http 127.0.0.1:8787`, and run `FIREBASE_PROJECT_ID=neverloseit npm run reset:demo-items -w 02-recovery-logic -- --yes` so the seeded phone is available again. Not changed: Blaze billing, Cloud Run, or any paid service.

## Sign-in options (8 December 2026)

The sign-in screen offers **Continue with Google**, **Continue as guest** (Firebase anonymous sign-in), and email and password with **Create account**. Every new account is a customer; staff still comes only from the `role` custom claim or `STAFF_UIDS`. Guests need `ALLOW_ANONYMOUS_CUSTOMERS=true` on the backend, and the server refuses anonymous accounts for anything staff-only. In the Firebase console, **Authentication → Sign-in method** must have **Email/Password**, **Anonymous** and **Google** enabled. Email sign-up was verified against the live project; the Google and guest buttons show "isn't switched on yet" until their providers are enabled.
