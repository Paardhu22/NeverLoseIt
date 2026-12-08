// Floor 2 interior decoration: self-contained React Three Fiber module. Renders INSIDE the floor group of the shared
// MallScene (floor-local metres, corner origin). It never edits the scene, stores or routes; it only adds meshes.
//
// Progressive detail:  overview  = concourse only (recovery desks, lounge)
//                      zoomed    = + the stores listed in `activeStoreIds` (e.g. nearest to the camera)
//                      selected  = + the `selectedStoreId` store (cutaway walls + full interior)
import { Component, Suspense, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { Mall } from '@never-lose-it/recovery-logic';
import { buildFloor2Layout } from './layout';
import type { FloorInput, Item, StoreInterior } from './layout';
import { mergeParts, shellParts } from './merge';
import type { Merged, Placed } from './merge';
import { accessoriesFor, partsFor } from './parts';
import type { Accessory } from './parts';
import { FLOOR2_MODEL_SPECS, accessorySpec } from './assets';
import type { FitSpec } from './assets';

import type { Identity, ItemKind } from './presets';
import { sampleTraffic } from './traffic';
import type { P } from './geo';

export type Floor2Detail = 'overview' | 'zoomed' | 'selected';
export type Floor2InteriorsProps = {
  /** The Floor 2 layout (a `PolygonFloor` from lexusMall works as is). */
  floor: FloorInput;
  /** Pass the mall to keep concourse props off real walking routes (samples the router once, after first paint). */
  mall?: Mall;
  /** Default: 'selected' when `selectedStoreId` is set, else 'overview'. */
  detail?: Floor2Detail;
  selectedStoreId?: string;
  /** Extra stores to render in full, e.g. those nearest the camera. */
  activeStoreIds?: string[];
  /** Optional GLB per item kind (e.g. from the shared asset library). Missing/failed assets fall back to procedural props. */
  assets?: Partial<Record<ItemKind, string>>;
  /** Draw low cutaway walls + coloured floor for rendered stores (default true). */
  cutaway?: boolean;
  /** Height of the floor deck surface. Default 0.06. */
  baseY?: number;
};


const CONCOURSE_IDENTITY: Identity = { floor: '#efeae0', wall: '#f4f1ea', accent: '#6d63e0', body: '#f1ede4', goods: ['#e0b8a0', '#a8c4d9', '#b9d3a8', '#d9c4e8'] };

// ---- shared materials ----
const MATERIALS = {
  opaque: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.3, roughness: 0.08, metalness: 0.1, depthWrite: false }),
};

function MergedMeshes({ placed, baseY, flat = false }: { placed: Placed[]; baseY: number; flat?: boolean }) {
  const merged = useMemo<Merged>(() => mergeParts(placed, baseY), [placed, baseY]);
  useEffect(() => () => { for (const g of Object.values(merged)) g?.dispose(); }, [merged]);
  return (
    <>
      {merged.opaque && <mesh geometry={merged.opaque} material={MATERIALS.opaque} castShadow={!flat} receiveShadow={!flat} />}
      {merged.glow && <mesh geometry={merged.glow} material={MATERIALS.glow} />}
      {merged.glass && <mesh geometry={merged.glass} material={MATERIALS.glass} renderOrder={2} />}
    </>
  );
}

const placedOf = (items: Item[], id: Identity): Placed[] => items.map(it => ({ parts: partsFor(it, id), x: it.x, z: it.z, rot: it.rot }));

// ---- desk signage (canvas text; no font downloads) ----
const signCache = new Map<string, THREE.CanvasTexture>();
function signTexture(text: string, bg: string): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const key = `${text}|${bg}`;
  let t = signCache.get(key);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const g = c.getContext('2d')!;
    g.fillStyle = bg; g.fillRect(0, 0, 512, 160);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = 54;
    do { g.font = `700 ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`; px -= 2; } while (g.measureText(text).width > 468 && px > 18);
    g.fillText(text, 256, 84);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    signCache.set(key, t);
  }
  return t;
}
const DESK_SIGN: Record<string, { text: string; bg: string }> = {
  hub: { text: 'RECOVERY HUB', bg: '#6d63e0' }, security: { text: 'LOST & FOUND', bg: '#2f8fbf' }, info: { text: 'INFO · LOST & FOUND', bg: '#d98a3d' }, wall: { text: 'LOST & FOUND', bg: '#d98a3d' },
};
function DeskSign({ item, baseY }: { item: Item; baseY: number }) {
  const s = DESK_SIGN[item.variant ?? 'info'] ?? DESK_SIGN.info!;
  const map = useMemo(() => signTexture(s.text, s.bg), [s.text, s.bg]);
  if (!map) return null;
  const wall = item.variant === 'wall';
  return (
    <group position={[item.x, baseY, item.z]} rotation={[0, item.rot, 0]}>
      <mesh position={wall ? [0, 1.55, -item.d / 2 + 0.03] : [0, item.h + 0.55, -item.d / 2 + 0.06]}>
        <planeGeometry args={wall ? [1.5, 0.47] : [item.w * 0.6, item.w * 0.6 * 0.3125]} />
        <meshBasicMaterial map={map} toneMapped={false} />
      </mesh>
    </group>
  );
}

