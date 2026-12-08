// Bench centrifuge with a swing-bucket rotor (1 = 10 cm, about 40 cm across). Everything follows from the speed profile:
//   rotor angle   = integral of the shown angular speed (capped so it reads on 30 fps video, plus motion-blur ghosts and a blur disc)
//   bucket angle  = atan(k * w^2): the buckets hang down at rest and swing out to (almost) horizontal as the speed grows,
//                   so the tube bottoms point outward, exactly as in a real swing-bucket rotor
//   separation    = grows with the integral of w^2 (centrifugal acceleration over time): the pellet builds at the tube bottoms and the
//                   liquid above clears. When the rotor stops the buckets hang down again and the pellet is at the bottom.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {MAT, fresnelMaterial, liquidMaterial} from './materials.tsx';
import {Vessel} from './vessels.tsx';
import {clamp, lerp} from './timeline.ts';

import {spinState} from './spin.ts';
export {speedAt, spinState, type SpinProfile} from './spin.ts';

const MUD = new THREE.Color('#9C7A52'), CLEAR = new THREE.Color('#D9D3C2');

/** One tube in its bucket. tilt 0 = hanging, pi/2 = horizontal with the bottom outward (+x in the arm frame). */
const Bucket: React.FC<{tilt: number; progress: number; ghost?: number; metal: THREE.Material; ghostMat: THREE.Material}> = ({tilt, progress, ghost = 0, metal, ghostMat}) => {
  const liquid = '#' + MUD.clone().lerp(CLEAR, progress * 0.85).getHexString();
  return (
    <group rotation={[0, 0, tilt]} scale={0.62}>
      {/* pivot at the top of the bucket; the bucket hangs below it (scaled so a hanging bucket clears the chamber floor) */}
      <group position={[0, -0.55, 0]}>
        {ghost > 0 ? (
          <mesh material={ghostMat}><cylinderGeometry args={[0.13, 0.12, 1.0, 20]} /></mesh>
        ) : (
          <>
            <mesh castShadow material={metal}><cylinderGeometry args={[0.13, 0.12, 1.0, 28, 1, true]} /></mesh>
            <mesh position={[0, -0.5, 0]} material={metal}><cylinderGeometry args={[0.12, 0.1, 0.04, 28]} /></mesh>
            <group position={[0, -0.48, 0]} scale={[1, 1.0, 1]}>
              <Vessel kind="test_tube" dark={false} color={liquid} turbidity={lerp(0.72, 0.12, progress)} fill={0.82}
                layers={[{color: '#5A3B1E', frac: 0.02 + 0.12 * progress, turbidity: 1}, {color: liquid, frac: 0.86 - 0.12 * progress, turbidity: lerp(0.72, 0.12, progress)}]} separated={progress > 0.02 ? 1 : 0} />
            </group>
          </>
        )}
      </group>
    </group>
  );
};

