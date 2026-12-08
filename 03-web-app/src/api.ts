import type {AgentEvent, AiMode, CoordinatorResult, FoundItem, PublicClaimView, VerificationPrompt} from '@never-lose-it/recovery-logic';

export type Health = {ai:{mode:'live'|'mock';model?:string};staffAuth:'token'|'open-demo';mallId:string};
export type ClaimSession = {claim:PublicClaimView;prompts?:VerificationPrompt[]};
export class ApiError extends Error {
  constructor(message:string, public code='request-failed') {super(message);}
}
export async function api<T>(path:string, options:RequestInit = {}):Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) headers.set('content-type','application/json');
  let response:Response;
  try {response=await fetch(`/api${path}`,{...options,headers,signal:options.signal ? AbortSignal.any([options.signal,AbortSignal.timeout(options.method === 'POST' ? 120_000 : 20_000)]) : AbortSignal.timeout(options.method === 'POST' ? 120_000 : 20_000)});}
  catch {throw new ApiError(options.method && options.method !== 'GET' ? 'Connection interrupted. Submission may still be processing; check activity before submitting again.' : 'Recovery backend is unavailable.','connection-failed');}
  const body=await response.json().catch(() => null);
  if (!response.ok || !body?.ok) {
    const errors=Array.isArray(body?.error) ? body.error : [body?.error];
    throw new ApiError(errors.map((error:{message?:string}|undefined) => error?.message).filter(Boolean).join(' ') || `Request failed (${response.status}).`,body?.error?.code);
  }
  return body.value as T;
}
export const post = <T>(path:string, body:unknown, headers?:HeadersInit) => api<T>(path,{method:'POST',body:JSON.stringify(body),headers});
export const staffHeaders = (id:string):HeadersInit => ({'x-staff-id':id});

/** A replay and the live stream share (runId, seq); never display the same event twice. */
export function mergeEvents(previous:AgentEvent[], incoming:AgentEvent[]):AgentEvent[] {
  const events=new Map(previous.map(event => [`${event.runId}:${event.seq}`,event]));
  for (const event of incoming) events.set(`${event.runId}:${event.seq}`,event);
  return [...events.values()].sort((a,b) => a.seq-b.seq);
}
export function eventAiMode(events:AgentEvent[]):AiMode {
  const complete=events.filter(event => event.type === 'completed' || event.type === 'fallback');
  const live=complete.some(event => event.source === 'gemini'), mock=complete.some(event => event.source === 'mock');
  return live && mock ? 'mixed' : live ? 'live' : mock ? 'mock' : 'none';
}
export async function submitWithEvents(kind:'lost'|'found', form:FormData, receive:(events:AgentEvent[])=>void):Promise<CoordinatorResult> {
  const runId=`run-${crypto.randomUUID()}`;
  let stream:EventSource|undefined;
  try {
    if (typeof EventSource !== 'undefined') {
      stream=new EventSource(`/api/runs/${runId}/events`);
      stream.addEventListener('agent',event => {try {receive([JSON.parse((event as MessageEvent).data)]);} catch { /* POST replay remains authoritative. */ }});
      stream.addEventListener('end',() => stream?.close());
      await new Promise<void>(resolve => {
        const timer=window.setTimeout(resolve,1200);
        const ready=() => {window.clearTimeout(timer);resolve();};
        stream!.addEventListener('open',ready,{once:true});
        stream!.addEventListener('error',ready,{once:true});
      });
    }
    const result=await api<CoordinatorResult>(kind === 'lost' ? '/lost-reports' : '/found-items',{method:'POST',body:form,headers:{'x-run-id':runId}});
    receive(result.events);
    return result;
  } finally {stream?.close();}
}
export async function checkpointInventory(id:string, signal?:AbortSignal):Promise<FoundItem[]> {
  const items:FoundItem[]=[];
  for (let offset=0;offset<10_000;offset+=100) {
    const page=await api<{items:FoundItem[];hasMore:boolean}>(`/checkpoints/${encodeURIComponent(id)}/items?limit=100&offset=${offset}`,{signal});
    items.push(...page.items);
    if (!page.hasMore || !page.items.length) return items;
  }
  return items;
}
