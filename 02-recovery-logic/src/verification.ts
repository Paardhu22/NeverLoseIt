// Private ownership verification workflow. SERVER-SIDE ONLY (exported from `./server`, not from the package root).
//
// Rules this module enforces:
//  * Match confidence is never proof. Passing the questions only moves a claim to `under-review`; a human reviewer
//    must approve it, and handoff additionally requires an in-person ID check.
//  * The claimant only ever sees a coarse outcome: never which question was right or wrong (no per-question oracle).
//  * Attempts are limited and claims expire. Raw answers are not stored on the claim, only the evaluation.
//  * Secrets live in `PrivateItemRecord`, which is separate from the public `FoundItem` and must never be sent to a client.
import { fail, ok } from './schema';
import type { FoundItem, Result } from './schema';
import { fnv1a, normalizeText, parseTime, textSimilarity, tokenize } from './text';

export type SecretKind = 'text' | 'exact';
/** A detail only the owner would know, recorded privately by whoever found/handled the item. */
export type SecretAttribute = {
  id: string;
  /** The question shown to the claimant, e.g. "What is your lock-screen wallpaper?". Must not reveal the answer. */
  prompt: string;
  answer: string;
  /** 'exact' = compared character-for-character after normalisation (serial digits, PINs). Default 'text' (fuzzy). */
  kind?: SecretKind;
  weight?: number;
};
export type PrivateItemRecord = { itemId: string; secrets: SecretAttribute[]; storageNote?: string };

export type VerificationPrompt = { id: string; prompt: string; kind: SecretKind };

export type ClaimStatus = 'challenge' | 'under-review' | 'approved' | 'rejected' | 'handed-over' | 'locked' | 'expired' | 'cancelled';
export type PromptResult = 'match' | 'partial' | 'mismatch' | 'skipped';
/** Staff-only detail. Never expose to the claimant. */
export type ClaimEvaluation = { score: number; passed: boolean; results: { promptId: string; result: PromptResult }[]; evaluatedAt: string };
export type ClaimEvent = {
  at: string;
  type: 'started' | 'answers-submitted' | 'passed' | 'failed' | 'locked' | 'approved' | 'rejected' | 'handed-over' | 'expired' | 'cancelled';
  actor: string;
};
export type Claim = {
  id: string;
  itemId: string;
  /** Opaque session/reference id. Do NOT put names, emails or phone numbers here. */
  claimantRef: string;
  status: ClaimStatus;
  createdAt: string;
  expiresAt: string;
  attempts: number;
  maxAttempts: number;
  passScore: number;
  promptIds: string[];
  /** Ranking score from matching, for the reviewer. NOT proof. */
  matchScore?: number;
  evaluation?: ClaimEvaluation;
  review?: { reviewerId: string; decision: 'approve' | 'reject'; note?: string; at: string };
  handoff?: { staffId: string; at: string; note?: string };
  history: ClaimEvent[];
};

export type VerificationOptions = {
  /** Minutes before an unfinished claim expires. Default 1440 (24 h). */
  ttlMinutes?: number;
  /** Default 3. */
  maxAttempts?: number;
  /** Weighted share of answers that must be right to reach staff review. Default 0.67. */
  passScore?: number;
  /** Questions asked per claim. Default 3. */
  maxPrompts?: number;
  /** Fewer usable secrets than this => manual in-person verification only. Default 2. */
  minSecrets?: number;
  /** After approval the claimant has this long to collect. Default 2880 (48 h). */
  pickupMinutes?: number;
};
const DEFAULTS = { ttlMinutes: 1440, maxAttempts: 3, passScore: 0.67, maxPrompts: 3, minSecrets: 2, pickupMinutes: 2880 };

const addMinutes = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * 60_000).toISOString();
const alnum = (s: string) => normalizeText(s).replace(/ /g, '');
const usable = (s: SecretAttribute) => s.id.trim() !== '' && s.prompt.trim() !== '' && alnum(s.answer) !== '';

function usableSecrets(record: PrivateItemRecord): SecretAttribute[] {
  const seen = new Set<string>();
  return record.secrets.filter(s => usable(s) && !seen.has(s.id) && !!seen.add(s.id));
}

