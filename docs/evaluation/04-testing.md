# Testing

Which behaviors were executed, with which dependencies and environment?

| Area | Executed evidence |
|---|---|
|Polygon boundaries, shared edges and cross-floor routes| [02-recovery-logic/test/polygon.test.ts](../../02-recovery-logic/test/polygon.test.ts) and [02-recovery-logic/test/navigation.test.ts](../../02-recovery-logic/test/navigation.test.ts) |
|Layout validity and compatibility| [02-recovery-logic/test/layout.test.ts](../../02-recovery-logic/test/layout.test.ts) plus a direct parseMallLayout check on the canonical JSON and an oversized UTF-8 string |
|Weighted matching, private answers and handoff prerequisites| [02-recovery-logic/test/matching.test.ts](../../02-recovery-logic/test/matching.test.ts) and [02-recovery-logic/test/verification.test.ts](../../02-recovery-logic/test/verification.test.ts) |
|Staff assignment and recovery lifecycle| [02-recovery-logic/test/service.test.ts](../../02-recovery-logic/test/service.test.ts) |
|Authentication, authorization, wrong-user access, private images, duplicate claims, upload limits, notifications, restart persistence, request budgets| [02-recovery-logic/test/security.test.ts](../../02-recovery-logic/test/security.test.ts) runs the real HTTP server with the memory repository with a shared [harness](../../02-recovery-logic/test/api-harness.ts) |
|Firestore transactions, Firebase ID-token verification and roles| [02-recovery-logic/test/firebase.test.ts](../../02-recovery-logic/test/firebase.test.ts) runs only against the Auth and Firestore emulators of a `demo-` project (it refuses any other project id) |
|Model contracts, failure fallback and local HTTP validation| [02-recovery-logic/test/agents.test.ts](../../02-recovery-logic/test/agents.test.ts) uses a substitute Gemini client |
|Table destinations, API adapter and claim UI| [03-web-app/tests/integration.test.mjs](../../03-web-app/tests/integration.test.mjs) passed 15 of 15 |
|Cinema keyboard seats, table selection and exits| [03-web-app/tests/browser-smoke.mjs](../../03-web-app/tests/browser-smoke.mjs) passed the specialised-interior smoke. |

The mall workspace has a typecheck script and no standalone test command. Add focused regressions for keyboard connector selection, reduced-motion camera changes and builder import limits. Browser coverage of hardware-rendered 3D and assistive technology remains open. See [execution results](verification-results.md).

The authenticated Chromium suite uses real Firebase Auth and Firestore emulators, a real HTTP process and mock Gemini. It covers claim refresh, notification read, role-specific navigation and storage across process restart. [Browser workflow](../../03-web-app/tests/recovery-browser.mjs)

Backend counts on 8 December 2026: `npm test -w 02-recovery-logic` passed **112/112** with the memory repository (the 97 earlier tests plus 15 security cases, including published-layout retrieval; `agents.test.ts` now builds the repository-backed service and authenticates its HTTP calls). `npm run test:emulators -w 02-recovery-logic` passed **117/117**, adding five emulator cases. The Firebase test suite targets an emulator demo project. Model-contract tests substitute the Gemini client. A separate live check uses `npm run check:gemini` ([Google services](07-google-services.md)).

The final recorded submission run passed 117 backend tests with Auth and Firestore emulators and 15 frontend integration tests. Use `npm test -w 03-web-app` for frontend integration, `npm run test:browser -w 03-web-app` for navigation and axe, and `npm run test:recovery-browser -w 03-web-app` for loopback recovery. The two browser commands consume the demo bundle. `npm run test:auth-browser -w 03-web-app` exercises the authenticated browser flow with emulator configuration. [Script definitions](../../03-web-app/package.json) The extra frontend check covers the production HTTPS origin, authenticated private image request, and ticketed SSE over a tunnel requiring a header. [Verification](verification-results.md)

Live, non-destructive checks against the real project (synthetic data only) are scripts rather than automated tests: `npm run provision:accounts`, `npm run reset:demo-items -- --yes` and the scripted flow described in [verification results](verification-results.md). They were run by hand and are not part of `npm test`.

The signed-in browser test (`AUTH_TEST_PORT=9099 FIRESTORE_TEST_PORT=8080 npm run test:recovery-browser -w 03-web-app`) expects the emulators from `npm run emulators -w 02-recovery-logic` (project `demo-neverloseit`); set `FIREBASE_TEST_PROJECT` if they were started for another project. It passed on 8 December 2026 after that fix.
