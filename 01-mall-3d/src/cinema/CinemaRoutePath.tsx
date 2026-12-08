import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { computeCinemaPathLength, sampleCinemaPolyline } from './layout';
import type { CinemaRoute } from './types';

export type CinemaRoutePathProps = {
  route: CinemaRoute;
  color: string;
  playing: boolean;
};

const ELEVATION = 0.24;
const PULSE_COUNT = 6;

type Seg3D = {
  mid: THREE.Vector3;
  quat: THREE.Quaternion;
  length: number;
};

/**
 * Animated 3D walkable aisle route ribbon strictly following row legroom lanes,
 * stepped vertical aisles, and front/rear cross-aisles to the corner checkpoint.
 */
export function CinemaRoutePath({ route, color, playing }: CinemaRoutePathProps) {
  const navOrbRef = useRef<THREE.Mesh>(null);
  const pulseRefs = useRef<Array<THREE.Mesh | null>>([]);
  const progressRef = useRef(0);

  const points = route.points;
  const totalLen = useMemo(() => computeCinemaPathLength(points), [points]);

  const segments = useMemo<Seg3D[]>(() => {
    const out: Seg3D[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 1; i < points.length; i += 1) {
      const a = new THREE.Vector3(points[i - 1].x, points[i - 1].y + ELEVATION, points[i - 1].z);
      const b = new THREE.Vector3(points[i].x, points[i].y + ELEVATION, points[i].z);
      const dir = new THREE.Vector3().subVectors(b, a);
      const length = dir.length();
      if (length < 1e-4) continue;
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize());
      out.push({ mid, quat, length });
    }
    return out;
  }, [points]);

  useFrame((state, delta) => {
    if (points.length < 2 || totalLen <= 1e-4) return;
    const dt = Math.min(delta, 0.05);
    const duration = Math.max(totalLen / 7.5, 2.2);

    if (playing) {
      progressRef.current = (progressRef.current + dt / duration) % 1.16;
    }

    const activeT = Math.min(progressRef.current, 1);
    const nav = sampleCinemaPolyline(points, activeT);

    if (navOrbRef.current) {
      navOrbRef.current.position.set(
        nav.point.x,
        nav.point.y + ELEVATION + 0.34 + Math.sin(state.clock.elapsedTime * 5) * 0.08,
        nav.point.z,
      );
    }

    const flow = (state.clock.elapsedTime * (playing ? 0.38 : 0)) % 1;
    for (let i = 0; i < PULSE_COUNT; i += 1) {
      const mesh = pulseRefs.current[i];
      if (!mesh) continue;
      const sample = sampleCinemaPolyline(points, (i / PULSE_COUNT + flow) % 1);
      mesh.position.set(sample.point.x, sample.point.y + ELEVATION + 0.12, sample.point.z);
      mesh.rotation.set(Math.PI / 2, 0, -sample.yaw);
    }
  });

  if (points.length < 2) return null;

  return (
    <group>
      {/* Glowing aisle path tubes */}
      {segments.map((seg, idx) => (
        <mesh key={`cseg-${idx}`} position={seg.mid} quaternion={seg.quat}>
          <cylinderGeometry args={[0.14, 0.14, seg.length, 10]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={1.35}
            roughness={0.18}
          />
        </mesh>
      ))}

      {/* Smooth spheres at every corner/step vertex */}
      {points.map((pt, idx) => (
        <mesh key={`cpt-${idx}`} position={[pt.x, pt.y + ELEVATION, pt.z]}>
          <sphereGeometry args={[0.16, 12, 12]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive={color}
            emissiveIntensity={1.2}
          />
        </mesh>
      ))}

      {/* Flowing directional cones */}
      {Array.from({ length: PULSE_COUNT }).map((_, idx) => (
        <mesh
          key={`cpulse-${idx}`}
          ref={(el) => {
            pulseRefs.current[idx] = el;
          }}
          position={[points[0].x, points[0].y + ELEVATION + 0.12, points[0].z]}
        >
          <coneGeometry args={[0.2, 0.45, 4]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive={color}
            emissiveIntensity={1.5}
          />
        </mesh>
      ))}

      {/* Moving luminous navigator orb */}
      <mesh
        ref={navOrbRef}
        position={[points[0].x, points[0].y + ELEVATION + 0.34, points[0].z]}
      >
        <sphereGeometry args={[0.28, 18, 18]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive={color}
          emissiveIntensity={1.8}
        />
      </mesh>
    </group>
  );
}
