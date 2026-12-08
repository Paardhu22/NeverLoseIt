import { assert, equal, test } from './harness';
import { demoItems } from '../src/demo-data';
import { demoPrivateRecords } from '../src/demo-private';
import {
  buildReviewPacket, cancelClaim, completeHandoff, promptsFor, refreshClaim, releasesItem, reviewClaim, startClaim,
  submitAnswers, toPublicClaimView, validatePrivateRecord,
} from '../src/verification';
import type { Claim, PrivateItemRecord } from '../src/verification';

const item = demoItems[0]!; // demo-01
const record = demoPrivateRecords[0]!;
const T0 = '2026-12-08T11:00:00+05:30';
const right = { wallpaper: 'a golden retriever puppy picture', sticker: 'blue star', 'pin-hint': '4821' };
const wrong = { wallpaper: 'cat', sticker: 'none', 'pin-hint': '0000' };

function begin(over: Partial<Parameters<typeof startClaim>[0]> = {}): Claim {
  const r = startClaim({ claimId: 'c1', item, record, claimantRef: 'visitor-1', now: T0, ...over });
  assert(r.ok, r.ok ? '' : r.error.message);
  return r.value.claim;
}

test('questions never contain the answers', () => {
  const r = startClaim({ claimId: 'c1', item, record, claimantRef: 'visitor-1', now: T0 });
  assert(r.ok);
  equal(r.value.prompts.length, 3);
  const text = JSON.stringify(r.value.prompts) + JSON.stringify(toPublicClaimView(r.value.claim));
  for (const s of record.secrets) assert(!text.includes(s.answer), `leaked ${s.id}`);
  equal(promptsFor(r.value.claim, record), r.value.prompts);
});

test('passing the questions only reaches STAFF REVIEW; nothing is approved automatically', () => {
  const r = submitAnswers(begin(), record, right, T0);
  assert(r.ok);
  equal(r.value.outcome, 'submitted-for-review');
  equal(r.value.claim.status, 'under-review');
  assert(r.value.claim.status !== 'approved' && r.value.claim.status !== 'handed-over');
  equal(r.value.claim.attempts, 1);
});

test('wrong answers: try again, then lock; no per-question feedback is ever returned', () => {
  let claim = begin();
  const outcomes: string[] = [];
  for (let i = 0; i < 3; i++) {
    const r = submitAnswers(claim, record, wrong, T0);
    assert(r.ok);
    outcomes.push(r.value.outcome);
    claim = r.value.claim;
    equal(Object.keys(r.value).sort(), ['claim', 'outcome']);
  }
  equal(outcomes, ['try-again', 'try-again', 'locked']);
  equal(claim.status, 'locked');
  assert(releasesItem(claim.status));
  const more = submitAnswers(claim, record, right, T0);
  assert(!more.ok);
  equal(more.error.code, 'invalid-state');
  equal(toPublicClaimView(begin()).attemptsRemaining, 3);
});

test('an exact-match detail (e.g. digits) must be right even if the score would pass', () => {
  const claim = begin({ options: { passScore: 0.5 } });
  const r = submitAnswers(claim, record, { ...right, 'pin-hint': '1234' }, T0);
  assert(r.ok);
  equal(r.value.outcome, 'try-again');
  const ok = submitAnswers(claim, record, { ...right, 'pin-hint': ' 48-21 ' }, T0);
  assert(ok.ok);
  equal(ok.value.outcome, 'submitted-for-review', 'formatting differences are normalised');
});

test('skipped / empty / garbage answers fail without crashing', () => {
  const cases: Record<string, string>[] = [{}, { wallpaper: '', sticker: '   ' }, { wallpaper: '!!!', sticker: '???', 'pin-hint': '' }];
  for (const answers of cases) {
    const r = submitAnswers(begin(), record, answers, T0);
    assert(r.ok);
    equal(r.value.outcome, 'try-again');
  }
});

test('claims expire; expired claims cannot be answered', () => {
  const claim = begin();
  const later = '2026-12-09T12:00:00+05:30';
  equal(refreshClaim(claim, T0), claim, 'unchanged object when not expired');
  const r = submitAnswers(claim, record, right, later);
  assert(!r.ok);
  equal(r.error.code, 'claim-expired');
  const refreshed = refreshClaim(claim, later);
  equal(refreshed.status, 'expired');
  assert(releasesItem(refreshed.status));
  equal(refreshClaim(refreshed, later), refreshed, 'idempotent');
});

test('human review: reviewer required, cannot be the claimant, only under-review claims', () => {
  const challenge = begin();
  const early = reviewClaim(challenge, { reviewerId: 'staff-1', decision: 'approve' }, T0);
  assert(!early.ok);
  equal(early.error.code, 'invalid-state');
  const under = (submitAnswers(challenge, record, right, T0) as { value: { claim: Claim } }).value.claim;
  assert(!reviewClaim(under, { reviewerId: '  ', decision: 'approve' }, T0).ok);
  const self = reviewClaim(under, { reviewerId: 'visitor-1', decision: 'approve' }, T0);
  assert(!self.ok);
  equal(self.error.code, 'self-review');
  const rejected = reviewClaim(under, { reviewerId: 'staff-1', decision: 'reject', note: 'ID mismatch' }, T0);
  assert(rejected.ok);
  equal(rejected.value.status, 'rejected');
  assert(releasesItem(rejected.value.status));
  assert(!reviewClaim(rejected.value, { reviewerId: 'staff-1', decision: 'approve' }, T0).ok, 'decided claims are final');
});

