import { useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { MapHtml } from './MapHtml';
import * as THREE from 'three';
import type { Checkpoint } from '@never-lose-it/recovery-logic';
import { ModelAsset } from '../assets';

export type CheckpointMarkerProps = {
  checkpoint: Checkpoint;
  isSelected: boolean;
  isHighlighted: boolean;
  isRouteDestination: boolean;
  isHovered: boolean;
  detailed?: boolean;
  onSelect: (id: string) => void;
  onHoverChange: (id: string | null) => void;
};

/**
 * Architectural staffed Lost & Found concierge desk with walnut-and-stone wrap counter,
 * seated concierge attendant silhouette, desktop terminal, subtle greenery,
 * and restrained pulsing floor halo.
 */
export function CheckpointMarker({
  checkpoint,
  isSelected,
  isHighlighted,
  isRouteDestination,
  isHovered,
  detailed = false,
  onSelect,
  onHoverChange,
}: CheckpointMarkerProps) {
  const pinGroupRef = useRef<THREE.Group>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);

  const primaryColor =
    isSelected || isRouteDestination
      ? '#059669'
      : isHighlighted
        ? '#d97706'
        : '#0d9488';

  const softTint =
    isSelected || isRouteDestination
      ? '#34d399'
      : isHighlighted
        ? '#f59e0b'
        : '#14b8a6';

  const isElevatedState =
    isSelected || isHighlighted || isRouteDestination || isHovered;

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (pinGroupRef.current) {
      pinGroupRef.current.position.y =
        2.55 + Math.sin(t * 2.1 + checkpoint.position.x * 0.3) * 0.13;
    }
    if (pulseRingRef.current) {
      const speed = isElevatedState ? 0.55 : 0.3;
      const cycle = (t * speed) % 1;
      const scale = 0.92 + cycle * (isElevatedState ? 1.4 : 0.8);
      pulseRingRef.current.scale.set(scale, scale, 1);
      const mat = pulseRingRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - cycle) * (isElevatedState ? 0.42 : 0.18);
    }
  });

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onHoverChange(checkpoint.id);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onHoverChange(null);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = 'auto';
    }
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect(checkpoint.id);
  };

  const shortCode = checkpoint.id.toUpperCase().replace(/^F\d+-/, '');

  return (
    <group position={[checkpoint.position.x, 0, checkpoint.position.z]}>
      {/* Generous invisible hit cylinder for smooth touch & mouse picking */}
      <mesh
        position={[0, 1.8, 0]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <cylinderGeometry args={[2.4, 2.4, 3.8, 16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Restrained pulsing ground halo */}
      <mesh
        ref={pulseRingRef}
        position={[0, 0.055, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[1.55, 1.9, 32]} />
        <meshBasicMaterial
          color={softTint}
          transparent
          opacity={0.28}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Warm circular carpet plinth under the concierge desk */}
      <mesh position={[0, 0.048, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.62, 32]} />
        <meshStandardMaterial color="#e5ded2" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.052, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.52, 1.68, 32]} />
        <meshBasicMaterial
          color={primaryColor}
          transparent
          opacity={isElevatedState ? 0.85 : 0.45}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Sculpted curved walnut-and-stone concierge wrap counter */}
      <group>
        {/* Recessed glowing toe-kick base */}
        <mesh position={[0, 0.09, 0.1]} castShadow>
          <cylinderGeometry args={[1.12, 1.12, 0.12, 24, 1, false, -Math.PI * 0.8, Math.PI * 1.6]} />
          <meshStandardMaterial
            color={softTint}
            emissive={primaryColor}
            emissiveIntensity={isElevatedState ? 0.55 : 0.22}
            roughness={0.4}
          />
        </mesh>

        {/* Warm slatted walnut counter body */}
        <mesh position={[0, 0.48, 0.1]} castShadow receiveShadow>
          <cylinderGeometry args={[1.22, 1.18, 0.68, 24, 1, false, -Math.PI * 0.8, Math.PI * 1.6]} />
          <meshStandardMaterial color="#b9936c" roughness={0.65} metalness={0.05} />
        </mesh>

        {/* Honed ivory stone counter top */}
        <mesh position={[0, 0.86, 0.1]} castShadow receiveShadow>
          <cylinderGeometry args={[1.3, 1.28, 0.1, 24, 1, false, -Math.PI * 0.82, Math.PI * 1.64]} />
          <meshStandardMaterial color="#faf8f3" roughness={0.45} />
        </mesh>

        {/* Colored front reception privacy riser */}
        <mesh position={[0, 0.98, 0.1]} castShadow>
          <cylinderGeometry args={[1.29, 1.29, 0.14, 24, 1, false, -Math.PI * 0.45, Math.PI * 0.9]} />
          <meshStandardMaterial color={primaryColor} roughness={0.35} />
        </mesh>

        {/* Seated staffed concierge attendant silhouette behind the counter */}
        <group position={[0, 0, -0.32]}>
          {/* Staff torso (uniform blazer) */}
          <mesh position={[0, 0.92, 0]} castShadow>
            <capsuleGeometry args={[0.21, 0.34, 6, 12]} />
            <meshStandardMaterial color="#334155" roughness={0.7} />
          </mesh>
          {/* Staff collar accent */}
          <mesh position={[0, 1.12, 0.12]}>
            <boxGeometry args={[0.16, 0.1, 0.08]} />
            <meshStandardMaterial color={softTint} roughness={0.4} />
          </mesh>
          {/* Staff head */}
          <mesh position={[0, 1.36, 0]} castShadow>
            <sphereGeometry args={[0.17, 14, 14]} />
            <meshStandardMaterial color="#e8c8b0" roughness={0.65} />
          </mesh>
        </group>

        {/* Terminal monitor & desk plant */}
        {(detailed || isSelected || isRouteDestination || isHighlighted) ? (
          <group>
            <ModelAsset id="computerScreen" position={[0.25, 0.91, 0.62]} rotationY={Math.PI * 0.85} scale={0.62} />
            <ModelAsset id="plantSmall1" position={[-0.78, 0.91, 0.45]} scale={0.75} />
          </group>
        ) : (
          <mesh position={[0.24, 1.04, 0.65]} rotation={[0, -0.25, 0]} castShadow>
            <boxGeometry args={[0.38, 0.25, 0.05]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} />
          </mesh>
        )}
      </group>

      {/* Elegant floating architectural map pin */}
      <group ref={pinGroupRef} position={[0, 2.55, 0]}>
        <mesh position={[0, -0.52, 0]}>
          <cylinderGeometry args={[0.055, 0.035, 0.82, 10]} />
          <meshStandardMaterial color="#64748b" roughness={0.35} metalness={0.45} />
        </mesh>
        <mesh castShadow>
          <sphereGeometry args={[0.56, 20, 20]} />
          <meshStandardMaterial
            color={primaryColor}
            roughness={0.26}
            metalness={0.14}
          />
        </mesh>
        <mesh>
          <torusGeometry args={[0.57, 0.065, 10, 24]} />
          <meshStandardMaterial color="#ffffff" roughness={0.3} />
        </mesh>
      </group>

      {/* Clean frosted-white floating label badge */}
      <MapHtml position={[0, 3.9, 0]} center style={{ pointerEvents: 'none' }}>
        <div
          style={{
            background:
              isSelected || isRouteDestination
                ? 'rgba(5, 150, 105, 0.96)'
                : isHighlighted
                  ? 'rgba(217, 119, 6, 0.96)'
                  : 'rgba(255, 255, 255, 0.94)',
            color:
              isSelected || isRouteDestination || isHighlighted
                ? '#ffffff'
                : '#0f172a',
            border: `1.5px solid ${primaryColor}`,
            borderRadius: 999,
            padding: isElevatedState ? '4px 10px' : '2.5px 7px',
            fontSize: isElevatedState ? 11.5 : 10,
            fontWeight: 700,
            fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
            whiteSpace: 'nowrap',
            boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background:
                isSelected || isRouteDestination || isHighlighted
                  ? '#ffffff'
                  : primaryColor,
            }}
          />
          <span>{isElevatedState ? checkpoint.name : shortCode}</span>
          {isRouteDestination && (
            <span
              style={{
                fontSize: 9.5,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                background: 'rgba(255, 255, 255, 0.22)',
                padding: '1px 5px',
                borderRadius: 999,
              }}
            >
              Goal
            </span>
          )}
          {!isRouteDestination && isHighlighted && (
            <span
              style={{
                fontSize: 9.5,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                background: 'rgba(255, 255, 255, 0.22)',
                padding: '1px 5px',
                borderRadius: 999,
              }}
            >
              Match
            </span>
          )}
        </div>
      </MapHtml>
    </group>
  );
}
