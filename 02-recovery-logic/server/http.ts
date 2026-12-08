// Lightweight JSON API (Node's built-in http, no framework). SERVER-SIDE ONLY.
// Success: {ok:true,value}. Failure: {ok:false,error:{code,message,field?}} (or an array for form validation).
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { Coordinator } from './coordinator';
import type { EventHub } from './events';
import { normalizeRunId } from './events';
import { describeError } from './gemini';
import type { GeminiJsonClient } from './gemini';
import { browseCheckpointItems, categoryCounts } from '../src/inventory';
import { findRoute, nearestCheckpoints, routeCandidates } from '../src/navigation';
import type { RouteOptions, RouteOrigin } from '../src/navigation';
import { validateMall } from '../src/layout';
import { isCategory } from '../src/inventory';
import type { PrivateDetailInput } from '../src/reporting';
import type { Failure, Mall } from '../src/schema';
import type { RepoRecoveryService } from '../src/repo-service';
import { StorageError } from '../src/repository';
import type { Role } from '../src/repository';
import type { TaskStatus } from '../src/tasks';
import type { UploadedImage } from './agents';
import { AuthError, createTicketSigner, isStaffRole } from './auth';
import type { Authenticator, Principal } from './auth';
import { createImageVault, createRateLimiter } from './limits';

export type ApiOptions = {
  svc: RepoRecoveryService;
  coordinator: Coordinator;
  hub: EventHub;
  auth: Authenticator;
  client?: GeminiJsonClient;
  env: Record<string, string | undefined>;
};

const MAX_BODY = 10 * 1024 * 1024; // 10 MB request cap (before any decoding)
const DEFAULT_MAX_IMAGE = 6 * 1024 * 1024; // decoded image cap
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

