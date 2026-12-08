import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { MapHtml } from './MapHtml';
import * as THREE from 'three';
import type { Point, RouteSegment } from '@never-lose-it/recovery-logic';
import { computePolylineLength, samplePolyline } from '../geometry';

export type RoutePathProps = {
  reducedMotion?: boolean;
  segment: RouteSegment;
  isFirstSegment: boolean;
  isLastSegment: boolean;
  nextFloorId?: string;
  nextFloorLabel?: string;
  onFloorRequest?: (floorId: string) => void;
  playing: boolean;
  externalProgress?: number;
};

const ROUTE_Y = 0.24;
const PULSE_COUNT = 8;

type SegmentBar = {
  midX: number;
  midZ: number;
  length: number;
  angle: number;
};

/**
 * Smooth, high-contrast District-style animated navigation ribbon with
 * white architectural border casing, spaced directional chevrons,
 * and a softly pulsing luminous walker beacon.
 */
export function RoutePath({
  reducedMotion = false,
  segment,
  isFirstSegment,
  isLastSegment,
  nextFloorId,
  nextFloorLabel,
  onFloorRequest,
  playing,
  externalProgress,
}: RoutePathProps) {
  const navigatorRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const pulseRefs = useRef<Array<THREE.Mesh | null>>([]);
  const internalProgressRef = useRef(0);

  const points = segment.points;
  const totalLength = useMemo(() => computePolylineLength(points), [points]);

  const bars = useMemo<SegmentBar[]>(() => {
    const out: SegmentBar[] = [];
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 1e-4) continue;
      out.push({
        midX: (a.x + b.x) / 2,
        midZ: (a.z + b.z) / 2,
        length,
        angle: -Math.atan2(dz, dx),
      });
    }
    return out;
  }, [points]);

  useFrame((state, delta) => {
    if (points.length < 2 || totalLength <= 1e-4) return;
    const elapsed = reducedMotion ? 0 : state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);

    const cycleDuration = Math.max(totalLength / 9.5, 2.6);
    if (typeof externalProgress === 'number') {
      internalProgressRef.current = THREE.MathUtils.clamp(externalProgress, 0, 1);
    } else if (playing && !reducedMotion) {
      internalProgressRef.current =
        (internalProgressRef.current + dt / cycleDuration) % 1.18;
    }

    // Smooth ease-in-out along each traversal cycle
    const rawT = Math.min(internalProgressRef.current, 1);
    const easedT = rawT * rawT * (3 - 2 * rawT);
    const navSample = samplePolyline(points, easedT);

    if (navigatorRef.current) {
      navigatorRef.current.position.set(
        navSample.point.x,
        ROUTE_Y + 0.44 + Math.sin(elapsed * 4.2) * 0.08,
        navSample.point.z,
      );
      navigatorRef.current.rotation.y = -navSample.angle + Math.PI / 2;
    }

    if (haloRef.current) {
      const s = 1 + Math.sin(elapsed * 4.5) * 0.16;
      haloRef.current.scale.set(s, s, 1);
    }

    const flowPhase = (elapsed * (playing ? 0.32 : 0)) % 1;
    for (let i = 0; i < PULSE_COUNT; i += 1) {
      const mesh = pulseRefs.current[i];
      if (!mesh) continue;
      const t = (i / PULSE_COUNT + flowPhase) % 1;
      const sample = samplePolyline(points, t);
      mesh.position.set(sample.point.x, ROUTE_Y + 0.14, sample.point.z);
      mesh.rotation.set(0, -sample.angle + Math.PI / 2, 0);
    }
  });

  if (points.length < 2) return null;

  const startPoint: Point = points[0];
  const endPoint: Point = points[points.length - 1];

  return (
    <group>
      {/* Soft ambient blue floor shadow glow under the entire route */}
      {bars.map((bar, idx) => (
        <mesh
          key={`glow-${idx}`}
          position={[bar.midX, 0.08, bar.midZ]}
          rotation={[-Math.PI / 2, 0, bar.angle]}
        >
          <planeGeometry args={[bar.length + 0.8, 1.85]} />
          <meshBasicMaterial
            color="#3b82f6"
            transparent
            opacity={0.16}
            depthWrite={false}
          />
        </mesh>
      ))}

      {/* Crisp white architectural path border */}
      {bars.map((bar, idx) => (
        <mesh
          key={`casing-${idx}`}
          position={[bar.midX, ROUTE_Y - 0.06, bar.midZ]}
          rotation={[0, bar.angle, 0]}
        >
          <boxGeometry args={[bar.length + 0.36, 0.08, 1.24]} />
          <meshStandardMaterial color="#ffffff" roughness={0.45} />
        </mesh>
      ))}

      {/* Vibrant royal cobalt navigation ribbon */}
      {bars.map((bar, idx) => (
        <mesh
          key={`bar-${idx}`}
          position={[bar.midX, ROUTE_Y, bar.midZ]}
          rotation={[0, bar.angle, 0]}
        >
          <boxGeometry args={[bar.length, 0.14, 0.76]} />
          <meshStandardMaterial
            color="#2563eb"
            emissive="#1d4ed8"
            emissiveIntensity={0.42}
            roughness={0.28}
          />
        </mesh>
      ))}

      {/* Smooth rounded joints at every waypoint */}
      {points.map((pt, idx) => (
        <group key={`joint-${idx}`} position={[pt.x, ROUTE_Y, pt.z]}>
          <mesh position={[0, -0.06, 0]}>
            <cylinderGeometry args={[0.63, 0.63, 0.08, 18]} />
            <meshStandardMaterial color="#ffffff" roughness={0.45} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.39, 0.39, 0.15, 18]} />
            <meshStandardMaterial
              color="#2563eb"
              emissive="#1d4ed8"
              emissiveIntensity={0.4}
              roughness={0.28}
            />
          </mesh>
        </group>
      ))}

      {/* Flowing white directional arrows */}
      {Array.from({ length: PULSE_COUNT }).map((_, idx) => (
        <mesh
          key={`pulse-${idx}`}
          ref={(el) => {
            pulseRefs.current[idx] = el;
          }}
          position={[startPoint.x, ROUTE_Y + 0.14, startPoint.z]}
        >
          <coneGeometry args={[0.26, 0.58, 3]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive="#eff6ff"
            emissiveIntensity={0.45}
            roughness={0.2}
          />
        </mesh>
      ))}

      {/* Animated walker beacon with pulsing ground halo */}
      <group
        ref={navigatorRef}
        position={[startPoint.x, ROUTE_Y + 0.44, startPoint.z]}
      >
        <mesh castShadow>
          <sphereGeometry args={[0.48, 20, 20]} />
          <meshStandardMaterial
            color="#ffffff"
            emissive="#2563eb"
            emissiveIntensity={0.85}
            roughness={0.15}
          />
        </mesh>
        <mesh
          ref={haloRef}
          position={[0, -0.34, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.55, 1.0, 24]} />
          <meshBasicMaterial
            color="#2563eb"
            transparent
            opacity={0.48}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Start marker */}
      <group position={[startPoint.x, 0, startPoint.z]}>
        <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.75, 1.25, 24]} />
          <meshBasicMaterial color="#4f46e5" side={THREE.DoubleSide} />
        </mesh>
        <MapHtml position={[0, 1.9, 0]} center style={{ pointerEvents: 'none' }}>
          <div
            style={{
              background: 'rgba(79, 70, 229, 0.96)',
              color: '#ffffff',
              border: '1.5px solid #ffffff',
              borderRadius: 999,
              padding: '2.5px 9px',
              fontSize: 10.5,
              fontWeight: 700,
              fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
            }}
          >
            {isFirstSegment ? 'Start' : 'Arrive here'}
          </div>
        </MapHtml>
      </group>

      {/* End marker (clickable floor transfer callout when not final segment) */}
      {!isLastSegment && (
        <group position={[endPoint.x, 0, endPoint.z]}>
          <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.85, 1.38, 24]} />
            <meshBasicMaterial color="#2563eb" side={THREE.DoubleSide} />
          </mesh>
          <MapHtml
            position={[0, 4.9, 0]}
            center
            style={{ pointerEvents: nextFloorId && onFloorRequest ? 'auto' : 'none' }}
          >
            {nextFloorId && onFloorRequest ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFloorRequest(nextFloorId);
                }}
                style={{
                  background: '#2563eb',
                  color: '#ffffff',
                  border: '1.5px solid #ffffff',
                  borderRadius: 999,
                  padding: '5px 12px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  boxShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
                }}
              >
                {nextFloorLabel ? `Go to ${nextFloorLabel} →` : 'Next Floor →'}
              </button>
            ) : (
              <div
                style={{
                  background: 'rgba(37, 99, 235, 0.96)',
                  color: '#ffffff',
                  border: '1.5px solid #ffffff',
                  borderRadius: 999,
                  padding: '3.5px 10px',
                  fontSize: 11,
                  fontWeight: 700,
                  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
                  whiteSpace: 'nowrap',
                  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.3)',
                }}
              >
                {nextFloorLabel ? `Continue to ${nextFloorLabel}` : 'Next Floor'}
              </div>
            )}
          </MapHtml>
        </group>
      )}
    </group>
  );
}
