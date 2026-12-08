// Thin wrapper over Google's official Gemini SDK (@google/genai). SERVER-SIDE ONLY: reads GEMINI_API_KEY from the
// environment and never returns or logs it. Returns undefined when no key is set or AI_MODE=mock, so callers fall
// back to the offline mock.
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { Schema } from '@google/genai';

export type GeminiRequest = {
  system: string;
  text: string;
  image?: { bytes: Uint8Array; mimeType: string };
  schema: Schema;
  maxOutputTokens?: number;
};

export interface GeminiJsonClient {
  readonly model: string;
  /** Resolves to the parsed JSON the model produced. Throws on network errors, blocks, empty or non-JSON output. */
  generateJson(req: GeminiRequest): Promise<unknown>;
  /** Tiny live call to verify the key and model. */
  ping(): Promise<string>;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';
type Env = Record<string, string | undefined>;

export function createGeminiClient(env: Env): GeminiJsonClient | undefined {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey || env.AI_MODE?.toLowerCase() === 'mock') return undefined;
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const timeoutMs = Number(env.GEMINI_TIMEOUT_MS) > 0 ? Number(env.GEMINI_TIMEOUT_MS) : 45_000;
  const ai = new GoogleGenAI({ apiKey });
  // These are short structured-extraction tasks: a low thinking level answers several times faster than the default
  // and keeps tokens (and free-tier quota) for the JSON. GEMINI_THINKING_LEVEL=minimal|low|medium|high|default.
  const levels: Record<string, ThinkingLevel> = { minimal: ThinkingLevel.MINIMAL, low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
  const level = levels[(env.GEMINI_THINKING_LEVEL ?? 'low').trim().toLowerCase()];
  const thinkingFor = (m: string) => (level && m.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: level } } : {});
  // Optional second model tried once when the primary is overloaded / over quota (503, 429) after its retries.
  const fallbackModel = env.GEMINI_FALLBACK_MODEL?.trim() || undefined;

  const call = async (req: GeminiRequest, useModel: string): Promise<string> => {
    const parts: Record<string, unknown>[] = [{ text: req.text }];
    if (req.image) parts.push({ inlineData: { mimeType: req.image.mimeType, data: Buffer.from(req.image.bytes).toString('base64') } });
    const res = await ai.models.generateContent({
      model: useModel,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction: req.system,
        responseMimeType: 'application/json',
        responseSchema: req.schema,
        temperature: 0.2,
        maxOutputTokens: req.maxOutputTokens ?? 4096,
        abortSignal: AbortSignal.timeout(timeoutMs),
        ...thinkingFor(useModel),
      },
    });
    const text = res.text;
    if (!text) throw new Error('Gemini returned no text (blocked or empty response)');
    return text;
  };

  // Bounded retry (default 1 extra attempt) for transient failures only; the per-call timeout still applies to each try.
  const retries = Math.min(3, Math.max(0, Number.isFinite(Number(env.GEMINI_MAX_RETRIES)) && env.GEMINI_MAX_RETRIES !== undefined && env.GEMINI_MAX_RETRIES !== '' ? Number(env.GEMINI_MAX_RETRIES) : 1));
  const withRetry = async <T>(fn: () => Promise<T>): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      try { return await fn(); }
      catch (e) {
        if (attempt >= retries || !isTransient(e)) throw e;
        await new Promise(r => setTimeout(r, 400 * 2 ** attempt + Math.floor(Math.random() * 200)));
      }
    }
  };

  return {
    model,
    async generateJson(req) {
      const attempt = (m: string) => withRetry(async () => {
        const text = await call(req, m);
        try { return JSON.parse(text); } catch { throw new Error('Gemini returned non-JSON output (transient)'); }
      });
      try { return await attempt(model); }
      catch (e) {
        if (!fallbackModel || fallbackModel === model || !isTransient(e)) throw e;
        return attempt(fallbackModel);
      }
    },
    async ping() {
      const res = await ai.models.generateContent({ model, contents: 'Reply with the single word: ok', config: { maxOutputTokens: 256, abortSignal: AbortSignal.timeout(timeoutMs) } });
      return (res.text ?? '').trim().slice(0, 40);
    },
  };
}

/** Rate limits, overload, network blips, timeouts and malformed output are worth one more try; blocks and auth errors are not. */
export function isTransient(e: unknown): boolean {
  const status = Number((e as { status?: unknown; code?: unknown } | undefined)?.status ?? (e as { code?: unknown } | undefined)?.code);
  if ([408, 429, 500, 502, 503, 504].includes(status)) return true;
  const msg = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /overloaded|unavailable|ECONNRESET|ETIMEDOUT|fetch failed|timeout|aborted|transient|\b(429|500|502|503|504)\b/i.test(msg);
}

/** Short, key-free description of an error, safe for events and logs. */
export function describeError(e: unknown, env: Env = process.env): string {
  let msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  const key = env.GEMINI_API_KEY?.trim();
  if (key) msg = msg.split(key).join('[redacted]');
  return msg.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]').replace(/\s+/g, ' ').slice(0, 160);
}