export const Centrifuge: React.FC<{state: ReturnType<typeof spinState>; lidOpen?: number}> = ({state, lidOpen = 1}) => {
  const white = useMemo(() => MAT.plastic('#EEF1F5', 0.35), []);
  const grey = useMemo(() => MAT.plastic('#5B6170', 0.5), []);
  const chamber = useMemo(() => MAT.plastic('#2B2F3A', 0.6), []);
  const metal = useMemo(() => MAT.metal('#C4CAD3'), []);
  const ghostMat = useMemo(() => new THREE.MeshStandardMaterial({color: '#C4CAD3', metalness: 0.6, roughness: 0.3, transparent: true, opacity: 0.12, depthWrite: false}), []);
  const blur = useMemo(() => new THREE.MeshBasicMaterial({color: '#AEB6C4', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide}), []);
  const lidGlass = useMemo(() => fresnelMaterial('#DDE8FF', 2, 0.6), []);
  const display = useMemo(() => new THREE.MeshBasicMaterial({color: '#0F1A12', toneMapped: false}), []);
  const bar = useMemo(() => new THREE.MeshBasicMaterial({color: '#4BE37A', toneMapped: false}), []);
  const body = useMemo(() => {
    const pts = [new THREE.Vector2(0.001, 0), new THREE.Vector2(1.85, 0), new THREE.Vector2(1.95, 0.08), new THREE.Vector2(1.95, 1.05), new THREE.Vector2(1.88, 1.15), new THREE.Vector2(1.62, 1.15), new THREE.Vector2(1.6, 1.12), new THREE.Vector2(1.6, 0.2), new THREE.Vector2(0.001, 0.2)];
    const g = new THREE.LatheGeometry(pts, 72); g.computeVertexNormals(); return g;
  }, []);
  const {angle, speed, progress, tilt} = state;
  blur.opacity = 0.32 * clamp((speed - 0.35) / 0.65);
  const arms = [0, 1, 2, 3];
  const ghosts = speed > 0.25 ? [1, 2, 3, 4] : [];
  return (
    <group>
      <mesh geometry={body} material={white} castShadow receiveShadow />
      {/* chamber wall and floor */}
      <mesh position={[0, 0.67, 0]} material={chamber}><cylinderGeometry args={[1.6, 1.6, 0.94, 64, 1, true]} /></mesh>
      <mesh position={[0, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]} material={chamber}><circleGeometry args={[1.6, 64]} /></mesh>
      {/* control panel on the front (+z): display with a speed bar that fills with the speed */}
      <group position={[0, 0.55, 1.93]} rotation={[-0.12, 0, 0]}>
        <mesh material={grey}><boxGeometry args={[1.3, 0.42, 0.05]} /></mesh>
        <mesh position={[-0.25, 0.02, 0.03]} material={display}><boxGeometry args={[0.6, 0.2, 0.01]} /></mesh>
        <mesh position={[-0.53 + 0.27 * speed, 0.02, 0.04]} material={bar}><boxGeometry args={[0.54 * speed + 0.001, 0.08, 0.005]} /></mesh>
        {[0.25, 0.42].map((x, i) => <mesh key={i} position={[x, 0.02, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={white}><cylinderGeometry args={[0.06, 0.06, 0.03, 20]} /></mesh>)}
      </group>
      {/* lid hinged at the back, open */}
      <group position={[0, 1.15, -1.9]} rotation={[-(1.85 * lidOpen), 0, 0]}>
        <mesh position={[0, 0.03, 1.9]} material={white} castShadow><cylinderGeometry args={[1.92, 1.92, 0.08, 64, 1, false, 0, Math.PI * 2]} /></mesh>
        <mesh position={[0, 0.075, 1.9]} material={lidGlass}><circleGeometry args={[1.1, 48]} /></mesh>
      </group>
      {/* rotor */}
      <group position={[0, 1.02, 0]} rotation={[0, angle, 0]}>
        <mesh material={metal} castShadow><cylinderGeometry args={[0.28, 0.32, 0.16, 32]} /></mesh>
        {arms.map((i) => (
          <group key={i} rotation={[0, (i * Math.PI) / 2, 0]}>
            <mesh position={[0.42, 0, 0]} material={metal} castShadow><boxGeometry args={[0.5, 0.08, 0.14]} /></mesh>
            {/* yoke: two side plates with the pivot */}
            {[-0.17, 0.17].map((z, k) => <mesh key={k} position={[0.72, 0, z]} material={metal}><boxGeometry args={[0.08, 0.16, 0.025]} /></mesh>)}
            <group position={[0.72, 0, 0]}>
              {/* the bucket swings about the tangential (z) axis: positive tilt lifts the bottom outward (+x) */}
              <Bucket tilt={tilt} progress={progress} metal={metal} ghostMat={ghostMat} />
            </group>
          </group>
        ))}
      </group>
      {/* motion-blur ghosts trailing the buckets, and a faint disc swept by them at speed */}
      {ghosts.map((g) => (
        <group key={g} position={[0, 1.02, 0]} rotation={[0, angle - g * 0.11 * speed, 0]}>
          {arms.map((i) => <group key={i} rotation={[0, (i * Math.PI) / 2, 0]}><group position={[0.72, 0, 0]}><Bucket tilt={tilt} progress={progress} ghost={g} metal={metal} ghostMat={ghostMat} /></group></group>)}
        </group>
      ))}
      <mesh position={[0, 1.02, 0]} rotation={[-Math.PI / 2, 0, 0]} material={blur}><ringGeometry args={[0.6, 1.62, 64]} /></mesh>
    </group>
  );
};

export const tubeLiquid = (progress: number) => '#' + MUD.clone().lerp(CLEAR, progress * 0.85).getHexString();
export const liquidFor = liquidMaterial;
