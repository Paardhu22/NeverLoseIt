// Deterministic text utilities shared by matching and verification. No network, no models: just normalisation,
// synonym canonicalisation and weighted token overlap.

const STOPWORDS = new Set([
  'a', 'an', 'the', 'my', 'our', 'your', 'of', 'and', 'or', 'with', 'in', 'on', 'at', 'to', 'for', 'from', 'by',
  'i', 'me', 'it', 'its', 'is', 'was', 'were', 'be', 'has', 'have', 'had', 'this', 'that', 'there', 'some', 'near',
  'lost', 'found', 'left', 'forgot', 'forgotten', 'missing', 'around', 'small', 'please', 'thanks', 'one',
]);

// Keys are singular forms (tokens are singularised before lookup).
const SYNONYMS: Record<string, string> = {
  smartphone: 'phone', mobile: 'phone', cellphone: 'phone', iphone: 'phone', handset: 'phone',
  handbag: 'bag', tote: 'bag', satchel: 'bag', backpack: 'bag', rucksack: 'bag', sling: 'bag',
  earbud: 'earphone', airpod: 'earphone', headphone: 'earphone', headset: 'earphone', earpiece: 'earphone',
  wristwatch: 'watch', smartwatch: 'watch',
  billfold: 'wallet', cardholder: 'wallet',
  spectacle: 'glass', eyeglass: 'glass', sunglass: 'glass',
  ipad: 'tablet', macbook: 'laptop',
  grey: 'gray', golden: 'gold', transparent: 'clear', navy: 'blue',
};

const COLORS = new Set([
  'black', 'white', 'red', 'blue', 'green', 'yellow', 'orange', 'purple', 'pink', 'brown', 'gray', 'silver',
  'gold', 'beige', 'tan', 'maroon', 'teal', 'cream', 'clear',
]);

const TYPE_WORDS = new Set([...Object.values(SYNONYMS).filter(v => !COLORS.has(v)), 'wallet', 'key', 'umbrella', 'charger', 'card', 'ring']);

export function normalizeText(s: string): string {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function singular(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (/(sses|shes|ches|xes|zes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('ss') || w.endsWith('us') || w.endsWith('is')) return w;
  if (w.endsWith('s')) return w.slice(0, -1);
  return w;
}

/** Normalised, de-duplicated tokens with stopwords removed and synonyms folded to a canonical word. */
export function tokenize(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of normalizeText(text).split(' ')) {
    if (!raw || STOPWORDS.has(raw)) continue;
    const s = singular(raw);
    const t = SYNONYMS[s] ?? s;
    if (t.length < 2 || STOPWORDS.has(t) || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

export function isColor(token: string): boolean {
  return COLORS.has(token);
}

function weight(token: string): number {
  if (COLORS.has(token)) return 2;
  if (TYPE_WORDS.has(token)) return 1.5;
  return 1;
}

export type TextSimilarity = {
  /** 0..1 */
  score: number;
  matched: string[];
  /** Both sides name colours but share none (e.g. "black" vs "brown"). Score is already halved. */
  colorConflict: boolean;
  /** One side had no usable words, so there is no text evidence. */
  empty: boolean;
};

export function tokenSimilarity(ta: string[], tb: string[]): TextSimilarity {
  if (!ta.length || !tb.length) return { score: 0, matched: [], colorConflict: false, empty: true };
  const setB = new Set(tb);
  const matched = ta.filter(t => setB.has(t));
  const sum = (list: string[], f: (t: string) => number) => list.reduce((acc, t) => acc + f(t), 0);
  const dot = sum(matched, t => weight(t) ** 2);
  const cosine = dot / (Math.sqrt(sum(ta, t => weight(t) ** 2)) * Math.sqrt(sum(tb, t => weight(t) ** 2)));
  // Coverage of the shorter description, so a long report is not punished for a short item title.
  const coverage = Math.max(sum(matched, weight) / sum(ta, weight), sum(matched, weight) / sum(tb, weight));
  let score = 0.5 * cosine + 0.5 * coverage;
  const ca = ta.filter(isColor);
  const cb = tb.filter(isColor);
  const colorConflict = ca.length > 0 && cb.length > 0 && !ca.some(c => setB.has(c));
  if (colorConflict) score *= 0.5;
  return { score: Math.max(0, Math.min(1, score)), matched, colorConflict, empty: false };
}

export function textSimilarity(a: string, b: string): TextSimilarity {
  return tokenSimilarity(tokenize(a), tokenize(b));
}

/** Cosine similarity of two equal-length vectors; undefined when not comparable. */
export function cosineSimilarity(a: number[], b: number[]): number | undefined {
  if (a.length === 0 || a.length !== b.length) return undefined;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return undefined;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** 32-bit FNV-1a as 8 hex chars. Deterministic, NOT cryptographic: never use for secrets. */
export function fnv1a(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function parseTime(iso: string | undefined): number | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : undefined;
}
