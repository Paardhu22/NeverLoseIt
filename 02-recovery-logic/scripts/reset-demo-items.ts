// Puts the seeded DEMO items (ids from server/mock-seed.ts) back to "available" and ends any open claim on them, so the
// judge walkthrough can be repeated. Touches only those ids; reports, users and other items are left alone.
//   FIREBASE_PROJECT_ID=neverloseit npm run reset:demo-items -- --yes
import { getFirestore } from 'firebase-admin/firestore';
import { initFirebase } from '../server/firebase';
import { seedItems } from '../server/mock-seed';

if (!process.argv.includes('--yes')) throw new Error('Pass --yes to confirm resetting the demo items.');
const projectId = process.env.FIREBASE_PROJECT_ID;
if (!projectId) throw new Error('Set FIREBASE_PROJECT_ID.');
const db = getFirestore(initFirebase({ FIREBASE_PROJECT_ID: projectId }));
db.settings({ ignoreUndefinedProperties: true });
const ids = new Set(seedItems.map(i => i.id));
let reset = 0, closed = 0;
for (const item of seedItems) {
  const ref = db.collection('items').doc(item.id);
  if ((await ref.get()).exists) { await ref.set(item); reset++; } // the seed copy is 'available'
}
const open = await db.collection('claims').where('status', 'in', ['challenge', 'under-review', 'approved']).limit(200).get();
for (const c of open.docs) if (ids.has(c.get('itemId'))) { await c.ref.update({ status: 'cancelled' }); closed++; }
const tasks = await db.collection('tasks').where('status', 'in', ['open', 'assigned', 'in-progress']).limit(300).get();
for (const t of tasks.docs) if (ids.has(t.get('itemId'))) await t.ref.update({ status: 'cancelled', updatedAt: new Date().toISOString() });
console.log(`Reset ${reset} demo item(s); cancelled ${closed} open claim(s).`);