/** Public-listing check: warns when a secret is already visible in the public title/description (it would prove nothing). */
export function validatePrivateRecord(item: FoundItem, record: PrivateItemRecord, minSecrets = DEFAULTS.minSecrets): string[] {
  const warnings: string[] = [];
  if (record.itemId !== item.id) warnings.push(`Record is for "${record.itemId}", not "${item.id}".`);
  const secrets = usableSecrets(record);
  if (secrets.length < minSecrets) warnings.push(`Only ${secrets.length} usable private detail(s); at least ${minSecrets} are needed for online verification.`);
  const publicTokens = new Set(tokenize(`${item.title} ${item.description ?? ''}`));
  for (const s of secrets) {
    const t = tokenize(s.answer);
    if (t.length > 0 && t.every(x => publicTokens.has(x))) warnings.push(`Private detail "${s.id}" is already visible in the public listing, so it proves nothing.`);
  }
  return warnings;
}

export function startClaim(input: {
  claimId: string; item: FoundItem; record: PrivateItemRecord; claimantRef: string; now: string;
  matchScore?: number; options?: VerificationOptions;
}): Result<{ claim: Claim; prompts: VerificationPrompt[] }> {
  const o = { ...DEFAULTS, ...input.options };
  if (!input.claimId.trim()) return fail('invalid-claim', 'A claim id is required.', 'claimId');
  if (!input.claimantRef.trim()) return fail('invalid-claim', 'A claimant reference is required.', 'claimantRef');
  if (parseTime(input.now) === undefined) return fail('invalid-time', 'now must be an ISO timestamp.', 'now');
  if (input.item.status !== 'available') return fail('item-unavailable', `This item is ${input.item.status} and cannot be claimed.`);
  if (input.record.itemId !== input.item.id) return fail('record-mismatch', 'The private record does not belong to this item.');
  const secrets = usableSecrets(input.record);
  if (secrets.length < o.minSecrets) {
    return fail('manual-verification-required', 'Not enough private details are on file for online verification. Please ask staff to verify in person.');
  }
  // Deterministic but claim-specific subset, so a different claim may be asked different questions.
  const chosen = [...secrets]
    .sort((a, b) => fnv1a(`${input.claimId}:${a.id}`).localeCompare(fnv1a(`${input.claimId}:${b.id}`)) || a.id.localeCompare(b.id))
    .slice(0, Math.max(1, o.maxPrompts));
  const claim: Claim = {
    id: input.claimId, itemId: input.item.id, claimantRef: input.claimantRef, status: 'challenge',
    createdAt: input.now, expiresAt: addMinutes(input.now, o.ttlMinutes), attempts: 0, maxAttempts: o.maxAttempts,
    passScore: o.passScore, promptIds: chosen.map(s => s.id),
    history: [{ at: input.now, type: 'started', actor: 'claimant' }],
  };
  if (input.matchScore !== undefined) claim.matchScore = input.matchScore;
  return ok({ claim, prompts: promptsFor(claim, input.record) });
}

/** The questions for a claim. Contains NO answers. */
export function promptsFor(claim: Claim, record: PrivateItemRecord): VerificationPrompt[] {
  const byId = new Map(usableSecrets(record).map(s => [s.id, s] as const));
  return claim.promptIds.flatMap(id => {
    const s = byId.get(id);
    return s ? [{ id: s.id, prompt: s.prompt, kind: s.kind ?? 'text' } as VerificationPrompt] : [];
  });
}

const OPEN: ClaimStatus[] = ['challenge', 'under-review', 'approved'];

/** Apply expiry. Call before reading or changing a stored claim. Returns the same object when nothing changed. */
export function refreshClaim(claim: Claim, now: string): Claim {
  const t = parseTime(now);
  const exp = parseTime(claim.expiresAt);
  if (t === undefined || exp === undefined || !OPEN.includes(claim.status) || t < exp) return claim;
  return { ...claim, status: 'expired', history: [...claim.history, { at: now, type: 'expired', actor: 'system' }] };
}

function judge(secret: SecretAttribute, given: string): PromptResult {
  if (alnum(given) === '') return 'skipped';
  if ((secret.kind ?? 'text') === 'exact') return alnum(given) === alnum(secret.answer) ? 'match' : 'mismatch';
  const sim = textSimilarity(given, secret.answer);
  if (sim.empty) return alnum(given) === alnum(secret.answer) ? 'match' : 'mismatch';
  return sim.score >= 0.6 ? 'match' : sim.score >= 0.34 ? 'partial' : 'mismatch';
}

