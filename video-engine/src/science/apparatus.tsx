// Laboratory apparatus, modelled procedurally at real proportions (1 = 10 cm). Each piece stands on y = 0 at its own origin.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {MAT, liquidMaterial, useGlass} from './materials.tsx';
import {clamp, rand} from './timeline.ts';

const useM = <T,>(f: () => T, deps: unknown[] = []) => useMemo(f, deps); // eslint-disable-line react-hooks/exhaustive-deps

/** Clamp stand: heavy base plate, vertical rod, a boss head and a horizontal clamp at height h. */
export const ClampStand: React.FC<{h: number; reach?: number}> = ({h, reach = 0.25}) => {
  const steel = useM(() => MAT.metal('#B9C0CA'));
  const dark = useM(() => MAT.plastic('#2A2E38', 0.6));
  return (
    <group>
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow material={dark}><boxGeometry args={[0.55, 0.04, 0.35]} /></mesh>
      <mesh position={[-0.15, h / 2 + 0.25, 0]} castShadow material={steel}><cylinderGeometry args={[0.012, 0.012, h + 0.5, 16]} /></mesh>
      <mesh position={[-0.15, h, 0]} castShadow material={dark}><boxGeometry args={[0.06, 0.06, 0.06]} /></mesh>
      <mesh position={[-0.15 + reach / 2, h, 0]} rotation={[0, 0, Math.PI / 2]} castShadow material={steel}><cylinderGeometry args={[0.008, 0.008, reach, 12]} /></mesh>
    </group>
  );
};

