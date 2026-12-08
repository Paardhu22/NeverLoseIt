import { assert, equal, test } from './harness';
import * as pub from '../src/index';
import * as srv from '../src/server';
import * as fixtures from '../src/fixtures';
// v0.1-shaped literals must still type-check: only the optional v0.2 fields were added.
import type { Category, Checkpoint, Connector, Floor, FoundItem, LostReport, Mall, MallRoute, Point, RouteSegment, Store } from '../src/index';

test('v0.1 shapes still type-check (compile-time) and v0.1 runtime exports exist', () => {
  const p: Point = { x: 1, z: 2 };
  const store: Store = { id: 's', name: 'S', floorId: 'f', center: p, width: 1, depth: 1 };
  const cp: Checkpoint = { id: 'c', name: 'C', floorId: 'f', position: p };
  const con: Connector = { id: 'k', kind: 'lift', floorId: 'f', position: p, connectsTo: [] };
  const floor: Floor = { id: 'f', label: 'F', level: 1, width: 10, depth: 10, stores: [store], checkpoints: [cp], connectors: [con] };
  const mall: Mall = { id: 'm', name: 'M', floors: [floor] };
  const cat: Category = 'bags';
  const item: FoundItem = { id: 'i', checkpointId: 'c', category: cat, title: 't', foundAt: '2026-12-08T10:00:00+05:30', status: 'available' };
  const lost: LostReport = { id: 'l', description: 'd', category: cat, lastSeenFloorId: 'f' };
  const seg: RouteSegment = { floorId: 'f', points: [p, p] };
  const route: MallRoute = { checkpointId: 'c', segments: [seg] };
  assert(mall && item && lost && route);
  equal(pub.getCheckpointItems([item], 'c').length, 1);
  assert(pub.demoMall.floors.length === 4 && pub.demoItems.length >= 2);
  equal(pub.demoMall.floors.map(f => f.id), ['f1', 'f2', 'f3', 'f4']);
  equal(pub.demoMall.floors[2]!.stores.map(s => s.id), ['rare-rabbit']);
  equal(pub.demoMall.floors.flatMap(f => f.checkpoints.map(c => c.id)), ['f1-cp1', 'f1-cp2', 'f2-cp1', 'f2-cp2', 'f3-cp1', 'f3-cp2', 'f4-cp1', 'f4-cp2']);
  equal(pub.demoItems.slice(0, 2).map(i => i.id), ['demo-01', 'demo-02']);
});

test('the client-safe entry point exposes NO private verification logic or mock secrets', () => {
  const names = Object.keys(pub);
  for (const forbidden of ['startClaim', 'submitAnswers', 'evaluateAnswers', 'reviewClaim', 'completeHandoff', 'buildReviewPacket', 'demoPrivateRecords', 'createInMemoryRecoveryService', 'mockImageAnalyzer']) {
    assert(!names.includes(forbidden), `index must not export ${forbidden}`);
  }
  for (const needed of ['findRoute', 'buildNavGraph', 'rankMatches', 'planRecovery', 'createLostReport', 'createFoundItem', 'browseCheckpointItems', 'validateMall']) {
    assert(names.includes(needed), `index must export ${needed}`);
  }
});

test('the server entry point adds the private logic on top of the public API', () => {
  const names = Object.keys(srv);
  for (const n of Object.keys(pub)) assert(names.includes(n), `server re-exports ${n}`);
  for (const n of ['startClaim', 'submitAnswers', 'reviewClaim', 'completeHandoff', 'createInMemoryRecoveryService', 'demoPrivateRecords', 'mockImageAnalyzer', 'withFallback']) {
    assert(names.includes(n), `server exports ${n}`);
  }
});

test('public demo data and fixtures contain no private answers', () => {
  const blob = JSON.stringify([pub.demoMall, pub.demoItems, fixtures.fixtureMall, fixtures.fixtureItems, fixtures.fixtureReports]);
  for (const secret of srv.demoPrivateRecords.flatMap(r => r.secrets.map(s => s.answer))) assert(!blob.includes(secret), secret);
});

test('demo records line up with demo items (stable ids across inventory and verification)', () => {
  equal(srv.demoPrivateRecords.map(r => r.itemId), pub.demoItems.map(i => i.id));
  for (const item of pub.demoItems) {
    const rec = srv.demoPrivateRecords.find(r => r.itemId === item.id)!;
    equal(srv.validatePrivateRecord(item, rec), [], `${item.id}: secrets must not be visible in the public listing`);
  }
});

// Walk RUNTIME imports (type-only imports/exports are erased by bundlers) starting at a source file.
// Uses process.getBuiltinModule so this file needs no @types/node.
type FsLike = { readFileSync(url: URL, enc: string): string };
const fs = (globalThis as unknown as { process: { getBuiltinModule(id: string): FsLike } }).process.getBuiltinModule('node:fs');
function reachable(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    const src = fs.readFileSync(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)[^;'"]*?\bfrom\s+'\.\/([^']+)'/g)) visit(m[1]!);
  };
  visit(entry);
  return seen;
}

test('a bundler following RUNTIME imports from the public entry never reaches private modules', () => {
  const graph = reachable('index');
  for (const name of ['inventory', 'navigation', 'matching', 'reporting', 'workflow', 'layout', 'schema', 'text', 'geometry', 'demo-data']) {
    assert(graph.has(name), `public entry should include ${name}`);
  }
  for (const priv of ['verification', 'service', 'adapters', 'demo-private', 'server', 'fixtures']) {
    assert(!graph.has(priv), `public entry must not reach ${priv}; reachable: ${[...graph].join(', ')}`);
  }
  const server = reachable('server');
  for (const priv of ['verification', 'service', 'adapters', 'demo-private']) assert(server.has(priv), `server entry should include ${priv}`);
});