export function evaluateAnswers(claim: Claim, record: PrivateItemRecord, answers: Record<string, string>, now: string): ClaimEvaluation {
  const byId = new Map(usableSecrets(record).map(s => [s.id, s] as const));
  const results: ClaimEvaluation['results'] = [];
  let got = 0;
  let total = 0;
  let exactFailed = false;
  for (const id of claim.promptIds) {
    const secret = byId.get(id);
    if (!secret) continue;
    const result = judge(secret, answers[id] ?? '');
    const w = secret.weight && secret.weight > 0 ? secret.weight : 1;
    total += w;
    got += w * (result === 'match' ? 1 : result === 'partial' ? 0.5 : 0);
    if ((secret.kind ?? 'text') === 'exact' && result !== 'match') exactFailed = true;
    results.push({ promptId: id, result });
  }
  const score = total > 0 ? Math.round((got / total) * 1000) / 1000 : 0;
  return { score, passed: !exactFailed && total > 0 && score >= claim.passScore, results, evaluatedAt: now };
}

/** What the claimant is told. Deliberately coarse. */
export type SubmitOutcome = 'submitted-for-review' | 'try-again' | 'locked';

export function submitAnswers(claim: Claim, record: PrivateItemRecord, answers: Record<string, string>, now: string): Result<{ claim: Claim; outcome: SubmitOutcome }> {
  if (parseTime(now) === undefined) return fail('invalid-time', 'now must be an ISO timestamp.', 'now');
  const current = refreshClaim(claim, now);
  if (current.status === 'expired') return fail('claim-expired', 'This claim has expired. Please start again.');
  if (current.status !== 'challenge') return fail('invalid-state', `Answers cannot be submitted while the claim is ${current.status}.`);
  if (record.itemId !== current.itemId) return fail('record-mismatch', 'The private record does not belong to this claim.');
  const evaluation = evaluateAnswers(current, record, answers, now);
  const attempts = current.attempts + 1;
  const history: ClaimEvent[] = [...current.history, { at: now, type: 'answers-submitted', actor: 'claimant' }];
  if (evaluation.passed) {
    history.push({ at: now, type: 'passed', actor: 'system' });
    return ok({ claim: { ...current, attempts, status: 'under-review', evaluation, history }, outcome: 'submitted-for-review' });
  }
  history.push({ at: now, type: 'failed', actor: 'system' });
  if (attempts >= current.maxAttempts) {
    history.push({ at: now, type: 'locked', actor: 'system' });
    return ok({ claim: { ...current, attempts, status: 'locked', evaluation, history }, outcome: 'locked' });
  }
  return ok({ claim: { ...current, attempts, evaluation, history }, outcome: 'try-again' });
}

export type ReviewInput = { reviewerId: string; decision: 'approve' | 'reject'; note?: string };

/** A human decision. A reviewer cannot be the claimant. */
export function reviewClaim(claim: Claim, input: ReviewInput, now: string, options: VerificationOptions = {}): Result<Claim> {
  if (parseTime(now) === undefined) return fail('invalid-time', 'now must be an ISO timestamp.', 'now');
  const current = refreshClaim(claim, now);
  if (current.status === 'expired') return fail('claim-expired', 'This claim has expired.');
  if (current.status !== 'under-review') return fail('invalid-state', `Only claims under review can be decided (this one is ${current.status}).`);
  if (!input.reviewerId.trim()) return fail('reviewer-required', 'A reviewer id is required.', 'reviewerId');
  if (input.reviewerId === current.claimantRef) return fail('self-review', 'A claimant cannot review their own claim.');
  const review: NonNullable<Claim['review']> = { reviewerId: input.reviewerId, decision: input.decision, at: now };
  if (input.note) review.note = input.note;
  const approved = input.decision === 'approve';
  return ok({
    ...current,
    status: approved ? 'approved' : 'rejected',
    expiresAt: approved ? addMinutes(now, options.pickupMinutes ?? DEFAULTS.pickupMinutes) : current.expiresAt,
    review,
    history: [...current.history, { at: now, type: approved ? 'approved' : 'rejected', actor: input.reviewerId }],
  });
}

