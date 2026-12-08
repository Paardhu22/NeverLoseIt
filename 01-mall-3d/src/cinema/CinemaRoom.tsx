/**
 * 3D cinema auditorium shell adapted from Codrops CinemaSeatPreview (MIT License).
 * Copyright (c) 2009 - 2026 Codrops (https://github.com/codrops/CinemaSeatPreview)
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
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
  moviePlaying: boolean;
  videoUrl?: string;
};

export function CinemaRoom({
  layout,
  activeZoneId,
  moviePlaying,
  videoUrl,
}: CinemaRoomProps) {
  const screenLightRef = useRef<THREE.PointLight>(null);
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

  // Lightweight procedural animated movie canvas (or optional validated videoUrl texture)
  const screenMedia = useMemo(() => {
    if (typeof document === 'undefined') return null;

    const safeVideoUrl =
      typeof videoUrl === 'string' &&
      (/^https?:\/\//i.test(videoUrl) || /^blob:/i.test(videoUrl) || videoUrl.startsWith('/'))
        ? videoUrl
        : undefined;

    if (safeVideoUrl) {
      const video = document.createElement('video');
      video.src = safeVideoUrl;
      video.crossOrigin = 'anonymous';
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      const texture = new THREE.VideoTexture(video);
      texture.colorSpace = THREE.SRGBColorSpace;
      return { kind: 'video' as const, video, texture };
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { kind: 'canvas' as const, canvas, ctx, texture };
  }, [videoUrl]);

  useEffect(() => {
    if (!screenMedia) return undefined;
    if (screenMedia.kind === 'video') {
      if (moviePlaying) {
        screenMedia.video.play().catch(() => {});
      } else {
        screenMedia.video.pause();
      }
    }
    return () => {
      if (screenMedia.kind === 'video') {
        screenMedia.video.pause();
      }
    };
  }, [screenMedia, moviePlaying]);

  useEffect(() => {
    return () => {
      if (screenMedia?.kind === 'video') {
        screenMedia.video.pause();
        screenMedia.video.removeAttribute('src');
        screenMedia.video.load();
      }
      screenMedia?.texture.dispose();
      screenGeo.dispose();
      maskingGeo.dispose();
      exitTex?.dispose();
      wallTex?.dispose();
    };
  }, [screenMedia, screenGeo, maskingGeo, exitTex, wallTex]);

  // Animate lightweight procedural IMAX reel & dynamic screen bounce light
  const frameAccumRef = useRef(0);
  const simTimeRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (moviePlaying) {
      simTimeRef.current += dt;
    }
    const t = simTimeRef.current;

    if (screenLightRef.current) {
      const hue = (0.56 + Math.sin(t * 0.25) * 0.14 + 1) % 1;
      screenLightRef.current.color.setHSL(hue, 0.55, 0.62);
      screenLightRef.current.intensity = moviePlaying
        ? 45 + Math.sin(t * 1.9) * 8
        : 22;
    }

    // Throttle procedural canvas redraw to ~24fps for smooth mobile performance
    if (screenMedia?.kind === 'canvas' && screenMedia.ctx) {
      frameAccumRef.current += dt;
      if (frameAccumRef.current < 1 / 24 && t > 0.05) return;
      frameAccumRef.current = 0;

      const ctx = screenMedia.ctx;
      const w = screenMedia.canvas.width;
      const h = screenMedia.canvas.height;

      // Cinematic deep nebula gradient
      const grad = ctx.createLinearGradient(
        0,
        0,
        w,
        h,
      );
      const shift = Math.sin(t * 0.35) * 28;
      grad.addColorStop(0, `hsl(${222 + shift}, 58%, 12%)`);
      grad.addColorStop(0.5, `hsl(${256 + shift}, 55%, 22%)`);
      grad.addColorStop(1, `hsl(${196 + shift}, 65%, 15%)`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Sweeping anamorphic light ribbons
      for (let i = 0; i < 4; i += 1) {
        const yBase = h * (0.25 + i * 0.17);
        ctx.beginPath();
        ctx.strokeStyle =
          i % 2 === 0
            ? 'rgba(56, 189, 248, 0.28)'
            : 'rgba(167, 139, 250, 0.25)';
        ctx.lineWidth = 3 + i;
        for (let x = 0; x <= w; x += 24) {
          const wave = Math.sin(x * 0.015 + t * (0.9 + i * 0.35) + i * 1.4) * 22;
          if (x === 0) ctx.moveTo(x, yBase + wave);
          else ctx.lineTo(x, yBase + wave);
        }
        ctx.stroke();
      }

      // Subtle floating starlight bokeh
      for (let i = 0; i < 18; i += 1) {
        const sx = ((i * 83 + t * (16 + (i % 5) * 6)) % (w + 40)) - 20;
        const sy = ((i * 47 + Math.sin(t * 0.8 + i) * 18) % h + h) % h;
        const r = 1.5 + (i % 3) * 1.2;
        ctx.fillStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle IMAX theater banner overlay
      ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.font = '700 28px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(layout.venueName.toUpperCase(), w / 2, h * 0.46);

      ctx.fillStyle = 'rgba(186, 230, 253, 0.78)';
      ctx.font = '600 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        moviePlaying
          ? 'INTERACTIVE RECOVERY MAP · SELECT YOUR SEAT'
          : 'PAUSED · SELECT YOUR SEAT TO LOCATE CHECKPOINT',
        w / 2,
        h * 0.62,
      );

      screenMedia.texture.needsUpdate = true;
    }
  });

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
      {/* Dynamic screen bounce light illuminating the seats & hall */}
      <pointLight
        ref={screenLightRef}
        position={[0, screenY, layout.screenZ + 3.5]}
        distance={layout.hallDepth * 1.5}
        decay={1.45}
        intensity={40}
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
        <meshBasicMaterial
          map={screenMedia?.texture ?? undefined}
          color={screenMedia ? '#ffffff' : '#1e293b'}
          toneMapped={false}
        />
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
          emissiveIntensity={moviePlaying ? 1.1 : 0.35}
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
          emissiveIntensity={moviePlaying ? 0.55 : 1.25}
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
