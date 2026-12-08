import { assert, equal, test } from './harness';
import { demoItems, demoMall } from '../src/demo-data';
import { demoPrivateRecords } from '../src/demo-private';
import { createMemoryRepository } from '../src/memory-repository';
import { createRepoRecoveryService } from '../src/repo-service';
import { createCoordinator } from '../server/coordinator';
import { createEventHub } from '../server/events';
import { createApiServer } from '../server/http';
import { createDemoAuthenticator } from '../server/auth';
import { describeError } from '../server/gemini';
import type { GeminiJsonClient, GeminiRequest } from '../server/gemini';

// 1x1 PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
const SECRET_FEATURES = ['cracked top-left corner', 'blue star sticker on back'];

/** Fake of the Gemini wrapper: same interface, canned structured output, switchable failures. */
function fakeClient(mode: 'good' | 'broken' | 'garbage' = 'good'): GeminiJsonClient & { calls: GeminiRequest[] } {
  const calls: GeminiRequest[] = [];
  return {
    model: 'fake-gemini', calls,
    async ping() { return 'ok'; },
    async generateJson(req) {
      calls.push(req);
      if (mode === 'broken') throw new Error('503 overloaded');
      if (mode === 'garbage') return { unexpected: true };
      if (req.system.includes('Visual Intelligence')) {
        return { category: 'phones', objectType: 'smartphone', colors: ['Black'], brand: '', material: '', publicDescription: 'A black smartphone in a clear case. IMEI 356938035643809', distinctiveFeatures: SECRET_FEATURES, confidence: 0.92 };
      }
      if (req.system.includes('Matching Agent')) {
        const data = JSON.parse(req.text.slice('DATA:\n'.length)) as { candidates: { itemId: string }[] };
        return { explanations: [{ itemId: data.candidates[0]!.itemId, summary: 'Colour, category and timing agree.', strongestEvidence: ['same category'], concerns: [] }, { itemId: 'invented-id', summary: 'x', strongestEvidence: [], concerns: [] }] };
      }
      return { questions: [{ featureIndex: 0, question: 'Which part of the phone is damaged?', answer: 'top-left corner' }, { featureIndex: 1, question: 'Describe the blue star sticker on the back.', answer: 'blue star sticker' }] };
    },
  };
}

async function setup(client?: GeminiJsonClient, env: Record<string, string> = {}) {
  const hub = createEventHub();
  const svc = await createRepoRecoveryService({ repo: createMemoryRepository(), defaultMall: demoMall, staffIds: ['staff-demo', 'staff-2'] });
  await svc.seedOnce('demo', { items: demoItems, privateRecords: demoPrivateRecords });
  const coordinator = createCoordinator({ svc, hub, client });
  return { hub, svc, coordinator, env };
}
const lost = { description: 'black smartphone in a clear case', category: 'phones', lastSeenFloorId: 'f3', lastSeenStoreId: 'rare-rabbit', lastSeenAt: '2026-12-08T09:30:00+05:30' };

test('live path: every agent reports source "gemini"; strong match starts verification; private details stay out', async () => {
  const { coordinator } = await setup(fakeClient());
  const r = await coordinator.handleLostReport({ input: lost, image: { bytes: PNG, mimeType: 'image/png' }, claimantRef: 'visitor-1', runId: 'run-live-0001' });
  assert(r.ok, r.ok ? '' : JSON.stringify(r.error));
  equal(r.value.aiMode, 'live');
  equal(r.value.visual!.source, 'gemini');
  equal(r.value.visual!.distinctiveFeatureCount, 2);
  equal(r.value.report!.imageEvidence!.source, 'gemini');
  equal(r.value.explanations[0]!.source, 'gemini');
  equal(r.value.explanations.length, r.value.plan!.candidates.length, 'invented ids are dropped; every candidate is explained');
  assert(r.value.verification && r.value.verification.prompts.length === 3, 'strong match starts the existing verification workflow');
  assert(!r.value.visual!.publicDescription.includes('356938035643809'), 'identifiers stripped from public text');
  const agents = new Set(r.value.events.map(e => e.agent));
  for (const a of ['coordinator', 'visual', 'matching']) assert(agents.has(a as never), a);
  assert(r.value.events.every((e, i) => e.seq === i + 1 && e.runId === 'run-live-0001'));
  const blob = JSON.stringify(r.value);
  for (const f of SECRET_FEATURES) assert(!blob.includes(f), `leaked private feature: ${f}`);
});