/** Check the real file signature, not just the declared type. */
export function sniffImage(bytes: Uint8Array): string | undefined {
  const b = bytes;
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  return undefined;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > MAX_BODY) throw new HttpError(413, 'too-large', 'The upload is larger than 10 MB.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'too-large', 'The upload is larger than 10 MB.');
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

type Parsed = { fields: Record<string, unknown>; image?: UploadedImage; imageName?: string };

/** Accepts multipart/form-data (field "image" = the file) or JSON (optionally imageBase64 + imageMimeType). */
async function parseRequest(req: IncomingMessage, maxImage = DEFAULT_MAX_IMAGE): Promise<Parsed> {
  const type = String(req.headers['content-type'] ?? '');
  const body = await readBody(req);
  if (!body.length) return { fields: {} };
  let fields: Record<string, unknown> = {};
  let file: { bytes: Uint8Array; name?: string } | undefined;
  if (type.startsWith('multipart/form-data')) {
    let form: FormData;
    try { form = await new Request('http://local.invalid/', { method: 'POST', headers: { 'content-type': type }, body }).formData(); }
    catch { throw new HttpError(400, 'bad-multipart', 'The upload could not be read.'); }
    for (const [k, v] of form.entries()) {
      if (typeof v === 'string') fields[k] = v;
      else if (k === 'image' && v.size > 0) {
        if (v.size > maxImage) throw new HttpError(413, 'image-too-large', `Images can be at most ${Math.round(maxImage / 1024 / 1024)} MB.`);
        file = { bytes: new Uint8Array(await v.arrayBuffer()), name: v.name };
      }
    }
  } else if (type.startsWith('application/json') || !type) {
    try { fields = JSON.parse(body.toString('utf8')) as Record<string, unknown>; } catch { throw new HttpError(400, 'bad-json', 'The request body is not valid JSON.'); }
    if (typeof fields.imageBase64 === 'string') {
      const b64 = fields.imageBase64.replace(/^data:[^;]+;base64,/, '');
      if (Math.floor(b64.length * 0.75) > maxImage) throw new HttpError(413, 'image-too-large', `Images can be at most ${Math.round(maxImage / 1024 / 1024)} MB.`);
      file = { bytes: new Uint8Array(Buffer.from(b64, 'base64')), name: typeof fields.imageName === 'string' ? fields.imageName : undefined };
    }
  } else {
    throw new HttpError(415, 'unsupported-type', 'Send multipart/form-data or application/json.');
  }
  if (!file) return { fields };
  if (file.bytes.length > maxImage) throw new HttpError(413, 'image-too-large', `Images can be at most ${Math.round(maxImage / 1024 / 1024)} MB.`);
  const mimeType = sniffImage(file.bytes);
  if (!mimeType || !IMAGE_TYPES.includes(mimeType)) throw new HttpError(415, 'bad-image', 'Upload a JPEG, PNG, WebP or GIF image.');
  return { fields, image: { bytes: file.bytes, mimeType }, imageName: file.name };
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function privateDetails(v: unknown): PrivateDetailInput[] | undefined {
  let list = v;
  if (typeof v === 'string') { try { list = JSON.parse(v); } catch { return undefined; } }
  if (!Array.isArray(list)) return undefined;
  return list.map(x => { const o = obj(x); return { prompt: String(o.prompt ?? ''), answer: String(o.answer ?? ''), kind: o.kind === 'exact' ? 'exact' : 'text' } as PrivateDetailInput; });
}

export function createApiServer(opts: ApiOptions): Server {
  const { svc, coordinator, hub, client, env, auth } = opts;
  const origins = (env.CORS_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173').split(',').map(s => s.trim()).filter(Boolean);
  const maxImage = Number(env.MAX_IMAGE_BYTES) > 0 ? Number(env.MAX_IMAGE_BYTES) : DEFAULT_MAX_IMAGE;
  const trustProxy = env.TRUST_PROXY === 'true';
  const vault = createImageVault({ ttlMs: (Number(env.IMAGE_RETENTION_HOURS) > 0 ? Number(env.IMAGE_RETENTION_HOURS) : 24) * 3_600_000 });
  const tickets = createTicketSigner(env.RUN_TICKET_SECRET?.trim() || undefined);
  const perMinute = Number(env.RATE_LIMIT_PER_MINUTE) > 0 ? Number(env.RATE_LIMIT_PER_MINUTE) : 240;
  const heavyPerMinute = Number(env.RATE_LIMIT_AI_PER_MINUTE) > 0 ? Number(env.RATE_LIMIT_AI_PER_MINUTE) : 12;
  const general = createRateLimiter(perMinute, 60_000);
  const heavy = createRateLimiter(heavyPerMinute, 60_000);
  const runOwners = new Map<string, string>(); // runId -> uid that started it
  const seenUsers = new Map<string, { role: Role; at: number }>();

  const send = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const error = (res: ServerResponse, status: number, code: string, message: string, field?: string) =>
    send(res, status, { ok: false, error: field ? { code, message, field } : { code, message } });
  const result = (res: ServerResponse, r: { ok: boolean; error?: Failure | Failure[] }, okStatus = 200) => {
    if (r.ok) return send(res, okStatus, r);
    const first = Array.isArray(r.error) ? r.error[0] : r.error;
    const code = first?.code ?? 'error';
    const status = code === 'unauthorized' ? 403 : code.startsWith('unknown-') ? 404 : code === 'duplicate-claim' || code === 'duplicate-report' || code === 'duplicate-item' ? 409 : code === 'too-many-claims' ? 429 : 400;
    return send(res, status, r);
  };

  /** Remember a user profile (and role) so staff can be assigned tasks. Cheap: at most one write per user per 5 minutes. */
  async function touch(p: Principal): Promise<void> {
    const seen = seenUsers.get(p.uid);
    const t = Date.now();
    if (seen && seen.role === p.role && t - seen.at < 300_000) return;
    const profile: Parameters<typeof svc.repo.upsertUser>[0] = { uid: p.uid, role: p.role };
    if (p.email) profile.email = p.email;
    if (p.displayName) profile.displayName = p.displayName;
    await svc.repo.upsertUser(profile, new Date().toISOString());
    seenUsers.set(p.uid, { role: p.role, at: t });
    if (seenUsers.size > 5000) seenUsers.delete(seenUsers.keys().next().value as string);
  }

  /** Any signed-in user. In demo mode the visitor id may also come from the request body. */
  async function signedIn(req: IncomingMessage, spend = false): Promise<{ me: Principal; body: Parsed }> {
    let me = await auth.authenticate(req);
    let body: Parsed | undefined;
    if (!me && auth.mode === 'demo') { body = await parseRequest(req, maxImage); me = await auth.authenticate(req, { visitorId: body.fields.claimantRef }); }
    if (!me) throw new HttpError(401, 'unauthenticated', 'Sign in to continue.');
    await touch(me);
    if (spend) throttle(me); // expensive routes are metered before the (large) upload is read
    return { me, body: body ?? (await parseRequest(req, maxImage)) };
  }
  async function staffOnly(req: IncomingMessage, spend = false): Promise<{ me: Principal; body: Parsed }> {
    const r = await signedIn(req, spend);
    if (!isStaffRole(r.me)) throw new HttpError(403, 'unauthorized', 'Staff access required.');
    return r;
  }
  const throttle = (me: Principal) => {
    const t = heavy.take(me.uid);
    if (!t.ok) throw new HttpError(429, 'rate-limited', `Too many requests. Try again in ${t.retryAfterSec}s.`);
  };

  /** A run id belongs to the first signed-in user who uses it; anyone else is refused. */
  function claimRun(runId: string, me: Principal): void {
    const owner = runOwners.get(runId);
    if (owner && owner !== me.uid && !isStaffRole(me)) throw new HttpError(403, 'run-taken', 'That run belongs to someone else.');
    if (!owner) {
      runOwners.set(runId, me.uid);
      if (runOwners.size > 2000) runOwners.delete(runOwners.keys().next().value as string);
    }
  }
  const runIdFor = (req: IncomingMessage, fields: Record<string, unknown>) => normalizeRunId(String(req.headers['x-run-id'] ?? fields.runId ?? ''));

  /** Who may read a run: its owner, or staff. Header auth, or a short-lived ticket issued for exactly that run. */
  async function runViewer(req: IncomingMessage, url: URL, runId: string): Promise<void> {
    const me = await auth.authenticate(req);
    if (me) {
      await touch(me);
      const owner = runOwners.get(runId) ?? (await svc.repo.getRun(runId))?.ownerUid;
      if (owner && owner !== me.uid && !isStaffRole(me)) throw new HttpError(404, 'unknown-run', 'No such run.');
      if (!owner && hub.history(runId).length === 0 && !isStaffRole(me)) claimRun(runId, me);
      return;
    }
    const ticket = url.searchParams.get('ticket');
    if (ticket && tickets.verify(ticket, runId)) return;
    throw new HttpError(401, 'unauthenticated', 'Sign in to follow this run.');
  }

  async function route(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const m = req.method ?? 'GET';
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const seg = path.split('/').filter(Boolean); // ['api', ...]
    const is = (method: string, pattern: string) => {
      if (m !== method) return undefined;
      const p = pattern.split('/').filter(Boolean);
      if (p.length !== seg.length) return undefined;
      const params: Record<string, string> = {};
      for (let i = 0; i < p.length; i++) {
        if (p[i]!.startsWith(':')) params[p[i]!.slice(1)] = decodeURIComponent(seg[i]!);
        else if (p[i] !== seg[i]) return undefined;
      }
      return params;
    };
    let p: Record<string, string> | undefined;
    const limit = (def: number, max: number) => Math.min(max, Math.max(1, Number(url.searchParams.get('limit')) || def));

    // ---- status (public, no private detail) ----
    if (is('GET', '/api/health')) {
      return send(res, 200, { ok: true, value: { service: 'never-lose-it-recovery', ai: client ? { mode: 'live', provider: 'google-gemini', model: client.model } : { mode: 'mock', reason: env.AI_MODE === 'mock' ? 'AI_MODE=mock' : 'GEMINI_API_KEY not set' }, auth: { mode: auth.mode }, staffAuth: auth.mode === 'demo' ? (env.STAFF_TOKEN?.trim() ? 'token' : 'open-demo') : 'firebase', persistence: svc.repo.kind, mallId: svc.graph.mall.id } });
    }
    if (is('POST', '/api/ai/ping')) {
      const { me } = await staffOnly(req, true);
      if (!client) return send(res, 200, { ok: true, value: { live: false, message: 'No Gemini key configured; running in mock mode.' } });
      try { return send(res, 200, { ok: true, value: { live: true, model: client.model, reply: await client.ping() } }); }
      catch (e) { return send(res, 200, { ok: true, value: { live: false, model: client.model, message: `Gemini call failed: ${describeError(e, env)}` } }); }
    }

    // ---- the signed-in user ----
    if (is('GET', '/api/me')) {
      const { me } = await signedIn(req);
      return send(res, 200, { ok: true, value: { uid: me.uid, role: me.role, email: me.email, displayName: me.displayName, authMode: me.mode } });
    }
    if (is('GET', '/api/me/notifications') || is('GET', '/api/me/history')) {
      const { me } = await signedIn(req);
      const all = await svc.repo.listUserEvents(me.uid, limit(50, 100));
      const events = seg[2] === 'notifications' ? all.filter(e => e.notify && (url.searchParams.get('unread') !== 'true' || !e.readAt)) : all;
      return send(res, 200, { ok: true, value: { events, unread: all.filter(e => e.notify && !e.readAt).length } });
    }
    if ((p = is('POST', '/api/me/notifications/:id/read'))) {
      const { me } = await signedIn(req);
      return (await svc.repo.markUserEventRead(me.uid, p.id!, new Date().toISOString())) ? send(res, 200, { ok: true, value: { read: true } }) : error(res, 404, 'unknown-notification', 'No such notification.');
    }
    if (is('GET', '/api/me/reports')) {
      const { me } = await signedIn(req);
      const mine = (await svc.listOpenReports()).filter(r => r.ownerRef === me.uid).slice(0, limit(20, 50)).map(r => r.report);
      return send(res, 200, { ok: true, value: mine });
    }
    if ((p = is('GET', '/api/reports/:id'))) {
      const { me } = await signedIn(req);
      const stored = await svc.getReport(p.id!);
      if (!stored || (stored.ownerRef !== me.uid && !isStaffRole(me))) return error(res, 404, 'unknown-report', 'No such report.');
      return send(res, 200, { ok: true, value: stored.report });
    }

    // ---- layout: any signed-in session reads the canonical layout; only staff publish it ----
    if (is('GET', '/api/mall')) {
      await signedIn(req);
      return send(res, 200, { ok: true, value: await svc.currentMall() });
    }
    if (is('PUT', '/api/mall')) {
      const { me, body } = await staffOnly(req);
      const { fields } = body;
      const mall = fields as unknown as Mall;
      if (!mall || !Array.isArray(mall.floors)) return error(res, 400, 'bad-mall', 'Send a Mall JSON object.');
      const report = validateMall(mall);
      if (!report.ok) return send(res, 422, { ok: false, error: { code: 'invalid-layout', message: 'The layout has errors.' }, report });
      await svc.updateMall(mall, me.uid);
      return send(res, 200, { ok: true, value: { report } });
    }

    // ---- inventory & routing (public: no private data, no identities) ----
    if (is('GET', '/api/inventory/summary')) return send(res, 200, { ok: true, value: await svc.getInventorySummary() });
    if ((p = is('GET', '/api/checkpoints/:id/items'))) {
      const category = url.searchParams.get('category') ?? undefined;
      if (category && !isCategory(category)) return error(res, 400, 'invalid-category', 'Unknown category.', 'category');
      const sort = url.searchParams.get('sort');
      const items = await svc.getInventory(p.id!, { category: category as never, query: url.searchParams.get('q') ?? undefined, sort: sort === 'oldest' || sort === 'title' ? sort : 'newest', limit: Math.min(100, Number(url.searchParams.get('limit')) || 50), offset: Number(url.searchParams.get('offset')) || undefined });
      return send(res, 200, { ok: true, value: { ...items, categoryCounts: await svc.categoryCountsAt(p.id!) } });
    }
    if (is('POST', '/api/route') || is('POST', '/api/route/options') || is('POST', '/api/nearest')) {
      const { fields } = await parseRequest(req, maxImage);
      const from = fields.from as RouteOrigin;
      const options = obj(fields.options) as RouteOptions;
      if (!from || typeof from !== 'object') return error(res, 400, 'bad-request', 'Provide "from": {storeId} | {checkpointId} | {floorId, point}.', 'from');
      if (seg[1] === 'nearest') return send(res, 200, { ok: true, value: nearestCheckpoints(svc.graph, from, Math.min(10, Number(fields.limit) || 3), options) });
      const cp = str(fields.checkpointId);
      if (!cp) return error(res, 400, 'bad-request', 'Provide "checkpointId".', 'checkpointId');
      if (seg[2] === 'options') return send(res, 200, { ok: true, value: routeCandidates(svc.graph, from, cp, options) });
      return result(res, findRoute(svc.graph, from, cp, options));
    }

    // ---- runs: reserve a run id for the caller and get a ticket for its event stream ----
    if (is('POST', '/api/runs')) {
      const { me, body } = await signedIn(req, true);
      const runId = runIdFor(req, body.fields);
      claimRun(runId, me);
      const ticket = tickets.issue(runId, me.uid);
      return send(res, 201, { ok: true, value: { runId, ticket, eventsUrl: `/api/runs/${runId}/events?ticket=${ticket}`, expiresInSec: 600 } });
    }

    // ---- AI-powered intake (signed-in users) ----
    if (is('POST', '/api/analyze-image')) {
      const { me, body } = await signedIn(req, true);
      const { fields, image, imageName } = body;
      if (!image) return error(res, 400, 'image-required', 'Attach an image in the "image" field.', 'image');
      const runId = runIdFor(req, fields);
      claimRun(runId, me);
      const out = await coordinator.analyzeImage({ image, imageName, hint: str(fields.hint), runId, ownerUid: me.uid });
      return send(res, 200, { ok: true, value: out });
    }
    if (is('POST', '/api/lost-reports')) {
      const { me, body } = await signedIn(req, true);
      const { fields, image, imageName } = body;
      const runId = runIdFor(req, fields);
      claimRun(runId, me);
      const r = await coordinator.handleLostReport({
        input: { description: str(fields.description), category: str(fields.category), lastSeenFloorId: str(fields.lastSeenFloorId), lastSeenStoreId: str(fields.lastSeenStoreId), lastSeenAt: str(fields.lastSeenAt), title: str(fields.title) } as never,
        image, imageName, claimantRef: me.uid, runId,
      });
      if (r.ok && image) vault.put(r.value.report!.id, { ...image, ownerUid: me.uid, kind: 'lost' });
      return result(res, r, 201);
    }
    if (is('POST', '/api/found-items')) {
      const { me, body } = await staffOnly(req, true); // creates inventory and private ownership records
      const { fields, image, imageName } = body;
      const runId = runIdFor(req, fields);
      claimRun(runId, me);
      const r = await coordinator.handleFoundItem({
        input: { checkpointId: str(fields.checkpointId), category: str(fields.category), title: str(fields.title), description: str(fields.description), foundAt: str(fields.foundAt), foundStoreId: str(fields.foundStoreId), privateDetails: privateDetails(fields.privateDetails) } as never,
        image, imageName, runId, ownerUid: me.uid,
      });
      if (r.ok && image) vault.put(r.value.item!.id, { ...image, ownerUid: me.uid, kind: 'found' });
      return result(res, r, 201);
    }

    // ---- verification (the claimant only) ----
    if (is('POST', '/api/claims')) {
      const { me, body } = await signedIn(req, true);
      return result(res, await svc.startClaim({ itemId: String(body.fields.itemId ?? ''), claimantRef: me.uid, reportId: str(body.fields.reportId) }), 201);
    }
    if ((p = is('POST', '/api/claims/:id/answers'))) {
      const { me, body } = await signedIn(req, true);
      const answers = Object.fromEntries(Object.entries(obj(body.fields.answers)).slice(0, 10).map(([k, v]) => [k, String(v).slice(0, 500)]));
      return result(res, await svc.submitClaimAnswers({ claimId: p.id!, answers, claimantRef: me.uid }));
    }
    if ((p = is('GET', '/api/claims/:id'))) {
      const { me } = await signedIn(req);
      return result(res, await svc.getClaim(p.id!, { claimantRef: me.uid }));
    }

    // ---- private images: staff, or the person who uploaded a lost-item photo ----
    if ((p = is('GET', '/api/images/:id')) || (p = is('GET', '/api/staff/images/:id'))) {
      const { me } = await signedIn(req);
      const img = vault.get(p.id!);
      const allowed = img && (isStaffRole(me) || (img.kind === 'lost' && img.ownerUid === me.uid));
      if (!img || !allowed) return error(res, 404, 'unknown-image', 'No image on file.');
      res.writeHead(200, { 'content-type': img.mimeType, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
      return void res.end(Buffer.from(img.bytes));
    }

    // ---- staff ----
    if (seg[1] === 'staff') {
      const { me, body } = await staffOnly(req);
      const staff = { id: me.uid };
      if (is('GET', '/api/staff/claims')) return result(res, await svc.listClaimsForReview(staff));
      if ((p = is('POST', '/api/staff/claims/:id/decision'))) {
        const { fields } = body;
        if (fields.decision !== 'approve' && fields.decision !== 'reject') return error(res, 400, 'bad-request', 'decision must be "approve" or "reject".', 'decision');
        return result(res, await svc.decideClaim({ claimId: p.id!, staff, decision: fields.decision, note: str(fields.note)?.slice(0, 500) }));
      }
      if ((p = is('POST', '/api/staff/claims/:id/handoff'))) {
        const { fields } = body;
        return result(res, await svc.completeHandoff({ claimId: p.id!, staff, idChecked: fields.idChecked === true, note: str(fields.note)?.slice(0, 500) }));
      }
      if (is('GET', '/api/staff/tasks')) return result(res, await svc.listTasks({ staff, status: (url.searchParams.get('status') as TaskStatus) || undefined, assigneeId: url.searchParams.get('assignee') ?? undefined }));
      if ((p = is('POST', '/api/staff/tasks/:id/assign'))) return result(res, await svc.assignTask({ taskId: p.id!, staff, assigneeId: str(body.fields.assigneeId) }));
      if ((p = is('POST', '/api/staff/tasks/:id/status'))) return result(res, await svc.updateTask({ taskId: p.id!, staff, status: body.fields.status as never }));
    }

    // ---- agent events (owner or staff; EventSource uses a run ticket because it cannot send headers) ----
    if ((p = is('GET', '/api/runs/:runId/events'))) {
      const runId = normalizeRunId(p.runId);
      await runViewer(req, url, runId);
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
      const write = (e: unknown) => res.write(`event: agent\ndata: ${JSON.stringify(e)}\n\n`);
      const done = (e: { agent: string; type: string }) => e.agent === 'coordinator' && (e.type === 'completed' || e.type === 'failed');
      const past = hub.history(runId);
      for (const e of past) write(e);
      if (past.some(done)) { res.write('event: end\ndata: {}\n\n'); return void res.end(); }
      res.write(': connected\n\n');
      const unsubscribe = hub.subscribe(runId, e => { write(e); if (done(e)) { res.write('event: end\ndata: {}\n\n'); unsubscribe(); res.end(); } });
      const ping = setInterval(() => res.write(': keep-alive\n\n'), 15_000);
      req.on('close', () => { clearInterval(ping); unsubscribe(); });
      res.on('close', () => clearInterval(ping));
      return;
    }
    if ((p = is('GET', '/api/runs/:runId'))) {
      const runId = normalizeRunId(p.runId);
      await runViewer(req, url, runId);
      const live = hub.history(runId);
      const events = live.length ? live : (await svc.repo.getRun(runId))?.events ?? [];
      return send(res, 200, { ok: true, value: { runId, events } });
    }

    return error(res, 404, 'not-found', `No route for ${m} ${path}.`);
  }

  return createServer((req, res) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    const origin = String(req.headers.origin ?? '');
    if (origin && origins.includes(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
      res.setHeader('access-control-allow-headers', 'content-type, authorization, x-run-id, x-staff-id, x-demo-user, ngrok-skip-browser-warning');
      res.setHeader('access-control-allow-methods', 'GET, POST, PUT, OPTIONS');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); return void res.end(); }
    const ip = (trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0]?.trim() : '') || req.socket.remoteAddress || 'unknown';
    const gate = general.take(ip);
    if (!gate.ok) { res.setHeader('retry-after', String(gate.retryAfterSec)); return error(res, 429, 'rate-limited', 'Too many requests. Please slow down.'); }
    const url = new URL(req.url ?? '/', 'http://localhost');
    route(req, res, url).catch(e => {
      if (res.headersSent) return void res.end();
      if (e instanceof HttpError || e instanceof AuthError) return error(res, e.status, e.code, e.message);
      if (e instanceof StorageError) { console.error('Storage error:', e.code); return error(res, 503, 'storage-unavailable', 'The data store is temporarily unavailable. Please try again shortly.'); }
      console.error('Unhandled API error:', describeError(e, env)); // never log request bodies, tokens or keys
      error(res, 500, 'internal-error', 'Something went wrong.');
    });
  });
}
