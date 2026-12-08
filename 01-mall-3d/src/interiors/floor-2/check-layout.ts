// Essential layout verification for Floor 2 (run from 02-recovery-logic so the TS resolver hook is available):
//   node --import ../02-recovery-logic/test/register.mjs 01-mall-3d/src/interiors/floor-2/check-layout.ts
// Builds the layout for the real lexusMall Floor 2, validates every placement, then uses the real router to prove no
// route on Floor 2 passes through a concourse prop.
import { buildNavGraph, findRoute } from '../../../../02-recovery-logic/src/index';
import { lexusMall } from '../../lexusMall';
import { boxesOverlap } from './geo';
import type { Box } from './geo';
import { buildFloor2Layout, validateFloor2Layout } from './layout';
import { sampleTraffic } from './traffic';

let failures = 0;
const fail = (m: string) => { failures++; console.log('FAIL', m); };
const floor = lexusMall.floors.find(f => f.id === 'f2')!;
const t0 = Date.now();
const traffic = sampleTraffic(lexusMall, 'f2');
const trafficMs = Date.now() - t0;
const layout = buildFloor2Layout(floor, { traffic });
console.log(`traffic samples: ${traffic.length} points in ${trafficMs} ms; layout warnings: ${JSON.stringify(layout.warnings)}`);
for (const w of layout.warnings) fail(w);

for (const p of validateFloor2Layout(floor, layout)) fail(p);

const kinds = new Map<string, number>();
for (const si of Object.values(layout.stores)) {
  const c = new Map<string, number>();
  for (const it of si.items) c.set(it.kind, (c.get(it.kind) ?? 0) + 1);
  for (const [k, v] of c) kinds.set(k, (kinds.get(k) ?? 0) + v);
  console.log(`${si.storeId.padEnd(16)} ${si.archetype.padEnd(11)} ${String(si.items.length).padStart(3)} items  ${[...c].map(([k, v]) => `${k}×${v}`).join(' ')}`);
  if (si.items.length < 6) fail(`${si.storeId} has only ${si.items.length} items`);
}
console.log(`concourse: ${layout.concourse.map(i => i.id.replace('f2:', '')).join(', ')}`);
if (!layout.concourse.some(i => i.kind === 'recovery-desk')) fail('no recovery desks placed');
for (const cp of floor.checkpoints) if (!layout.concourse.some(i => i.id === `f2:desk:${cp.id}`)) fail(`no desk for ${cp.id}`);

// Routes: sample every Floor 2 segment and make sure it keeps 0.3 m clear of every concourse prop.
const graph = buildNavGraph(lexusMall);
const props: Box[] = layout.concourse;
let checked = 0;
const probe = (a: { x: number; z: number }, b: { x: number; z: number }, label: string) => {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(len / 0.1));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt: Box = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, w: 0.01, d: 0.01, rot: 0 };
    for (const pr of props) if (boxesOverlap(pt, pr, 0.3, 0)) { fail(`${label} passes through/next to a prop at (${pt.x.toFixed(1)}, ${pt.z.toFixed(1)})`); return; }
  }
};
const allCps = lexusMall.floors.flatMap(f => f.checkpoints);
const origins = [
  ...allCps.map(c => ({ checkpointId: c.id }) as const),
  ...floor.stores.map(s => ({ storeId: s.id }) as const),
  ...lexusMall.floors.flatMap(f => f.connectors.map(c => ({ floorId: f.id, point: c.position }) as const)),
];
for (const from of origins) {
  for (const cp of allCps) {
    for (const accessible of [false, true]) {
      const r = findRoute(graph, from, cp.id, { accessible });
      if (!r.ok) continue;
      for (const seg of r.value.segments) {
        if (seg.floorId !== 'f2') continue;
        for (let i = 1; i < seg.points.length; i++) probe(seg.points[i - 1]!, seg.points[i]!, `${JSON.stringify(from)}->${cp.id}`);
        checked++;
      }
    }
  }
}
console.log(`\nroutes with Floor 2 segments checked: ${checked}; total items in stores: ${Object.values(layout.stores).reduce((n, s) => n + s.items.length, 0)}`);
console.log(failures ? `${failures} FAILURE(S)` : 'ALL CHECKS PASSED');
if (failures) throw new Error('layout checks failed');
