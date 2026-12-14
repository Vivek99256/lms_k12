// Shared stage for every three.* component: a Remotion ThreeCanvas with a transparent background (so it composes over the board / paper surface),
// flat colour output (no tone mapping, so a palette colour looks like itself), a soft key light plus fill, and a contact-shadow floor.
// The camera is set from a pure CameraPose on every render and never animated by a clock: output depends only on the frame.
import React, {useEffect, useLayoutEffect, useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {useSurface} from '../../../theme.tsx';
import type {CameraPose} from './camera.ts';

export const FOV = 32;

const CameraRig: React.FC<{pose: CameraPose}> = ({pose}) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useLayoutEffect(() => {
    camera.position.set(...pose.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(...pose.look);
    camera.fov = pose.fov;
    camera.near = 0.1;
    camera.far = 200;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  });
  return null;
};

export const Lights: React.FC<{radius: number}> = ({radius}) => {
  const s = useSurface();
  const dark = s.kind === 'dark';
  const k = Math.max(1, radius);
  return (
    <>
      <hemisphereLight args={['#FFFFFF', dark ? '#6C7090' : '#D9D2C2', dark ? 1.35 : 1.5]} />
      <directionalLight position={[0.55 * k, 1.5 * k, 1.1 * k]} intensity={dark ? 1.6 : 1.9} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-k * 1.6} shadow-camera-right={k * 1.6} shadow-camera-top={k * 1.6} shadow-camera-bottom={-k * 1.6} shadow-camera-near={0.5} shadow-camera-far={k * 8} shadow-radius={6} shadow-bias={-0.0008} />
      <directionalLight position={[-1.2 * k, 0.6 * k, -0.4 * k]} intensity={0.55} />
    </>
  );
};

/** A floor that is invisible except for the soft shadows that fall on it. */
export const ShadowFloor: React.FC<{y?: number; size: number}> = ({y = 0, size}) => {
  const s = useSurface();
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y - 0.002, 0]} receiveShadow>
      <planeGeometry args={[size * 3, size * 3]} />
      <shadowMaterial color={s.kind === 'dark' ? '#000000' : s.ink} opacity={s.kind === 'dark' ? 0.5 : 0.2} />
    </mesh>
  );
};

type StageProps = {width: number; height: number; pose: CameraPose; radius: number; floorY?: number; shadows?: boolean; children: React.ReactNode; overlay?: React.ReactNode};

export const ThreeStage: React.FC<StageProps> = ({width, height, pose, radius, floorY = 0, shadows = true, children, overlay}) => {
  return (
    <div style={{position: 'relative', width, height, overflow: 'hidden'}}>
      <ThreeCanvas
        width={width} height={height} flat shadows={shadows ? 'variance' : false}
        gl={{antialias: true, alpha: true}}
        onCreated={({gl}) => { gl.localClippingEnabled = true; gl.setClearColor(0x000000, 0); }}
        camera={{fov: pose.fov, position: pose.pos, near: 0.1, far: 200}}
      >
        <CameraRig pose={pose} />
        <Lights radius={radius} />
        {shadows ? <ShadowFloor y={floorY} size={radius} /> : null}
        {children}
      </ThreeCanvas>
      {overlay ? <div style={{position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none'}}>{overlay}</div> : null}
    </div>
  );
};

/** Create a three.js resource for the given dependencies and dispose it when they change or the component unmounts. */
export function useDisposable<T extends {dispose(): void}>(make: () => T, deps: React.DependencyList): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(make, deps);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

/** Edges of a mesh as hairlines (crisp, flat educational outline). */
export function edgesOf(geo: THREE.BufferGeometry, threshold = 28): THREE.EdgesGeometry { return new THREE.EdgesGeometry(geo, threshold); }

export function geometryFromSoup(positions: number[], normals: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return g;
}
