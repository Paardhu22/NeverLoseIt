// Persistence port for the recovery service. SERVER-SIDE ONLY (exported from `./server`).
//
// The recovery service holds no state of its own: every read and write goes through a `RecoveryRepository`.
// Two adapters implement it: `createMemoryRepository` (local demo mode, tests) and the Firestore adapter in
// `server/firestore-repository.ts`. All multi-step changes (claim start, answers, decisions, handoff, task updates)
// run inside `transact`, so item reservation, claim state and staff tasks change together or not at all.
import type { AgentEvent } from './agent-types';
import type { FoundItem, ItemStatus, LostReport, Mall } from './schema';
import type { RecoveryTask } from './tasks';
import type { Claim, ClaimStatus, PrivateItemRecord } from './verification';

export type Role = 'customer' | 'staff' | 'admin';

/** A lost report plus the (opaque) identity of whoever filed it. The owner is never part of the public report. */
export type StoredReport = { report: LostReport; ownerRef?: string };

export type UserEventKind =
  | 'report-filed' | 'match-found' | 'possible-owner-found' | 'verification-started' | 'claim-under-review'
  | 'claim-approved' | 'claim-rejected' | 'claim-locked' | 'claim-expired' | 'item-returned';

/**
 * One entry in a user's recovery timeline. `notify: true` entries are the durable in-app notifications (they can be
 * marked read); every entry also forms the user's recovery history. No email, SMS or push is sent from here.
 */
export type UserEvent = {
  id: string;
  kind: UserEventKind;
  title: string;
  body: string;
  notify: boolean;
  createdAt: string;
  readAt?: string;
  reportId?: string;
  itemId?: string;
  claimId?: string;
  checkpointId?: string;
};

export type UserProfile = {
  uid: string;
  role: Role;
  email?: string;
  displayName?: string;
  createdAt: string;
  lastSeenAt: string;
};

export type MallMeta = { published: boolean; updatedAt?: string; updatedBy?: string };

export type RunKind = 'lost-report' | 'found-item' | 'image-preview';
/** Durable record of one investigation run. Events hold counts and ids only, never private details. */
export type RunRecord = {
  runId: string;
  ownerUid?: string;
  kind: RunKind;
  createdAt: string;
  aiMode?: string;
  reportId?: string;
  itemId?: string;
  events: AgentEvent[];
};

export const ACTIVE_CLAIM_STATUSES: readonly ClaimStatus[] = ['challenge', 'under-review', 'approved'];

/** Everything a service operation may read or write atomically. Reads see the transaction's own earlier writes. */
export interface Tx {
  getItem(id: string): Promise<FoundItem | undefined>;
  getRecord(itemId: string): Promise<PrivateItemRecord | undefined>;
  getReport(id: string): Promise<StoredReport | undefined>;
  getClaim(id: string): Promise<Claim | undefined>;
  getTask(id: string): Promise<RecoveryTask | undefined>;
  claimsForItem(itemId: string): Promise<Claim[]>;
  /** Claims of one claimant that are still in progress (challenge, under-review or approved). */
  activeClaimsOf(claimantRef: string): Promise<Claim[]>;
  tasksForClaim(claimId: string): Promise<RecoveryTask[]>;
  /** Bounded list of recent tasks (newest first). */
  recentTasks(limit: number): Promise<RecoveryTask[]>;
  putItem(item: FoundItem): void;
  putRecord(record: PrivateItemRecord): void;
  putReport(stored: StoredReport): void;
  putClaim(claim: Claim): void;
  putTask(task: RecoveryTask): void;
  addUserEvent(uid: string, event: UserEvent): void;
}

export type ItemQuery = { checkpointId?: string; status?: ItemStatus; limit: number };

export interface RecoveryRepository {
  readonly kind: 'memory' | 'firestore';
  /** Run `fn` atomically. `fn` may be retried (Firestore), so it must not perform side effects other than `tx` calls. */
  transact<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;

  getMall(): Promise<Mall | undefined>;
  /** `published` marks a layout that staff explicitly published (as opposed to the built-in default). */
  putMall(mall: Mall, meta?: { published?: boolean; by?: string }, now?: string): Promise<void>;
  getMallMeta(): Promise<MallMeta>;

  /** Bounded reads, newest first. */
  listItems(query: ItemQuery): Promise<FoundItem[]>;
  listReports(limit: number): Promise<StoredReport[]>;
  listTasks(limit: number): Promise<RecoveryTask[]>;
  claimsByStatus(statuses: readonly ClaimStatus[], limit: number): Promise<Claim[]>;
  getClaim(id: string): Promise<Claim | undefined>;

  upsertUser(profile: Pick<UserProfile, 'uid' | 'role'> & Partial<Pick<UserProfile, 'email' | 'displayName'>>, now: string): Promise<UserProfile>;
  getUser(uid: string): Promise<UserProfile | undefined>;
  /** Uids of staff and admins (bounded). */
  listStaffIds(limit: number): Promise<string[]>;
  listUserEvents(uid: string, limit: number): Promise<UserEvent[]>;
  markUserEventRead(uid: string, eventId: string, now: string): Promise<boolean>;

  putRun(run: RunRecord): Promise<void>;
  getRun(runId: string): Promise<RunRecord | undefined>;

  /** Run `seed` once per `key` across restarts (a marker is stored with the data). Returns whether it ran. */
  seedOnce(key: string, seed: (tx: Tx) => Promise<void>, now: string): Promise<boolean>;
}

/** Items matched against an open report must not exceed this many documents per request (Firestore Spark friendly). */
export const MAX_ITEMS_SCAN = 1000;
export const MAX_REPORTS_SCAN = 500;
export const MAX_TASKS_SCAN = 300;
export const MAX_CLAIMS_SCAN = 200;

/** Ids become Firestore document ids and URL segments: keep them to a conservative character set. */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,127}$/;
export const isSafeId = (id: unknown): id is string => typeof id === 'string' && SAFE_ID.test(id) && id !== '.' && id !== '..';

/** The storage backend could not be reached or refused the call. The HTTP layer maps this to a generic 503. */
export class StorageError extends Error {
  readonly code: string;
  constructor(code: string, message = 'The data store is temporarily unavailable.') { super(message); this.name = 'StorageError'; this.code = code; }
}