// ---- optional GLB assets with procedural fallback ----
class AssetBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { /* swallow: a missing asset must never break the scene */ }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
/** Fit a loaded model to a real-world target (metres), centre it on X/Z and sit it on y=0. Mini Market models are untextured white, so `tint` colours them. */
function fitModel(scene: THREE.Object3D, spec: FitSpec, box3: { w: number; d: number; h: number }, tint?: string): THREE.Group {
  const root = scene.clone(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const sx = (spec.size ?? box3.w) / (size.x || 1), sy = (spec.size ?? box3.h) / (size.y || 1), sz = (spec.size ?? box3.d) / (size.z || 1);
  const k = spec.fit === 'w' ? sx : spec.fit === 'h' ? sy : spec.fit === 'd' ? sz : Math.min(box3.w / (size.x || 1), box3.d / (size.z || 1), box3.h / (size.y || 1));
  const wrap = new THREE.Group();
  root.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  wrap.add(root);
  wrap.scale.setScalar(k);
  const c = spec.tint && tint ? new THREE.Color(tint) : null;
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true; m.receiveShadow = true;
    if (c) {
      const tintOne = (mat: THREE.Material) => { const n = mat.clone() as THREE.MeshStandardMaterial; if (n.color) n.color.lerp(c, 0.8); return n; };
      m.material = Array.isArray(m.material) ? m.material.map(tintOne) : tintOne(m.material);
    }
  });
  return wrap;
}

function GlbItem({ spec, item, baseY, tint }: { spec: FitSpec; item: Item; baseY: number; tint?: string }) {
  const gltf = useGLTF(spec.url);
  const obj = useMemo(() => fitModel(gltf.scene, spec, item, tint), [gltf, spec, item, tint]);
  return <primitive object={obj} position={[item.x, baseY, item.z]} rotation={[0, item.rot, 0]} />;
}

/** Small shared-library props sitting on / around an item (desk monitor, lamp, stool…). Invisible if the model fails to load. */
function AccessoryModel({ acc, baseY }: { acc: Accessory; baseY: number }) {
  const spec = accessorySpec(acc.asset)!;
  const gltf = useGLTF(spec.url);
  const obj = useMemo(() => fitModel(gltf.scene, { ...spec, size: acc.size }, { w: acc.size, d: acc.size, h: acc.size }, acc.tint), [gltf, spec, acc]);
  return <primitive object={obj} position={[acc.x, baseY + acc.y, acc.z]} rotation={[0, acc.ry ?? 0, 0]} />;
}
function Accessories({ item, identity, baseY }: { item: Item; identity: Identity; baseY: number }) {
  const list = useMemo(() => accessoriesFor(item, identity).filter(a => accessorySpec(a.asset)), [item, identity]);
  if (!list.length) return null;
  return (
    <group position={[item.x, 0, item.z]} rotation={[0, item.rot, 0]}>
      {list.map((a, i) => (
        <AssetBoundary key={i} fallback={null}><Suspense fallback={null}><AccessoryModel acc={a} baseY={baseY} /></Suspense></AssetBoundary>
      ))}
    </group>
  );
}

function ItemSet({ items, identity, assets, baseY }: { items: Item[]; identity: Identity; assets?: Floor2InteriorsProps['assets']; baseY: number }) {
  const specFor = (kind: ItemKind): FitSpec | undefined => {
    // Our fitted specs win (real-world sizes); a host-supplied URL only fills kinds we have no spec for.
    const own = FLOOR2_MODEL_SPECS[kind]?.[0];
    if (own) return own;
    const override = assets?.[kind];
    return override ? { url: override, fit: 'contain' } : undefined;
  };
  const { withAsset, plain } = useMemo(() => {
    const w: { it: Item; spec: FitSpec }[] = [], p: Item[] = [];
    for (const it of items) { const spec = specFor(it.kind); if (spec) w.push({ it, spec }); else p.push(it); }
    return { withAsset: w, plain: p };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, assets]);
  const placed = useMemo(() => placedOf(plain, identity), [plain, identity]);
  return (
    <>
      <MergedMeshes placed={placed} baseY={baseY} />
      {withAsset.map(({ it, spec }) => (
        <AssetBoundary key={it.id} fallback={<MergedMeshes placed={placedOf([it], identity)} baseY={baseY} />}>
          <Suspense fallback={<MergedMeshes placed={placedOf([it], identity)} baseY={baseY} />}>
            <GlbItem spec={spec} item={it} baseY={baseY} tint={identity.accent} />
          </Suspense>
        </AssetBoundary>
      ))}
    </>
  );
}

