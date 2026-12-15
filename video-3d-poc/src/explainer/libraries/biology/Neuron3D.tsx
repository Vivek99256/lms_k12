// 3D neuron (cell body with nucleus, dendrites, myelinated axon, axon terminals) next to a muscle fibre, with a signal that travels
// along the axon and makes the fibre contract. Real depth: used with an orbiting camera. Concept-level asset (nervous tissue, signal transmission).
// Units: soma radius 1.1; the axon runs along +x to x = 14; the muscle fibre is at x = 17.7 (axis along z).
import React, {useMemo} from 'react';
import * as THREE from 'three';
import {clamp, ease, lerp, mulberry32} from '../../../lib/anim';
import type {AssetCtx, AssetDef} from '../../engine/types';

const AXON = new THREE.CatmullRomCurve3([new THREE.Vector3(1.3, 0, 0), new THREE.Vector3(4, 0.55, 0.3), new THREE.Vector3(8, -0.45, -0.25), new THREE.Vector3(11.4, 0.3, 0.2), new THREE.Vector3(14, 0, 0)]);

/** A tapered limb between two points (cylinder with different end radii), oriented along the segment. */
const Limb: React.FC<{a: THREE.Vector3; b: THREE.Vector3; r0: number; r1: number; color: string; emissive?: string; ei?: number}> = ({a, b, r0, r1, color, emissive = '#000000', ei = 0}) => {
  const {pos, quat, len} = useMemo(() => {
    const d = b.clone().sub(a), l = d.length();
    return {pos: a.clone().add(b).multiplyScalar(0.5), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), len: l};
  }, [a, b]);
  return (
    <mesh position={pos} quaternion={quat}>
      <cylinderGeometry args={[r1, r0, len, 10, 1]} />
      <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={ei} roughness={0.5} metalness={0.05} />
    </mesh>
  );
};

type Branch = {pts: THREE.Vector3[]; r0: number};
function buildDendrites(): Branch[] {
  const rnd = mulberry32(9);
  const out: Branch[] = [];
  const dirs: [number, number, number][] = [[-1, 0.9, 0.2], [-1, 0.35, 0.9], [-1, -0.5, 0.8], [-1, -0.95, -0.1], [-1, -0.2, -0.95], [-1, 0.5, -0.8], [-0.2, 1, 0.1], [-0.15, -1, 0.2]];
  for (const d of dirs) {
    const dir = new THREE.Vector3(...d).normalize();
    const start = dir.clone().multiplyScalar(1.05);
    const mid = dir.clone().multiplyScalar(2.3).add(new THREE.Vector3((rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5));
    const end = dir.clone().multiplyScalar(3.6).add(new THREE.Vector3((rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9));
    const curve = new THREE.CatmullRomCurve3([start, mid, end]);
    out.push({pts: curve.getPoints(7), r0: 0.2});
    for (let k = 0; k < 2; k++) {
      const base = curve.getPoint(0.55 + k * 0.25);
      const side = dir.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6)).normalize();
      const sc = new THREE.CatmullRomCurve3([base, base.clone().add(side.clone().multiplyScalar(0.8)), base.clone().add(side.clone().multiplyScalar(1.5))]);
      out.push({pts: sc.getPoints(4), r0: 0.1});
    }
  }
  return out;
}

const TERMINALS: [number, number, number][] = [[15.95, 1.25, -1.6], [16.05, 0.55, -0.7], [16.1, 0, 0.1], [16.05, -0.6, 0.95], [15.95, -1.2, 1.8]];

