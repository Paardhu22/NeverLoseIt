import { assert, equal, test } from './harness';
import { demoMall } from '../src/demo-data';
import { fixtureMall } from '../src/fixtures';
import { validateMall } from '../src/layout';
import type { Mall } from '../src/schema';

const clone = (m: Mall): Mall => JSON.parse(JSON.stringify(m));
const codes = (m: Mall) => validateMall(m).issues.map(i => i.code);

test('demo and fixture layouts are valid with no issues', () => {
  for (const m of [demoMall, fixtureMall]) {
    const r = validateMall(m);
    equal(r.issues, [], m.name);
    equal(r.ok, true);
  }
  equal(validateMall(fixtureMall).stats, { floors: 4, stores: 48, checkpoints: 8, connectors: 12 });
});

test('fixture matches the README shape: 15 shops on normal floors, 3 venues on the entertainment floor', () => {
  equal(fixtureMall.floors.map(f => f.stores.length), [15, 15, 15, 3]);
  equal(fixtureMall.floors.every(f => f.checkpoints.length >= 2 && f.checkpoints.length <= 3), true);
});

test('catches duplicate ids across kinds, wrong floor and empty ids', () => {
  const m = clone(fixtureMall);
  m.floors[0]!.checkpoints[0]!.id = m.floors[0]!.stores[0]!.id;
  m.floors[1]!.stores[0]!.floorId = 'f1';
  m.floors[2]!.checkpoints[1]!.id = '';
  const c = codes(m);
  assert(c.includes('duplicate-id') && c.includes('wrong-floor') && c.includes('empty-id'));
  equal(validateMall(m).ok, false);
});

test('catches checkpoints/connectors inside stores and everything out of bounds', () => {
  const m = clone(fixtureMall);
  const f = m.floors[0]!;
  f.checkpoints[0]!.position = { ...f.stores[0]!.center };
  f.connectors[0]!.position = { ...f.stores[1]!.center };
  f.checkpoints[1]!.position = { x: 500, z: 5 };
  f.stores[2]!.center = { x: 89, z: 8 };
  const c = codes(m);
  for (const code of ['checkpoint-in-store', 'connector-in-store', 'checkpoint-out-of-bounds', 'store-out-of-bounds']) assert(c.includes(code), code);
});

test('catches non-positive sizes without crashing', () => {
  const m = clone(fixtureMall);
  m.floors[0]!.width = 0;
  m.floors[1]!.stores[0]!.width = -3;
  const c = codes(m);
  assert(c.includes('bad-floor-size') && c.includes('bad-store-size'));
  equal(validateMall({ id: 'x', name: 'x', floors: [] }).issues[0]!.code, 'no-floors');
});

test('unreachable checkpoints and broken connector links are errors/warnings', () => {
  const noLinks = clone(fixtureMall);
  for (const f of noLinks.floors) for (const c of f.connectors) c.connectsTo = [];
  const r = validateMall(noLinks);
  assert(r.issues.some(i => i.code === 'unreachable-checkpoint' && i.severity === 'error'));
  const dangling = clone(fixtureMall);
  dangling.floors[0]!.connectors[0]!.connectsTo.push('lift-x');
  assert(validateMall(dangling).issues.some(i => i.code === 'graph' && i.message.includes('lift-x')));
});

test('a mall with stairs/escalators only is routable but flagged as not step-free', () => {
  const m = clone(fixtureMall);
  for (const f of m.floors) f.connectors = f.connectors.filter(c => c.kind !== 'lift');
  const r = validateMall(m);
  assert(r.ok, 'still routable');
  assert(r.issues.some(i => i.code === 'not-step-free'));
});

test('checkpoint count outside 2-3 per floor is a warning and configurable', () => {
  const m = clone(fixtureMall);
  m.floors[0]!.checkpoints.pop();
  assert(codes(m).includes('checkpoint-count'));
  equal(validateMall(m, { checkpointsPerFloor: { min: 1, max: 3 } }).issues.some(i => i.code === 'checkpoint-count'), false);
});

test('overlapping stores are a warning', () => {
  const m = clone(fixtureMall);
  m.floors[0]!.stores[1]!.center = { ...m.floors[0]!.stores[0]!.center };
  assert(validateMall(m).issues.some(i => i.code === 'stores-overlap' && i.severity === 'warning'));
});
