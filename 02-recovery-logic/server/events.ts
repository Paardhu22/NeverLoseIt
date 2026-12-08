// In-memory event hub: agents emit events into a run; the HTTP layer streams them (SSE) and returns them in responses.
import type { AgentEvent } from '../src/agent-types';

export type EventInput = Omit<AgentEvent, 'seq' | 'runId' | 'at'>;
export type EventHub = {
  emit(runId: string, input: EventInput): AgentEvent;
  /** Live subscription; returns an unsubscribe function. */
  subscribe(runId: string, fn: (e: AgentEvent) => void): () => void;
  history(runId: string): AgentEvent[];
};

const RUN_ID = /^[A-Za-z0-9_-]{8,64}$/;
/** Use the client's id when well-formed (so it can open the stream before posting), else make one. */
export function normalizeRunId(v: unknown): string {
  return typeof v === 'string' && RUN_ID.test(v) ? v : `run-${globalThis.crypto.randomUUID()}`;
}

export function createEventHub(now: () => string = () => new Date().toISOString(), maxRuns = 200): EventHub {
  const runs = new Map<string, { events: AgentEvent[]; subs: Set<(e: AgentEvent) => void> }>();
  const run = (id: string) => {
    let r = runs.get(id);
    if (!r) {
      r = { events: [], subs: new Set() };
      runs.set(id, r);
      if (runs.size > maxRuns) runs.delete(runs.keys().next().value as string); // drop the oldest run
    }
    return r;
  };
  return {
    emit(runId, input) {
      const r = run(runId);
      const event: AgentEvent = { ...input, seq: r.events.length + 1, runId, at: now() };
      r.events.push(event);
      for (const fn of [...r.subs]) { try { fn(event); } catch { /* a bad subscriber must not break the run */ } }
      return event;
    },
    subscribe(runId, fn) {
      const r = run(runId);
      r.subs.add(fn);
      return () => { r.subs.delete(fn); };
    },
    history: runId => [...(runs.get(runId)?.events ?? [])],
  };
}
