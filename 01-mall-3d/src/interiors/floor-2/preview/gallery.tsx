// Dev-only: renders every shared catalog asset on a grid and prints its real size (metres, after defaultScale).
import { createRoot } from 'react-dom/client';
import { Suspense, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { ASSET_CATALOG, ModelAsset } from '../../../assets';
import type { AssetId } from '../../../assets';

const ids = Object.keys(ASSET_CATALOG) as AssetId[];
const COLS = 8, GAP = 3.4;
const pos = (i: number): [number, number, number] => [(i % COLS) * GAP, 0, Math.floor(i / COLS) * GAP];

function Measure({ id, onSize }: { id: AssetId; onSize: (id: string, s: string) => void }) {
  const m = ASSET_CATALOG[id];
  const g = useGLTF(m.url);
  useEffect(() => {
    const b = new THREE.Box3().setFromObject(g.scene), s = b.getSize(new THREE.Vector3()).multiplyScalar(m.defaultScale);
    onSize(id, `${s.x.toFixed(2)}x${s.y.toFixed(2)}x${s.z.toFixed(2)}`);
  }, [g, id, m, onSize]);
  return null;
}
const out: Record<string, string> = {};
function show() { (document.getElementById('out') as HTMLElement).textContent = ids.map((id, i) => `${i % COLS},${Math.floor(i / COLS)} ${id} ${out[id] ?? ''}`).join('\n'); }
const record = (id: string, s: string) => { out[id] = s; show(); };

createRoot(document.getElementById('root')!).render(
  <Canvas camera={{ position: [13, 26, 30], fov: 40 }}>
    <color attach="background" args={['#222']} />
    <ambientLight intensity={1.1} /><directionalLight position={[10, 30, 20]} intensity={2} />
    <Suspense fallback={null}>{ids.map((id, i) => <group key={id} position={pos(i)}><ModelAsset id={id} /><Suspense fallback={null}><Measure id={id} onSize={record} /></Suspense></group>)}</Suspense>
    <OrbitControls target={[13, 0, 10]} />
  </Canvas>,
);
