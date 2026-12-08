// Firestore adapter for `RecoveryRepository`. SERVER-SIDE ONLY (Firebase Admin SDK; browsers never talk to Firestore).
//
// Collections are created implicitly by the first write (nothing is created by hand):
//   meta/mall, meta/seed-<key>      layout (JSON string; Firestore forbids nested arrays) and one-time seed markers
//   items/{id}                      public found-item data
//   privateRecords/{itemId}         PRIVATE verification answers (never returned by any API)
//   reports/{id}                    lost reports + ownerRef (uid)
//   claims/{id}                     verification claims (no raw answers are stored on a claim)
//   tasks/{id}                      staff tasks
//   users/{uid}  users/{uid}/events/{id}   profiles, recovery history and in-app notifications
//   runs/{runId}                    investigation runs (agent events: counts and ids only)
// Every query is bounded with limit() and uses only equality/orderBy on one field, so no composite index is required.
import { getFirestore } from 'firebase-admin/firestore';
import type { Firestore, Query, Transaction } from 'firebase-admin/firestore';
import type { App } from 'firebase-admin/app';
import { ACTIVE_CLAIM_STATUSES, StorageError } from '../src/repository';
import type { ItemQuery, MallMeta, RecoveryRepository, RunRecord, StoredReport, Tx, UserEvent, UserProfile } from '../src/repository';
import type { FoundItem, Mall } from '../src/schema';
import type { RecoveryTask } from '../src/tasks';
import { parseTime } from '../src/text';
import type { Claim, ClaimStatus, PrivateItemRecord } from '../src/verification';

const COLLECTIONS = { items: 'items', records: 'privateRecords', reports: 'reports', claims: 'claims', tasks: 'tasks', users: 'users', runs: 'runs', meta: 'meta' } as const;
const RETRYABLE = new Set([4, 8, 10, 13, 14]); // DEADLINE_EXCEEDED, RESOURCE_EXHAUSTED, ABORTED, INTERNAL, UNAVAILABLE

function toStorageError(e: unknown): Error {
  if (e instanceof StorageError) return e;
  const code = (e as { code?: unknown } | undefined)?.code;
  // Keep the cause out of the message: Firestore errors may echo document paths. Log server-side only if needed.
  if (typeof code === 'number' || typeof code === 'string') return new StorageError(String(code));
  return e instanceof Error ? e : new Error('Unexpected storage error');
}
async function guard<T>(p: () => Promise<T>): Promise<T> {
  try { return await p(); } catch (e) { throw toStorageError(e); }
}
export const isRetryableStorageError = (e: unknown) => e instanceof StorageError && RETRYABLE.has(Number(e.code));

const newest = <T>(time: (x: T) => string | undefined) => (a: T, b: T) => (parseTime(time(b)) ?? 0) - (parseTime(time(a)) ?? 0);

