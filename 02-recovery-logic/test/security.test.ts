// Authentication, authorisation, ownership, private-data and abuse-limit tests. Run against the real HTTP server with the
// in-memory repository and the local-demo authenticator (the Firebase-token path is covered in firebase.test.ts).
import { assert, equal, test } from './harness';
import { anon, PNG, startApi, staffCaller, visitor } from './api-harness';
import { createMemoryRepository } from '../src/memory-repository';
import { createRepoRecoveryService } from '../src/repo-service';
import { demoMall } from '../src/demo-data';
import { StorageError } from '../src/repository';
import { resolveAuthMode, createTicketSigner } from '../server/auth';
import { isTransient } from '../server/gemini';
import { createImageVault, createRateLimiter, withCallBudget } from '../server/limits';

const answers01 = { wallpaper: 'golden retriever puppy', sticker: 'blue star sticker', 'pin-hint': '4821' };
const answerFor = async (api: Awaited<ReturnType<typeof startApi>>, who: ReturnType<typeof visitor>, claimId: string) => {
  const r = await api.call('GET', `/api/claims/${claimId}`, who);
  const ids = (r.body!.value.prompts as { id: string }[]).map(p => p.id);
  return Object.fromEntries(ids.map(id => [id, (answers01 as Record<string, string>)[id] ?? 'x']));
};

test('anonymous requests to sensitive routes are rejected (401)', async () => {
  const api = await startApi();
  try {
    const sensitive: [string, string][] = [
      ['PUT', '/api/mall'], ['POST', '/api/lost-reports'], ['POST', '/api/found-items'], ['POST', '/api/claims'], ['POST', '/api/analyze-image'],
      ['GET', '/api/claims/claim-1'], ['GET', '/api/reports/lost-1'], ['GET', '/api/me'], ['GET', '/api/me/notifications'], ['POST', '/api/runs'],
      ['GET', '/api/staff/tasks'], ['GET', '/api/staff/claims'], ['POST', '/api/staff/claims/c/decision'], ['POST', '/api/staff/claims/c/handoff'],
      ['POST', '/api/staff/tasks/t/assign'], ['GET', '/api/staff/images/x'], ['GET', '/api/images/x'], ['GET', '/api/runs/run-abcdefgh/events'], ['GET', '/api/runs/run-abcdefgh'], ['POST', '/api/ai/ping'],
    ];
    for (const [m, p] of sensitive) equal((await api.call(m, p, anon, m === 'GET' ? undefined : {})).status, 401, `${m} ${p}`);
    // Public, non-identifying data stays open.
    equal((await api.call('GET', '/api/health')).status, 200);
    equal((await api.call('GET', '/api/inventory/summary')).status, 200);
  } finally { await api.close(); }
});

test('customers cannot use staff operations (403) and cannot name themselves staff', async () => {
  const api = await startApi();
  try {
    const me = visitor('visitor-a');
    for (const [m, p] of [['GET', '/api/staff/tasks'], ['GET', '/api/staff/claims'], ['PUT', '/api/mall'], ['POST', '/api/found-items'], ['POST', '/api/ai/ping'], ['POST', '/api/staff/claims/c/decision']] as const) {
      equal((await api.call(m, p, me, m === 'GET' ? undefined : {})).status, 403, `${m} ${p}`);
    }
    // A staff id that is not on the allow-list, a wrong shared secret, or a customer id sent as staff: all refused.
    equal((await api.call('GET', '/api/staff/tasks', { headers: { authorization: 'Bearer tok', 'x-staff-id': 'attacker' } })).status, 403);
    equal((await api.call('GET', '/api/staff/tasks', { headers: { authorization: 'Bearer wrong', 'x-staff-id': 'staff-demo' } })).status, 401);
    equal((await api.call('GET', '/api/staff/tasks', { headers: { 'x-staff-id': 'staff-demo' } })).status, 401, 'token required when STAFF_TOKEN is set');
    assert((await api.call('GET', '/api/staff/tasks', staffCaller())).body!.ok);
  } finally { await api.close(); }
});