/** Laser pointer held level in a clamp, pointing along +x. `on` 0..1 lights the aperture and the indicator. Aperture at x = +0.24, y = h. */
export const LaserOnStand: React.FC<{h: number; on: number}> = ({h, on}) => {
  const body = useM(() => MAT.metal('#3A3F4B'));
  const cap = useM(() => MAT.metal('#C9CED6'));
  const led = useMemo(() => new THREE.MeshBasicMaterial({color: '#FF3B2F', toneMapped: false}), []);
  led.color.set(on > 0 ? '#FF4A3D' : '#5A2320');
  return (
    <group>
      <ClampStand h={h} reach={0.2} />
      <group position={[0.1, h, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <mesh castShadow material={body}><cylinderGeometry args={[0.022, 0.022, 0.28, 24]} /></mesh>
        <mesh position={[0, 0.15, 0]} castShadow material={cap}><cylinderGeometry args={[0.019, 0.022, 0.03, 24]} /></mesh>
        <mesh position={[0, -0.145, 0]} material={cap}><cylinderGeometry args={[0.022, 0.02, 0.02, 24]} /></mesh>
        <mesh position={[0.022, 0.02, 0]} rotation={[0, 0, Math.PI / 2]} material={led}><cylinderGeometry args={[0.007, 0.007, 0.006, 12]} /></mesh>
      </group>
    </group>
  );
};

/** Small white card on a foot that catches the beam. Faces -x. */
export const Screen: React.FC = () => {
  const paper = useM(() => MAT.paper());
  const foot = useM(() => MAT.plastic('#2A2E38'));
  return (
    <group>
      <mesh position={[0, 0.015, 0]} castShadow material={foot}><boxGeometry args={[0.12, 0.03, 0.25]} /></mesh>
      <mesh position={[0, 0.27, 0]} castShadow receiveShadow material={paper}><boxGeometry args={[0.01, 0.48, 0.34]} /></mesh>
    </group>
  );
};

/** Bench: a long top with an apron; `dark` darkens it. */
export const Bench: React.FC<{w?: number; d?: number}> = ({w = 8, d = 2.4}) => {
  const top = useM(() => MAT.benchTop());
  const wood = useM(() => MAT.benchWood());
  return (
    <group>
      <mesh position={[0, -0.03, 0]} receiveShadow material={top}><boxGeometry args={[w, 0.06, d]} /></mesh>
      <mesh position={[0, -0.5, d / 2 - 0.05]} material={wood}><boxGeometry args={[w, 0.9, 0.08]} /></mesh>
    </group>
  );
};

/** Glass funnel with a folded filter-paper cone on a stand, its stem over a beaker below. `residue` 0..1 = particles caught on the paper.
 *  Drops fall from the stem every `period` s while `flow` > 0. The funnel mouth is at y = top. */
export const FilterFunnel: React.FC<{top: number; residueColor: string; residue: number; liquidColor: string; liquid: number; t: number; flow: number; dropColor: string}> = ({top, residueColor, residue, liquidColor, liquid, t, flow, dropColor}) => {
  const glass = useGlass(false);
  const paper = useM(() => MAT.paper());
  const cone = useM(() => { const g = new THREE.CylinderGeometry(0.28, 0.02, 0.36, 48, 1, true); return g; });
  const stem = useM(() => new THREE.CylinderGeometry(0.018, 0.012, 0.32, 20, 1, true));
  const rim = glass.rim;
  const res = useMemo(() => liquidMaterial(residueColor, 1, false), [residueColor]);
  const pool = useMemo(() => liquidMaterial(liquidColor, 0.75, false), [liquidColor]);
  const drop = useMemo(() => liquidMaterial(dropColor, 0.6, false), [dropColor]);
  const yCone = top - 0.18, yStem = top - 0.36 - 0.16;
  // drops: positions are a function of time; each lives `fall` seconds
  const period = 0.55, fall = 0.42, stemTip = top - 0.36 - 0.32;
  const drops: number[] = [];
  if (flow > 0) for (let k = 0; k < 2; k++) { const ph = ((t + k * period) % period) / period; drops.push(ph); }
  return (
    <group>
      <ClampStand h={top - 0.1} reach={0.34} />
      <group position={[0.19, 0, 0]}>
        <mesh position={[0, yCone, 0]} geometry={cone} material={glass.body} renderOrder={2} />
        <mesh position={[0, yCone, 0]} geometry={cone} material={rim} renderOrder={3} />
        <mesh position={[0, yStem, 0]} geometry={stem} material={glass.body} renderOrder={2} />
        <mesh position={[0, yStem, 0]} geometry={stem} material={rim} renderOrder={3} />
        {/* folded filter paper: a slightly smaller opaque cone */}
        <mesh position={[0, yCone + 0.02, 0]} material={paper} castShadow><cylinderGeometry args={[0.255, 0.02, 0.33, 40, 1, true]} /></mesh>
        {/* liquid still standing in the paper, and the residue caught at the bottom of the cone */}
        {liquid > 0 ? <mesh position={[0, yCone - 0.05 + 0.08 * liquid, 0]} material={pool}><cylinderGeometry args={[0.08 + 0.14 * liquid, 0.03, 0.16 * liquid + 0.01, 32]} /></mesh> : null}
        {residue > 0 ? <mesh position={[0, yCone - 0.11, 0]} material={res}><cylinderGeometry args={[0.04 + 0.07 * residue, 0.022, 0.07 * residue + 0.005, 32]} /></mesh> : null}
        {drops.map((ph, i) => (
          <mesh key={i} position={[0, stemTip - (ph * fall) ** 1.6 * 2.2, 0]} scale={[1, 1.35, 1]} material={drop}><sphereGeometry args={[0.012, 12, 10]} /></mesh>
        ))}
      </group>
    </group>
  );
};

/** Rack for test tubes: holes along x at `pitch`. Tubes are placed by the caller at (i * pitch, 0.04, 0). */
export const TubeRack: React.FC<{n: number; pitch?: number}> = ({n, pitch = 0.3}) => {
  const p = useM(() => MAT.plastic('#E8EEF5', 0.5));
  const w = (n - 1) * pitch + 0.3;
  return (
    <group position={[((n - 1) * pitch) / 2, 0, 0]}>
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow material={p}><boxGeometry args={[w, 0.03, 0.26]} /></mesh>
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow material={p}><boxGeometry args={[w, 0.04, 0.26]} /></mesh>
      {[-w / 2 + 0.02, w / 2 - 0.02].map((x, i) => <mesh key={i} position={[x, 0.18, 0]} castShadow material={p}><boxGeometry args={[0.03, 0.34, 0.26]} /></mesh>)}
    </group>
  );
};

/** Sparse dust motes (for forests / rooms): positions in a box, drifting slowly. Glow only where `light(x,y,z)` > 0. */
export function motePositions(n: number, seed: number, box: [number, number, number], center: [number, number, number], t: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const ph = rand(seed, i) * 100;
    out.push([
      center[0] + (rand(seed + 1, i) - 0.5) * box[0] + 0.15 * Math.sin(t * 0.21 + ph),
      center[1] + (((rand(seed + 2, i) + t * 0.004 * (0.5 + rand(seed + 3, i))) % 1) - 0.5) * box[1],
      center[2] + (rand(seed + 4, i) - 0.5) * box[2] + 0.15 * Math.cos(t * 0.17 + ph),
    ]);
  }
  return out;
}

export const clamp01 = clamp;