export function createFirestoreRepository(app: App, options: { databaseId?: string } = {}): RecoveryRepository {
  const db: Firestore = options.databaseId ? getFirestore(app, options.databaseId) : getFirestore(app);
  try { db.settings({ ignoreUndefinedProperties: true }); } catch { /* already initialised with the same settings */ }
  const col = (name: keyof typeof COLLECTIONS) => db.collection(COLLECTIONS[name]);
  const data = <T>(snap: { exists: boolean; data(): unknown }): T | undefined => (snap.exists ? (snap.data() as T) : undefined);

  class FsTx implements Tx {
    private readonly pItems = new Map<string, FoundItem>();
    private readonly pRecords = new Map<string, PrivateItemRecord>();
    private readonly pReports = new Map<string, StoredReport>();
    private readonly pClaims = new Map<string, Claim>();
    private readonly pTasks = new Map<string, RecoveryTask>();
    private readonly pEvents: [string, UserEvent][] = [];
    private readonly t: Transaction;
    constructor(t: Transaction) { this.t = t; }

    async getItem(id: string) { return this.pItems.get(id) ?? data<FoundItem>(await this.t.get(col('items').doc(id))); }
    async getRecord(itemId: string) { return this.pRecords.get(itemId) ?? data<PrivateItemRecord>(await this.t.get(col('records').doc(itemId))); }
    async getReport(id: string) {
      const p = this.pReports.get(id);
      if (p) return p;
      const d = data<{ report: StoredReport['report']; ownerRef?: string }>(await this.t.get(col('reports').doc(id)));
      return d ? (d.ownerRef ? { report: d.report, ownerRef: d.ownerRef } : { report: d.report }) : undefined;
    }
    async getClaim(id: string) { return this.pClaims.get(id) ?? data<Claim>(await this.t.get(col('claims').doc(id))); }
    async getTask(id: string) { return this.pTasks.get(id) ?? data<RecoveryTask>(await this.t.get(col('tasks').doc(id))); }

    /** Query results with this transaction's own pending writes laid over them. */
    private async merged<T extends { id: string }>(q: Query, pending: Map<string, T>, pred: (x: T) => boolean): Promise<T[]> {
      const snap = await this.t.get(q);
      const out = new Map<string, T>();
      for (const d of snap.docs) out.set(d.id, d.data() as T);
      for (const [id, v] of pending) { if (pred(v)) out.set(id, v); else out.delete(id); }
      return [...out.values()];
    }
    claimsForItem(itemId: string) { return this.merged(col('claims').where('itemId', '==', itemId).limit(200), this.pClaims, c => c.itemId === itemId); }
    activeClaimsOf(claimantRef: string) {
      return this.merged(col('claims').where('claimantRef', '==', claimantRef).limit(200), this.pClaims, c => c.claimantRef === claimantRef)
        .then(list => list.filter(c => ACTIVE_CLAIM_STATUSES.includes(c.status)));
    }
    tasksForClaim(claimId: string) { return this.merged(col('tasks').where('claimId', '==', claimId).limit(50), this.pTasks, t => t.claimId === claimId); }
    async recentTasks(limit: number) {
      return (await this.merged(col('tasks').orderBy('createdAt', 'desc').limit(limit), this.pTasks, () => true)).sort(newest(t => t.createdAt)).slice(0, limit);
    }

    putItem(item: FoundItem) { this.pItems.set(item.id, item); }
    putRecord(record: PrivateItemRecord) { this.pRecords.set(record.itemId, record); }
    putReport(stored: StoredReport) { this.pReports.set(stored.report.id, stored); }
    putClaim(claim: Claim) { this.pClaims.set(claim.id, claim); }
    putTask(task: RecoveryTask) { this.pTasks.set(task.id, task); }
    addUserEvent(uid: string, event: UserEvent) { this.pEvents.push([uid, event]); }

    /** Apply buffered writes. Called once, after every read in the callback has finished. */
    flush(extra?: (t: Transaction) => void) {
      for (const [id, v] of this.pItems) this.t.set(col('items').doc(id), v);
      for (const [id, v] of this.pRecords) this.t.set(col('records').doc(id), v);
      for (const [id, v] of this.pReports) this.t.set(col('reports').doc(id), { report: v.report, ownerRef: v.ownerRef, createdAt: v.report.createdAt });
      for (const [id, v] of this.pClaims) this.t.set(col('claims').doc(id), v);
      for (const [id, v] of this.pTasks) this.t.set(col('tasks').doc(id), v);
      for (const [uid, e] of this.pEvents) this.t.set(col('users').doc(uid).collection('events').doc(e.id), e);
      extra?.(this.t);
    }
  }

  async function transact<T>(fn: (tx: Tx) => Promise<T>, extra?: (t: Transaction) => void): Promise<T> {
    return guard(() => db.runTransaction(async t => {
      const tx = new FsTx(t);
      const value = await fn(tx);
      tx.flush(extra);
      return value;
    }, { maxAttempts: 5 }));
  }

  return {
    kind: 'firestore',
    transact: fn => transact(fn),

    getMall: () => guard(async () => {
      const raw = data<{ json?: string }>(await col('meta').doc('mall').get());
      return raw?.json ? (JSON.parse(raw.json) as Mall) : undefined;
    }),
    putMall: (mall, meta, now) => guard(async () => { await col('meta').doc('mall').set({ json: JSON.stringify(mall), updatedAt: now ?? new Date().toISOString(), published: meta?.published ?? false, updatedBy: meta?.by ?? null }); }),
    getMallMeta: () => guard(async () => {
      const raw = data<{ published?: boolean; updatedAt?: string; updatedBy?: string | null }>(await col('meta').doc('mall').get());
      return { published: raw?.published === true, ...(raw?.updatedAt ? { updatedAt: raw.updatedAt } : {}), ...(raw?.updatedBy ? { updatedBy: raw.updatedBy } : {}) };
    }),

    listItems: ({ checkpointId, status, limit }: ItemQuery) => guard(async () => {
      let q: Query = col('items');
      if (checkpointId) q = q.where('checkpointId', '==', checkpointId);
      if (status) q = q.where('status', '==', status);
      const snap = await q.limit(limit).get();
      return snap.docs.map(d => d.data() as FoundItem).sort(newest(i => i.foundAt));
    }),
    listReports: limit => guard(async () => {
      const snap = await col('reports').orderBy('createdAt', 'desc').limit(limit).get();
      return snap.docs.map(d => { const v = d.data() as { report: StoredReport['report']; ownerRef?: string }; return v.ownerRef ? { report: v.report, ownerRef: v.ownerRef } : { report: v.report }; });
    }),
    listTasks: limit => guard(async () => (await col('tasks').orderBy('createdAt', 'desc').limit(limit).get()).docs.map(d => d.data() as RecoveryTask)),
    claimsByStatus: (statuses: readonly ClaimStatus[], limit) => guard(async () => (await col('claims').where('status', 'in', [...statuses]).limit(limit).get()).docs.map(d => d.data() as Claim)),
    getClaim: id => guard(async () => data<Claim>(await col('claims').doc(id).get())),

    upsertUser: (profile, now) => guard(async () => {
      const ref = col('users').doc(profile.uid);
      return db.runTransaction(async t => {
        const existing = data<UserProfile>(await t.get(ref));
        const next: UserProfile = { ...existing, ...profile, createdAt: existing?.createdAt ?? now, lastSeenAt: now };
        t.set(ref, next);
        return next;
      });
    }),
    getUser: uid => guard(async () => data<UserProfile>(await col('users').doc(uid).get())),
    listStaffIds: limit => guard(async () => (await col('users').where('role', 'in', ['staff', 'admin']).limit(limit).get()).docs.map(d => d.id)),
    listUserEvents: (uid, limit) => guard(async () => (await col('users').doc(uid).collection('events').orderBy('createdAt', 'desc').limit(limit).get()).docs.map(d => d.data() as UserEvent)),
    markUserEventRead: (uid, eventId, now) => guard(async () => {
      const ref = col('users').doc(uid).collection('events').doc(eventId);
      return db.runTransaction(async t => {
        const e = data<UserEvent>(await t.get(ref));
        if (!e) return false;
        if (!e.readAt) t.update(ref, { readAt: now });
        return true;
      });
    }),

    putRun: run => guard(async () => { await col('runs').doc(run.runId).set({ json: JSON.stringify(run), ownerUid: run.ownerUid ?? null, createdAt: run.createdAt }); }),
    getRun: runId => guard(async () => { const raw = data<{ json?: string }>(await col('runs').doc(runId).get()); return raw?.json ? (JSON.parse(raw.json) as RunRecord) : undefined; }),

    seedOnce: (key, seed, now) => guard(async () => {
      const marker = col('meta').doc(`seed-${key}`);
      return db.runTransaction(async t => {
        if ((await t.get(marker)).exists) return false;
        const tx = new FsTx(t);
        await seed(tx);
        tx.flush(tt => tt.set(marker, { key, at: now }));
        return true;
      });
    }),
  };
}
