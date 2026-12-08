// SERVER-SIDE adapter seams. Exported from `./server`, never from the package root.
//
// Nothing here talks to Google or any network service. `ImageAnalyzer` is the interface a future Google Cloud Vision
// (or similar) implementation would satisfy, running on a server with credentials from the server's environment.
// `mockImageAnalyzer` is a deterministic SIMULATION: its output carries `source: 'mock'` so matching can caution the UI
// and the UI can label it. Never claim mock output is real image analysis.
import type { ImageEvidence } from './schema';
import { tokenize } from './text';

export type ImageInput = { imageUrl: string; /** Optional free-text hint, e.g. the item title. */ hint?: string };

export interface ImageAnalyzer {
  analyze(input: ImageInput): Promise<ImageEvidence>;
}

/**
 * Deterministic stand-in: derives labels from the image's file name (and hint), e.g. ".../black-phone.jpg" ->
 * ["black", "phone"]. It looks at no pixels.
 */
export const mockImageAnalyzer: ImageAnalyzer = {
  async analyze({ imageUrl, hint }) {
    let name = imageUrl;
    try {
      name = decodeURIComponent(new URL(imageUrl, 'https://placeholder.invalid').pathname.split('/').pop() ?? '');
    } catch {
      name = '';
    }
    name = name.replace(/\.[a-z0-9]{2,5}$/i, '');
    return { labels: tokenize(`${name.replace(/[-_]+/g, ' ')} ${hint ?? ''}`), source: 'mock' };
  },
};

/**
 * Use `primary`; if it throws or times out, fall back (default: the mock) so the demo path keeps working when a
 * live service is down. The fallback result is marked by its own `source`.
 */
export function withFallback(primary: ImageAnalyzer, fallback: ImageAnalyzer = mockImageAnalyzer, timeoutMs = 4000): ImageAnalyzer {
  return {
    async analyze(input) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          primary.analyze(input),
          new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('image analysis timed out')), timeoutMs); }),
        ]);
      } catch {
        return fallback.analyze(input);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
