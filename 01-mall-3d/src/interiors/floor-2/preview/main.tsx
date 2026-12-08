// Dev-only preview of the Floor 2 interiors on the real lexusMall layout (not part of the package exports).
// URL params: ?store=f2-sony  ?all=1 (render every store)  ?cam=x,y,z&target=x,y,z  ?assets=1 (GLB pipeline test)
import { createRoot } from 'react-dom/client';
import { useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { lexusMall } from '../../../lexusMall';
import { getFloorBoundary, getStorePolygon } from '../../../geometry';
import { Floor2Interiors } from '../index';
import type { ItemKind } from '../presets';

const floor = lexusMall.floors.find(f => f.id === 'f2')!;
const q = new URLSearchParams(location.search);
const vec = (s: string | null, d: [number, number, number]): [number, number, number] => (s ? (s.split(',').map(Number) as [number, number, number]) : d);

function shape(poly: { x: number; z: number }[]) {
  const s = new THREE.Shape();
  poly.forEach((p, i) => (i ? s.lineTo(p.x, -p.z) : s.moveTo(p.x, -p.z)));
  s.closePath();
  return s;
}

function Deck() {
  const geo = useMemo(() => { const g = new THREE.ExtrudeGeometry(shape(getFloorBoundary(floor)), { depth: 0.06, bevelEnabled: false }); g.rotateX(-Math.PI / 2); return g; }, []);
  return <mesh geometry={geo} position={[0, -0.02, 0]} receiveShadow><meshStandardMaterial color="#f7f4ed" roughness={0.86} /></mesh>;
}
/** Stand-in for StoreMesh: a low translucent block for stores that are NOT rendered in detail. */
function Blocks({ hide }: { hide: Set<string> }) {
  return <>{floor.stores.filter(s => !hide.has(s.id)).map(s => {
    const g = new THREE.ExtrudeGeometry(shape(getStorePolygon(s)), { depth: 1.3, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
    return <mesh key={s.id} geometry={g} position={[0, 0.03, 0]}><meshStandardMaterial color="#f0dccb" roughness={0.7} /></mesh>;
  })}</>;
}

function App() {
  const [store, setStore] = useState(q.get('store') ?? '');
  const all = q.get('all') === '1';
  const hide = useMemo(() => new Set(all ? floor.stores.map(s => s.id) : store ? [store] : []), [all, store]);
  const [assets, setAssets] = useState<Partial<Record<ItemKind, string>> | undefined>();
  useEffect(() => {
    if (q.get('assets') !== '1') return;
    // GLB pipeline test: export a tiny scene to a blob URL and use it as the 'plant' asset.
    import('three/examples/jsm/exporters/GLTFExporter.js').then(({ GLTFExporter }) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: '#ff5fa2' }));
      new GLTFExporter().parse(m, r => setAssets({ plant: URL.createObjectURL(new Blob([r as ArrayBuffer], { type: 'model/gltf-binary' })) }), console.error, { binary: true });
    });
  }, []);
  const cam = vec(q.get('cam'), store ? [floor.stores.find(s => s.id === store)!.center.x, 22, floor.stores.find(s => s.id === store)!.center.z + 16] : [45, 85, 85]);
  const target = vec(q.get('target'), store ? [floor.stores.find(s => s.id === store)!.center.x, 0, floor.stores.find(s => s.id === store)!.center.z] : [45, 0, 32]);
  return (
    <>
      <div id="ui">
        <select value={store} onChange={e => setStore(e.target.value)}><option value="">overview</option>{floor.stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <button onClick={() => (location.search = '?all=1')}>all stores</button>
      </div>
      <Canvas shadows camera={{ position: cam, fov: 38, near: 0.1, far: 500 }} gl={{ antialias: true, preserveDrawingBuffer: true }}>
        <color attach="background" args={['#000000']} />
        <ambientLight intensity={0.85} />
        <directionalLight position={[60, 90, 40]} intensity={1.7} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-70} shadow-camera-right={70} shadow-camera-top={70} shadow-camera-bottom={-70} />
        <Deck />
        <Blocks hide={hide} />
        {floor.checkpoints.map(c => <mesh key={c.id} position={[c.position.x, 0.25, c.position.z]}><sphereGeometry args={[0.35, 16, 12]} /><meshBasicMaterial color="#ff3b6b" /></mesh>)}
        {floor.connectors.map(c => <mesh key={c.id} position={[c.position.x, 0.2, c.position.z]}><cylinderGeometry args={[0.6, 0.6, 0.3, 16]} /><meshBasicMaterial color="#3bb0ff" /></mesh>)}
        <Floor2Interiors floor={floor} mall={lexusMall} detail={store ? 'selected' : all ? 'zoomed' : 'overview'} selectedStoreId={store || undefined} activeStoreIds={all ? floor.stores.map(s => s.id) : undefined} assets={assets} />
        <OrbitControls target={target} makeDefault />
      </Canvas>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
