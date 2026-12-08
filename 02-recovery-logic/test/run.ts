import { run } from './harness';
import './navigation.test';
import './stress.test';
import './layout.test';
import './inventory.test';
import './matching.test';
import './reporting.test';
import './verification.test';
import './service.test';
import './contract.test';
import './polygon.test';
import './agents.test';
import './security.test';

// Emulator-backed suite: only when both emulators are running (npm run test:emulators). Never touches real Firebase.
if (process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST) await import('./firebase.test');
else console.log('(Firestore/Auth emulator tests skipped: run `npm run test:emulators`)');

await run();