test('offline fallback: no key => mock, labelled as mock, still functional', async () => {
  const { coordinator } = await setup(undefined);
  const r = await coordinator.handleLostReport({ input: lost, image: { bytes: PNG, mimeType: 'image/png' }, imageName: 'black-phone.png', claimantRef: 'v' });
  assert(r.ok);
  equal(r.value.aiMode, 'mock');
  equal(r.value.visual!.source, 'mock');
  equal(r.value.explanations[0]!.source, 'mock');
  assert(r.value.events.some(e => e.message.includes('NOT real image analysis')));
  equal(r.value.plan!.candidates[0]!.item.id, 'demo-01');
});

test('a failing or garbage Gemini response falls back per agent and says so', async () => {
  for (const mode of ['broken', 'garbage'] as const) {
    const { coordinator } = await setup(fakeClient(mode));
    const r = await coordinator.handleLostReport({ input: lost, image: { bytes: PNG, mimeType: 'image/png' }, imageName: 'black-phone.png' });
    assert(r.ok, mode);
    equal(r.value.aiMode, 'mock', mode);
    assert(r.value.events.filter(e => e.type === 'fallback').length >= 2, `${mode}: fallback events emitted`);
    assert(r.value.plan!.candidates.length > 0, 'the workflow still completes');
  }
  assert(!describeError(new Error('bad key AIzaSyA1234567890abcdefghijklmnopqrstuv'), {}).includes('AIza'), 'keys are redacted from errors');
});

test('no convincing match => staff search task; text-only report works without any photo', async () => {
  const { coordinator, svc } = await setup(fakeClient());
  const r = await coordinator.handleLostReport({ input: { description: 'a red umbrella with a wooden handle', category: 'other', lastSeenFloorId: 'f1' } });
  assert(r.ok);
  equal(r.value.tasks.map(t => t.kind), ['search-for-item']);
  equal(r.value.tasks[0]!.status, 'open');
  assert(r.value.tasks[0]!.checkpointId.startsWith('f1-'));
  equal(r.value.verification, undefined);
  const staff = await svc.listTasks({ staff: { id: 'staff-demo' } });
  assert(staff.ok && staff.value.some(t => t.kind === 'search-for-item'));
});

test('found item: Verification Agent writes safe questions; leaking ones are replaced; answers never leave the server', async () => {
  const { coordinator, svc } = await setup(fakeClient());
  const open = await coordinator.handleLostReport({ input: lost, claimantRef: 'owner-1' });
  assert(open.ok);
  const r = await coordinator.handleFoundItem({ input: { checkpointId: 'f1-cp1', foundAt: '2026-12-08T11:30:00+05:30' }, image: { bytes: PNG, mimeType: 'image/png' } });
  assert(r.ok, r.ok ? '' : JSON.stringify(r.error));
  equal(r.value.aiMode, 'live');
  assert(r.value.item!.title.toLowerCase().includes('smartphone'));
  assert(r.value.events.some(e => e.agent === 'verification' && e.message.includes('replaced by a safe template')), 'the leaking question was caught');
  assert(r.value.potentialOwners.length >= 1 && r.value.tasks.some(t => t.kind === 'notify-reporter'));
  // Start a claim on the new item and read the questions a claimant would see.
  const claim = await svc.startClaim({ itemId: r.value.item!.id, claimantRef: 'owner-1' });
  assert(claim.ok);
  const shown = JSON.stringify([r.value, claim.value]);
  for (const f of [...SECRET_FEATURES, 'top-left corner', 'blue star']) assert(!shown.includes(f), `claimant-visible data contains "${f}"`);
  assert(claim.value.prompts.some(p => p.prompt === 'Which part of the phone is damaged?'));
  assert(claim.value.prompts.some(p => p.prompt === 'Describe any sticker or decal on the item.'), 'leaking question replaced by the template');
  // Final approval still belongs to staff: answering correctly only reaches review.
  const ans = await svc.submitClaimAnswers({ claimId: claim.value.claim.id, answers: { 'ai-1': 'the top left corner', 'ai-2': 'a blue star sticker' } });
  assert(ans.ok);
  equal(ans.value.claim.status, 'under-review');
});