test('auth mode is explicit: demo identities only on loopback outside production; no silent default', () => {
  equal(resolveAuthMode({ AUTH_MODE: 'demo' }), 'demo');
  equal(resolveAuthMode({ AUTH_MODE: 'demo', HOST: 'localhost' }), 'demo');
  for (const env of [{ AUTH_MODE: 'demo', HOST: '0.0.0.0' }, { AUTH_MODE: 'demo', NODE_ENV: 'production' }, {}, { AUTH_MODE: 'firebase' }, { AUTH_MODE: 'bogus' }]) {
    let threw = false;
    try { resolveAuthMode(env); } catch { threw = true; }
    assert(threw, `should refuse ${JSON.stringify(env)}`);
  }
  equal(resolveAuthMode({ AUTH_MODE: 'firebase', FIREBASE_PROJECT_ID: 'demo-x' }), 'firebase');
  equal(resolveAuthMode({ FIREBASE_PROJECT_ID: 'demo-x' }), 'firebase');
});

test('claims belong to their claimant: another user gets 404 and cannot answer; the owner can', async () => {
  const api = await startApi();
  try {
    const a = visitor('visitor-a'), b = visitor('visitor-b');
    const started = await api.call('POST', '/api/claims', a, { itemId: 'demo-01' });
    equal(started.status, 201);
    const id = started.body!.value.claim.id as string;
    equal((await api.call('GET', `/api/claims/${id}`, b)).status, 404);
    equal((await api.call('POST', `/api/claims/${id}/answers`, b, { answers: answers01 })).status, 404);
    // A client-supplied claimantRef cannot impersonate someone else when an identity header is present.
    equal((await api.call('GET', `/api/claims/${id}`, { headers: { 'x-demo-user': 'visitor-b' } })).status, 404);
    equal((await api.call('GET', `/api/claims/${id}`, a)).status, 200);
    const done = await api.call('POST', `/api/claims/${id}/answers`, a, { answers: await answerFor(api, a, id) });
    equal(done.body!.value.outcome, 'submitted-for-review');
    assert(!JSON.stringify(done.body).includes('golden retriever'), 'answers are never echoed');
  } finally { await api.close(); }
});

test('duplicate claims are prevented; two simultaneous claimants cannot both reserve one item', async () => {
  const api = await startApi();
  try {
    const a = visitor('visitor-a'), b = visitor('visitor-b');
    equal((await api.call('POST', '/api/claims', a, { itemId: 'demo-01' })).status, 201);
    const again = await api.call('POST', '/api/claims', a, { itemId: 'demo-01' });
    equal([again.status, again.body!.error!.code], [409, 'duplicate-claim']);
    const other = await api.call('POST', '/api/claims', b, { itemId: 'demo-01' });
    equal(other.status, 400, 'already reserved');
    assert((await api.svc.getInventory('f2-cp1')).items.every(i => i.id !== 'demo-01'), 'reserved item leaves the available list');
    // Race: both start a claim on demo-02 at once.
    const [x, y] = await Promise.all([api.call('POST', '/api/claims', a, { itemId: 'demo-02' }), api.call('POST', '/api/claims', b, { itemId: 'demo-02' })]);
    equal([x.status, y.status].sort(), [201, 400]);
  } finally { await api.close(); }
});

test('authorised workflow: claim -> review -> approval -> ID-checked handoff; notifications are durable and private', async () => {
  const api = await startApi();
  try {
    const a = visitor('visitor-a'), b = visitor('visitor-b'), staff = staffCaller();
    const id = (await api.call('POST', '/api/claims', a, { itemId: 'demo-01' })).body!.value.claim.id as string;
    await api.call('POST', `/api/claims/${id}/answers`, a, { answers: await answerFor(api, a, id) });
    const review = await api.call('GET', '/api/staff/claims', staff);
    assert(review.body!.value.some((p: { claimId: string }) => p.claimId === id), 'staff see the claim for review');
    assert((await api.call('GET', '/api/staff/tasks', staff)).body!.value.some((t: { kind: string }) => t.kind === 'review-claim'));
    equal((await api.call('POST', `/api/staff/claims/${id}/handoff`, staff, { idChecked: true })).status, 400, 'cannot hand over before approval');
    equal((await api.call('POST', `/api/staff/claims/${id}/decision`, staff, { decision: 'approve' })).body!.value.status, 'approved');
    equal((await api.call('POST', `/api/staff/claims/${id}/handoff`, staff, { idChecked: false })).status, 400, 'photo ID must be checked');
    equal((await api.call('POST', `/api/staff/claims/${id}/handoff`, staff, { idChecked: true })).body!.value.status, 'handed-over');
    equal((await api.svc.getItem('demo-01'))!.status, 'returned');

    const notes = (await api.call('GET', '/api/me/notifications', a)).body!.value;
    equal(notes.events.map((e: { kind: string }) => e.kind).sort(), ['claim-approved', 'claim-under-review', 'item-returned']);
    equal(notes.unread, 3);
    const first = notes.events[0].id as string;
    equal((await api.call('POST', `/api/me/notifications/${first}/read`, a, {})).status, 200);
    equal((await api.call('GET', '/api/me/notifications?unread=true', a)).body!.value.events.length, 2);
    equal((await api.call('POST', `/api/me/notifications/${first}/read`, b, {})).status, 404, 'cannot touch another user\'s notification');
    equal((await api.call('GET', '/api/me/notifications', b)).body!.value.events.length, 0);
    assert((await api.call('GET', '/api/me/history', a)).body!.value.events.length >= 4, 'history includes the non-notifying "verification started"');
    assert(!JSON.stringify(notes).includes('golden retriever'));
  } finally { await api.close(); }
});

