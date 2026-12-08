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
import type { InMemoryRecoveryService } from '../src/service';
import type { TaskStatus } from '../src/tasks';
import type { UploadedImage } from './agents';

export type ApiOptions = {
  svc: InMemoryRecoveryService;
  coordinator: Coordinator;
  hub: EventHub;
  client?: GeminiJsonClient;
  env: Record<string, string | undefined>;
};

const MAX_BODY = 10 * 1024 * 1024; // 10 MB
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
async function parseRequest(req: IncomingMessage): Promise<Parsed> {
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
      else if (k === 'image' && v.size > 0) file = { bytes: new Uint8Array(await v.arrayBuffer()), name: v.name };
    }
  } else if (type.startsWith('application/json') || !type) {
    try { fields = JSON.parse(body.toString('utf8')) as Record<string, unknown>; } catch { throw new HttpError(400, 'bad-json', 'The request body is not valid JSON.'); }
    if (typeof fields.imageBase64 === 'string') {
      const b64 = fields.imageBase64.replace(/^data:[^;]+;base64,/, '');
      file = { bytes: new Uint8Array(Buffer.from(b64, 'base64')), name: typeof fields.imageName === 'string' ? fields.imageName : undefined };
    }
  } else {
    throw new HttpError(415, 'unsupported-type', 'Send multipart/form-data or application/json.');
  }
  if (!file) return { fields };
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
  const { svc, coordinator, hub, client, env } = opts;
  const origins = (env.CORS_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173').split(',').map(s => s.trim()).filter(Boolean);
  const staffToken = env.STAFF_TOKEN?.trim() || undefined;
  const images = new Map<string, UploadedImage>(); // private; only staff can fetch (by item/report id)
  const keepImage = (id: string, img?: UploadedImage) => {
    if (!img) return;
    images.set(id, img);
    if (images.size > 100) images.delete(images.keys().next().value as string);
  };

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
    const status = code === 'unauthorized' ? 403 : code.startsWith('unknown-') ? 404 : 400;
    return send(res, status, r);
  };

  /** Staff routes: optional shared secret (STAFF_TOKEN) + a staff id the service checks against its allow-list. */
  const staffActor = (req: IncomingMessage): { id: string } => {
    if (staffToken && req.headers.authorization !== `Bearer ${staffToken}`) throw new HttpError(401, 'unauthorized', 'Staff authorisation required.');
    return { id: String(req.headers['x-staff-id'] ?? 'staff-demo') };
  };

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

    // ---- status ----
    if (is('GET', '/api/health')) {
      return send(res, 200, { ok: true, value: { service: 'never-lose-it-recovery', ai: client ? { mode: 'live', provider: 'google-gemini', model: client.model } : { mode: 'mock', reason: env.AI_MODE === 'mock' ? 'AI_MODE=mock' : 'GEMINI_API_KEY not set' }, staffAuth: staffToken ? 'token' : 'open-demo', mallId: svc.graph.mall.id } });
    }
    if (is('POST', '/api/ai/ping')) {
      if (!client) return send(res, 200, { ok: true, value: { live: false, message: 'No Gemini key configured; running in mock mode.' } });
      try { return send(res, 200, { ok: true, value: { live: true, model: client.model, reply: await client.ping() } }); }
      catch (e) { return send(res, 200, { ok: true, value: { live: false, model: client.model, message: `Gemini call failed: ${describeError(e, env)}` } }); }
    }

    // ---- layout ----
    if (is('PUT', '/api/mall')) {
      const { fields } = await parseRequest(req);
      const mall = fields as unknown as Mall;
      if (!mall || !Array.isArray(mall.floors)) return error(res, 400, 'bad-mall', 'Send a Mall JSON object.');
      const report = validateMall(mall);
      if (!report.ok) return send(res, 422, { ok: false, error: { code: 'invalid-layout', message: 'The layout has errors.' }, report });
      svc.updateMall(mall);
      return send(res, 200, { ok: true, value: { report } });
    }

    // ---- inventory & routing (public) ----
    if (is('GET', '/api/inventory/summary')) return send(res, 200, { ok: true, value: await svc.getInventorySummary() });
    if ((p = is('GET', '/api/checkpoints/:id/items'))) {
      const category = url.searchParams.get('category') ?? undefined;
      if (category && !isCategory(category)) return error(res, 400, 'invalid-category', 'Unknown category.', 'category');
      const sort = url.searchParams.get('sort');
      const items = (await svc.getInventory(p.id!, { category: category as never, query: url.searchParams.get('q') ?? undefined, sort: sort === 'oldest' || sort === 'title' ? sort : 'newest', limit: Number(url.searchParams.get('limit')) || undefined, offset: Number(url.searchParams.get('offset')) || undefined }));
      return send(res, 200, { ok: true, value: { ...items, categoryCounts: categoryCounts(svc.snapshotItems(), p.id!) } });
    }
    if (is('POST', '/api/route') || is('POST', '/api/route/options') || is('POST', '/api/nearest')) {
      const { fields } = await parseRequest(req);
      const from = fields.from as RouteOrigin;
      const options = obj(fields.options) as RouteOptions;
      if (!from || typeof from !== 'object') return error(res, 400, 'bad-request', 'Provide "from": {storeId} | {checkpointId} | {floorId, point}.', 'from');
      if (seg[1] === 'nearest') return send(res, 200, { ok: true, value: nearestCheckpoints(svc.graph, from, Number(fields.limit) || 3, options) });
      const cp = str(fields.checkpointId);
      if (!cp) return error(res, 400, 'bad-request', 'Provide "checkpointId".', 'checkpointId');
      if (seg[2] === 'options') return send(res, 200, { ok: true, value: routeCandidates(svc.graph, from, cp, options) });
      return result(res, findRoute(svc.graph, from, cp, options));
    }

    // ---- AI-powered intake ----
    if (is('POST', '/api/analyze-image')) {
      const { fields, image, imageName } = await parseRequest(req);
      if (!image) return error(res, 400, 'image-required', 'Attach an image in the "image" field.', 'image');
      const out = await coordinator.analyzeImage({ image, imageName, hint: str(fields.hint), runId: String(req.headers['x-run-id'] ?? fields.runId ?? '') });
      return send(res, 200, { ok: true, value: out });
    }
    if (is('POST', '/api/lost-reports')) {
      const { fields, image, imageName } = await parseRequest(req);
      const r = await coordinator.handleLostReport({
        input: { description: str(fields.description), category: str(fields.category), lastSeenFloorId: str(fields.lastSeenFloorId), lastSeenStoreId: str(fields.lastSeenStoreId), lastSeenAt: str(fields.lastSeenAt), title: str(fields.title) } as never,
        image, imageName, claimantRef: str(fields.claimantRef), runId: String(req.headers['x-run-id'] ?? fields.runId ?? ''),
      });
      if (r.ok && image) keepImage(r.value.report!.id, image);
      return result(res, r, 201);
    }
    if (is('POST', '/api/found-items')) {
      const { fields, image, imageName } = await parseRequest(req);
      const r = await coordinator.handleFoundItem({
        input: { checkpointId: str(fields.checkpointId), category: str(fields.category), title: str(fields.title), description: str(fields.description), foundAt: str(fields.foundAt), foundStoreId: str(fields.foundStoreId), privateDetails: privateDetails(fields.privateDetails) } as never,
        image, imageName, runId: String(req.headers['x-run-id'] ?? fields.runId ?? ''),
      });
      if (r.ok && image) keepImage(r.value.item!.id, image);
      return result(res, r, 201);
    }

    // ---- verification (claimant) ----
    if (is('POST', '/api/claims')) {
      const { fields } = await parseRequest(req);
      return result(res, await svc.startClaim({ itemId: String(fields.itemId ?? ''), claimantRef: String(fields.claimantRef ?? ''), reportId: str(fields.reportId) }), 201);
    }
    if ((p = is('POST', '/api/claims/:id/answers'))) {
      const { fields } = await parseRequest(req);
      const answers = Object.fromEntries(Object.entries(obj(fields.answers)).map(([k, v]) => [k, String(v)]));
      return result(res, await svc.submitClaimAnswers({ claimId: p.id!, answers }));
    }
    if ((p = is('GET', '/api/claims/:id'))) return result(res, await svc.getClaim(p.id!));

    // ---- staff ----
    if (seg[1] === 'staff') {
      const staff = staffActor(req);
      if (is('GET', '/api/staff/claims')) return result(res, await svc.listClaimsForReview(staff));
      if ((p = is('POST', '/api/staff/claims/:id/decision'))) {
        const { fields } = await parseRequest(req);
        if (fields.decision !== 'approve' && fields.decision !== 'reject') return error(res, 400, 'bad-request', 'decision must be "approve" or "reject".', 'decision');
        return result(res, await svc.decideClaim({ claimId: p.id!, staff, decision: fields.decision, note: str(fields.note) }));
      }
      if ((p = is('POST', '/api/staff/claims/:id/handoff'))) {
        const { fields } = await parseRequest(req);
        return result(res, await svc.completeHandoff({ claimId: p.id!, staff, idChecked: fields.idChecked === true, note: str(fields.note) }));
      }
      if (is('GET', '/api/staff/tasks')) return result(res, await svc.listTasks({ staff, status: (url.searchParams.get('status') as TaskStatus) || undefined, assigneeId: url.searchParams.get('assignee') ?? undefined }));
      if ((p = is('POST', '/api/staff/tasks/:id/assign'))) {
        const { fields } = await parseRequest(req);
        return result(res, await svc.assignTask({ taskId: p.id!, staff, assigneeId: str(fields.assigneeId) }));
      }
      if ((p = is('POST', '/api/staff/tasks/:id/status'))) {
        const { fields } = await parseRequest(req);
        return result(res, await svc.updateTask({ taskId: p.id!, staff, status: fields.status as never }));
      }
      if ((p = is('GET', '/api/staff/images/:id'))) {
        const img = images.get(p.id!);
        if (!img) return error(res, 404, 'unknown-image', 'No image on file.');
        res.writeHead(200, { 'content-type': img.mimeType, 'cache-control': 'private, no-store' });
        return void res.end(Buffer.from(img.bytes));
      }
    }

    // ---- agent events ----
    if ((p = is('GET', '/api/runs/:runId/events'))) {
      const runId = normalizeRunId(p.runId);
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
    if ((p = is('GET', '/api/runs/:runId'))) return send(res, 200, { ok: true, value: { runId: p.runId, events: hub.history(normalizeRunId(p.runId)) } });

    return error(res, 404, 'not-found', `No route for ${m} ${path}.`);
  }

  return createServer((req, res) => {
    const origin = String(req.headers.origin ?? '');
    if (origin && origins.includes(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
      res.setHeader('access-control-allow-headers', 'content-type, authorization, x-run-id, x-staff-id');
      res.setHeader('access-control-allow-methods', 'GET, POST, PUT, OPTIONS');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); return void res.end(); }
    const url = new URL(req.url ?? '/', 'http://localhost');
    route(req, res, url).catch(e => {
      if (res.headersSent) return void res.end();
      if (e instanceof HttpError) return error(res, e.status, e.code, e.message);
      console.error('Unhandled API error:', describeError(e, env)); // never log request bodies or keys
      error(res, 500, 'internal-error', 'Something went wrong.');
    });
  });
}
