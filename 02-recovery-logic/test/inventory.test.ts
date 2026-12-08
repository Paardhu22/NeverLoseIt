import { assert, equal, test } from './harness';
import { addItem, browseCheckpointItems, canTransition, categoryCounts, getCheckpointItems, moveItem, summarizeInventory, transitionItem, validateInventory } from '../src/inventory';
import { demoItems, demoMall } from '../src/demo-data';
import { fixtureItems, fixtureMall } from '../src/fixtures';
import type { FoundItem } from '../src/schema';

test('v0.1 getCheckpointItems behaviour is unchanged', () => {
  equal(getCheckpointItems(demoItems, 'f2-cp1').map(i => i.id), ['demo-01', 'demo-02']);
  equal(getCheckpointItems(demoItems, 'f2-cp1', 'phones').map(i => i.id), ['demo-01']);
  equal(getCheckpointItems(demoItems, 'f1-cp1'), []);
  equal(getCheckpointItems(fixtureItems, 'f2-cp2'), [], 'returned items are hidden');
});

test('browse: query uses synonyms, sort and pagination', () => {
  equal(browseCheckpointItems(fixtureItems, 'f2-cp1', { query: 'smartphone' }).items.map(i => i.id), ['fx-phone-white', 'fx-phone-black']);
  equal(browseCheckpointItems(fixtureItems, 'f2-cp1', { query: 'white phone' }).items.map(i => i.id), ['fx-phone-white']);
  equal(browseCheckpointItems(fixtureItems, 'f2-cp1', { sort: 'oldest' }).items[0]!.id, 'fx-bag-brown');
  equal(browseCheckpointItems(fixtureItems, 'f2-cp1', { sort: 'title' }).items.map(i => i.title), ['Black smartphone', 'Brown leather handbag', 'White smartphone']);
  const page = browseCheckpointItems(fixtureItems, 'f2-cp1', { limit: 2, offset: 0 });
  equal([page.items.length, page.total, page.hasMore], [2, 3, true]);
  const last = browseCheckpointItems(fixtureItems, 'f2-cp1', { limit: 2, offset: 2 });
  equal([last.items.length, last.hasMore], [1, false]);
  equal(browseCheckpointItems(fixtureItems, 'f2-cp1', { query: 'zzz' }).total, 0);
  equal(browseCheckpointItems(fixtureItems, 'f2-cp2', { statuses: ['returned'] }).items.length, 1);
});

test('summaries cover every checkpoint, count only available items by category', () => {
  const s = summarizeInventory(fixtureMall, fixtureItems);
  equal(s.length, 8);
  const cp = s.find(x => x.checkpointId === 'f2-cp1')!;
  equal([cp.available, cp.byCategory.phones, cp.byCategory.bags, cp.pending], [3, 2, 1, 0]);
  equal(s.find(x => x.checkpointId === 'f2-cp2')!.available, 0);
  equal(categoryCounts(fixtureItems, 'f2-cp1').phones, 2);
  equal(summarizeInventory(demoMall, []).every(x => x.available === 0), true);
});

test('status transitions are validated and immutable', () => {
  const start: FoundItem[] = [...demoItems];
  const pending = transitionItem(start, 'demo-01', 'pending');
  assert(pending.ok);
  equal(start[0]!.status, 'available', 'input not mutated');
  equal(pending.value[0]!.status, 'pending');
  assert(!transitionItem(start, 'demo-01', 'returned').ok, 'available cannot jump to returned');
  const ret = transitionItem(pending.value, 'demo-01', 'returned');
  assert(ret.ok);
  const again = transitionItem(ret.value, 'demo-01', 'available');
  assert(!again.ok);
  equal(again.error.code, 'invalid-transition');
  equal((transitionItem(start, 'nope', 'pending') as { error: { code: string } }).error.code, 'unknown-item');
  assert(canTransition('pending', 'available') && !canTransition('returned', 'pending'));
});

test('addItem / moveItem enforce checkpoints, unique ids and terminal status', () => {
  const item: FoundItem = { id: 'new', checkpointId: 'f1-cp1', category: 'other', title: 'Umbrella', foundAt: '2026-12-08T12:00:00+05:30', status: 'available' };
  const added = addItem(demoMall, demoItems, item);
  assert(added.ok && added.value.length === 3);
  assert(!addItem(demoMall, demoItems, { ...item, id: 'demo-01' }).ok);
  assert(!addItem(demoMall, demoItems, { ...item, checkpointId: 'nope' }).ok);
  const moved = moveItem(demoMall, demoItems, 'demo-01', 'f1-cp2');
  assert(moved.ok);
  equal(moved.value[0]!.checkpointId, 'f1-cp2');
  assert(!moveItem(demoMall, demoItems, 'demo-01', 'nope').ok);
  assert(!moveItem(demoMall, fixtureItems, 'fx-wallet', 'f1-cp1').ok, 'returned items cannot move');
});

test('validateInventory flags duplicate ids, unknown checkpoints and unreadable times', () => {
  const bad: FoundItem[] = [
    { ...demoItems[0]! }, { ...demoItems[0]! },
    { ...demoItems[1]!, id: 'x', checkpointId: 'ghost' }, { ...demoItems[1]!, id: 'y', foundAt: 'yesterday-ish' },
  ];
  equal(validateInventory(demoMall, bad).map(i => i.code).sort(), ['duplicate-id', 'unknown-checkpoint', 'unreadable-time']);
  equal(validateInventory(fixtureMall, fixtureItems), []);
});