test('HTTP API: health, layout swap, image upload, SSE stream, claims and staff auth', async () => {
  const { svc, coordinator, hub } = await setup(fakeClient());
  const env = { STAFF_TOKEN: 'tok' };
  const server = createApiServer({ svc, coordinator, hub, client: fakeClient(), env, auth: createDemoAuthenticator(env) });
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const get = async (path: string, init?: RequestInit) => ({ status: (await fetch(base + path, init)).status, body: await (await fetch(base + path, init)).json() as { ok: boolean; value?: any; error?: any } });
  try {
    const health = await (await fetch(`${base}/api/health`)).json() as any;
    equal([health.ok, health.value.ai.mode, health.value.ai.model], [true, 'live', 'fake-gemini']);
    assert(!JSON.stringify(health).includes('GEMINI_API_KEY'));

    const staffAuth = { authorization: 'Bearer tok', 'x-staff-id': 'staff-demo' };
    equal((await fetch(`${base}/api/mall`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(demoMall) })).status, 401, 'layout edits need a signed-in staff member');
    const swapped = await fetch(`${base}/api/mall`, { method: 'PUT', headers: { 'content-type': 'application/json', ...staffAuth }, body: JSON.stringify(demoMall) });
    equal(swapped.status, 200);
    equal((await fetch(`${base}/api/mall`, { method: 'PUT', headers: { 'content-type': 'application/json', ...staffAuth }, body: JSON.stringify({ id: 'x', name: 'x', floors: [] }) })).status, 422);

    // Open the SSE stream BEFORE posting, then upload a real image as multipart.
    const me = { 'x-demo-user': 'visitor-9' };
    const runId = 'run-http-smoke-1';
    const reserved = await (await fetch(`${base}/api/runs`, { method: 'POST', headers: { 'x-run-id': runId, ...me } })).json() as any;
    equal(reserved.value.runId, runId);
    const stream = await fetch(`${base}${reserved.value.eventsUrl}`);
    equal(stream.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    const seen: string[] = [];
    const reader = stream.body!.getReader();
    const streaming = (async () => {
      const dec = new TextDecoder();
      for (;;) { const { done, value } = await reader.read(); if (done) break; const t = dec.decode(value); for (const m of t.matchAll(/^event: (\w+)/gm)) seen.push(m[1]!); if (t.includes('event: end')) break; }
    })();
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...lost, claimantRef: 'visitor-9' })) form.set(k, v);
    form.set('image', new Blob([PNG], { type: 'image/png' }), 'black-phone.png');
    const created = await fetch(`${base}/api/lost-reports`, { method: 'POST', headers: { 'x-run-id': runId, ...me }, body: form });
    const cj = await created.json() as any;
    equal(created.status, 201);
    equal(cj.value.runId, runId);
    equal(cj.value.aiMode, 'live');
    assert(cj.value.verification.prompts.length === 3);
    await Promise.race([streaming, new Promise((_, rej) => setTimeout(() => rej(new Error('SSE did not finish')), 3000))]);
    assert(seen.filter(s => s === 'agent').length === cj.value.events.length, 'every event was streamed live');
    assert(seen.includes('end'));

    // Bad uploads are rejected by file signature, not by name.
    const fake = new FormData();
    fake.set('description', 'x'); fake.set('image', new Blob(['not an image'], { type: 'image/png' }), 'evil.png');
    equal((await fetch(`${base}/api/lost-reports`, { method: 'POST', headers: me, body: fake })).status, 415);
    equal((await fetch(`${base}/api/lost-reports`, { method: 'POST', headers: { 'content-type': 'application/json', ...me }, body: '{nope' })).status, 400);

    // Public data and routing
    const inv = (await get('/api/checkpoints/f2-cp1/items?category=bags')).body;
    equal(inv.value.items.map((i: { id: string }) => i.id), ['demo-02']);
    const route = await fetch(`${base}/api/route`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: { storeId: 'rare-rabbit' }, checkpointId: 'f2-cp1' }) });
    equal((await route.json() as any).value.segments.length, 2);

    // Claim answers -> staff review, with auth
    const claimId = cj.value.verification.claim.id as string;
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const answered = await (await post(`/api/claims/${claimId}/answers`, { answers: { wallpaper: 'golden retriever puppy', sticker: 'blue star sticker', 'pin-hint': '4821' } }, me)).json() as any;
    equal(answered.value.outcome, 'submitted-for-review');
    equal((await fetch(`${base}/api/staff/tasks`)).status, 401, 'staff routes need the token');
    const auth = { authorization: 'Bearer tok', 'x-staff-id': 'staff-demo' };
    const tasks = await (await fetch(`${base}/api/staff/tasks`, { headers: auth })).json() as any;
    assert(tasks.ok && tasks.value.some((t: { kind: string }) => t.kind === 'review-claim'));
    equal((await fetch(`${base}/api/staff/tasks`, { headers: { authorization: 'Bearer tok', 'x-staff-id': 'visitor' } })).status, 403);
    const decided = await (await post(`/api/staff/claims/${claimId}/decision`, { decision: 'approve' }, auth)).json() as any;
    equal(decided.value.status, 'approved');
    const noId = await post(`/api/staff/claims/${claimId}/handoff`, { idChecked: false }, auth);
    equal(noId.status, 400);
    const done = await (await post(`/api/staff/claims/${claimId}/handoff`, { idChecked: true }, auth)).json() as any;
    equal(done.value.status, 'handed-over');
    equal((await fetch(`${base}/api/nope`)).status, 404);
  } finally {
    server.close();
  }
});
