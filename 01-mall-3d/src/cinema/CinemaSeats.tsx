/**
 * Instanced 3D cinema seating adapted from Codrops CinemaSeatPreview (MIT License).
 * Copyright (c) 2009 - 2026 Codrops (https://github.com/codrops/CinemaSeatPreview)
 *
 * Uses RoundedBoxGeometry for plush backs, folding cushions that unfold smoothly
 * when selected, shared block armrests, and 4 colour-coded recovery zone tints.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { CinemaLayout, CinemaSeat, CinemaZoneId } from './types';

const FOLDED_ANGLE = 1.38;
const CUSHION_HINGE_Y = 0.46;
const CUSHION_HINGE_Z = 0.04;

export type CinemaSeatsProps = {
  layout: CinemaLayout;
  selectedSeatId?: string;
  hoveredSeatId: string | null;
  activeZoneId?: CinemaZoneId | null;
  onSeatSelect: (seat: CinemaSeat) => void;
  onSeatHoverChange: (seatId: string | null) => void;
};

export function CinemaSeats({
  layout,
  selectedSeatId,
  hoveredSeatId,
  activeZoneId,
  onSeatSelect,
  onSeatHoverChange,
}: CinemaSeatsProps) {
  const backsRef = useRef<THREE.InstancedMesh>(null);
  const cushionsRef = useRef<THREE.InstancedMesh>(null);
  const armsRef = useRef<THREE.InstancedMesh>(null);
  const proxiesRef = useRef<THREE.InstancedMesh>(null);
  const selectRingRef = useRef<THREE.Mesh>(null);

  const count = layout.seats.length;
  const foldAnglesRef = useRef<Float32Array>(new Float32Array(count).fill(FOLDED_ANGLE));

  // Keep fold state buffer synced if layout size changes
  useEffect(() => {
    foldAnglesRef.current = new Float32Array(layout.seats.length).fill(FOLDED_ANGLE);
  }, [layout.seats.length]);

  const zoneMap = useMemo(
    () => new Map(layout.zones.map((z) => [z.id, z])),
    [layout.zones],
  );

  // Seat sub-geometries modeled directly from Codrops seats.js proportions (facing -Z toward screen)
  const geometries = useMemo(() => {
    const back = new RoundedBoxGeometry(0.68, 0.72, 0.15, 3, 0.055);
    back.translate(0, 0.36, 0);
    back.rotateX(0.18);
    back.translate(0, 0.44, 0.14);

    const cushion = new RoundedBoxGeometry(0.66, 0.13, 0.56, 3, 0.045);
    cushion.translate(0, -0.065, -0.28);

    const arm = new RoundedBoxGeometry(0.1, 0.62, 0.56, 2, 0.025);
    arm.translate(0, 0.34, -0.06);

    const proxy = new THREE.BoxGeometry(0.86, 1.15, 0.92);
    proxy.translate(0, 0.58, -0.1);

    return { back, cushion, arm, proxy };
  }, []);

  useEffect(() => {
    return () => {
      geometries.back.dispose();
      geometries.cushion.dispose();
      geometries.arm.dispose();
      geometries.proxy.dispose();
    };
  }, [geometries]);

  // Precompute armrest positions (between every pair of seats and at outer block edges)
  const armrestPositions = useMemo(() => {
    const out: Array<[number, number, number]> = [];
    const leftCount = Math.floor(layout.seatsPerRow / 2);
    const rightCount = layout.seatsPerRow - leftCount;

    for (let row = 0; row < layout.rows; row += 1) {
      const z = layout.firstRowZ + row * layout.rowPitch;
      const y = row * layout.rowRise;

      // Left block armrests
      for (let k = 0; k <= leftCount; k += 1) {
        const x = -(layout.centerAisleWidth / 2 + k * layout.seatPitch);
        out.push([x, y, z]);
      }
      // Right block armrests
      for (let k = 0; k <= rightCount; k += 1) {
        const x = layout.centerAisleWidth / 2 + k * layout.seatPitch;
        out.push([x, y, z]);
      }
    }
    return out;
  }, [layout]);

  // Populate static seat back, armrest, and pointer-proxy matrices
  useEffect(() => {
    const dummy = new THREE.Object3D();

    if (backsRef.current && proxiesRef.current) {
      layout.seats.forEach((seat, i) => {
        dummy.position.set(seat.position.x, seat.position.y, seat.position.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        backsRef.current!.setMatrixAt(i, dummy.matrix);
        proxiesRef.current!.setMatrixAt(i, dummy.matrix);
      });
      backsRef.current.instanceMatrix.needsUpdate = true;
      proxiesRef.current.instanceMatrix.needsUpdate = true;
      proxiesRef.current.computeBoundingSphere();
    }

    if (armsRef.current) {
      armrestPositions.forEach(([x, y, z], i) => {
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        armsRef.current!.setMatrixAt(i, dummy.matrix);
      });
      armsRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [layout.seats, armrestPositions]);

  // Update per-seat recovery zone colors, zone highlight, hover & selected emphasis
  useEffect(() => {
    if (!backsRef.current || !cushionsRef.current) return;
    const baseDark = new THREE.Color('#27293d');
    const white = new THREE.Color('#ffffff');
    const color = new THREE.Color();

    layout.seats.forEach((seat, i) => {
      const zone = zoneMap.get(seat.zoneId);
      const zoneColor = new THREE.Color(zone?.color ?? '#6366f1');
      const isSelected = seat.id === selectedSeatId;
      const isHovered = seat.id === hoveredSeatId;
      const isInActiveZone = activeZoneId && seat.zoneId === activeZoneId;

      if (isSelected) {
        color.copy(zoneColor).lerp(white, 0.52);
      } else if (isHovered) {
        color.copy(zoneColor).lerp(white, 0.34);
      } else if (isInActiveZone) {
        color.copy(baseDark).lerp(zoneColor, 0.72);
      } else if (activeZoneId) {
        // Softly dim non-assigned zones when a seat/zone is active
        color.copy(baseDark).lerp(zoneColor, 0.2);
      } else {
        color.copy(baseDark).lerp(zoneColor, 0.44);
      }

      backsRef.current!.setColorAt(i, color);
      cushionsRef.current!.setColorAt(i, color);
    });

    if (backsRef.current.instanceColor) {
      backsRef.current.instanceColor.needsUpdate = true;
    }
    if (cushionsRef.current.instanceColor) {
      cushionsRef.current.instanceColor.needsUpdate = true;
    }
  }, [layout.seats, zoneMap, selectedSeatId, hoveredSeatId, activeZoneId]);

  // Animate cushion fold/unfold (selected or hovered seat unfolds down like a real cinema seat!)
  const dummyRef = useRef(new THREE.Object3D());
  const rotMatRef = useRef(new THREE.Matrix4());
  const transMatRef = useRef(new THREE.Matrix4());
  const baseMatRef = useRef(new THREE.Matrix4());

  useFrame((state, delta) => {
    const cushions = cushionsRef.current;
    if (!cushions) return;
    const dt = Math.min(delta, 0.05);
    const k = 1 - Math.exp(-10 * dt);
    const folds = foldAnglesRef.current;

    let dirty = false;
    for (let i = 0; i < layout.seats.length; i += 1) {
      const seat = layout.seats[i];
      const targetFold =
        seat.id === selectedSeatId
          ? 0.0
          : seat.id === hoveredSeatId
            ? 0.65
            : FOLDED_ANGLE;
      const current = folds[i];
      const next =
        Math.abs(targetFold - current) > 0.004
          ? current + (targetFold - current) * k
          : targetFold;
      if (next !== current || state.clock.elapsedTime < 0.25) {
        folds[i] = next;
        dirty = true;
        baseMatRef.current.makeTranslation(
          seat.position.x,
          seat.position.y,
          seat.position.z,
        );
        transMatRef.current.makeTranslation(0, CUSHION_HINGE_Y, CUSHION_HINGE_Z);
        rotMatRef.current.makeRotationX(next);
        dummyRef.current.matrix
          .copy(baseMatRef.current)
          .multiply(transMatRef.current)
          .multiply(rotMatRef.current);
        cushions.setMatrixAt(i, dummyRef.current.matrix);
      }
    }
    if (dirty) {
      cushions.instanceMatrix.needsUpdate = true;
    }

    if (selectRingRef.current) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 3.8) * 0.08;
      selectRingRef.current.scale.set(pulse, pulse, 1);
    }
  });

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const idx = event.instanceId;
    if (typeof idx === 'number' && layout.seats[idx]) {
      onSeatHoverChange(layout.seats[idx].id);
      if (typeof document !== 'undefined') {
        document.body.style.cursor = 'pointer';
      }
    }
  };

  const handlePointerOut = () => {
    onSeatHoverChange(null);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = 'auto';
    }
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    const idx = event.instanceId;
    if (typeof idx === 'number' && layout.seats[idx]) {
      onSeatSelect(layout.seats[idx]);
    }
  };

  const selectedSeat = useMemo(
    () => layout.seats.find((s) => s.id === selectedSeatId),
    [layout.seats, selectedSeatId],
  );
  const hoveredSeat = useMemo(
    () => layout.seats.find((s) => s.id === hoveredSeatId),
    [layout.seats, hoveredSeatId],
  );
  const calloutSeat = hoveredSeat ?? selectedSeat;
  const calloutZone = calloutSeat ? zoneMap.get(calloutSeat.zoneId) : undefined;

  return (
    <group>
      {/* Instanced seat backs */}
      <instancedMesh
        ref={backsRef}
        args={[geometries.back, undefined, count]}
      >
        <meshStandardMaterial
          roughness={0.62}
          metalness={0.08}
        />
      </instancedMesh>

      {/* Instanced folding cushions */}
      <instancedMesh
        ref={cushionsRef}
        args={[geometries.cushion, undefined, count]}
      >
        <meshStandardMaterial
          roughness={0.68}
          metalness={0.06}
        />
      </instancedMesh>

      {/* Instanced dark shared armrests */}
      <instancedMesh
        ref={armsRef}
        args={[geometries.arm, undefined, armrestPositions.length]}
      >
        <meshStandardMaterial color="#171a24" roughness={0.5} metalness={0.25} />
      </instancedMesh>

      {/* Invisible pointer picking proxies */}
      <instancedMesh
        ref={proxiesRef}
        args={[geometries.proxy, undefined, count]}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        onClick={handleClick}
      >
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </instancedMesh>

      {/* Glowing selection ring beneath selected seat */}
      {selectedSeat && (
        <mesh
          ref={selectRingRef}
          position={[
            selectedSeat.position.x,
            selectedSeat.position.y + 0.04,
            selectedSeat.position.z - 0.1,
          ]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.42, 0.58, 28]} />
          <meshBasicMaterial
            color={zoneMap.get(selectedSeat.zoneId)?.glowColor ?? '#ffffff'}
            side={THREE.DoubleSide}
            transparent
            opacity={0.92}
            depthWrite={false}
          />
        </mesh>
      )}

      {/* Compact floating callout for hovered or selected seat */}
      {calloutSeat && calloutZone && (
        <Html
          position={[
            calloutSeat.position.x,
            calloutSeat.position.y + 1.55,
            calloutSeat.position.z,
          ]}
          center
          distanceFactor={26}
          style={{ pointerEvents: 'none' }}
        >
          <div
            style={{
              background:
                calloutSeat.id === selectedSeatId
                  ? 'rgba(15, 23, 42, 0.96)'
                  : 'rgba(15, 20, 34, 0.9)',
              color: '#f8fafc',
              border: `1.5px solid ${calloutZone.glowColor}`,
              borderRadius: 9,
              padding: '4px 9px',
              fontSize: 11.5,
              fontWeight: 700,
              fontFamily: 'system-ui, -apple-system, sans-serif',
              whiteSpace: 'nowrap',
              boxShadow: '0 8px 20px rgba(0,0,0,0.5)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: calloutZone.color,
              }}
            />
            <span>Seat {calloutSeat.label}</span>
            <span style={{ color: '#cbd5e1', fontWeight: 500 }}>
              · {calloutZone.shortLabel}
            </span>
          </div>
        </Html>
      )}
    </group>
  );
}
