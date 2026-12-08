import { useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { CinemaCheckpoint } from './types';

type CheckpointItemProps = {
  checkpoint: CinemaCheckpoint;
  isAssigned: boolean;
  isSelected: boolean;
  isHovered: boolean;
  onSelect: (checkpoint: CinemaCheckpoint) => void;
  onHoverChange: (id: string | null) => void;
};

function CornerCheckpointKiosk({
  checkpoint,
  isAssigned,
  isSelected,
  isHovered,
  onSelect,
  onHoverChange,
}: CheckpointItemProps) {
  const crystalRef = useRef<THREE.Mesh>(null);
  const pulseRef = useRef<THREE.Mesh>(null);
  const elevated = isAssigned || isSelected || isHovered;

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (crystalRef.current) {
      crystalRef.current.position.y = 2.15 + Math.sin(t * 2.8 + checkpoint.position.x) * 0.16;
      crystalRef.current.rotation.y = t * 1.2;
    }
    if (pulseRef.current) {
      const cycle = (t * (elevated ? 0.95 : 0.45)) % 1;
      const scale = 0.8 + cycle * (elevated ? 1.85 : 1.05);
      pulseRef.current.scale.set(scale, scale, 1);
      const mat = pulseRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - cycle) * (elevated ? 0.72 : 0.28);
    }
  });

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHoverChange(checkpoint.id);
    if (typeof document !== 'undefined') document.body.style.cursor = 'pointer';
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHoverChange(null);
    if (typeof document !== 'undefined') document.body.style.cursor = 'auto';
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(checkpoint);
  };

  return (
    <group position={[checkpoint.position.x, checkpoint.position.y, checkpoint.position.z]}>
      {/* Generous invisible hit cylinder */}
      <mesh
        position={[0, 1.4, 0]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <cylinderGeometry args={[1.45, 1.45, 2.8, 14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Expanding ground radar ring */}
      <mesh ref={pulseRef} position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.75, 1.05, 28]} />
        <meshBasicMaterial
          color={checkpoint.color}
          transparent
          opacity={0.4}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Static desk outline ring */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.88, 1.12, 28]} />
        <meshBasicMaterial
          color={checkpoint.color}
          transparent
          opacity={elevated ? 0.9 : 0.45}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Corner Lost & Found desk pedestal */}
      <mesh position={[0, 0.48, 0]}>
        <cylinderGeometry args={[0.72, 0.85, 0.96, 8]} />
        <meshStandardMaterial color="#1a2133" roughness={0.35} metalness={0.45} />
      </mesh>

      {/* Glowing desk collar */}
      <mesh position={[0, 0.98, 0]}>
        <cylinderGeometry args={[0.78, 0.78, 0.12, 8]} />
        <meshStandardMaterial
          color={checkpoint.color}
          emissive={checkpoint.color}
          emissiveIntensity={elevated ? 1.2 : 0.55}
        />
      </mesh>

      {/* Floating beacon crystal */}
      <mesh ref={crystalRef} position={[0, 2.15, 0]}>
        <octahedronGeometry args={[0.42, 0]} />
        <meshStandardMaterial
          color="#ffffff"
          emissive={checkpoint.color}
          emissiveIntensity={elevated ? 1.45 : 0.75}
          roughness={0.18}
        />
      </mesh>

      {/* Corner checkpoint badge */}
      <Html position={[0, 3.1, 0]} center distanceFactor={30} style={{ pointerEvents: 'none' }}>
        <div
          style={{
            background: elevated ? 'rgba(12, 18, 32, 0.95)' : 'rgba(15, 20, 32, 0.84)',
            color: '#f8fafc',
            border: `1.5px solid ${checkpoint.color}`,
            borderRadius: 999,
            padding: elevated ? '4px 10px' : '2.5px 7px',
            fontSize: elevated ? 11.5 : 10,
            fontWeight: 700,
            fontFamily: 'system-ui, -apple-system, sans-serif',
            whiteSpace: 'nowrap',
            boxShadow: elevated
              ? `0 0 18px ${checkpoint.color}66`
              : '0 4px 14px rgba(0,0,0,0.45)',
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
              background: checkpoint.color,
            }}
          />
          <span>{elevated ? checkpoint.name : checkpoint.shortName}</span>
          {isAssigned && (
            <span
              style={{
                fontSize: 9,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                background: `${checkpoint.color}33`,
                color: '#ffffff',
                padding: '1px 5px',
                borderRadius: 999,
              }}
            >
              Assigned
            </span>
          )}
        </div>
      </Html>
    </group>
  );
}

export type CinemaCheckpointsProps = {
  checkpoints: CinemaCheckpoint[];
  assignedCheckpointId?: string;
  selectedCheckpointId?: string;
  hoveredCheckpointId: string | null;
  onCheckpointSelect: (checkpoint: CinemaCheckpoint) => void;
  onCheckpointHoverChange: (id: string | null) => void;
};

export function CinemaCheckpoints({
  checkpoints,
  assignedCheckpointId,
  selectedCheckpointId,
  hoveredCheckpointId,
  onCheckpointSelect,
  onCheckpointHoverChange,
}: CinemaCheckpointsProps) {
  return (
    <group>
      {checkpoints.map((cp) => (
        <CornerCheckpointKiosk
          key={cp.id}
          checkpoint={cp}
          isAssigned={assignedCheckpointId === cp.id}
          isSelected={selectedCheckpointId === cp.id}
          isHovered={hoveredCheckpointId === cp.id}
          onSelect={onCheckpointSelect}
          onHoverChange={onCheckpointHoverChange}
        />
      ))}
    </group>
  );
}
