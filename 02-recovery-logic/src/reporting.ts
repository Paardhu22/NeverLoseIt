// Lost/found reporting: validation + normalisation into shared records. Pure and deterministic: time and existing
// IDs are passed in, nothing reads a clock or random source. All fallible functions return every field error at once
// (good for forms) instead of throwing.
import { isCategory } from './inventory';
import { ok } from './schema';
import type { Failure, FoundItem, LostReport, Mall, Result } from './schema';
import { fnv1a, parseTime, tokenize } from './text';
import type { PrivateItemRecord, SecretAttribute } from './verification';

export type ReportContext = {
  mall: Mall;
  /** ISO "current time". Required so output is deterministic. */
  now: string;
  /** IDs already in use; generated IDs avoid them. */
  existingIds?: Iterable<string>;
};

const FUTURE_TOLERANCE_MS = 5 * 60_000;
const MAX_AGE_MS = 90 * 24 * 3_600_000;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
/** Strip control characters and collapse whitespace. */
export function cleanText(v: unknown): string {
  return str(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Identify things that must not appear in PUBLIC fields. Returns kinds found: 'email', 'phone-number',
 * 'long-number' (serials, IMEIs, card numbers), 'identifier' ("serial: ABC123"). Heuristic, not exhaustive.
 */
export function findSensitiveText(text: string): string[] {
  const found: string[] = [];
  if (/[\w.+-]+@[\w-]+(\.[\w-]+)+/.test(text)) found.push('email');
  if (/(?:\+?\d[\s().-]?){8,}/.test(text)) found.push('phone-number');
  else if (/\d{6,}/.test(text)) found.push('long-number');
  if (/\b(?:imei|serial|s\/n|aadhaar|passport|pan|password|pin)\b\W{0,6}[a-z0-9-]{4,}/i.test(text)) found.push('identifier');
  return found;
}

function validImageUrl(url: string): boolean {
  if (url.length > 2_000_000) return false;
  if (url.startsWith('/')) return true;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(url)) return true;
  try {
    const p = new URL(url).protocol;
    return p === 'https:' || p === 'http:' || p === 'blob:';
  } catch {
    return false;
  }
}

function checkTime(label: string, field: string, iso: string, now: number, errors: Failure[]): boolean {
  const t = parseTime(iso);
  if (t === undefined) { errors.push({ code: 'invalid-time', field, message: `${label} is not a valid date and time.` }); return false; }
  if (t > now + FUTURE_TOLERANCE_MS) { errors.push({ code: 'time-in-future', field, message: `${label} cannot be in the future.` }); return false; }
  if (t < now - MAX_AGE_MS) { errors.push({ code: 'time-too-old', field, message: `${label} is more than 90 days ago.` }); return false; }
  return true;
}

function makeId(prefix: string, seed: string, taken: Set<string>): string {
  const base = `${prefix}-${fnv1a(seed)}`;
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

export type LostReportInput = {
  description: string;
  /** Validated against the Category list; typed as string because it comes from a form. */
  category: string;
  lastSeenFloorId: string;
  lastSeenStoreId?: string;
  lastSeenAt?: string;
  title?: string;
  imageUrl?: string;
};

export function createLostReport(input: LostReportInput, ctx: ReportContext): Result<LostReport, Failure[]> {
  const errors: Failure[] = [];
  const now = parseTime(ctx.now);
  if (now === undefined) return { ok: false, error: [{ code: 'invalid-time', field: 'now', message: 'ctx.now must be an ISO timestamp.' }] };

  const description = cleanText(input.description);
  if (description.length < 8) errors.push({ code: 'too-short', field: 'description', message: 'Describe the item in at least a few words.' });
  if (description.length > 1000) errors.push({ code: 'too-long', field: 'description', message: 'Description must be 1000 characters or fewer.' });
  if (!isCategory(input.category)) errors.push({ code: 'invalid-category', field: 'category', message: 'Choose a valid category.' });

  const floor = ctx.mall.floors.find(f => f.id === input.lastSeenFloorId);
  if (!floor) errors.push({ code: 'unknown-floor', field: 'lastSeenFloorId', message: 'Choose the floor where you last saw it.' });
  const storeId = cleanText(input.lastSeenStoreId);
  if (storeId && floor && !floor.stores.some(s => s.id === storeId)) {
    errors.push({ code: 'unknown-store', field: 'lastSeenStoreId', message: 'That store is not on the chosen floor.' });
  }
  const seenAt = cleanText(input.lastSeenAt);
  if (seenAt) checkTime('The last-seen time', 'lastSeenAt', seenAt, now, errors);
  const imageUrl = cleanText(input.imageUrl);
  if (imageUrl && !validImageUrl(imageUrl)) errors.push({ code: 'invalid-image-url', field: 'imageUrl', message: 'The image link is not valid.' });
  const title = cleanText(input.title);
  if (title.length > 80) errors.push({ code: 'too-long', field: 'title', message: 'Title must be 80 characters or fewer.' });
  if (errors.length) return { ok: false, error: errors };

  const taken = new Set(ctx.existingIds ?? []);
  const report: LostReport = {
    id: makeId('lost', `${description}|${input.category}|${input.lastSeenFloorId}|${storeId}|${seenAt}|${ctx.now}`, taken),
    description, category: input.category as LostReport['category'], lastSeenFloorId: input.lastSeenFloorId, createdAt: ctx.now,
  };
  if (title) report.title = title;
  if (storeId) report.lastSeenStoreId = storeId;
  if (seenAt) report.lastSeenAt = seenAt;
  if (imageUrl) report.imageUrl = imageUrl;
  return ok(report);
}

export type PrivateDetailInput = { prompt: string; answer: string; kind?: 'text' | 'exact' };
export type FoundItemInput = {
  checkpointId: string;
  category: string;
  /** PUBLIC. Keep generic ("Black smartphone"); never put serials, IMEIs or contact details here. */
  title: string;
  /** PUBLIC. */
  description?: string;
  foundAt?: string;
  foundStoreId?: string;
  imageUrl?: string;
  /** PRIVATE: details only the owner would know. They never appear on the returned public item. */
  privateDetails?: PrivateDetailInput[];
};
export type FoundItemDraft = { item: FoundItem; privateRecord?: PrivateItemRecord; warnings: string[] };

export function createFoundItem(input: FoundItemInput, ctx: ReportContext): Result<FoundItemDraft, Failure[]> {
  const errors: Failure[] = [];
  const now = parseTime(ctx.now);
  if (now === undefined) return { ok: false, error: [{ code: 'invalid-time', field: 'now', message: 'ctx.now must be an ISO timestamp.' }] };

  const floor = ctx.mall.floors.find(f => f.checkpoints.some(c => c.id === input.checkpointId));
  if (!floor) errors.push({ code: 'unknown-checkpoint', field: 'checkpointId', message: 'Choose the checkpoint where the item was handed in.' });
  if (!isCategory(input.category)) errors.push({ code: 'invalid-category', field: 'category', message: 'Choose a valid category.' });

  const title = cleanText(input.title);
  const description = cleanText(input.description);
  if (title.length < 3) errors.push({ code: 'too-short', field: 'title', message: 'Give the item a short title.' });
  if (title.length > 80) errors.push({ code: 'too-long', field: 'title', message: 'Title must be 80 characters or fewer.' });
  if (description.length > 500) errors.push({ code: 'too-long', field: 'description', message: 'Description must be 500 characters or fewer.' });
  for (const [field, text] of [['title', title], ['description', description]] as const) {
    const kinds = findSensitiveText(text);
    if (kinds.length) {
      errors.push({ code: 'sensitive-in-public-field', field, message: `The ${field} is public and looks like it contains private data (${kinds.join(', ')}). Move it to the private details.` });
    }
  }

  const foundAt = cleanText(input.foundAt) || ctx.now;
  checkTime('The found time', 'foundAt', foundAt, now, errors);
  const storeId = cleanText(input.foundStoreId);
  if (storeId && floor && !floor.stores.some(s => s.id === storeId)) {
    errors.push({ code: 'unknown-store', field: 'foundStoreId', message: 'That store is not on the checkpoint’s floor.' });
  }
  const imageUrl = cleanText(input.imageUrl);
  if (imageUrl && !validImageUrl(imageUrl)) errors.push({ code: 'invalid-image-url', field: 'imageUrl', message: 'The image link is not valid.' });

  const details = input.privateDetails ?? [];
  if (details.length > 6) errors.push({ code: 'too-many', field: 'privateDetails', message: 'At most 6 private details.' });
  const secrets: SecretAttribute[] = [];
  details.slice(0, 6).forEach((d, i) => {
    const prompt = cleanText(d.prompt);
    const answer = cleanText(d.answer);
    if (!prompt && !answer) return; // blank row in a form
    if (prompt.length < 3 || prompt.length > 120) errors.push({ code: 'invalid-detail', field: `privateDetails.${i}.prompt`, message: 'The question must be 3-120 characters.' });
    else if (answer.length < 1 || answer.length > 200) errors.push({ code: 'invalid-detail', field: `privateDetails.${i}.answer`, message: 'The answer must be 1-200 characters.' });
    else secrets.push({ id: `secret-${i + 1}`, prompt, answer, kind: d.kind === 'exact' ? 'exact' : 'text' });
  });
  if (errors.length) return { ok: false, error: errors };

  const taken = new Set(ctx.existingIds ?? []);
  const id = makeId('found', `${input.checkpointId}|${title}|${foundAt}|${input.category}`, taken);
  const item: FoundItem = { id, checkpointId: input.checkpointId, category: input.category as FoundItem['category'], title, foundAt, status: 'available' };
  if (description) item.description = description;
  if (storeId) item.foundStoreId = storeId;
  if (imageUrl) item.imageUrl = imageUrl;

  const warnings: string[] = [];
  const draft: FoundItemDraft = { item, warnings };
  if (secrets.length) {
    draft.privateRecord = { itemId: id, secrets };
    const publicTokens = new Set(tokenize(`${title} ${description}`));
    for (const s of secrets) {
      const t = tokenize(s.answer);
      if (t.length > 0 && t.every(x => publicTokens.has(x))) warnings.push(`"${s.prompt}" is already visible in the public listing, so it will not prove ownership.`);
    }
  }
  if (secrets.length < 2) warnings.push('Add at least 2 private details to allow online verification; otherwise staff must verify in person.');
  return ok(draft);
}

export function failures(errors: Failure[]): string[] {
  return errors.map(e => (e.field ? `${e.field}: ${e.message}` : e.message));
}
