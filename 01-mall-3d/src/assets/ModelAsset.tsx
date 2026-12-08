import { Component, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { ASSET_CATALOG, type AssetId } from './catalog';

// Cache measured local bounding-box pivot offsets once per unique GLB asset ID
const assetPivotOffsetCache = new Map<AssetId, [number, number, number]>();

export type ModelAssetProps = {
  id: AssetId;
  position?: [number, number, number];
  rotationY?: number;
  /** Uniform scale multiplier applied on top of catalog defaultScale (default 1). */
  scale?: number;
  /** Optional subtle colour tint blended onto mesh materials. */
  tint?: string;
  castShadow?: boolean;
  receiveShadow?: boolean;
};

type ErrProps = { fallback: ReactNode; children: ReactNode };
type ErrState = { failed: boolean };

class AssetErrorBoundary extends Component<ErrProps, ErrState> {
  state: ErrState = { failed: false };
  static getDerivedStateFromError(): ErrState {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function LoadedGlb({
  id,
  scale = 1,
  tint,
  castShadow = true,
  receiveShadow = true,
}: Omit<ModelAssetProps, 'position' | 'rotationY'>) {
  const meta = ASSET_CATALOG[id];
  const gltf = useGLTF(meta.url);

  const { scene, offset, clonedMaterials } = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const tintColor = tint ? new THREE.Color(tint) : null;
    const allocatedMaterials: THREE.Material[] = [];

    cloned.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = receiveShadow;
        if (tintColor && obj.material) {
          const applyTint = (mat: THREE.Material) => {
            const c = mat.clone();
            if ('color' in c && c.color instanceof THREE.Color) {
              c.color.lerp(tintColor, 0.28);
            }
            allocatedMaterials.push(c);
            return c;
          };
          obj.material = Array.isArray(obj.material)
            ? obj.material.map(applyTint)
            : applyTint(obj.material);
        }
      }
    });

    // Auto-center X/Z pivot and ground min.y flush to y = 0; compute once per AssetId.
    let cachedOffset = assetPivotOffsetCache.get(id);
    if (!cachedOffset) {
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const cx = Number.isFinite(box.min.x) ? (box.min.x + box.max.x) / 2 : 0;
      const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
      const cz = Number.isFinite(box.min.z) ? (box.min.z + box.max.z) / 2 : 0;
      cachedOffset = [-cx, -minY, -cz];
      assetPivotOffsetCache.set(id, cachedOffset);
    }

    return {
      scene: cloned,
      offset: cachedOffset,
      clonedMaterials: allocatedMaterials,
    };
  }, [id, gltf.scene, tint, castShadow, receiveShadow]);

  useEffect(() => {
    return () => {
      for (const mat of clonedMaterials) {
        mat.dispose();
      }
    };
  }, [clonedMaterials]);

  const finalScale = meta.defaultScale * scale;

  return (
    <primitive
      object={scene}
      scale={finalScale}
      position={[
        offset[0] * finalScale,
        offset[1] * finalScale,
        offset[2] * finalScale,
      ]}
    />
  );
}

function FallbackMarker({ id, scale = 1 }: { id: AssetId; scale?: number }) {
  const meta = ASSET_CATALOG[id];
  const r = Math.max(meta.footprintRadius * scale * 0.55, 0.22);
  return (
    <mesh position={[0, r * 0.55, 0]}>
      <boxGeometry args={[r * 1.3, r * 1.1, r * 1.3]} />
      <meshStandardMaterial color={meta.fallbackColor} roughness={0.78} />
    </mesh>
  );
}

export function ModelAsset({
  id,
  position = [0, 0, 0],
  rotationY = 0,
  scale = 1,
  tint,
  castShadow = true,
  receiveShadow = true,
}: ModelAssetProps) {
  const fallback = <FallbackMarker id={id} scale={scale} />;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <AssetErrorBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <LoadedGlb
            id={id}
            scale={scale}
            tint={tint}
            castShadow={castShadow}
            receiveShadow={receiveShadow}
          />
        </Suspense>
      </AssetErrorBoundary>
    </group>
  );
}

export function preloadMallAssets(ids?: AssetId[]): void {
  const list: AssetId[] = ids ?? [
    'benchCushion',
    'treeSmall',
    'treeSimple',
    'pottedPlant',
    'potLarge',
    'desk',
    'cashRegister',
    'clothingRack',
    'clothingTable',
    'mannequin',
    'loungeDesignSofa',
    'tableRound',
    'chairModern',
  ];
  for (const id of list) {
    const meta = ASSET_CATALOG[id];
    if (meta) {
      useGLTF.preload(meta.url);
    }
  }
}