export const Neuron3D: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const recv = ctx.p('receive'), fire = ctx.p('fire'), deliver = ctx.p('deliver');
  const f = ctx.frame;
  const dendrites = useMemo(buildDendrites, []);
  const axonPts = useMemo(() => AXON.getPoints(40), []);
  const pulseU = clamp(fire);
  const pulse = AXON.getPoint(pulseU);
  const flicker = 0.75 + 0.25 * Math.sin(f / 3);
  const dGlow = recv > 0 && fire < 0.05 ? (0.5 + 0.5 * Math.sin(f / 3)) * recv : 0;
  const somaGlow = ease.outCubic(clamp(fire * 8)) * (1 - clamp((fire - 0.12) * 5));
  const bulbGlow = deliver > 0 ? (0.4 + 0.6 * Math.sin(f / 2.5) ** 2) * Math.min(1, deliver * 3) : 0;
  const contract = ease.inOutCubic(clamp(deliver * 1.6));
  const myelin = useMemo(() => Array.from({length: 8}, (_, k) => {
    const u = 0.1 + k * 0.105;
    const p = AXON.getPoint(u), t = AXON.getTangent(u);
    return {p, q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), t), u};
  }), []);
  const strands = useMemo(() => Array.from({length: 26}, (_, i) => i), []);
  return (
    <group>
      {/* cell body */}
      <mesh><sphereGeometry args={[1.1, 40, 28]} /><meshStandardMaterial color="#6f8fe8" transparent opacity={0.62} roughness={0.35} emissive="#3a5fe0" emissiveIntensity={0.25 + somaGlow * 1.2} depthWrite={false} /></mesh>
      <mesh position={[0.1, 0.05, 0]}><sphereGeometry args={[0.5, 28, 20]} /><meshStandardMaterial color="#2c3f9a" roughness={0.4} /></mesh>
      <mesh position={[0.24, 0.12, 0.2]}><sphereGeometry args={[0.18, 16, 12]} /><meshStandardMaterial color="#e8a838" emissive="#e8a838" emissiveIntensity={0.3} /></mesh>
      {/* axon hillock */}
      <mesh position={[1.35, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.42, 0.9, 20]} /><meshStandardMaterial color="#7da3ff" roughness={0.45} /></mesh>
      {/* dendrites */}
      {dendrites.map((br, bi) => br.pts.slice(0, -1).map((p, i) => {
        const t = i / (br.pts.length - 1);
        return <Limb key={`${bi}-${i}`} a={p} b={br.pts[i + 1]} r0={br.r0 * (1 - t * 0.78)} r1={br.r0 * (1 - (t + 1 / (br.pts.length - 1)) * 0.78)} color="#6f8fe8" emissive="#ffd25a" ei={dGlow * 0.9 * (t > 0.5 ? 1 : 0.4)} />;
      }))}
      {/* axon (a tube of segments along the curve) */}
      {axonPts.slice(0, -1).map((p, i) => <Limb key={i} a={p} b={axonPts[i + 1]} r0={0.17} r1={0.17} color="#8fb0ff" emissive="#ffe27a" ei={clamp(pulseU * 40 - i) > 0 && pulseU < 1 && Math.abs(i / 40 - pulseU) < 0.05 ? 1.1 : 0.12} />)}
      {/* myelin sheath segments */}
      {myelin.map((m, k) => (
        <mesh key={k} position={m.p} quaternion={m.q} scale={[0.62, 0.36, 0.36]}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial color="#f4e0a4" roughness={0.55} transparent opacity={0.9} emissive="#ffd25a" emissiveIntensity={Math.abs(m.u - pulseU) < 0.07 && pulseU > 0 && pulseU < 1 ? 0.5 : 0} />
        </mesh>
      ))}
      {/* the signal */}
      {fire > 0 && fire < 1 ? (
        <group position={pulse}>
          <mesh><sphereGeometry args={[0.34 * flicker, 20, 14]} /><meshBasicMaterial color="#fff3b0" transparent opacity={0.95} /></mesh>
          <mesh><sphereGeometry args={[0.62, 20, 14]} /><meshBasicMaterial color="#ffb703" transparent opacity={0.28} depthWrite={false} /></mesh>
          <pointLight color="#ffd166" intensity={9} distance={6} decay={1.6} />
        </group>
      ) : null}
      {/* terminals */}
      {TERMINALS.map((t, i) => (
        <group key={i}>
          <Limb a={new THREE.Vector3(14, 0, 0)} b={new THREE.Vector3(t[0] - 0.35, t[1], t[2])} r0={0.11} r1={0.07} color="#8fb0ff" />
          <mesh position={t}><sphereGeometry args={[0.3 + 0.05 * bulbGlow, 18, 12]} /><meshStandardMaterial color="#ffb86b" emissive="#ff9f1c" emissiveIntensity={0.25 + bulbGlow * 1.4} roughness={0.4} /></mesh>
        </group>
      ))}
      {/* muscle fibre: axis along z, striated, contracts when the signal is delivered */}
      <group position={[17.7, 0, 0]} scale={[1 + 0.12 * contract, 1 + 0.12 * contract, 1 - 0.2 * contract]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[1.4, 1.4, 9, 36, 1]} /><meshStandardMaterial color="#d9534f" roughness={0.55} emissive="#ff6a3d" emissiveIntensity={contract * 0.45} /></mesh>
        {strands.map((i) => <mesh key={i} position={[0, 0, -4.2 + i * 0.33]} rotation={[0, 0, 0]}><torusGeometry args={[1.41, 0.035, 8, 40]} /><meshStandardMaterial color="#8e2f2b" /></mesh>)}
        <mesh position={[0, 0, 4.5]}><sphereGeometry args={[1.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#d9534f" /></mesh>
        <mesh position={[0, 0, -4.5]} rotation={[Math.PI, 0, 0]}><sphereGeometry args={[1.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color="#d9534f" /></mesh>
      </group>
    </group>
  );
};

export const neuron3dAsset: AssetDef = {
  id: 'biology.neuron-3d',
  kind: 'model3d',
  subject: 'biology',
  title: 'Neuron in 3D with a muscle fibre',
  concepts: ['neuron', 'nerve cell', 'nervous tissue', 'axon', 'dendrite', 'cell body', 'axon terminal', 'signal', 'message', 'muscle fibre', 'myelin'],
  description: 'Neuron with cell body, nucleus, dendrites, myelinated axon and axon terminals touching a striated muscle fibre. receive lights the dendrites, fire sends the signal down the axon, deliver lights the terminals and contracts the fibre.',
  props: {},
  actions: {
    receive: {description: 'Dendrites light up as they receive a signal.', params: {}},
    fire: {description: 'The signal travels from the cell body along the axon (progress of the action = distance).', params: {}},
    deliver: {description: 'Axon terminals pass the signal on; the muscle fibre contracts.', params: {}},
  },
  renderer: 'r3f',
  licence: {type: 'own'},
  component: Neuron3D,
};
export {lerp};