test('reports are private to their owner (and staff)', async () => {
  const api = await startApi();
  try {
    const a = visitor('visitor-a'), b = visitor('visitor-b');
    const r = await api.call('POST', '/api/lost-reports', a, { description: 'a red umbrella with a wooden handle', category: 'other', lastSeenFloorId: 'f1' });
    equal(r.status, 201);
    const id = r.body!.value.report.id as string;
    equal((await api.call('GET', `/api/reports/${id}`, b)).status, 404);
    equal((await api.call('GET', `/api/reports/${id}`, a)).status, 200);
    equal((await api.call('GET', `/api/reports/${id}`, staffCaller())).status, 200);
    equal((await api.call('GET', '/api/me/reports', b)).body!.value.length, 0);
    equal((await api.call('GET', '/api/me/reports', a)).body!.value.length, 1);
    assert((await api.call('GET', '/api/staff/tasks', staffCaller())).body!.value.some((t: { kind: string }) => t.kind === 'search-for-item'), 'unmatched report creates a staff search task');
  } finally { await api.close(); }
});

test('agent event streams are bound to the run owner: ticket per run, other users refused', async () => {
  const api = await startApi();
  try {
    const a = visitor('visitor-a'), b = visitor('visitor-b');
    const runId = 'run-owner-test-1';
    const reserved = await api.call('POST', '/api/runs', a, {}, { 'x-run-id': runId });
    equal(reserved.status, 201);
    const { ticket } = reserved.body!.value as { ticket: string };
    equal((await api.call('POST', '/api/runs', b, {}, { 'x-run-id': runId })).status, 403, 'a run id cannot be taken over');
    equal((await api.call('GET', `/api/runs/${runId}/events`, b)).status, 404, 'other users cannot watch it');
    equal((await api.call('GET', `/api/runs/${runId}/events`)).status, 401, 'no credentials');
    equal((await api.call('GET', `/api/runs/${runId}/events?ticket=garbage`)).status, 401);
    equal((await api.call('GET', `/api/runs/run-someone-else/events?ticket=${ticket}`)).status, 401, 'a ticket only opens its own run');
    // The owner can follow it with a ticket (no headers, as a browser EventSource) or with a normal sign-in.
    const stream = await fetch(`${api.base}/api/runs/${runId}/events?ticket=${ticket}`);
    equal(stream.status, 200);
    await stream.body!.cancel();
    equal((await api.call('GET', `/api/runs/${runId}`, a)).status, 200);
    equal((await api.call('GET', `/api/runs/${runId}`, staffCaller())).status, 200, 'staff may inspect any run');
    // Submitting with someone else\'s run id is refused before any work is done.
    equal((await api.call('POST', '/api/lost-reports', b, { description: 'x' }, { 'x-run-id': runId })).status, 403);
    const signer = createTicketSigner('s');
    const t = signer.issue('run-aaaaaaaa', 'u', 1000, 0);
    equal(signer.verify(t, 'run-aaaaaaaa', 500)?.uid, 'u');
    equal(signer.verify(t, 'run-aaaaaaaa', 2000), undefined, 'tickets expire');
    equal(signer.verify(t + 'x', 'run-aaaaaaaa', 500), undefined, 'tampering is detected');
  } finally { await api.close(); }
});

