import { useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { MapHtml } from './MapHtml';
import * as THREE from 'three';
import type { Connector } from '@never-lose-it/recovery-logic';

export type ConnectorMeshProps = {
  reducedMotion?: boolean;
  connector: Connector;
  isSelected: boolean;
  isHovered: boolean;
  isRouteActive: boolean;
  targetFloorLabels: string[];
  onSelect?: (id: string) => void;
  onHoverChange: (id: string | null) => void;
};

const KIND_STYLE: Record<
  Connector['kind'],
  { label: string; color: string; handrail: string }
> = {
  lift: { label: 'Panoramic Lift', color: '#3b82f6', handrail: '#60a5fa' },
  escalator: { label: 'Escalator', color: '#6366f1', handrail: '#4f46e5' },
  stairs: { label: 'Grand Stairs', color: '#64748b', handrail: '#475569' },
};

const ESC_STEP_COUNT = 7;

export function ConnectorMesh({
  reducedMotion = false,
  connector,
  isSelected,
  isHovered,
  isRouteActive,
  targetFloorLabels,
  onSelect,
  onHoverChange,
}: ConnectorMeshProps) {
  const liftCabRef = useRef<THREE.Group>(null);
  const pulseRef = useRef<THREE.Mesh>(null);
  const stepRefs = useRef<Array<THREE.Mesh | null>>([]);

  const style = KIND_STYLE[connector.kind];
  const activeColor = isRouteActive
    ? '#2563eb'
    : isSelected
      ? '#4f46e5'
      : style.color;

  useFrame((state) => {
    const t = reducedMotion ? 0 : state.clock.elapsedTime;

    // Smooth panoramic glass elevator cab glide
    if (liftCabRef.current && connector.kind === 'lift') {
      liftCabRef.current.position.y =
        1.42 + Math.sin(t * 1.1 + connector.position.x * 0.25) * 0.68;
    }

    // Smooth continuously moving escalator step treads
    if (connector.kind === 'escalator') {
      const speed = isRouteActive ? 0.55 : 0.28;
      for (let i = 0; i < ESC_STEP_COUNT; i += 1) {
        const mesh = stepRefs.current[i];
        if (!mesh) continue;
        const phase = ((i / ESC_STEP_COUNT) + t * speed) % 1;
        mesh.position.x = -1.35 + phase * 2.7;
        mesh.position.y = 0.16 + phase * 1.38;
      }
    }

    if (pulseRef.current && (isRouteActive || isSelected)) {
      const s = 1 + Math.sin(t * 3.0) * 0.08;
      pulseRef.current.scale.set(s, s, 1);
    }
  });

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onHoverChange(connector.id);
    if (typeof document !== 'undefined' && onSelect) {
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
    onSelect?.(connector.id);
  };

  const showExpandedLabel = isHovered || isSelected || isRouteActive;

  return (
    <group position={[connector.position.x, 0, connector.position.z]}>
      {/* Invisible pointer target */}
      <mesh
        position={[0, 1.6, 0]}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <boxGeometry args={[4.0, 3.4, 3.8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Active route or selection halo */}
      {(isRouteActive || isSelected || isHovered) && (
        <mesh
          ref={pulseRef}
          position={[0, 0.06, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[1.9, 2.35, 32]} />
          <meshBasicMaterial
            color={activeColor}
            transparent
            opacity={isRouteActive ? 0.52 : 0.3}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Brushed architectural metal & stone landing plinth */}
      <mesh position={[0, 0.06, 0]} receiveShadow>
        <boxGeometry args={[3.5, 0.12, 3.2]} />
        <meshStandardMaterial color="#e3ddd2" roughness={0.72} metalness={0.1} />
      </mesh>

      {connector.kind === 'lift' && (
        <group>
          {/* Architectural structural glass elevator tower */}
          <mesh position={[0, 1.85, 0]} castShadow>
            <boxGeometry args={[2.35, 3.55, 2.35]} />
            <meshStandardMaterial
              color="#d4e8f9"
              transparent
              opacity={0.36}
              roughness={0.12}
              metalness={0.3}
            />
          </mesh>
          {/* Dark anodized steel corner structural columns & cross-ties */}
          {[
            [-1.18, -1.18],
            [1.18, -1.18],
            [-1.18, 1.18],
            [1.18, 1.18],
          ].map(([cx, cz], idx) => (
            <mesh key={idx} position={[cx, 1.85, cz]} castShadow>
              <boxGeometry args={[0.11, 3.6, 0.11]} />
              <meshStandardMaterial color="#475569" roughness={0.35} metalness={0.55} />
            </mesh>
          ))}
          {[1.25, 2.45].map((hy, idx) => (
            <mesh key={`tie-${idx}`} position={[0, hy, 0]}>
              <boxGeometry args={[2.42, 0.05, 2.42]} />
              <meshStandardMaterial color="#94a3b8" wireframe />
            </mesh>
          ))}

          {/* Gliding illuminated panoramic elevator cab */}
          <group ref={liftCabRef} position={[0, 1.42, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.82, 0.12, 1.82]} />
              <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.5} />
            </mesh>
            <mesh position={[0, 0.65, 0]}>
              <boxGeometry args={[1.76, 1.15, 1.76]} />
              <meshStandardMaterial
                color={isRouteActive ? '#3b82f6' : '#93c5fd'}
                emissive={isRouteActive ? '#2563eb' : '#fef3c7'}
                emissiveIntensity={isRouteActive ? 0.45 : 0.25}
                transparent
                opacity={0.78}
                roughness={0.2}
              />
            </mesh>
            <mesh position={[0, 1.25, 0]}>
              <boxGeometry args={[1.82, 0.1, 1.82]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} />
            </mesh>
          </group>

          {/* Roof machinery cap with illuminated floor indicator bar */}
          <mesh position={[0, 3.66, 0]} castShadow>
            <boxGeometry args={[2.55, 0.16, 2.55]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.5} />
          </mesh>
          <mesh position={[0, 3.66, 1.29]}>
            <boxGeometry args={[1.1, 0.08, 0.04]} />
            <meshStandardMaterial
              color={activeColor}
              emissive={activeColor}
              emissiveIntensity={0.65}
            />
          </mesh>
        </group>
      )}

      {connector.kind === 'escalator' && (
        <group>
          {/* Lower & upper brushed steel comb landing plates */}
          <mesh position={[-1.45, 0.13, 0]} receiveShadow>
            <boxGeometry args={[0.55, 0.05, 1.65]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.35} metalness={0.55} />
          </mesh>
          <mesh position={[1.45, 1.54, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.6, 0.1, 1.65]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.35} metalness={0.55} />
          </mesh>

          {/* Inclined structural truss underbody */}
          <mesh position={[0, 0.72, 0]} rotation={[0, 0, 0.46]} castShadow>
            <boxGeometry args={[3.15, 0.26, 1.58]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.5} metalness={0.25} />
          </mesh>

          {/* Translucent glass balustrades + dark moving handrail caps */}
          {[-0.86, 0.86].map((zOff, idx) => (
            <group key={idx} position={[0, 1.05, zOff]} rotation={[0, 0, 0.46]}>
              <mesh>
                <boxGeometry args={[3.25, 0.52, 0.06]} />
                <meshStandardMaterial
                  color="#dbeafe"
                  transparent
                  opacity={0.48}
                  roughness={0.15}
                  metalness={0.25}
                />
              </mesh>
              <mesh position={[0, 0.28, 0]}>
                <boxGeometry args={[3.32, 0.08, 0.12]} />
                <meshStandardMaterial
                  color={isRouteActive ? '#2563eb' : '#334155'}
                  roughness={0.35}
                />
              </mesh>
            </group>
          ))}

          {/* Continuously animated gliding escalator step treads */}
          {Array.from({ length: ESC_STEP_COUNT }).map((_, step) => (
            <mesh
              key={step}
              ref={(el) => {
                stepRefs.current[step] = el;
              }}
              position={[
                -1.35 + (step / ESC_STEP_COUNT) * 2.7,
                0.16 + (step / ESC_STEP_COUNT) * 1.38,
                0,
              ]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.42, 0.16, 1.48]} />
              <meshStandardMaterial
                color="#64748b"
                roughness={0.45}
                metalness={0.42}
              />
            </mesh>
          ))}
        </group>
      )}

      {connector.kind === 'stairs' && (
        <group>
          {/* Twin-flight architectural stone staircase with mid-landing */}
          {[0, 1, 2, 3, 4, 5].map((step) => (
            <mesh
              key={step}
              position={[-1.15 + step * 0.44, 0.18 + step * 0.22, 0]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[0.46, 0.2, 2.0]} />
              <meshStandardMaterial
                color={step === 3 ? '#e7e0d4' : '#d6cfc4'}
                roughness={0.76}
              />
            </mesh>
          ))}
          {/* Glass guard panels & brushed steel handrails */}
          {[-1.06, 1.06].map((zOff, idx) => (
            <group key={idx} position={[0, 1.02, zOff]} rotation={[0, 0, 0.44]}>
              <mesh>
                <boxGeometry args={[2.85, 0.44, 0.05]} />
                <meshStandardMaterial
                  color="#e2e8f0"
                  transparent
                  opacity={0.42}
                  roughness={0.2}
                />
              </mesh>
              <mesh position={[0, 0.24, 0]}>
                <boxGeometry args={[2.9, 0.07, 0.09]} />
                <meshStandardMaterial color="#475569" roughness={0.35} metalness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* Clean frosted label badge when hovered, selected, or active in route */}
      {showExpandedLabel && (
        <MapHtml
          position={[0, connector.kind === 'lift' ? 4.25 : 2.75, 0]}
          center
          style={{ pointerEvents: 'none' }}
        >
          <div
            style={{
              background: isRouteActive
                ? 'rgba(37, 99, 235, 0.96)'
                : 'rgba(255, 255, 255, 0.95)',
              color: isRouteActive ? '#ffffff' : '#0f172a',
              border: `1.5px solid ${activeColor}`,
              borderRadius: 8,
              padding: '3.5px 9px',
              fontSize: 11,
              fontWeight: 600,
              fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
            }}
          >
            <span>{style.label}</span>
            {targetFloorLabels.length > 0 && (
              <span
                style={{
                  color: isRouteActive ? '#dbeafe' : '#64748b',
                  marginLeft: 6,
                  fontWeight: 500,
                }}
              >
                → {targetFloorLabels.join(', ')}
              </span>
            )}
          </div>
        </MapHtml>
      )}
    </group>
  );
}
