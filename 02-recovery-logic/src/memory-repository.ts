// In-memory `RecoveryRepository`: local demo mode and unit tests. SERVER-SIDE ONLY.
// Transactions are serialised and buffered, so a failed operation leaves nothing half-written, matching the
// guarantees the Firestore adapter gets from `runTransaction`.
import { parseTime } from './text';
import { ACTIVE_CLAIM_STATUSES } from './repository';
import type { ItemQuery, MallMeta, RecoveryRepository, RunRecord, StoredReport, Tx, UserEvent, UserProfile } from './repository';
import type { FoundItem, Mall } from './schema';
import type { RecoveryTask } from './tasks';
import type { Claim, ClaimStatus, PrivateItemRecord } from './verification';

export type MemorySeed = {
  mall?: Mall;
  items?: FoundItem[];
  privateRecords?: PrivateItemRecord[];
  reports?: StoredReport[];
};

const byNewest = <T>(time: (x: T) => string | undefined) => (a: T, b: T) => (parseTime(time(b)) ?? 0) - (parseTime(time(a)) ?? 0);

export function createMemoryRepository(seed: MemorySeed = {}): RecoveryRepository {
  let mall = seed.mall;
  let mallMeta: MallMeta = { published: false };
  const items = new Map((seed.items ?? []).map(i => [i.id, i] as const));
  const records = new Map((seed.privateRecords ?? []).map(r => [r.itemId, r] as const));
  const reports = new Map((seed.reports ?? []).map(r => [r.report.id, r] as const));
  const claims = new Map<string, Claim>();
  const tasks = new Map<string, RecoveryTask>();
  const users = new Map<string, UserProfile>();
  const events = new Map<string, Map<string, UserEvent>>();
  const runs = new Map<string, RunRecord>();
  const seeded = new Set<string>();

  const userEvents = (uid: string) => {
    let m = events.get(uid);
    if (!m) events.set(uid, (m = new Map()));
    return m;
  };

  class MemoryTx implements Tx {
    private readonly pItems = new Map<string, FoundItem>();
    private readonly pRecords = new Map<string, PrivateItemRecord>();
    private readonly pReports = new Map<string, StoredReport>();
    private readonly pClaims = new Map<string, Claim>();
    private readonly pTasks = new Map<string, RecoveryTask>();
    private readonly pEvents: [string, UserEvent][] = [];

    async getItem(id: string) { return this.pItems.get(id) ?? items.get(id); }
    async getRecord(itemId: string) { return this.pRecords.get(itemId) ?? records.get(itemId); }
    async getReport(id: string) { return this.pReports.get(id) ?? reports.get(id); }
    async getClaim(id: string) { return this.pClaims.get(id) ?? claims.get(id); }
    async getTask(id: string) { return this.pTasks.get(id) ?? tasks.get(id); }
    private allClaims() { return [...new Map([...claims, ...this.pClaims]).values()]; }
    private allTasks() { return [...new Map([...tasks, ...this.pTasks]).values()]; }
    async claimsForItem(itemId: string) { return this.allClaims().filter(c => c.itemId === itemId); }
    async activeClaimsOf(claimantRef: string) { return this.allClaims().filter(c => c.claimantRef === claimantRef && ACTIVE_CLAIM_STATUSES.includes(c.status)); }
    async tasksForClaim(claimId: string) { return this.allTasks().filter(t => t.claimId === claimId); }
    async recentTasks(limit: number) { return this.allTasks().sort(byNewest(t => t.createdAt)).slice(0, limit); }
    putItem(item: FoundItem) { this.pItems.set(item.id, item); }
    putRecord(record: PrivateItemRecord) { this.pRecords.set(record.itemId, record); }
    putReport(stored: StoredReport) { this.pReports.set(stored.report.id, stored); }
    putClaim(claim: Claim) { this.pClaims.set(claim.id, claim); }
    putTask(task: RecoveryTask) { this.pTasks.set(task.id, task); }
    addUserEvent(uid: string, event: UserEvent) { this.pEvents.push([uid, event]); }

    commit() {
      for (const [k, v] of this.pItems) items.set(k, v);
      for (const [k, v] of this.pRecords) records.set(k, v);
      for (const [k, v] of this.pReports) reports.set(k, v);
      for (const [k, v] of this.pClaims) claims.set(k, v);
      for (const [k, v] of this.pTasks) tasks.set(k, v);
      for (const [uid, e] of this.pEvents) userEvents(uid).set(e.id, e);
    }
  }

  let queue: Promise<unknown> = Promise.resolve();
  async function transact<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const run = queue.then(async () => {
      const tx = new MemoryTx();
      const value = await fn(tx);
      tx.commit();
      return value;
    });
    queue = run.catch(() => undefined);
    return run;
  }

  return {
    kind: 'memory',
    transact,
    async getMall() { return mall; },
    async putMall(next, meta, now) { mall = next; mallMeta = { published: meta?.published ?? false, updatedAt: now, updatedBy: meta?.by }; },
    async getMallMeta() { return mallMeta; },

    async listItems({ checkpointId, status, limit }: ItemQuery) {
      return [...items.values()]
        .filter(i => (!checkpointId || i.checkpointId === checkpointId) && (!status || i.status === status))
        .sort(byNewest(i => i.foundAt))
        .slice(0, limit);
    },
    async listReports(limit) { return [...reports.values()].sort(byNewest(r => r.report.createdAt)).slice(0, limit); },
    async listTasks(limit) { return [...tasks.values()].sort(byNewest(t => t.createdAt)).slice(0, limit); },
    async claimsByStatus(statuses: readonly ClaimStatus[], limit) { return [...claims.values()].filter(c => statuses.includes(c.status)).slice(0, limit); },
    async getClaim(id) { return claims.get(id); },

    async upsertUser(profile, now) {
      const existing = users.get(profile.uid);
      const next: UserProfile = { ...existing, ...profile, createdAt: existing?.createdAt ?? now, lastSeenAt: now };
      users.set(profile.uid, next);
      return next;
    },
    async getUser(uid) { return users.get(uid); },
    async listStaffIds(limit) { return [...users.values()].filter(u => u.role !== 'customer').map(u => u.uid).sort().slice(0, limit); },
    async listUserEvents(uid, limit) { return [...(events.get(uid)?.values() ?? [])].sort(byNewest(e => e.createdAt)).slice(0, limit); },
    async markUserEventRead(uid, eventId, now) {
      const e = events.get(uid)?.get(eventId);
      if (!e) return false;
      if (!e.readAt) events.get(uid)!.set(eventId, { ...e, readAt: now });
      return true;
    },

    async putRun(run) { runs.set(run.runId, run); if (runs.size > 500) runs.delete(runs.keys().next().value as string); },
    async getRun(runId) { return runs.get(runId); },

    async seedOnce(key, seedFn) {
      if (seeded.has(key)) return false;
      await transact(seedFn);
      seeded.add(key);
      return true;
    },
  };
}
