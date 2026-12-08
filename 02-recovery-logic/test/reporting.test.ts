import { assert, equal, test } from './harness';
import { createFoundItem, createLostReport, findSensitiveText } from '../src/reporting';
import { demoMall } from '../src/demo-data';

const ctx = { mall: demoMall, now: '2026-12-08T12:00:00+05:30' };
const goodLost = { description: 'Black smartphone with a cracked screen', category: 'phones', lastSeenFloorId: 'f3', lastSeenStoreId: 'rare-rabbit', lastSeenAt: '2026-12-08T10:00:00+05:30' };

test('valid lost report is normalised; ids are deterministic and collision-free', () => {
  const r = createLostReport({ ...goodLost, description: '  Black   smartphone\n with a cracked screen \u0007' }, ctx);
  assert(r.ok);
  equal(r.value.description, 'Black smartphone with a cracked screen');
  equal(r.value.createdAt, ctx.now);
  const again = createLostReport(goodLost, ctx);
  assert(again.ok);
  equal(again.value.id, r.value.id, 'same input => same id');
  const clash = createLostReport(goodLost, { ...ctx, existingIds: [r.value.id] });
  assert(clash.ok);
  equal(clash.value.id, `${r.value.id}-2`);
});

test('all field errors are reported together', () => {
  const r = createLostReport({
    description: 'short', category: 'weapons', lastSeenFloorId: 'f9', lastSeenAt: '2027-01-01T00:00:00+05:30', imageUrl: 'javascript:alert(1)',
  }, ctx);
  assert(!r.ok);
  equal(r.error.map(e => e.field).sort(), ['category', 'description', 'imageUrl', 'lastSeenAt', 'lastSeenFloorId']);
});

test('store must be on the chosen floor; old and unreadable times are rejected', () => {
  const wrongFloor = createLostReport({ ...goodLost, lastSeenFloorId: 'f2' }, ctx);
  assert(!wrongFloor.ok);
  equal(wrongFloor.error[0]!.code, 'unknown-store');
  assert(!createLostReport({ ...goodLost, lastSeenAt: 'sometime' }, ctx).ok);
  const old = createLostReport({ ...goodLost, lastSeenAt: '2026-01-01T00:00:00+05:30' }, ctx);
  assert(!old.ok);
  equal(old.error[0]!.code, 'time-too-old');
  const bad = createLostReport(goodLost, { ...ctx, now: 'whenever' });
  assert(!bad.ok);
  equal(bad.error[0]!.field, 'now');
});

test('image links: https/http/blob/data-image ok; script and junk rejected', () => {
  for (const url of ['https://x.test/a.jpg', 'http://x.test/a.png', '/uploads/a.jpg', 'blob:https://x.test/uuid', 'data:image/png;base64,AAAA']) {
    assert(createLostReport({ ...goodLost, imageUrl: url }, ctx).ok, url);
  }
  for (const url of ['javascript:alert(1)', 'ftp://x.test/a', 'not a url', 'data:text/html;base64,AAAA']) {
    assert(!createLostReport({ ...goodLost, imageUrl: url }, ctx).ok, url);
  }
});

test('found item: public item never carries private details', () => {
  const r = createFoundItem({
    checkpointId: 'f2-cp1', category: 'phones', title: 'Black smartphone', description: 'In a clear case',
    privateDetails: [{ prompt: 'What is on the lock screen?', answer: 'golden retriever puppy' }, { prompt: 'Last 4 digits', answer: '4821', kind: 'exact' }, { prompt: '', answer: '' }],
  }, ctx);
  assert(r.ok);
  equal(r.value.item.status, 'available');
  equal(r.value.item.foundAt, ctx.now);
  assert(!JSON.stringify(r.value.item).includes('retriever') && !JSON.stringify(r.value.item).includes('4821'));
  equal(r.value.privateRecord!.secrets.map(s => s.id), ['secret-1', 'secret-2']);
  equal(r.value.privateRecord!.itemId, r.value.item.id);
  equal(r.value.warnings, []);
});

test('found item: sensitive data in PUBLIC fields is rejected; weak private details warn', () => {
  const imei = createFoundItem({ checkpointId: 'f2-cp1', category: 'phones', title: 'Phone IMEI 356938035643809' }, ctx);
  assert(!imei.ok);
  equal(imei.error[0]!.code, 'sensitive-in-public-field');
  const mail = createFoundItem({ checkpointId: 'f2-cp1', category: 'phones', title: 'Phone', description: 'owner is a@b.com' }, ctx);
  assert(!mail.ok);
  const visible = createFoundItem({ checkpointId: 'f2-cp1', category: 'phones', title: 'Black smartphone', privateDetails: [{ prompt: 'Colour?', answer: 'black phone' }] }, ctx);
  assert(visible.ok);
  assert(visible.value.warnings.some(w => w.includes('already visible')));
  assert(visible.value.warnings.some(w => w.includes('at least 2')));
  const bare = createFoundItem({ checkpointId: 'f2-cp1', category: 'bags', title: 'Tote bag' }, ctx);
  assert(bare.ok && bare.value.privateRecord === undefined);
});

test('found item: unknown checkpoint/category, store off-floor, future time, too many details', () => {
  const r = createFoundItem({ checkpointId: 'nope', category: 'x', title: 'ab', foundAt: '2027-01-01T00:00:00+05:30' }, ctx);
  assert(!r.ok);
  equal(r.error.map(e => e.field).sort(), ['category', 'checkpointId', 'foundAt', 'title']);
  const store = createFoundItem({ checkpointId: 'f2-cp1', category: 'bags', title: 'Tote bag', foundStoreId: 'rare-rabbit' }, ctx);
  assert(!store.ok);
  const many = createFoundItem({ checkpointId: 'f2-cp1', category: 'bags', title: 'Tote bag', privateDetails: Array.from({ length: 7 }, (_, i) => ({ prompt: `Question ${i}`, answer: 'a' })) }, ctx);
  assert(!many.ok);
});

test('findSensitiveText', () => {
  equal(findSensitiveText('Black phone with case'), []);
  equal(findSensitiveText('Samsung A54 128GB'), []);
  assert(findSensitiveText('call 98765 43210').includes('phone-number'));
  assert(findSensitiveText('mail me a@b.com').includes('email'));
  assert(findSensitiveText('ref 1234567').includes('long-number'));
  assert(findSensitiveText('serial: ABCD1234').includes('identifier'));
});
