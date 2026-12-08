// Checkpoint inventory: browsing, summaries and item status transitions. All functions are pure and immutable
// (they return new arrays) and operate on PUBLIC FoundItem summaries only.
import { CATEGORIES, fail, ok } from './schema';
import type { Category, FoundItem, ItemStatus, Mall, Result } from './schema';
import { parseTime, tokenize } from './text';

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);
}

/** v0.1 contract, unchanged: available items at a checkpoint, optionally in one category. */
export function getCheckpointItems(items: FoundItem[], checkpointId: string, category?: Category): FoundItem[] {
  return items.filter(item => item.checkpointId === checkpointId && item.status === 'available' && (!category || item.category === category));
}

export type BrowseOptions = {
  category?: Category;
  /** Free text; every word must appear in the item's title/description (synonyms and plurals are folded). */
  query?: string;
  sort?: 'newest' | 'oldest' | 'title';
  /** Defaults to ['available']. */
  statuses?: ItemStatus[];
  limit?: number;
  offset?: number;
};
export type BrowseResult = { items: FoundItem[]; total: number; hasMore: boolean };

function byNewest(a: FoundItem, b: FoundItem): number {
  return (parseTime(b.foundAt) ?? 0) - (parseTime(a.foundAt) ?? 0) || a.id.localeCompare(b.id);
}

/** Search/sort/paginate the items at one checkpoint. */
export function browseCheckpointItems(items: FoundItem[], checkpointId: string, options: BrowseOptions = {}): BrowseResult {
  const statuses = options.statuses ?? ['available'];
  const queryTokens = options.query ? tokenize(options.query) : [];
  let list = items.filter(i =>
    i.checkpointId === checkpointId
    && statuses.includes(i.status)
    && (!options.category || i.category === options.category)
    && (queryTokens.length === 0 || (() => {
      const have = new Set(tokenize(`${i.title} ${i.description ?? ''}`));
      return queryTokens.every(t => have.has(t));
    })()));
  const sort = options.sort ?? 'newest';
  list = [...list].sort(sort === 'title' ? (a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id) : sort === 'oldest' ? (a, b) => (parseTime(a.foundAt) ?? 0) - (parseTime(b.foundAt) ?? 0) || a.id.localeCompare(b.id) : byNewest);
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const limit = options.limit === undefined ? list.length : Math.max(0, Math.floor(options.limit));
  return { items: list.slice(offset, offset + limit), total: list.length, hasMore: offset + limit < list.length };
}

export type CheckpointSummary = {
  checkpointId: string;
  floorId: string;
  name: string;
  available: number;
  pending: number;
  byCategory: Record<Category, number>;
  latestFoundAt?: string;
};

function emptyCounts(): Record<Category, number> {
  return { bags: 0, phones: 0, electronics: 0, accessories: 0, other: 0 };
}

/** One summary per checkpoint in the mall (zero counts included), in floor/checkpoint order. Counts available items by category. */
export function summarizeInventory(mall: Mall, items: FoundItem[]): CheckpointSummary[] {
  const out: CheckpointSummary[] = [];
  for (const floor of mall.floors) {
    for (const cp of floor.checkpoints) {
      const summary: CheckpointSummary = { checkpointId: cp.id, floorId: floor.id, name: cp.name, available: 0, pending: 0, byCategory: emptyCounts() };
      for (const item of items) {
        if (item.checkpointId !== cp.id) continue;
        if (item.status === 'pending') summary.pending++;
        if (item.status !== 'available') continue;
        summary.available++;
        summary.byCategory[item.category]++;
        if (!summary.latestFoundAt || (parseTime(item.foundAt) ?? 0) > (parseTime(summary.latestFoundAt) ?? 0)) summary.latestFoundAt = item.foundAt;
      }
      out.push(summary);
    }
  }
  return out;
}

/** Category counts for the available items at one checkpoint (drives the category chips). */
export function categoryCounts(items: FoundItem[], checkpointId: string): Record<Category, number> {
  const counts = emptyCounts();
  for (const i of getCheckpointItems(items, checkpointId)) counts[i.category]++;
  return counts;
}

// Allowed status changes. `returned` is terminal.
const TRANSITIONS: Record<ItemStatus, ItemStatus[]> = {
  available: ['pending'], // a claim started
  pending: ['available', 'returned'], // claim rejected/expired, or handed over
  returned: [],
};

export function canTransition(from: ItemStatus, to: ItemStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function transitionItem(items: FoundItem[], itemId: string, to: ItemStatus): Result<FoundItem[]> {
  const item = items.find(i => i.id === itemId);
  if (!item) return fail('unknown-item', `Unknown item "${itemId}".`);
  if (!canTransition(item.status, to)) return fail('invalid-transition', `An item that is ${item.status} cannot become ${to}.`);
  return ok(items.map(i => (i.id === itemId ? { ...i, status: to } : i)));
}

/** Add a new item. The checkpoint must exist and the id must be unused. */
export function addItem(mall: Mall, items: FoundItem[], item: FoundItem): Result<FoundItem[]> {
  if (!mall.floors.some(f => f.checkpoints.some(c => c.id === item.checkpointId))) {
    return fail('unknown-checkpoint', `Unknown checkpoint "${item.checkpointId}".`, 'checkpointId');
  }
  if (items.some(i => i.id === item.id)) return fail('duplicate-item', `Item id "${item.id}" is already used.`, 'id');
  return ok([...items, item]);
}

/** Hand an item to another checkpoint (e.g. forwarded to the main desk). Returned items cannot move. */
export function moveItem(mall: Mall, items: FoundItem[], itemId: string, checkpointId: string): Result<FoundItem[]> {
  const item = items.find(i => i.id === itemId);
  if (!item) return fail('unknown-item', `Unknown item "${itemId}".`);
  if (item.status === 'returned') return fail('invalid-transition', 'A returned item cannot be moved.');
  if (!mall.floors.some(f => f.checkpoints.some(c => c.id === checkpointId))) return fail('unknown-checkpoint', `Unknown checkpoint "${checkpointId}".`, 'checkpointId');
  return ok(items.map(i => (i.id === itemId ? { ...i, checkpointId } : i)));
}

export type InventoryIssue = { code: 'duplicate-id' | 'unknown-checkpoint' | 'unreadable-time'; itemId: string; message: string };

/** Integrity check between inventory and layout: stable IDs are the contract. */
export function validateInventory(mall: Mall, items: FoundItem[]): InventoryIssue[] {
  const checkpoints = new Set(mall.floors.flatMap(f => f.checkpoints.map(c => c.id)));
  const seen = new Set<string>();
  const issues: InventoryIssue[] = [];
  for (const i of items) {
    if (seen.has(i.id)) issues.push({ code: 'duplicate-id', itemId: i.id, message: `Item id "${i.id}" appears more than once.` });
    seen.add(i.id);
    if (!checkpoints.has(i.checkpointId)) issues.push({ code: 'unknown-checkpoint', itemId: i.id, message: `Item "${i.id}" is at unknown checkpoint "${i.checkpointId}".` });
    if (parseTime(i.foundAt) === undefined) issues.push({ code: 'unreadable-time', itemId: i.id, message: `Item "${i.id}" has an unreadable foundAt.` });
  }
  return issues;
}