test('private images: staff-only for found items; lost-item photos only for their owner or staff', async () => {
  const api = await startApi();
  try {
    const a = visitor('visitor-a'), b = visitor('visitor-b'), staff = staffCaller();
    const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); f.set('image', new Blob([PNG], { type: 'image/png' }), 'black-phone.png'); return f; };
    const found = await api.call('POST', '/api/found-items', staff, form({ checkpointId: 'f1-cp1', title: 'Black phone', category: 'phones', description: 'a black phone' }));
    equal(found.status, 201);
    const foundId = found.body!.value.item.id as string;
    const lost = await api.call('POST', '/api/lost-reports', a, form({ description: 'black phone', category: 'phones', lastSeenFloorId: 'f1' }));
    const lostId = lost.body!.value.report.id as string;
    equal((await api.call('GET', `/api/images/${foundId}`, a)).status, 404, 'customers never see found-item photos');
    equal((await api.call('GET', `/api/images/${foundId}`, anon)).status, 401);
    equal((await api.call('GET', `/api/images/${foundId}`, staff)).status, 200);
    equal((await api.call('GET', `/api/images/${lostId}`, a)).status, 200);
    equal((await api.call('GET', `/api/images/${lostId}`, b)).status, 404);
    equal((await api.call('GET', `/api/images/${lostId}`, staff)).status, 200);
    equal((await api.call('GET', `/api/images/${foundId}`, staff)).res.headers.get('cache-control'), 'private, no-store');
  } finally { await api.close(); }
});

test('uploads: decoded size cap, file-signature check and per-user request budget', async () => {
  const api = await startApi({ env: { MAX_IMAGE_BYTES: '2000', RATE_LIMIT_AI_PER_MINUTE: '4' } });
  try {
    const a = visitor('visitor-a');
    const big = new Uint8Array(3000); big.set(PNG);
    const f = (bytes: Uint8Array, type = 'image/png') => { const x = new FormData(); x.set('description', 'x'); x.set('image', new Blob([bytes], { type }), 'x.png'); return x; };
    equal((await api.call('POST', '/api/analyze-image', a, f(big))).status, 413);
    const b64 = Buffer.from(big).toString('base64');
    equal((await api.call('POST', '/api/analyze-image', a, { imageBase64: b64 })).status, 413, 'oversize base64 is rejected before decoding');
    equal((await api.call('POST', '/api/analyze-image', a, f(new TextEncoder().encode('<svg onload=alert(1)>')))).status, 415, 'SVG/HTML is not an image here');
    equal((await api.call('POST', '/api/analyze-image', a, f(PNG))).status, 200);
    // Every attempt counts against the budget of 4 per minute, including rejected uploads (the 5th call is refused).
    equal((await api.call('POST', '/api/analyze-image', a, f(PNG))).status, 429);
    equal((await api.call('POST', '/api/analyze-image', visitor('visitor-b'), f(PNG))).status, 200, 'budgets are per user');
  } finally { await api.close(); }
});

test('notifications: a convincing match tells the reporter; a found item tells owners of open reports and opens a staff task', async () => {
  const api = await startApi();
  try {
    const a = visitor('visitor-a'), staff = staffCaller();
    const lost = await api.call('POST', '/api/lost-reports', a, { description: 'black smartphone', category: 'phones', lastSeenFloorId: 'f2', title: 'Black smartphone' });
    equal(lost.status, 201);
    const kinds = () => api.call('GET', '/api/me/history', a).then(r => (r.body!.value.events as { kind: string }[]).map(e => e.kind));
    assert((await kinds()).includes('match-found'), 'owner is told about the match (in-app, durable)');
    // A new item arrives that fits a different open report.
    const lost2 = await api.call('POST', '/api/lost-reports', visitor('visitor-c'), { description: 'a green umbrella', category: 'accessories', lastSeenFloorId: 'f1', title: 'Green umbrella' });
    equal(lost2.status, 201);
    const form = new FormData();
    for (const [k, v] of Object.entries({ checkpointId: 'f1-cp1', title: 'Green umbrella', category: 'accessories', description: 'a green umbrella' })) form.set(k, v);
    const found = await api.call('POST', '/api/found-items', staff, form);
    equal(found.status, 201);
    assert((found.body!.value.tasks as { kind: string }[]).some(t => t.kind === 'notify-reporter'));
    const notes = (await api.call('GET', '/api/me/notifications', visitor('visitor-c'))).body!.value.events as { kind: string; body: string }[];
    assert(notes.some(n => n.kind === 'possible-owner-found' && n.body.includes('not proof')), 'honest wording: a match is not proof');
    equal((await api.call('GET', '/api/me/notifications', visitor('visitor-d'))).body!.value.events.length, 0);
  } finally { await api.close(); }
});