export type HandoffInput = { staffId: string; idChecked: boolean; note?: string };

/** Final step, in person. Requires an approved claim and a confirmed ID check. */
export function completeHandoff(claim: Claim, input: HandoffInput, now: string): Result<Claim> {
  if (parseTime(now) === undefined) return fail('invalid-time', 'now must be an ISO timestamp.', 'now');
  const current = refreshClaim(claim, now);
  if (current.status === 'expired') return fail('claim-expired', 'The pickup window has expired.');
  if (current.status !== 'approved') return fail('invalid-state', `Handoff needs an approved claim (this one is ${current.status}).`);
  if (!input.staffId.trim()) return fail('staff-required', 'A staff id is required.', 'staffId');
  if (input.staffId === current.claimantRef) return fail('self-review', 'A claimant cannot hand an item to themselves.');
  if (input.idChecked !== true) return fail('id-check-required', 'Photo ID must be checked in person before handoff.');
  const handoff: NonNullable<Claim['handoff']> = { staffId: input.staffId, at: now };
  if (input.note) handoff.note = input.note;
  return ok({ ...current, status: 'handed-over', handoff, history: [...current.history, { at: now, type: 'handed-over', actor: input.staffId }] });
}

export function cancelClaim(claim: Claim, actor: string, now: string): Result<Claim> {
  if (parseTime(now) === undefined) return fail('invalid-time', 'now must be an ISO timestamp.', 'now');
  const current = refreshClaim(claim, now);
  if (!OPEN.includes(current.status)) return fail('invalid-state', `A ${current.status} claim cannot be cancelled.`);
  return ok({ ...current, status: 'cancelled', history: [...current.history, { at: now, type: 'cancelled', actor }] });
}

/** Does this status mean the item should go back to `available`? (so the service can release the reservation) */
export function releasesItem(status: ClaimStatus): boolean {
  return status === 'rejected' || status === 'locked' || status === 'expired' || status === 'cancelled';
}

/** Safe for the claimant's browser. */
export type PublicClaimView = {
  id: string;
  itemId: string;
  status: ClaimStatus;
  attemptsRemaining: number;
  expiresAt: string;
  message: string;
};

const MESSAGES: Record<ClaimStatus, string> = {
  challenge: 'Answer the questions with details only the owner would know.',
  'under-review': 'Your answers were received. A staff member will review them and may ask to see photo ID.',
  approved: 'Approved. Bring photo ID to the checkpoint desk to collect your item.',
  rejected: 'We could not verify this claim online. Please speak to mall staff.',
  'handed-over': 'This item has been returned to its owner.',
  locked: 'Too many attempts. Please speak to mall staff.',
  expired: 'This claim has expired. You can start a new one.',
  cancelled: 'This claim was cancelled.',
};

export function toPublicClaimView(claim: Claim): PublicClaimView {
  return {
    id: claim.id, itemId: claim.itemId, status: claim.status,
    attemptsRemaining: claim.status === 'challenge' ? Math.max(0, claim.maxAttempts - claim.attempts) : 0,
    expiresAt: claim.expiresAt, message: MESSAGES[claim.status],
  };
}

/** Staff-only summary for the reviewer. Contains per-question results but never the expected answers. */
export type ReviewPacket = {
  claimId: string;
  itemId: string;
  itemTitle: string;
  status: ClaimStatus;
  attempts: number;
  matchScore?: number;
  answerScore?: number;
  prompts: { prompt: string; result: PromptResult }[];
  caution: string;
};

export function buildReviewPacket(claim: Claim, record: PrivateItemRecord, item: FoundItem): ReviewPacket {
  const byId = new Map(record.secrets.map(s => [s.id, s] as const));
  const packet: ReviewPacket = {
    claimId: claim.id, itemId: item.id, itemTitle: item.title, status: claim.status, attempts: claim.attempts,
    prompts: (claim.evaluation?.results ?? []).map(r => ({ prompt: byId.get(r.promptId)?.prompt ?? r.promptId, result: r.result })),
    caution: 'Match and answer scores are signals, not proof. Check photo ID in person before handing over.',
  };
  if (claim.matchScore !== undefined) packet.matchScore = claim.matchScore;
  if (claim.evaluation) packet.answerScore = claim.evaluation.score;
  return packet;
}
