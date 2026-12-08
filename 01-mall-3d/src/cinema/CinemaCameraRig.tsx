/**
 * Smooth cinema camera rig adapted from Codrops CinemaSeatPreview rig.js (MIT License).
 * Copyright (c) 2009 - 2026 Codrops (https://github.com/codrops/CinemaSeatPreview)
 *
 * Supports smooth flights between 3D Auditorium Perspective, Overhead Map,
 * and Immersive Seat POV (with gentle pointer head-turn parallax).
 */
import { useEffect, useRef, type ComponentRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { CinemaLayout, CinemaSeat, CinemaViewMode } from './types';

/**
 * Primary cinema viewpoint, expressed as fractions of the hall so it scales with the layout.
 * For IMAX_CINEMA_LAYOUT this is camera (-16.14, 5.91, -9.47) looking at (10.54, 0, 24.59).
 */
export function defaultHallView(layout: CinemaLayout) {
  return {
    position: new THREE.Vector3(-layout.hallWidth * 0.5695, layout.rearDeckY * 1.1726, -layout.hallDepth * 0.3053),
    target: new THREE.Vector3(layout.hallWidth * 0.3719, 0, layout.hallDepth * 0.7927),
  };
}

export type CinemaCameraRigProps = {
  layout: CinemaLayout;
  viewMode: CinemaViewMode;
  selectedSeat?: CinemaSeat;
  resetCounter: number;
};

export function CinemaCameraRig({
  layout,
  viewMode,
  selectedSeat,
  resetCounter,
}: CinemaCameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, size, pointer } = useThree();

  const desiredPos = useRef(defaultHallView(layout).position);
  const desiredTarget = useRef(defaultHallView(layout).target);
  const isAnimating = useRef(true);
  const parallaxRef = useRef({ x: 0, y: 0 });

  const midZ = layout.hallDepth * 0.52;
  const screenLookY = layout.screenHeight * 0.44 + 1.2;

  useEffect(() => {
    const aspect = Math.max(size.width / Math.max(size.height, 1), 0.48);
    const portraitBoost = aspect < 1 ? Math.min(1 / aspect, 1.65) : 1;

    if (viewMode === 'overhead') {
      const span = Math.max(layout.hallWidth, layout.hallDepth);
      desiredPos.current.set(0, span * 1.15 * portraitBoost, midZ + 0.05);
      desiredTarget.current.set(0, 1.5, midZ);
      isAnimating.current = true;
      return;
    }

    if (viewMode === 'seat') {
      // Fall back to center sweet-spot seat if no seat selected yet
      const seat =
        selectedSeat ??
        layout.seats.find(
          (s) =>
            s.row === Math.floor(layout.rows * 0.5) &&
            s.col === Math.floor(layout.seatsPerRow / 2) - 1,
        ) ??
        layout.seats[0];

      if (seat) {
        desiredPos.current.set(
          seat.position.x,
          seat.position.y + 1.24,
          seat.position.z - 0.14,
        );
        desiredTarget.current.set(0, screenLookY, layout.screenZ);
        isAnimating.current = true;
        return;
      }
    }

    // Default "3D Hall" view: from beside the front-left corner, past the screen wall, looking diagonally
    // up the seating towards the rear-right corner, so seat fronts and all four checkpoints are visible.
    const { position, target } = defaultHallView(layout);
    if (aspect < 0.85) position.sub(target).multiplyScalar(1.25).add(target); // pull back on portrait screens
    desiredPos.current.copy(position);
    desiredTarget.current.copy(target);
    isAnimating.current = true;
  }, [
    layout,
    viewMode,
    selectedSeat?.id,
    resetCounter,
    midZ,
    screenLookY,
    size.width < 640,
  ]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const dt = Math.min(delta, 0.05);

    if (viewMode === 'seat') {
      // Smoothly fly camera into seat eye position, then apply subtle Codrops-style pointer parallax
      const flightK = 1 - Math.exp(-5.2 * dt);
      camera.position.lerp(desiredPos.current, flightK);

      const parK = 1 - Math.exp(-3.5 * dt);
      parallaxRef.current.x += (pointer.x * 1.4 - parallaxRef.current.x) * parK;
      parallaxRef.current.y += (pointer.y * 0.7 - parallaxRef.current.y) * parK;

      const lookTarget = desiredTarget.current
        .clone()
        .add(new THREE.Vector3(parallaxRef.current.x, parallaxRef.current.y, 0));
      controls.target.lerp(lookTarget, flightK);
      controls.update();
      return;
    }

    if (isAnimating.current) {
      const k = 1 - Math.exp(-5.8 * dt);
      camera.position.lerp(desiredPos.current, k);
      controls.target.lerp(desiredTarget.current, k);
      if (
        camera.position.distanceTo(desiredPos.current) < 0.08 &&
        controls.target.distanceTo(desiredTarget.current) < 0.08
      ) {
        isAnimating.current = false;
      }
    }

    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enablePan={viewMode !== 'seat'}
      enableZoom={viewMode !== 'seat'}
      enableRotate={viewMode !== 'seat'}
      minDistance={8}
      maxDistance={Math.max(layout.hallDepth * 2.2, 68)}
      minPolarAngle={0.04}
      maxPolarAngle={Math.PI / 2.15}
      onStart={() => {
        isAnimating.current = false;
      }}
    />
  );
}