/** Brand name lying on the floor just inside the doorway, upright for the default isometric/top camera. */
function FloorDecal({ sign, color, baseY }: { sign: NonNullable<StoreInterior['sign']>; color: string; baseY: number }) {
  const map = useMemo(() => signTexture(sign.text.toUpperCase(), color), [sign.text, color]);
  if (!map) return null;
  return (
    <mesh position={[sign.x, baseY + 0.032, sign.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[sign.w, sign.w * 0.3125]} />
      <meshBasicMaterial map={map} toneMapped={false} transparent opacity={0.92} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
    </mesh>
  );
}

// ---- one store ----
function StoreInteriorView({ interior, cutaway, assets, baseY }: { interior: StoreInterior; cutaway: boolean; assets?: Floor2InteriorsProps['assets']; baseY: number }) {
  const { polygon, identity, frontage } = interior;
  const floorGeo = useMemo(() => {
    const shape = new THREE.Shape();
    polygon.forEach((p, i) => (i === 0 ? shape.moveTo(p.x, -p.z) : shape.lineTo(p.x, -p.z)));
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }, [polygon]);
  useEffect(() => () => floorGeo.dispose(), [floorGeo]);
  const shell = useMemo<Placed[]>(
    () => (cutaway ? [{ parts: shellParts(polygon, frontage.opening, frontage.edge, identity.wall, identity.accent), x: 0, z: 0, rot: 0 }] : []),
    [cutaway, polygon, frontage, identity],
  );
  const floorColor = useMemo(() => '#' + new THREE.Color(identity.floor).lerp(new THREE.Color(identity.accent), 0.22).getHexString(), [identity]);
  const decorPlaced = useMemo(() => placedOf(interior.decor, identity), [interior.decor, identity]);
  return (
    <group>
      {cutaway && (
        <mesh geometry={floorGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, baseY + 0.004, 0]} receiveShadow>
          <meshStandardMaterial color={floorColor} roughness={0.9} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} side={THREE.DoubleSide} />
        </mesh>
      )}
      {shell.length > 0 && <MergedMeshes placed={shell} baseY={baseY} />}
      <MergedMeshes placed={decorPlaced} baseY={baseY} flat />
      {interior.sign && <FloorDecal sign={interior.sign} color={identity.accent} baseY={baseY} />}
      <ItemSet items={interior.items} identity={identity} assets={assets} baseY={baseY} />
    </group>
  );
}

export function Floor2Interiors({ floor, mall, detail, selectedStoreId, activeStoreIds, assets, cutaway = true, baseY = 0.06 }: Floor2InteriorsProps) {
  const level: Floor2Detail = detail ?? (selectedStoreId ? 'selected' : 'overview');
  const [traffic, setTraffic] = useState<P[] | undefined>(undefined);

  // Sample real walking routes once, after the first paint, so the concourse props appear without blocking the frame.
  useEffect(() => {
    if (!mall) { setTraffic([]); return; }
    let live = true;
    const h = setTimeout(() => { if (live) setTraffic(sampleTraffic(mall, floor.id)); }, 30);
    return () => { live = false; clearTimeout(h); };
  }, [mall, floor.id]);

  const storeLayout = useMemo(() => buildFloor2Layout(floor, { only: 'stores' }).stores, [floor]);
  const concourse = useMemo(() => (traffic ? buildFloor2Layout(floor, { traffic, only: 'concourse' }).concourse : []), [floor, traffic]);

  const rendered = useMemo(() => {
    const ids = new Set<string>(level === 'overview' ? [] : activeStoreIds ?? []);
    if (level === 'selected' && selectedStoreId) ids.add(selectedStoreId);
    return [...ids].map(id => storeLayout[id]).filter((s): s is StoreInterior => !!s);
  }, [level, activeStoreIds, selectedStoreId, storeLayout]);

  return (
    <group name="floor-2-interiors">
      {concourse.length > 0 && <ItemSet items={concourse} identity={CONCOURSE_IDENTITY} assets={assets} baseY={baseY} />}
      {concourse.filter(i => i.kind === 'recovery-desk').map(i => <DeskSign key={i.id} item={i} baseY={baseY} />)}
      {concourse.filter(i => i.kind === 'recovery-desk').map(i => <Accessories key={i.id} item={i} identity={CONCOURSE_IDENTITY} baseY={baseY} />)}
      {rendered.map(s => <StoreInteriorView key={s.storeId} interior={s} cutaway={cutaway} assets={assets} baseY={baseY} />)}
    </group>
  );
}


