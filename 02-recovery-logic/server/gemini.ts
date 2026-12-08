// Thin wrapper over Google's official Gemini SDK (@google/genai). SERVER-SIDE ONLY: reads GEMINI_API_KEY from the
// environment and never returns or logs it. Returns undefined when no key is set or AI_MODE=mock, so callers fall
// back to the offline mock.
import { GoogleGenAI } from '@google/genai';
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

  const call = async (req: GeminiRequest): Promise<string> => {
    const parts: Record<string, unknown>[] = [{ text: req.text }];
    if (req.image) parts.push({ inlineData: { mimeType: req.image.mimeType, data: Buffer.from(req.image.bytes).toString('base64') } });
    const res = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      config: {
        systemInstruction: req.system,
        responseMimeType: 'application/json',
        responseSchema: req.schema,
        temperature: 0.2,
        maxOutputTokens: req.maxOutputTokens ?? 4096,
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    });
    const text = res.text;
    if (!text) throw new Error('Gemini returned no text (blocked or empty response)');
    return text;
  };

  return {
    model,
    async generateJson(req) {
      const text = await call(req);
      try { return JSON.parse(text); } catch { throw new Error('Gemini returned non-JSON output'); }
    },
    async ping() {
      const res = await ai.models.generateContent({ model, contents: 'Reply with the single word: ok', config: { maxOutputTokens: 256, abortSignal: AbortSignal.timeout(timeoutMs) } });
      return (res.text ?? '').trim().slice(0, 40);
    },
  };
}

/** Short, key-free description of an error, safe for events and logs. */
export function describeError(e: unknown, env: Env = process.env): string {
  let msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  const key = env.GEMINI_API_KEY?.trim();
  if (key) msg = msg.split(key).join('[redacted]');
  return msg.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]').replace(/\s+/g, ' ').slice(0, 160);
}
