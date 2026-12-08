/**
 * 3D cinema auditorium shell adapted from Codrops CinemaSeatPreview (MIT License).
 * Copyright (c) 2009 - 2026 Codrops (https://github.com/codrops/CinemaSeatPreview)
 */
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CinemaLayout, CinemaZoneId } from './types';

function createCurvedScreenGeometry(
  width: number,
  height: number,
  radius: number,
  segments = 48,
): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height, segments, 1);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const angle = pos.getX(i) / radius;
    pos.setXYZ(
      i,
      radius * Math.sin(angle),
      pos.getY(i),
      radius - radius * Math.cos(angle),
    );
  }
  geometry.computeVertexNormals();
  return geometry;
}

function createExitTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#0c8a3e';
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = '#eafff1';
  ctx.font = '700 56px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', 128, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAcousticWallTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#151822';
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = '#1e2230';
    ctx.fillRect(x + 2, 0, 10, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export type CinemaRoomProps = {
  layout: CinemaLayout;
  activeZoneId?: CinemaZoneId | null;
};

export function CinemaRoom({
  layout,
  activeZoneId,
}: CinemaRoomProps) {
  const stepLightsRef = useRef<THREE.InstancedMesh>(null);
  const downlightsRef = useRef<THREE.InstancedMesh>(null);

  const ceilingY = Math.max(layout.rearDeckY + 6.4, layout.screenHeight + 3.2);
  const halfW = layout.hallWidth / 2;
  const screenY = layout.screenHeight / 2 + 1.45;
  const screenRadius = Math.max(layout.screenWidth * 1.9, 34);

  const screenGeo = useMemo(
    () => createCurvedScreenGeometry(layout.screenWidth, layout.screenHeight, screenRadius),
    [layout.screenWidth, layout.screenHeight, screenRadius],
  );
  const maskingGeo = useMemo(
    () =>
      createCurvedScreenGeometry(
        layout.screenWidth + 1.1,
        layout.screenHeight + 1.1,
        screenRadius,
      ),
    [layout.screenWidth, layout.screenHeight, screenRadius],
  );

  const exitTex = useMemo(() => createExitTexture(), []);
  const wallTex = useMemo(() => createAcousticWallTexture(), []);

  useEffect(() => {
    return () => {
      screenGeo.dispose();
      maskingGeo.dispose();
      exitTex?.dispose();
      wallTex?.dispose();
    };
  }, [screenGeo, maskingGeo, exitTex, wallTex]);


  // Amber step lights along both sides of all 3 vertical aisles (Codrops room.js motif)
  const stepLightPositions = useMemo(() => {
    const out: Array<[number, number, number]> = [];
    const aisleXs = [
      layout.leftAisleX,
      layout.centerAisleX,
      layout.rightAisleX,
    ];
    for (const ax of aisleXs) {
      const halfAisle =
        ax === layout.centerAisleX
          ? layout.centerAisleWidth / 2 - 0.14
          : layout.sideAisleWidth / 2 - 0.14;
      for (let row = 0; row < layout.rows; row += 1) {
        const z = layout.firstRowZ + row * layout.rowPitch - layout.rowPitch * 0.48;
        const y = row * layout.rowRise + 0.06;
        out.push([ax - halfAisle, y, z]);
        out.push([ax + halfAisle, y, z]);
      }
    }
    return out;
  }, [layout]);

  useEffect(() => {
    const mesh = stepLightsRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    stepLightPositions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [stepLightPositions]);

  // Ceiling downlight fixtures
  const downlightPositions = useMemo(() => {
    const out: Array<[number, number, number]> = [];
    const xs = [-halfW * 0.62, -halfW * 0.22, halfW * 0.22, halfW * 0.62];
    const zs = [5, 11, 17, 23, layout.rearCrossAisleZ];
    for (const x of xs) {
      for (const z of zs) out.push([x, ceilingY - 0.04, z]);
    }
    return out;
  }, [halfW, ceilingY, layout.rearCrossAisleZ]);

  useEffect(() => {
    const mesh = downlightsRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    downlightPositions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [downlightPositions]);

  // Zone highlight floor overlays under each of the 4 seat quadrants
  const zoneOverlays = useMemo(() => {
    return layout.zones.map((zone) => {
      const zoneSeats = layout.seats.filter((s) => s.zoneId === zone.id);
      if (zoneSeats.length === 0) return null;
      let minX = Infinity;
      let maxX = -Infinity;
      for (const s of zoneSeats) {
        minX = Math.min(minX, s.position.x);
        maxX = Math.max(maxX, s.position.x);
      }
      const width = maxX - minX + layout.seatPitch * 0.92;
      const cx = (minX + maxX) / 2;
      return { zone, cx, width };
    });
  }, [layout]);

  const frontExitZ = layout.frontCrossAisleZ;
  const rearExitZ = layout.rearCrossAisleZ;

  return (
    <group>
      {/* Soft fill light from the screen end of the hall */}
      <pointLight
        position={[0, screenY, layout.screenZ + 3.5]}
        distance={layout.hallDepth * 1.5}
        decay={1.45}
        intensity={22}
        color="#60a5fa"
      />

      {/* Base front promenade floor */}
      <mesh
        position={[0, -0.15, layout.firstRowZ / 2]}
      >
        <boxGeometry args={[layout.hallWidth, 0.3, layout.firstRowZ + 1.2]} />
        <meshStandardMaterial color="#161924" roughness={0.85} />
      </mesh>

      {/* Low stage apron beneath screen + warm LED edge strip (Codrops room.js) */}
      <mesh position={[0, 0.28, layout.screenZ + 0.55]}>
        <boxGeometry args={[layout.screenWidth + 0.8, 0.56, 2.2]} />
        <meshStandardMaterial color="#11141d" roughness={0.75} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.52, layout.screenZ + 1.66]}>
        <boxGeometry args={[layout.screenWidth + 0.8, 0.04, 0.04]} />
        <meshStandardMaterial
          color="#fb923c"
          emissive="#fb923c"
          emissiveIntensity={0.85}
        />
      </mesh>

      {/* Stadium-raked seating risers (one terraced tier per row) */}
      {Array.from({ length: layout.rows }).map((_, row) => {
        const yTop = row * layout.rowRise;
        const height = Math.max(yTop + 0.3, 0.3);
        const zCenter = layout.firstRowZ + row * layout.rowPitch;
        return (
          <mesh
            key={`riser-${row}`}
            position={[0, yTop - height / 2, zCenter]}
          >
            <boxGeometry args={[layout.hallWidth, height, layout.rowPitch + 0.04]} />
            <meshStandardMaterial
              color={row % 2 === 0 ? '#181c28' : '#1b202e'}
              roughness={0.88}
            />
          </mesh>
        );
      })}

      {/* Rear upper concourse deck behind final row */}
      <mesh
        position={[
          0,
          layout.rearDeckY / 2 - 0.15,
          layout.rearCrossAisleZ + 0.85,
        ]}
      >
        <boxGeometry
          args={[
            layout.hallWidth,
            layout.rearDeckY + 0.3,
            layout.hallDepth - (layout.firstRowZ + (layout.rows - 0.5) * layout.rowPitch) + 0.6,
          ]}
        />
        <meshStandardMaterial color="#171b27" roughness={0.85} />
      </mesh>

      {/* Colour-coded recovery zone floor edge strips per row */}
      {zoneOverlays.map((entry) => {
        if (!entry) return null;
        const { zone, cx, width } = entry;
        const isZoneActive = activeZoneId === zone.id;
        return Array.from({ length: zone.rowEnd - zone.rowStart + 1 }).map((_, idx) => {
          const row = zone.rowStart + idx;
          const z = layout.firstRowZ + row * layout.rowPitch - layout.rowPitch * 0.44;
          const y = row * layout.rowRise + 0.015;
          return (
            <mesh
              key={`zstrip-${zone.id}-${row}`}
              position={[cx, y, z]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[width, isZoneActive ? 0.18 : 0.08]} />
              <meshBasicMaterial
                color={isZoneActive ? zone.glowColor : zone.color}
                transparent
                opacity={isZoneActive ? 0.88 : 0.28}
                depthWrite={false}
              />
            </mesh>
          );
        });
      })}

      {/* Amber aisle step LEDs */}
      <instancedMesh
        ref={stepLightsRef}
        args={[undefined, undefined, stepLightPositions.length]}
      >
        <boxGeometry args={[0.14, 0.035, 0.04]} />
        <meshStandardMaterial
          color="#fbbf24"
          emissive="#f59e0b"
          emissiveIntensity={1.6}
        />
      </instancedMesh>

      {/* Curved IMAX screen & dark acoustic masking frame */}
      <mesh
        geometry={maskingGeo}
        position={[0, screenY, layout.screenZ - 0.06]}
      >
        <meshStandardMaterial color="#090b10" roughness={0.95} />
      </mesh>
      <mesh
        geometry={screenGeo}
        position={[0, screenY, layout.screenZ]}
      >
        {/* Plain black screen: nothing is projected. */}
        <meshBasicMaterial color="#000000" toneMapped={false} />
      </mesh>

      {/* Acoustic slatted walls (left, right, rear, front) */}
      <mesh position={[-halfW, ceilingY / 2, layout.hallDepth / 2]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[layout.hallDepth, ceilingY]} />
        <meshStandardMaterial
          color="#202434"
          map={wallTex ?? undefined}
          roughness={0.85}
        />
      </mesh>
      <mesh position={[halfW, ceilingY / 2, layout.hallDepth / 2]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[layout.hallDepth, ceilingY]} />
        <meshStandardMaterial
          color="#202434"
          map={wallTex ?? undefined}
          roughness={0.85}
        />
      </mesh>
      <mesh position={[0, ceilingY / 2, layout.hallDepth]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[layout.hallWidth, ceilingY]} />
        <meshStandardMaterial color="#181c28" roughness={0.88} />
      </mesh>
      <mesh position={[0, ceilingY / 2, 0.1]}>
        <planeGeometry args={[layout.hallWidth, ceilingY]} />
        <meshStandardMaterial color="#0d1018" roughness={0.95} />
      </mesh>

      {/* Rear projection booth window */}
      <mesh position={[0, ceilingY - 1.6, layout.hallDepth - 0.06]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[2.8, 0.9]} />
        <meshStandardMaterial
          color="#bae6fd"
          emissive="#38bdf8"
          emissiveIntensity={0.35}
        />
      </mesh>

      {/* Subtle dark ceiling (visible only from inside Seat POV, transparent from overhead via FrontSide) */}
      <mesh position={[0, ceilingY, layout.hallDepth / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <planeGeometry args={[layout.hallWidth, layout.hallDepth]} />
        <meshStandardMaterial color="#0e111a" roughness={0.95} />
      </mesh>

      {/* Recessed ceiling downlights */}
      <instancedMesh
        ref={downlightsRef}
        args={[undefined, undefined, downlightPositions.length]}
      >
        <cylinderGeometry args={[0.18, 0.18, 0.04, 16]} />
        <meshStandardMaterial
          color="#fde68a"
          emissive="#fbbf24"
          emissiveIntensity={1.25}
        />
      </instancedMesh>

      {/* Side exit doors & glowing green EXIT signs — clear of corner recovery checkpoints */}
      {[
        { x: -halfW + 0.05, y: 0, z: frontExitZ, rotY: Math.PI / 2 },
        { x: halfW - 0.05, y: 0, z: frontExitZ, rotY: -Math.PI / 2 },
        { x: -halfW + 0.05, y: layout.rearDeckY, z: rearExitZ, rotY: Math.PI / 2 },
        { x: halfW - 0.05, y: layout.rearDeckY, z: rearExitZ, rotY: -Math.PI / 2 },
      ].map((door, idx) => (
        <group key={`exit-${idx}`} position={[door.x, door.y, door.z]} rotation={[0, door.rotY, 0]}>
          <mesh position={[0, 1.15, 0]}>
            <planeGeometry args={[1.45, 2.3]} />
            <meshStandardMaterial color="#11141e" roughness={0.7} />
          </mesh>
          <mesh position={[0, 2.58, 0.02]}>
            <planeGeometry args={[0.72, 0.28]} />
            <meshBasicMaterial
              map={exitTex ?? undefined}
              color="#34d399"
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}
