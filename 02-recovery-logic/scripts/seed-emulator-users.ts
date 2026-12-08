// Creates local TEST accounts in the Firebase Auth EMULATOR so the app can be signed into without a real Firebase project.
//   npm run emulators            (terminal 1)
//   npm run seed:emulator-users  (terminal 2)
// Refuses to run unless FIREBASE_AUTH_EMULATOR_HOST is set, and never touches a real project. The passwords below are
// throw-away emulator values, not real credentials.
import { getAuth } from 'firebase-admin/auth';
import { initFirebase } from '../server/firebase';

const host = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
process.env.FIREBASE_AUTH_EMULATOR_HOST = host;
const projectId = process.env.FIREBASE_PROJECT_ID ?? 'demo-neverloseit';
if (!projectId.startsWith('demo-')) throw new Error('Refusing to seed users into a non-demo project.');

const password = 'local-emulator-only-1';
const users = [
  { email: 'customer@demo.test', displayName: 'Demo customer', claims: undefined },
  { email: 'customer2@demo.test', displayName: 'Second customer', claims: undefined },
  { email: 'staff@demo.test', displayName: 'Demo staff', claims: { role: 'staff' } },
  { email: 'staff2@demo.test', displayName: 'Second staff', claims: { role: 'staff' } },
];
const auth = getAuth(initFirebase({ FIREBASE_PROJECT_ID: projectId }));
for (const u of users) {
  const existing = await auth.getUserByEmail(u.email).catch(() => undefined);
  const rec = existing ?? await auth.createUser({ email: u.email, password, displayName: u.displayName, emailVerified: true });
  if (u.claims) await auth.setCustomUserClaims(rec.uid, u.claims);
  console.log(`${existing ? 'exists ' : 'created'} ${u.email}${u.claims ? ' (staff)' : ''}`);
}
console.log(`Sign in with these emails and the password in scripts/seed-emulator-users.ts (emulator only).`);