test('handoff needs approval AND a confirmed ID check; it happens once', () => {
  const under = (submitAnswers(begin(), record, right, T0) as { value: { claim: Claim } }).value.claim;
  assert(!completeHandoff(under, { staffId: 'staff-1', idChecked: true }, T0).ok, 'cannot hand over before approval');
  const approved = reviewClaim(under, { reviewerId: 'staff-1', decision: 'approve' }, T0);
  assert(approved.ok);
  assert(Date.parse(approved.value.expiresAt) > Date.parse('2026-12-09T11:00:00+05:30'), 'pickup window starts at approval');
  const noId = completeHandoff(approved.value, { staffId: 'staff-1', idChecked: false }, T0);
  assert(!noId.ok);
  equal(noId.error.code, 'id-check-required');
  assert(!completeHandoff(approved.value, { staffId: 'visitor-1', idChecked: true }, T0).ok);
  const done = completeHandoff(approved.value, { staffId: 'staff-1', idChecked: true, note: 'Aadhaar seen' }, T0);
  assert(done.ok);
  equal(done.value.status, 'handed-over');
  assert(!completeHandoff(done.value, { staffId: 'staff-1', idChecked: true }, T0).ok, 'no double handoff');
  equal(done.value.history.map(h => h.type), ['started', 'answers-submitted', 'passed', 'approved', 'handed-over']);
  const expired = completeHandoff(approved.value, { staffId: 'staff-1', idChecked: true }, '2026-12-12T00:00:00+05:30');
  assert(!expired.ok);
  equal(expired.error.code, 'claim-expired');
});

test('the audit trail and public view never contain raw answers', () => {
  const claim = (submitAnswers(begin(), record, right, T0) as { value: { claim: Claim } }).value.claim;
  const blob = JSON.stringify(claim) + JSON.stringify(toPublicClaimView(claim));
  assert(!blob.includes('golden') && !blob.includes('4821') && !blob.includes('blue star'));
  const view = toPublicClaimView(claim);
  equal(Object.keys(view).sort(), ['attemptsRemaining', 'expiresAt', 'id', 'itemId', 'message', 'status']);
});

test('review packet gives staff per-question results but not expected answers', () => {
  const claim = (submitAnswers(begin({ matchScore: 0.8 }), record, { ...right, sticker: 'red heart' }, T0) as { value: { claim: Claim } }).value.claim;
  const packet = buildReviewPacket(claim, record, item);
  equal(packet.matchScore, 0.8);
  equal(packet.prompts.length, 3);
  equal(packet.prompts.filter(p => p.result === 'mismatch').length, 1, 'staff see which question failed');
  equal(packet.answerScore, claim.evaluation!.score);
  assert(packet.caution.includes('not proof'));
  const blob = JSON.stringify(packet);
  for (const s of record.secrets) assert(!blob.includes(s.answer));
});

test('startClaim guards: unavailable item, wrong record, too few secrets, bad input', () => {
  const unavailable = startClaim({ claimId: 'c', item: { ...item, status: 'pending' }, record, claimantRef: 'v', now: T0 });
  assert(!unavailable.ok);
  equal(unavailable.error.code, 'item-unavailable');
  equal((startClaim({ claimId: 'c', item, record: demoPrivateRecords[1]!, claimantRef: 'v', now: T0 }) as { error: { code: string } }).error.code, 'record-mismatch');
  const thin: PrivateItemRecord = { itemId: item.id, secrets: [record.secrets[0]!, { id: 'blank', prompt: 'x?', answer: '  ' }] };
  equal((startClaim({ claimId: 'c', item, record: thin, claimantRef: 'v', now: T0 }) as { error: { code: string } }).error.code, 'manual-verification-required');
  assert(!startClaim({ claimId: '', item, record, claimantRef: 'v', now: T0 }).ok);
  assert(!startClaim({ claimId: 'c', item, record, claimantRef: '', now: T0 }).ok);
  assert(!startClaim({ claimId: 'c', item, record, claimantRef: 'v', now: 'x' }).ok);
});

test('question subset is deterministic per claim and varies between claims', () => {
  const big: PrivateItemRecord = { itemId: item.id, secrets: Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, prompt: `Question ${i}?`, answer: `answer number ${i}` })) };
  const pick = (id: string) => (startClaim({ claimId: id, item, record: big, claimantRef: 'v', now: T0 }) as { value: { claim: Claim } }).value.claim.promptIds.join(',');
  equal(pick('a'), pick('a'));
  equal(pick('a').split(',').length, 3);
  assert(new Set(['a', 'b', 'c', 'd', 'e', 'f']. map(pick)).size > 1, 'different claims get different questions');
});

test('validatePrivateRecord warns about secrets already public and about too few details', () => {
  const visible: PrivateItemRecord = { itemId: item.id, secrets: [{ id: 'a', prompt: 'Colour?', answer: 'black smartphone' }] };
  const w = validatePrivateRecord(item, visible);
  assert(w.some(x => x.includes('already visible')) && w.some(x => x.includes('Only 1')));
  equal(validatePrivateRecord(item, record), []);
  assert(validatePrivateRecord(item, demoPrivateRecords[1]!).some(x => x.includes('not "demo-01"')));
});

test('cancel works from open states only', () => {
  const c = cancelClaim(begin(), 'visitor-1', T0);
  assert(c.ok);
  equal(c.value.status, 'cancelled');
  assert(!cancelClaim(c.value, 'visitor-1', T0).ok);
});
