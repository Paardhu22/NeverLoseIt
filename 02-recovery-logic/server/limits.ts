// Request budgets: per-caller rate limits, a global Gemini call budget, and a bounded private-image vault.
// All in-memory (single process). Behind several instances, use a shared limiter at the edge as well.
import type { GeminiJsonClient } from './gemini';

export type RateLimiter = { take(key: string, now?: number): { ok: boolean; retryAfterSec: number } };

/** Fixed-window counter. Old windows are dropped, so memory stays bounded. */
export function createRateLimiter(limit: number, windowMs: number, maxKeys = 5000): RateLimiter {
  const hits = new Map<string, { start: number; n: number }>();
  return {
    take(key, now = Date.now()) {
      const h = hits.get(key);
      if (!h || now - h.start >= windowMs) {
        hits.set(key, { start: now, n: 1 });
        if (hits.size > maxKeys) for (const [k, v] of hits) { if (now - v.start >= windowMs) hits.delete(k); if (hits.size <= maxKeys) break; }
        if (hits.size > maxKeys) hits.delete(hits.keys().next().value as string);
        return { ok: true, retryAfterSec: 0 };
      }
      if (h.n >= limit) return { ok: false, retryAfterSec: Math.max(1, Math.ceil((h.start + windowMs - now) / 1000)) };
      h.n++;
      return { ok: true, retryAfterSec: 0 };
    },
  };
}

/** Caps total Gemini calls per hour. When spent, callers see an error and the agents fall back to the offline mock. */
export function withCallBudget(client: GeminiJsonClient, maxPerHour: number, now: () => number = Date.now): GeminiJsonClient {
  const stamps: number[] = [];
  const spend = () => {
    const cutoff = now() - 3_600_000;
    while (stamps.length && stamps[0]! < cutoff) stamps.shift();
    if (stamps.length >= maxPerHour) throw new Error('Gemini request budget for this hour is used up');
    stamps.push(now());
  };
  return {
    model: client.model,
    generateJson(req) { spend(); return client.generateJson(req); },
    ping() { spend(); return client.ping(); },
  };
}

export type StoredImage = { bytes: Uint8Array; mimeType: string; ownerUid?: string; kind: 'lost' | 'found'; at: number };
/** Private uploaded photos live only in memory: bounded by count, total bytes and age. Never written to disk or Firestore. */
export function createImageVault(opts: { maxItems?: number; maxBytes?: number; ttlMs?: number; now?: () => number } = {}) {
  const maxItems = opts.maxItems ?? 100, maxBytes = opts.maxBytes ?? 64 * 1024 * 1024, ttlMs = opts.ttlMs ?? 24 * 3_600_000, now = opts.now ?? Date.now;
  const store = new Map<string, StoredImage>();
  let total = 0;
  const drop = (id: string) => { const v = store.get(id); if (v) { total -= v.bytes.length; store.delete(id); } };
  const prune = () => {
    const t = now();
    for (const [id, v] of store) if (t - v.at > ttlMs) drop(id);
    while (store.size > maxItems || total > maxBytes) drop(store.keys().next().value as string);
  };
  return {
    put(id: string, img: Omit<StoredImage, 'at'>) { drop(id); store.set(id, { ...img, at: now() }); total += img.bytes.length; prune(); },
    get(id: string): StoredImage | undefined { prune(); return store.get(id); },
    size: () => store.size,
    bytes: () => total,
  };
}
