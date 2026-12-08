// Shared helpers for HTTP-level tests: start the real API on an ephemeral port against any repository + authenticator.
import { demoItems, demoMall } from '../src/demo-data';
import { demoPrivateRecords } from '../src/demo-private';
import { createMemoryRepository } from '../src/memory-repository';
import { createRepoRecoveryService } from '../src/repo-service';
import type { RepoRecoveryService } from '../src/repo-service';
import type { RecoveryRepository } from '../src/repository';
import { createCoordinator } from '../server/coordinator';
import { createDemoAuthenticator } from '../server/auth';
import type { Authenticator } from '../server/auth';
import { createEventHub } from '../server/events';
import { createApiServer } from '../server/http';

// 1x1 PNG
export const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));

export type Caller = { headers: Record<string, string> };
export const anon: Caller = { headers: {} };
export const visitor = (id: string): Caller => ({ headers: { 'x-demo-user': id } });
export const staffCaller = (id = 'staff-demo'): Caller => ({ headers: { authorization: 'Bearer tok', 'x-staff-id': id } });
export const bearerCaller = (token: string): Caller => ({ headers: { authorization: `Bearer ${token}` } });

export async function startApi(opts: { repo?: RecoveryRepository; auth?: Authenticator; env?: Record<string, string>; seed?: boolean; staffIds?: string[] } = {}) {
  const env = { STAFF_TOKEN: 'tok', ...opts.env };
  const repo = opts.repo ?? createMemoryRepository();
  const svc: RepoRecoveryService = await createRepoRecoveryService({ repo, defaultMall: demoMall, staffIds: opts.staffIds ?? ['staff-demo', 'staff-2'] });
  if (opts.seed !== false) await svc.seedOnce('demo', { items: demoItems, privateRecords: demoPrivateRecords });
  const hub = createEventHub();
  const server = createApiServer({ svc, coordinator: createCoordinator({ svc, hub }), hub, env, auth: opts.auth ?? createDemoAuthenticator(env) });
  await new Promise<void>(res => server.listen(0, '127.0.0.1', res));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  async function call(method: string, path: string, who: Caller = anon, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...who.headers, ...extra };
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + path, { method, headers, body: payload });
    const type = res.headers.get('content-type') ?? '';
    const json = type.includes('json') ? await res.json() as { ok: boolean; value?: any; error?: { code: string; message: string } } : undefined;
    return { status: res.status, body: json, res };
  }
  return { base, svc, repo, hub, call, close: () => new Promise<void>(r => { server.close(() => r()); server.closeAllConnections(); }) };
}
export type Api = Awaited<ReturnType<typeof startApi>>;
