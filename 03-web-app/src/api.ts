import { requestHeaders } from './session';
import type {
  AgentEvent,
  AiMode,
  CoordinatorResult,
  FoundItem,
  PublicClaimView,
  VerificationPrompt,
} from '@never-lose-it/recovery-logic';

export type Health = {
  ai: { mode: 'live' | 'mock'; model?: string };
  staffAuth: 'token' | 'open-demo' | 'firebase';
  mallId: string;
};
export type ClaimSession = { claim: PublicClaimView; prompts?: VerificationPrompt[] };
export class ApiError extends Error {
  constructor(
    message: string,
    public code = 'request-failed',
  ) {
    super(message);
  }
}
const apiBase = import.meta.env?.VITE_API_BASE_URL?.trim();
const tunnelHeader =
  apiBase && /^https:\/\/[^/]+\.ngrok-free\.dev(?:\/|$)/i.test(apiBase)
    ? { 'ngrok-skip-browser-warning': '1' }
    : undefined;

export function apiUrl(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//'))
    throw new Error('Expected a relative API resource path.');
  if (!apiBase) return '/api' + path;
  const base = new URL(apiBase);
  const local = import.meta.env?.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if (
    (base.protocol !== 'https:' && !(local && base.protocol === 'http:')) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !['', '/api'].includes(base.pathname.replace(/\/+$/, ''))
  ) {
    throw new Error('VITE_API_BASE_URL must be an HTTPS origin, optionally ending in /api.');
  }
  return base.origin + '/api' + path;
}

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const url = apiUrl(path);
  const headers = await requestHeaders(options.headers);
  if (tunnelHeader) headers.set('ngrok-skip-browser-warning', '1');
  if (options.body && !(options.body instanceof FormData)) headers.set('content-type', 'application/json');
  const timeout = AbortSignal.timeout(options.method === 'POST' ? 120_000 : 20_000);
  try {
    return await fetch(url, {
      ...options,
      headers,
      redirect: 'error',
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
  } catch {
    throw new ApiError(
      options.method && options.method !== 'GET'
        ? 'Connection interrupted. Submission may still be processing; check activity before submitting again.'
        : 'Recovery backend is unavailable.',
      'connection-failed',
    );
  }
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, options);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    const errors = Array.isArray(body?.error) ? body.error : [body?.error];
    throw new ApiError(
      errors
        .map((error: { message?: string } | undefined) => error?.message)
        .filter(Boolean)
        .join(' ') || `Request failed (${response.status}).`,
      body?.error?.code,
    );
  }
  return body.value as T;
}
export const post = <T>(path: string, body: unknown, headers?: HeadersInit) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body), headers });
export const staffHeaders = (id: string): HeadersInit => ({ 'x-staff-id': id });

/** A replay and the live stream share (runId, seq); never display the same event twice. */
export function mergeEvents(previous: AgentEvent[], incoming: AgentEvent[]): AgentEvent[] {
  const events = new Map(previous.map((event) => [`${event.runId}:${event.seq}`, event]));
  for (const event of incoming) events.set(`${event.runId}:${event.seq}`, event);
  return [...events.values()].sort((a, b) => a.seq - b.seq);
}
export function eventAiMode(events: AgentEvent[]): AiMode {
  const complete = events.filter((event) => event.type === 'completed' || event.type === 'fallback');
  const live = complete.some((event) => event.source === 'gemini'),
    mock = complete.some((event) => event.source === 'mock');
  return live && mock ? 'mixed' : live ? 'live' : mock ? 'mock' : 'none';
}
// The tunnel needs a custom header that native EventSource cannot send.
async function readTicketedStream(
  url: string,
  signal: AbortSignal,
  ready: () => void,
  receive: (events: AgentEvent[]) => void,
) {
  try {
    const response = await fetch(url, { headers: tunnelHeader, signal, redirect: 'error' });
    ready();
    if (
      !response.ok ||
      !response.body ||
      !response.headers.get('content-type')?.startsWith('text/event-stream')
    )
      return;
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        pending += value;
        let end = pending.indexOf('\n\n');
        while (end >= 0) {
          const frame = pending.slice(0, end);
          pending = pending.slice(end + 2);
          if (frame.startsWith('event: end')) return;
          const data = frame.match(/^data: (.+)$/m)?.[1];
          if (frame.startsWith('event: agent') && data) receive([JSON.parse(data)]);
          end = pending.indexOf('\n\n');
        }
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } catch {
    // The report response replays events if the stream is unavailable.
  } finally {
    ready();
  }
}
export async function submitWithEvents(
  kind: 'lost' | 'found',
  form: FormData,
  receive: (events: AgentEvent[]) => void,
): Promise<CoordinatorResult> {
  const runId = `run-${crypto.randomUUID()}`;
  // Signed-in mode strips this demo header before forwarding the Firebase ID token.
  const headers = new Headers(kind === 'found' ? staffHeaders('staff-demo') : undefined);
  headers.set('x-run-id', runId);
  let stream: EventSource | undefined;
  const controller = new AbortController();
  try {
    if (tunnelHeader || typeof EventSource !== 'undefined') {
      const reservation = await post<{ ticket: string }>('/runs', { runId }, headers);
      const streamUrl = apiUrl(`/runs/${runId}/events?ticket=${encodeURIComponent(reservation.ticket)}`);
      if (tunnelHeader) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 1200);
          void readTicketedStream(
            streamUrl,
            controller.signal,
            () => {
              clearTimeout(timer);
              resolve();
            },
            receive,
          );
        });
      } else {
        stream = new EventSource(streamUrl);
        stream.addEventListener('agent', (event) => {
          try {
            receive([JSON.parse((event as MessageEvent).data)]);
          } catch {
            /* POST replay remains authoritative. */
          }
        });
        stream.addEventListener('end', () => stream?.close());
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 1200);
          const ready = () => {
            window.clearTimeout(timer);
            resolve();
          };
          stream!.addEventListener('open', ready, { once: true });
          stream!.addEventListener('error', ready, { once: true });
        });
      }
    }
    const result = await api<CoordinatorResult>(kind === 'lost' ? '/lost-reports' : '/found-items', {
      method: 'POST',
      body: form,
      headers,
    });
    receive(result.events);
    return result;
  } finally {
    controller.abort();
    stream?.close();
  }
}
export async function checkpointInventory(id: string, signal?: AbortSignal): Promise<FoundItem[]> {
  const items: FoundItem[] = [];
  for (let offset = 0; offset < 10_000; offset += 100) {
    const page = await api<{ items: FoundItem[]; hasMore: boolean }>(
      `/checkpoints/${encodeURIComponent(id)}/items?limit=100&offset=${offset}`,
      { signal },
    );
    items.push(...page.items);
    if (!page.hasMore || !page.items.length) return items;
  }
  return items;
}
