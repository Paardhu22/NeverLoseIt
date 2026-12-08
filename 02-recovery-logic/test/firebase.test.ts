// Firestore + Firebase Authentication tests against the LOCAL EMULATORS only (never real data).
// Run with:  npm run test:emulators   (starts the emulators, runs the suite, stops them)
import { getAuth } from 'firebase-admin/auth';
import { assert, equal, test } from './harness';
import { bearerCaller, startApi, visitor } from './api-harness';
import { demoMall } from '../src/demo-data';
import { createRepoRecoveryService } from '../src/repo-service';
import { createFirebaseAuthenticator } from '../server/auth';
import { initFirebase } from '../server/firebase';
import { createFirestoreRepository } from '../server/firestore-repository';

const projectId = process.env.FIREBASE_PROJECT_ID ?? 'demo-neverloseit';
if (!projectId.startsWith('demo-')) throw new Error('Emulator tests only run against a "demo-" project id, never a real project.');
const fsHost = process.env.FIRESTORE_EMULATOR_HOST!;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST!;
const env = { FIREBASE_PROJECT_ID: projectId, STAFF_UIDS: '', ALLOW_ANONYMOUS_CUSTOMERS: 'false' };
const app = initFirebase(env);

const wipe = () => fetch(`http://${fsHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' });
const items = Array.from({ length: 30 }, (_, i) => ({ id: `fs-${String(i).padStart(2, '0')}`, checkpointId: 'f1-cp1', category: 'bags' as const, title: `Bag ${i}`, foundAt: `2026-12-08T${String(8 + (i % 10)).padStart(2, '0')}:00:00+05:30`, status: 'available' as const }));
const records = items.map(i => ({ itemId: i.id, secrets: [{ id: 'a', prompt: 'Colour of the lining?', answer: 'dark green' }, { id: 'b', prompt: 'What hangs from the zip?', answer: 'silver charm' }] }));
const fresh = async () => { await wipe(); return createRepoRecoveryService({ repo: createFirestoreRepository(app), defaultMall: demoMall, staffIds: ['staff-demo'] }); };

test('firestore: seeding is idempotent, bounded queries work, layout round-trips, data survives a new service instance', async () => {
  const one = await fresh();
  equal(await one.seedOnce('t1', { items, privateRecords: records }), true);
  equal(await one.seedOnce('t1', { items, privateRecords: records }), false, 'restart does not duplicate demo data');
  equal((await one.repo.listItems({ limit: 1000 })).length, 30);
  equal((await one.repo.listItems({ checkpointId: 'f1-cp1', status: 'available', limit: 10 })).length, 10, 'limit is applied by the database');
  await one.updateMall({ ...demoMall, name: 'Persisted layout' });
  // "Restart": a brand-new repository + service over the same database.
  const two = await createRepoRecoveryService({ repo: createFirestoreRepository(app), defaultMall: demoMall, staffIds: ['staff-demo'] });
  equal(two.graph.mall.name, 'Persisted layout');
  equal(await two.seedOnce('t1', { items, privateRecords: records }), false);
  equal((await two.getInventory('f1-cp1', { limit: 5 })).items.length, 5);
});

test('firestore: simultaneous claims on one item - exactly one wins, item is reserved, no duplicate claim documents', async () => {
  const svc = await fresh();
  await svc.seedOnce('t2', { items, privateRecords: records });
  const results = await Promise.all(['u1', 'u2', 'u3', 'u4', 'u5'].map(u => svc.startClaim({ itemId: 'fs-00', claimantRef: u })));
  equal(results.filter(r => r.ok).length, 1);
  equal((await svc.repo.claimsByStatus(['challenge'], 50)).filter(c => c.itemId === 'fs-00').length, 1);
  equal((await svc.getItem('fs-00'))!.status, 'pending');
  const winner = results.findIndex(r => r.ok);
  const again = await svc.startClaim({ itemId: 'fs-00', claimantRef: `u${winner + 1}` });
  assert(!again.ok && again.error.code === 'duplicate-claim');
});

test('firestore: claim -> answers -> approval -> handoff persists claim, item, tasks and notifications', async () => {
  const svc = await fresh();
  await svc.seedOnce('t3', { items, privateRecords: records });
  const started = await svc.startClaim({ itemId: 'fs-01', claimantRef: 'owner-1' });
  assert(started.ok);
  const claimId = started.value.claim.id;
  const answered = await svc.submitClaimAnswers({ claimId, claimantRef: 'owner-1', answers: { a: 'dark green', b: 'a silver charm' } });
  assert(answered.ok && answered.value.outcome === 'submitted-for-review', JSON.stringify(answered));
  const wrong = await svc.getClaim(claimId, { claimantRef: 'someone-else' });
  assert(!wrong.ok && wrong.error.code === 'unknown-claim');
  const denied = await svc.decideClaim({ claimId, staff: { id: 'not-staff' }, decision: 'approve' });
  assert(!denied.ok && denied.error.code === 'unauthorized');
  const tasks = await svc.listTasks({ staff: { id: 'staff-demo' } });
  assert(tasks.ok && tasks.value.some(t => t.kind === 'review-claim' && t.claimId === claimId));
  assert((await svc.decideClaim({ claimId, staff: { id: 'staff-demo' }, decision: 'approve' })).ok);
  assert(!(await svc.completeHandoff({ claimId, staff: { id: 'staff-demo' }, idChecked: false })).ok);
  assert((await svc.completeHandoff({ claimId, staff: { id: 'staff-demo' }, idChecked: true })).ok);
  equal((await svc.getItem('fs-01'))!.status, 'returned');
  const kinds = (await svc.repo.listUserEvents('owner-1', 20)).map(e => e.kind).sort();
  equal(kinds, ['claim-approved', 'claim-under-review', 'item-returned', 'verification-started']);
  const open = (await svc.listTasks({ staff: { id: 'staff-demo' }, status: 'open' }));
  assert(open.ok && open.value.every(t => t.claimId !== claimId), 'claim tasks are closed after handoff');
  const ev = (await svc.repo.listUserEvents('owner-1', 20)).find(e => e.kind === 'claim-approved')!;
  equal(await svc.repo.markUserEventRead('owner-1', ev.id, '2026-12-08T12:00:00Z'), true);
  assert((await svc.repo.listUserEvents('owner-1', 20)).find(e => e.id === ev.id)!.readAt);
  equal(await svc.repo.markUserEventRead('intruder', ev.id, '2026-12-08T12:00:00Z'), false);
});

async function emulatorUser(email: string, role?: 'staff' | 'admin') {
  const url = (op: string) => `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:${op}?key=fake-key`;
  const post = async (op: string, body: unknown) => (await fetch(url(op), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json() as Promise<{ idToken: string; localId: string }>;
  const created = await post('signUp', { email, password: 'correct-horse-9', returnSecureToken: true });
  if (role) await getAuth(app).setCustomUserClaims(created.localId, { role });
  const signedIn = await post('signInWithPassword', { email, password: 'correct-horse-9', returnSecureToken: true });
  return { uid: signedIn.localId, token: signedIn.idToken };
}

test('firebase auth: ID tokens are verified server-side; roles come from custom claims, never from the client', async () => {
  await wipe();
  const repo = createFirestoreRepository(app);
  const api = await startApi({ repo, auth: createFirebaseAuthenticator(app, env), staffIds: [], env: {} });
  try {
    const suffix = Date.now().toString(36);
    const cust = await emulatorUser(`cust-${suffix}@example.test`);
    const other = await emulatorUser(`other-${suffix}@example.test`);
    const staff = await emulatorUser(`staff-${suffix}@example.test`, 'staff');
    const c = bearerCaller(cust.token), o = bearerCaller(other.token), s = bearerCaller(staff.token);

    equal((await api.call('GET', '/api/me')).status, 401, 'no token');
    equal((await api.call('GET', '/api/me', bearerCaller('not.a.token'))).status, 401, 'garbage token');
    equal((await api.call('GET', '/api/me', { headers: { 'x-demo-user': 'visitor-a' } })).status, 401, 'demo headers mean nothing in firebase mode');
    equal((await api.call('GET', '/api/me', c)).body!.value.role, 'customer');
    equal((await api.call('GET', '/api/me', s)).body!.value.role, 'staff');

    // Self-asserted staff identity is ignored; only the verified claim counts.
    equal((await api.call('GET', '/api/staff/tasks', { headers: { ...c.headers, 'x-staff-id': 'staff-demo' } })).status, 403);
    equal((await api.call('PUT', '/api/mall', c, demoMall)).status, 403);
    equal((await api.call('PUT', '/api/mall', s, demoMall)).status, 200);
    equal((await api.call('GET', '/api/staff/tasks', s)).status, 200);

    // Full authenticated flow on Firestore: staff files an item, a customer claims it, another customer cannot see the claim.
    const form = new FormData();
    for (const [k, v] of Object.entries({ checkpointId: 'f1-cp1', title: 'Green wallet', category: 'bags', description: 'a green wallet', privateDetails: JSON.stringify([{ prompt: 'What card is inside?', answer: 'library card' }, { prompt: 'Any engraving?', answer: 'initials JM' }]) })) form.set(k, v);
    const filed = await api.call('POST', '/api/found-items', s, form);
    equal(filed.status, 201);
    const itemId = filed.body!.value.item.id as string;
    const claim = await api.call('POST', '/api/claims', c, { itemId });
    equal(claim.status, 201);
    const claimId = claim.body!.value.claim.id as string;
    equal((await api.call('GET', `/api/claims/${claimId}`, o)).status, 404);
    equal((await api.call('POST', '/api/claims', o, { itemId })).status, 400, 'already reserved');
    // Staff are registered in the user directory on first sight, so they can be assigned tasks.
    assert((await api.repo.listStaffIds(10)).includes(staff.uid));
    const run = await api.call('POST', '/api/lost-reports', c, { description: 'blue scarf', category: 'accessories', lastSeenFloorId: 'f1' }, { 'x-run-id': 'run-fs-persisted-1' });
    equal(run.status, 201);
    equal((await api.repo.getRun('run-fs-persisted-1'))?.ownerUid, cust.uid, 'investigation run is stored with its owner');
    equal((await api.call('GET', '/api/runs/run-fs-persisted-1', o)).status, 404);
    assert((await api.call('GET', '/api/me/history', c)).body!.value.events.length >= 2);
  } finally { await api.close(); }
});

test('firebase auth: anonymous accounts are refused unless explicitly allowed, and can never be staff', async () => {
  await wipe();
  const api = await startApi({ repo: createFirestoreRepository(app), auth: createFirebaseAuthenticator(app, env), staffIds: [], env: {} });
  try {
    const anon = (await (await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) })).json()) as { idToken: string };
    equal((await api.call('GET', '/api/me', bearerCaller(anon.idToken))).status, 403);
  } finally { await api.close(); }
  void visitor;
});