test('repository restart: seeding is idempotent and records survive a new service on the same store', async () => {
  const repo = createMemoryRepository();
  const one = await createRepoRecoveryService({ repo, defaultMall: demoMall, staffIds: ['staff-demo'] });
  const seed = { items: [{ id: 'seed-1', checkpointId: 'f1-cp1', category: 'bags' as const, title: 'Bag', foundAt: '2026-12-08T10:00:00+05:30', status: 'available' as const }] };
  equal(await one.seedOnce('v1', seed), true);
  equal(await one.seedOnce('v1', seed), false, 'second start does not seed again');
  const two = await createRepoRecoveryService({ repo, defaultMall: demoMall, staffIds: ['staff-demo'] });
  equal(await two.seedOnce('v1', seed), false);
  equal((await two.getInventory('f1-cp1', { statuses: ['available', 'pending'] })).items.filter(i => i.id === 'seed-1').length, 1);
  const r = await one.fileLostReport({ description: 'blue backpack', category: 'bags', lastSeenFloorId: 'f1' }, { ownerRef: 'visitor-a' });
  assert(r.ok);
  equal((await two.getReport(r.value.report.id))?.ownerRef, 'visitor-a');
});

test('storage outages become a generic 503 with no internals', async () => {
  const api = await startApi();
  try {
    const real = api.repo.listItems.bind(api.repo);
    api.repo.listItems = async () => { throw new StorageError('14'); };
    const r = await api.call('GET', '/api/inventory/summary');
    equal([r.status, r.body!.error!.code], [503, 'storage-unavailable']);
    assert(!JSON.stringify(r.body).includes('14'));
    api.repo.listItems = real;
    equal((await api.call('GET', '/api/inventory/summary')).status, 200);
  } finally { await api.close(); }
});

test('request budgets: rate limiter windows, hourly Gemini budget, bounded image vault, retry classification', async () => {
  const rl = createRateLimiter(2, 1000);
  equal([rl.take('k', 0).ok, rl.take('k', 1).ok, rl.take('k', 2).ok, rl.take('k', 1001).ok], [true, true, false, true]);
  let t = 0;
  const calls: number[] = [];
  const budget = withCallBudget({ model: 'm', async generateJson() { calls.push(1); return {}; }, async ping() { return 'ok'; } }, 2, () => t);
  await budget.generateJson({} as never); await budget.generateJson({} as never);
  let blocked = false; try { await budget.generateJson({} as never); } catch { blocked = true; }
  assert(blocked && calls.length === 2, 'third call in the hour is refused without reaching Gemini');
  t = 3_700_000; await budget.generateJson({} as never);
  equal(calls.length, 3);
  let clock = 0;
  const vault = createImageVault({ maxItems: 2, maxBytes: 10, ttlMs: 100, now: () => clock });
  const img = (n: number) => ({ bytes: new Uint8Array(n), mimeType: 'image/png', kind: 'found' as const });
  vault.put('a', img(4)); vault.put('b', img(4)); vault.put('c', img(4));
  equal([vault.get('a'), vault.size()], [undefined, 2]);
  vault.put('d', img(8));
  assert(vault.bytes() <= 10, 'byte cap enforced');
  clock = 500;
  equal(vault.get('d'), undefined, 'images expire');
  equal([isTransient({ status: 503 }), isTransient(new Error('fetch failed')), isTransient({ status: 400 }), isTransient(new Error('API key not valid'))], [true, true, false, false]);
});

test('layout: any signed-in session reads the published layout; only staff publish; it persists with stable ids', async () => {
  const api = await startApi();
  try {
    equal((await api.call('GET', '/api/mall')).status, 401);
    const before = (await api.call('GET', '/api/mall', visitor('visitor-a'))).body!.value;
    equal([before.published, before.mall.id], [false, demoMall.id]);
    const edited = { ...demoMall, name: 'Published by staff' };
    equal((await api.call('PUT', '/api/mall', visitor('visitor-a'), edited)).status, 403);
    equal((await api.call('PUT', '/api/mall', staffCaller(), edited)).status, 200);
    const after = (await api.call('GET', '/api/mall', visitor('visitor-b'))).body!.value;
    equal([after.published, after.mall.name, after.updatedBy], [true, 'Published by staff', 'staff-demo']);
    equal(after.mall.floors.map((f: { id: string }) => f.id), demoMall.floors.map(f => f.id), 'floor, store and checkpoint ids are untouched');
    // A restarted service on the same store serves the published layout.
    const again = await createRepoRecoveryService({ repo: api.repo, defaultMall: demoMall, staffIds: [] });
    equal((await again.currentMall()).mall.name, 'Published by staff');
  } finally { await api.close(); }
});
