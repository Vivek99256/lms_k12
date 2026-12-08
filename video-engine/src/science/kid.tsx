// A simple cartoon child (about 1.35 m), procedural, used only when a human action IS the explanation. Pose inputs: where each hand
// should be (two-bone arm IK), how far the body leans, and a stepping phase for the feet. No talking, pointing or presenting poses.
import React, {useMemo} from 'react';
import * as THREE from 'three';
import type {V3} from './types.ts';

export type KidLook = {shirt: string; shorts: string; skin: string; hair: string; hairStyle: 'short' | 'bun' | 'pony'};
export type KidPose = {
  /** hand targets in the kid's LOCAL frame (x right, y up, z forward), metres */
  leftHand: V3; rightHand: V3;
  /** lean back (radians, positive = away from where the kid faces) */
  lean: number;
  /** foot stepping phase (radians) and amplitude (0..1) */
  step: number; stepAmp: number;
  smile?: number;
};

const UPPER = 0.25, FORE = 0.24;

/** Two-bone IK in the shoulder's frame: returns elbow and hand positions (hand clamped to reach). */
function armIK(S: THREE.Vector3, T: THREE.Vector3, pole: THREE.Vector3): {elbow: THREE.Vector3; hand: THREE.Vector3} {
  const d = T.clone().sub(S);
  const L = Math.min(d.length(), UPPER + FORE - 0.002);
  const dir = d.normalize();
  const hand = S.clone().add(dir.clone().multiplyScalar(L));
  const a = (UPPER * UPPER - FORE * FORE + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
  const side = pole.clone().sub(S).sub(dir.clone().multiplyScalar(pole.clone().sub(S).dot(dir))).normalize();
  const elbow = S.clone().add(dir.clone().multiplyScalar(a)).add(side.multiplyScalar(h));
  return {elbow, hand};
}

/** A capsule-ish limb between two points. */
const Bone: React.FC<{a: THREE.Vector3; b: THREE.Vector3; r: number; mat: THREE.Material}> = ({a, b, r, mat}) => {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const len = a.distanceTo(b);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return (
    <group position={mid} quaternion={q}>
      <mesh castShadow material={mat}><capsuleGeometry args={[r, Math.max(0.001, len), 6, 14]} /></mesh>
    </group>
  );
};

export const Kid: React.FC<{look: KidLook; pose: KidPose}> = ({look, pose}) => {
  const m = useMemo(() => ({
    shirt: new THREE.MeshStandardMaterial({color: look.shirt, roughness: 0.75}),
    shorts: new THREE.MeshStandardMaterial({color: look.shorts, roughness: 0.8}),
    skin: new THREE.MeshStandardMaterial({color: look.skin, roughness: 0.6}),
    hair: new THREE.MeshStandardMaterial({color: look.hair, roughness: 0.7}),
    shoe: new THREE.MeshStandardMaterial({color: '#2B2F3A', roughness: 0.6}),
    eye: new THREE.MeshBasicMaterial({color: '#1B1F2B'}),
    mouth: new THREE.MeshBasicMaterial({color: '#7A2E2A'}),
    sock: new THREE.MeshStandardMaterial({color: '#F4F4F4', roughness: 0.8}),
  }), [look]);
  const hipY = 0.68;
  // legs: stepping in place (sideways shuffle while spinning)
  const legs = [-1, 1].map((s) => {
    const ph = pose.step + (s > 0 ? Math.PI : 0);
    const lift = Math.max(0, Math.sin(ph)) * 0.09 * pose.stepAmp;
    const swing = Math.cos(ph) * 0.07 * pose.stepAmp;
    const hip = new THREE.Vector3(s * 0.085, hipY, 0);
    const foot = new THREE.Vector3(s * 0.1 + swing * 0.3, 0.05 + lift, swing);
    const knee = hip.clone().lerp(foot, 0.5).add(new THREE.Vector3(0, 0, 0.04 + lift * 0.6));
    return {hip, knee, foot};
  });
  return (
    <group>
      {legs.map((l, i) => (
        <group key={i}>
          <Bone a={l.hip} b={l.knee} r={0.05} mat={m.skin} />
          <Bone a={l.knee} b={l.foot.clone().add(new THREE.Vector3(0, 0.06, 0))} r={0.045} mat={m.skin} />
          <mesh position={[l.foot.x, l.foot.y + 0.05, l.foot.z]} material={m.sock}><cylinderGeometry args={[0.05, 0.05, 0.06, 12]} /></mesh>
          <mesh position={[l.foot.x, l.foot.y, l.foot.z + 0.04]} castShadow material={m.shoe}><boxGeometry args={[0.1, 0.07, 0.2]} /></mesh>
        </group>
      ))}
      {/* upper body leans back about the hips */}
      <group position={[0, hipY, 0]} rotation={[-pose.lean, 0, 0]}>
        <mesh position={[0, 0.02, 0]} castShadow material={m.shorts}><cylinderGeometry args={[0.15, 0.16, 0.16, 18]} /></mesh>
        <mesh position={[0, 0.25, 0]} castShadow material={m.shirt}><capsuleGeometry args={[0.15, 0.22, 8, 18]} /></mesh>
        <mesh position={[0, 0.47, 0]} material={m.skin}><cylinderGeometry args={[0.045, 0.05, 0.08, 12]} /></mesh>
        {/* head */}
        <group position={[0, 0.62, 0]}>
          <mesh castShadow material={m.skin}><sphereGeometry args={[0.13, 28, 20]} /></mesh>
          <mesh position={[0, 0.03, -0.012]} scale={[1.06, 1.0, 1.06]} material={m.hair}><sphereGeometry args={[0.13, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.52]} /></mesh>
          {look.hairStyle === 'pony' ? <mesh position={[0, 0.0, -0.15]} rotation={[0.5, 0, 0]} material={m.hair}><capsuleGeometry args={[0.04, 0.12, 6, 10]} /></mesh> : null}
          {look.hairStyle === 'bun' ? <mesh position={[0, 0.12, -0.08]} material={m.hair}><sphereGeometry args={[0.055, 16, 12]} /></mesh> : null}
          {[-1, 1].map((s) => <mesh key={s} position={[s * 0.045, 0.01, 0.118]} material={m.eye}><sphereGeometry args={[0.016, 12, 10]} /></mesh>)}
          <mesh position={[0, -0.045, 0.115]} rotation={[0, 0, Math.PI]} material={m.mouth}><torusGeometry args={[0.03, 0.007, 8, 16, Math.PI * (0.6 + 0.3 * (pose.smile ?? 1))]} /></mesh>
          {[-1, 1].map((s) => <mesh key={'e' + s} position={[s * 0.13, 0, 0]} material={m.skin}><sphereGeometry args={[0.03, 12, 10]} /></mesh>)}
        </group>
        {/* arms: shoulder -> elbow -> hand by IK toward the hand targets (given in the kid frame; undo the lean) */}
        {[-1, 1].map((s) => {
          const shoulder = new THREE.Vector3(s * 0.19, 0.36, 0);
          const targetKid = new THREE.Vector3(...(s < 0 ? pose.leftHand : pose.rightHand));
          const target = targetKid.clone().sub(new THREE.Vector3(0, hipY, 0)).applyAxisAngle(new THREE.Vector3(1, 0, 0), pose.lean);
          const {elbow, hand} = armIK(shoulder, target, shoulder.clone().add(new THREE.Vector3(s * 0.3, -0.4, -0.1)));
          return (
            <group key={s}>
              <Bone a={shoulder} b={elbow} r={0.048} mat={m.shirt} />
              <Bone a={elbow} b={hand} r={0.04} mat={m.skin} />
              <mesh position={hand} castShadow material={m.skin}><sphereGeometry args={[0.05, 16, 12]} /></mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
};

/** Outward arrow (flat, bright) used to show a force direction. Points along +x of its group. */
export const ForceArrow: React.FC<{len: number; color?: string; opacity: number}> = ({len, color = '#F2A33A', opacity}) => {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({color, transparent: true, toneMapped: false}), [color]);
  mat.opacity = opacity;
  if (opacity <= 0) return null;
  return (
    <group>
      <mesh position={[len * 0.42, 0, 0]} rotation={[0, 0, -Math.PI / 2]} material={mat}><cylinderGeometry args={[0.035, 0.035, len * 0.84, 12]} /></mesh>
      <mesh position={[len * 0.92, 0, 0]} rotation={[0, 0, -Math.PI / 2]} material={mat}><coneGeometry args={[0.09, len * 0.2, 16]} /></mesh>
    </group>
  );
};

/**
 * Two children holding both hands and spinning about the point between them. Angle = integral of a ramped speed; each leans back
 * (outward) more as the speed grows, the way you lean against the outward pull. Arrows show that pull once `arrows` > 0.
 */
export const PairSpin: React.FC<{looks: [KidLook, KidLook]; angle: number; speed: number; arrows: number}> = ({looks, angle, speed, arrows}) => {
  const R = 0.52; // each child stands this far from the centre (arms reach the partner)
  const lean = 0.05 + 0.3 * speed;
  return (
    <group rotation={[0, angle, 0]}>
      {[0, 1].map((k) => {
        const side = k === 0 ? -1 : 1;
        // child k stands at x = side * R facing the centre (local +z of the kid points to the centre)
        const rotY = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        const handZ = R - 0.06 + Math.sin(lean) * 0.4; // hands meet near the middle; leaning back stretches the arms
        const pose: KidPose = {leftHand: [-0.12, 1.02, handZ], rightHand: [0.12, 1.02, handZ], lean, step: angle * 3 + k, stepAmp: Math.min(1, speed * 1.4), smile: 1};
        return (
          <group key={k} position={[side * R, 0, 0]} rotation={[0, rotY, 0]}>
            <Kid look={looks[k]} pose={pose} />
            {/* outward pull: from the child's back, away from the centre */}
            <group position={[0, 1.0, -0.2]} rotation={[0, Math.PI / 2, 0]}>
              <ForceArrow len={0.9} opacity={arrows} />
            </group>
          </group>
        );
      })}
    </group>
  );
};
