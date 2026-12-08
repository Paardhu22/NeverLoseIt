// Creates (or re-uses) synthetic test accounts in the REAL Firebase project using Application Default Credentials.
// Passwords are generated here and written ONLY to ~/.config/never-lose-it/test-accounts.json (mode 600, outside the repo).
// Never prints passwords. Staff get the server-managed custom claim role=staff.
//   FIREBASE_PROJECT_ID=neverloseit npm run provision:accounts
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { getAuth } from 'firebase-admin/auth';
import { initFirebase } from '../server/firebase';

if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Emulator variables are set; unset them to provision the real project.');
const projectId = process.env.FIREBASE_PROJECT_ID ?? '';
if (!projectId || projectId.startsWith('demo-')) throw new Error('Set FIREBASE_PROJECT_ID to the real project.');
const dir = join(homedir(), '.config', 'never-lose-it'), file = join(dir, 'test-accounts.json');
mkdirSync(dir, { recursive: true, mode: 0o700 });
const saved: Record<string, { uid: string; password: string; role: string }> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const wanted = [
  { email: 'customer1@neverloseit-test.example', name: 'Test customer 1', role: 'customer' },
  { email: 'customer2@neverloseit-test.example', name: 'Test customer 2', role: 'customer' },
  { email: 'staff1@neverloseit-test.example', name: 'Test staff 1', role: 'staff' },
  { email: 'judge@neverloseit-test.example', name: 'Judge (customer)', role: 'customer' },
];
const auth = getAuth(initFirebase({ FIREBASE_PROJECT_ID: projectId }));
for (const w of wanted) {
  const have = await auth.getUserByEmail(w.email).catch(() => undefined);
  const password = saved[w.email]?.password ?? randomBytes(12).toString('base64url');
  const user = have ?? await auth.createUser({ email: w.email, password, displayName: w.name, emailVerified: true });
  if (have && !saved[w.email]) await auth.updateUser(user.uid, { password }); // no stored password: set a fresh one
  await auth.setCustomUserClaims(user.uid, w.role === 'staff' ? { role: 'staff' } : {});
  saved[w.email] = { uid: user.uid, password, role: w.role };
  console.log(`${have ? 'updated' : 'created'} ${w.email} (${w.role})`);
}
writeFileSync(file, JSON.stringify(saved, null, 2), { mode: 0o600 });
chmodSync(file, 0o600);
console.log(`Credentials stored in ${file} (not in the repository).`);
