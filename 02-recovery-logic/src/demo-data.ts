// DEMO DATA ONLY. Seed layout for the demo path until Antigravity supplies the final Lexus layout.
// v0.2: stores and checkpoints are unchanged from v0.1; connectors were added so cross-floor routing works.
import type { Connector, FoundItem, Mall, Point } from './schema';

const FLOOR_COUNT = 4;

/**
 * One lift, one staircase and one escalator per floor, linked across floors (lift: every stop, so direct multi-floor
 * rides; stairs/escalator: adjacent floors). Shared by demoMall and the test fixtures.
 */
export function standardConnectors(level: number, floorCount: number, at: { lift: Point; stairs: Point; escalator: Point }): Connector[] {
  const f = `f${level}`;
  const others = (all: boolean) =>
    Array.from({ length: floorCount }, (_, i) => i + 1).filter(l => l !== level && (all || Math.abs(l - level) === 1));
  return [
    { id: `lift-a-${f}`, kind: 'lift', name: 'Lift A', floorId: f, position: at.lift, connectsTo: others(true).map(l => `lift-a-f${l}`) },
    { id: `stairs-a-${f}`, kind: 'stairs', name: 'Stairs A', floorId: f, position: at.stairs, connectsTo: others(false).map(l => `stairs-a-f${l}`) },
    { id: `escalator-a-${f}`, kind: 'escalator', name: 'Escalator A', floorId: f, position: at.escalator, connectsTo: others(false).map(l => `escalator-a-f${l}`) },
  ];
}

export const demoMall: Mall = {
  id: 'lexus', name: 'Lexus Mall', floors: Array.from({ length: FLOOR_COUNT }, (_, i) => ({
    id: `f${i + 1}`, label: `Floor ${i + 1}`, level: i + 1, width: 90, depth: 65,
    stores: i === 2 ? [{ id: 'rare-rabbit', name: 'Rare Rabbit', floorId: 'f3', center: { x: 18, z: 14 }, width: 12, depth: 10 }] : [],
    checkpoints: [1, 2].map(n => ({ id: `f${i + 1}-cp${n}`, name: `Checkpoint ${n}`, floorId: `f${i + 1}`, position: { x: n * 25, z: 30 } })),
    connectors: standardConnectors(i + 1, FLOOR_COUNT, { lift: { x: 80, z: 8 }, stairs: { x: 6, z: 56 }, escalator: { x: 70, z: 50 } }),
  })),
};

export const demoItems: FoundItem[] = [
  { id: 'demo-01', checkpointId: 'f2-cp1', category: 'phones', title: 'Black smartphone', foundAt: '2026-12-08T10:00:00+05:30', imageUrl: '/mock-items/black-smartphone.webp', status: 'available' },
  { id: 'demo-02', checkpointId: 'f2-cp1', category: 'bags', title: 'Brown handbag', foundAt: '2026-12-08T10:15:00+05:30', imageUrl: '/mock-items/brown-leather-handbag.webp', status: 'available' },
];
