import { useEffect, useRef, type ComponentRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { Point } from '@never-lose-it/recovery-logic';
import type { DetailLevel } from '../interiors/shared';

export type CameraViewMode = 'isometric' | 'top';

export type CameraRigProps = {
  reducedMotion?: boolean;
  floorWidth: number;
  floorDepth: number;
  viewMode: CameraViewMode;
  focusPoint: Point | null;
  hasSelectedStore?: boolean;
  raiseStoreFocus?: boolean;
  selectedStoreSize?: {width:number;depth:number};
  resetCounter: number;
  zoomStep: { delta: number; counter: number };
  onDetailLevelChange?: (level: DetailLevel) => void;
};

// Nearly top-down District overview: 72° downward, 8° azimuth
const OVERVIEW_ELEVATION = THREE.MathUtils.degToRad(72);
const OVERVIEW_AZIMUTH = THREE.MathUtils.degToRad(8);

// Slightly angled 3D diorama cutaway tilt when inspecting a selected store interior
const CUTAWAY_ELEVATION = THREE.MathUtils.degToRad(58);
const CUTAWAY_AZIMUTH = THREE.MathUtils.degToRad(14);
const CAMERA_RADIUS = 140;

export function CameraRig({
  reducedMotion = false,
  floorWidth,
  floorDepth,
  viewMode,
  focusPoint,
  hasSelectedStore = false,
  raiseStoreFocus,
  selectedStoreSize,
  resetCounter,
  zoomStep,
  onDetailLevelChange,
}: CameraRigProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, size } = useThree();

  const desiredPosition = useRef(new THREE.Vector3());
  const desiredTarget = useRef(new THREE.Vector3());
  const desiredZoom = useRef<number>(6);
  const isAnimating = useRef(true);
  const initialized = useRef(false);
  const lastDetailRef = useRef<DetailLevel>('overview');

  const centerX = floorWidth / 2;
  const centerZ = floorDepth / 2;
  const isPortrait = size.width / Math.max(size.height, 1) < 0.86;

  // On narrow portrait mobile viewports, bias default look-target slightly +Z so the mall
  // sits comfortably in the upper clear area above the mobile bottom sheet.
  const portraitZShift = isPortrait ? floorDepth * 0.14 : 0;

  const computeFitZoom = (mode: CameraViewMode) => {
    const w = Math.max(size.width, 260);
    const h = Math.max(size.height, 260);
    const widthFill = isPortrait ? 0.93 : 0.9;
    const heightFill = isPortrait ? 0.56 : 0.86;

    if (mode === 'top') {
      const spanW = floorWidth + 4;
      const spanH = floorDepth + 4;
      return Math.min((w * widthFill) / spanW, (h * heightFill) / spanH);
    }

    const cosA = Math.cos(OVERVIEW_AZIMUTH);
    const sinA = Math.sin(OVERVIEW_AZIMUTH);
    const sinE = Math.sin(OVERVIEW_ELEVATION);
    const cosE = Math.cos(OVERVIEW_ELEVATION);

    const projW = (floorWidth + 3) * cosA + (floorDepth + 3) * sinA;
    const projH =
      ((floorWidth + 3) * sinA + (floorDepth + 3) * cosA) * sinE + 5 * cosE;

    return Math.min((w * widthFill) / projW, (h * heightFill) / projH);
  };

  const computeOffset = (mode: CameraViewMode, cutawayTilt = false): THREE.Vector3 => {
    if (mode === 'top') {
      return new THREE.Vector3(0, CAMERA_RADIUS, 0.05);
    }
    const elev = cutawayTilt ? CUTAWAY_ELEVATION : OVERVIEW_ELEVATION;
    const azim = cutawayTilt ? CUTAWAY_AZIMUTH : OVERVIEW_AZIMUTH;
    const y = CAMERA_RADIUS * Math.sin(elev);
    const horiz = CAMERA_RADIUS * Math.cos(elev);
    return new THREE.Vector3(
      horiz * Math.sin(azim),
      y,
      horiz * Math.cos(azim),
    );
  };

  // Frame full floor centered & maximized on initial load, resize, mode toggle, or explicit Reset
  useEffect(() => {
    const target = new THREE.Vector3(centerX, 0, centerZ + portraitZShift);
    const offset = computeOffset(viewMode, false);
    const zoom = computeFitZoom(viewMode);

    desiredTarget.current.copy(target);
    desiredPosition.current.copy(target).add(offset);
    desiredZoom.current = zoom;

    if (!initialized.current) {
      initialized.current = true;
      camera.position.copy(desiredPosition.current);
      if ('zoom' in camera) {
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
      }
      if (controlsRef.current) {
        controlsRef.current.target.copy(target);
        controlsRef.current.update();
      }
      isAnimating.current = false;
    } else {
      isAnimating.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floorWidth, floorDepth, viewMode, resetCounter, size.width, size.height]);

  // Smooth cinematic focus & diorama cutaway tilt when selecting/deselecting a store or checkpoint
  useEffect(() => {
    if (!initialized.current) return;
    const fitZoom = computeFitZoom(viewMode);

    if (!focusPoint) {
      const target = new THREE.Vector3(centerX, 0, centerZ + portraitZShift);
      desiredTarget.current.copy(target);
      desiredPosition.current.copy(target).add(computeOffset(viewMode, false));
      desiredZoom.current = fitZoom;
      isAnimating.current = true;
      return;
    }

    const blend = hasSelectedStore ? 1 : 0.62;
    const blendedX = THREE.MathUtils.lerp(centerX, focusPoint.x, blend);
    const blendedZ =
      THREE.MathUtils.lerp(centerZ, focusPoint.z, blend) +
      (isPortrait && !hasSelectedStore ? floorDepth * 0.08 : 0);
    const target = new THREE.Vector3(blendedX, 0, blendedZ);
    const offset = computeOffset(viewMode, hasSelectedStore && viewMode === 'isometric');

    const maxStoreZoom = selectedStoreSize
      ? Math.min(size.width * 0.82, size.height * 0.65) / (Math.hypot(selectedStoreSize.width, selectedStoreSize.depth) + 2)
      : Infinity;
    desiredZoom.current = hasSelectedStore
      ? THREE.MathUtils.clamp(maxStoreZoom, fitZoom, fitZoom * 3)
      : fitZoom * 1.3;
    if (hasSelectedStore && isPortrait && raiseStoreFocus) {
      // Shift the view along camera-up to clear the bottom sheet.
      const screenUp = new THREE.Vector3(0, 1, 0)
        .addScaledVector(offset, -offset.y / offset.lengthSq())
        .normalize();
      target.addScaledVector(screenUp.negate(), size.height * 0.25 / desiredZoom.current);
    }
    desiredTarget.current.copy(target);
    desiredPosition.current.copy(target).add(offset);
    isAnimating.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPoint?.x, focusPoint?.z, hasSelectedStore, raiseStoreFocus, selectedStoreSize?.width, selectedStoreSize?.depth, size.width, size.height, viewMode]);

  // Explicit +/- HUD zoom controls
  useEffect(() => {
    if (zoomStep.counter === 0) return;
    const fitZoom = computeFitZoom(viewMode);
    const currentZoom = 'zoom' in camera ? camera.zoom : fitZoom;
    const factor = zoomStep.delta < 0 ? 1.25 : 0.8;
    desiredZoom.current = THREE.MathUtils.clamp(
      currentZoom * factor,
      fitZoom * 0.52,
      fitZoom * 3.4,
    );
    if (controlsRef.current) {
      desiredTarget.current.copy(controlsRef.current.target);
      desiredPosition.current.copy(camera.position);
    }
    isAnimating.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomStep.counter, zoomStep.delta]);

  const minZoom = Math.max(computeFitZoom(viewMode) * 0.48, 1.4);
  const maxZoom = Math.max(computeFitZoom(viewMode) * 3.6, 20);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (isAnimating.current) {
      const k = reducedMotion ? 1 : 1 - Math.exp(-5.6 * Math.min(delta, 0.05));
      camera.position.lerp(desiredPosition.current, k);
      controls.target.lerp(desiredTarget.current, k);

      let zoomDone = true;
      if ('zoom' in camera) {
        const nextZoom = THREE.MathUtils.lerp(camera.zoom, desiredZoom.current, k);
        if (Math.abs(nextZoom - camera.zoom) > 0.002) {
          camera.zoom = nextZoom;
          camera.updateProjectionMatrix();
        }
        zoomDone = Math.abs(camera.zoom - desiredZoom.current) < 0.02;
      }

      if (
        camera.position.distanceTo(desiredPosition.current) < 0.08 &&
        controls.target.distanceTo(desiredTarget.current) < 0.08 &&
        zoomDone
      ) {
        isAnimating.current = false;
      }
    }

    controls.update();

    if (onDetailLevelChange && 'zoom' in camera) {
      const fitZoom = Math.max(computeFitZoom(viewMode), 0.1);
      const ratio = camera.zoom / fitZoom;
      const nextLevel: DetailLevel = hasSelectedStore
        ? 'selected'
        : ratio >= 1.32
          ? 'zoomed'
          : 'overview';
      if (nextLevel !== lastDetailRef.current) {
        lastDetailRef.current = nextLevel;
        onDetailLevelChange(nextLevel);
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!reducedMotion}
      dampingFactor={0.075}
      minZoom={minZoom}
      maxZoom={maxZoom}
      minPolarAngle={0.04}
      maxPolarAngle={Math.PI / 2.25}
      onStart={() => {
        isAnimating.current = false;
      }}
    />
  );
}
