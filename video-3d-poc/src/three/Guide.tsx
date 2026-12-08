// The cartoon guide ("science buddy"). Built from primitives, posed procedurally: hand targets + two-bone IK, no keyframe files, no downloaded model.
// The mouth follows the loudness of the cached narration audio, eyebrows follow the sentence intent (a question raises them).
import React from 'react';
import * as THREE from 'three';
import type {Emote, GuideKey, LookName, PoseName, V3} from '../spec/types';
import {clamp, ease, lerp} from '../lib/anim';
import {Limb, PAL, Part, addV, lenV, lerpV, mulV, subV} from './common';

export type RKey = {t: number; pose: PoseName | 'swing'; look: LookName; target?: V3; emote: Emote};
export type GuideCtx = {
  t: number; amp: number; intent: string; pos: V3; yaw: number; keys: RKey[]; camPos: V3; ball: V3; hitT?: number;
};
type Vals = {
  handL: V3; handR: V3; bat: {vis: number; grip: V3; theta: number}; lean: number; twist: number;
  headYaw: number; headPitch: number; headRoll: number; brow: number; smile: number; round: number; bob: number;
};

const SH_L: V3 = [0.25, 1.17, 0];
const SH_R: V3 = [-0.25, 1.17, 0];
const UPPER = 0.36, FORE = 0.34;
const DEG = Math.PI / 180;

const toLocal = (d: V3, yaw: number): V3 => [d[0] * Math.cos(yaw) - d[2] * Math.sin(yaw), d[1], d[0] * Math.sin(yaw) + d[2] * Math.cos(yaw)];

function batAt(t: number, hitT: number): {grip: V3; theta: number; twist: number} {
  const u = t - hitT;
  const back = {grip: [0.0, 1.12, -0.04] as V3, theta: 118 * DEG, twist: -0.35};
  const contact = {grip: [0.0, 0.98, 0.3] as V3, theta: -12 * DEG, twist: 0.25};
  const finish = {grip: [0.04, 1.34, 0.2] as V3, theta: 78 * DEG, twist: 0.55};
  const mix = (a: typeof back, b: typeof back, k: number) => ({grip: lerpV(a.grip, b.grip, k), theta: lerp(a.theta, b.theta, k), twist: lerp(a.twist, b.twist, k)});
  if (u <= -0.55) return mix(back, back, 0);
  if (u < 0) return mix(back, contact, ease.inQuad((u + 0.55) / 0.55));
  if (u < 0.32) return mix(contact, finish, ease.outCubic(u / 0.32));
  return finish;
}

function lookAngles(k: RKey, c: GuideCtx): {yaw: number; pitch: number} {
  if (k.look === 'forward') return {yaw: 0, pitch: 0};
  if (k.look === 'down') return {yaw: 0, pitch: 0.4};
  const head: V3 = addV(c.pos, [0, 1.55, 0]);
  const tgt = k.look === 'camera' ? c.camPos : k.look === 'ball' ? c.ball : (k.target ?? addV(c.pos, [0, 1.5, 3]));
  const d = toLocal(subV(tgt, head), c.yaw);
  return {yaw: clamp(Math.atan2(d[0], d[2]), -1.1, 1.1), pitch: clamp(-Math.atan2(d[1], Math.hypot(d[0], d[2])), -0.55, 0.55)};
}

function poseOf(k: RKey, c: GuideCtx): Vals {
  const lt = c.t - k.t;
  const sway = Math.sin(c.t * 2.1) * 0.012;
  const la = lookAngles(k, c);
  const base: Vals = {
    handL: [0.31, 0.8 + sway, 0.08], handR: [-0.31, 0.8 - sway, 0.08], bat: {vis: 0, grip: [0, 1, 0.2], theta: 0}, lean: 0.02, twist: 0,
    headYaw: la.yaw, headPitch: la.pitch, headRoll: 0, brow: 0, smile: 0.55, round: 0, bob: Math.sin(c.t * 3.1) * 0.012,
  };
  if (k.emote === 'wonder') { base.brow = 0.9; base.smile = 0.2; base.round = 0.5; }
  if (k.emote === 'happy') { base.brow = 0.3; base.smile = 1; }
  if (k.emote === 'think') { base.brow = -0.3; base.smile = 0.25; base.headRoll = 0.12; }
  if (c.intent === 'question') { base.brow = Math.max(base.brow, 0.55); base.headRoll += 0.1; }

  const dirLocal = (target: V3 | undefined, from: V3): V3 => {
    const d = toLocal(subV(target ?? addV(c.pos, [3, 1.5, 0]), addV(c.pos, from)), c.yaw);
    const l = lenV(d) || 1;
    return mulV(d, 1 / l);
  };
  switch (k.pose) {
    case 'ready':
    case 'swing': {
      const b = batAt(c.t, c.hitT ?? k.t + 0.55);
      base.bat = {vis: 1, grip: b.grip, theta: b.theta};
      base.handR = addV(b.grip, [-0.04, 0, 0]);
      base.handL = addV(b.grip, [0.04, -0.02, 0]);
      base.twist = b.twist;
      base.smile = 0.3;
      break;
    }
    case 'explain':
      base.handL = [0.34, 1.0 + 0.06 * Math.sin(lt * 2.4), 0.4];
      base.handR = [-0.34, 1.0 + 0.06 * Math.sin(lt * 2.4 + 1.4), 0.4];
      break;
    case 'point': {
      const d = dirLocal(k.target, SH_R);
      base.handR = addV(SH_R, mulV(d, 0.68));
      base.headRoll += 0.04;
      break;
    }
    case 'present': {
      const d = dirLocal(k.target, SH_R);
      base.handR = addV(SH_R, addV(mulV(d, 0.52), [0, -0.1, 0]));
      base.handL = [0.34, 0.95 + 0.04 * Math.sin(lt * 2), 0.28];
      break;
    }
    case 'think':
      base.handR = [-0.09, 1.36, 0.24];
      base.handL = [0.2, 1.0, 0.26];
      break;
    case 'wave':
      base.handR = [-0.62 + 0.1 * Math.sin(lt * 8), 1.56, 0.16];
      break;
    case 'cheer': {
      const hop = Math.abs(Math.sin(lt * 5)) * 0.06;
      base.handL = [0.36, 1.78 + hop, 0.08];
      base.handR = [-0.36, 1.78 + hop, 0.08];
      base.bob += hop;
      base.smile = 1;
      break;
    }
    default:
      break;
  }
  return base;
}

function mixVals(a: Vals, b: Vals, w: number): Vals {
  const m = (x: number, y: number) => lerp(x, y, w);
  return {
    handL: lerpV(a.handL, b.handL, w), handR: lerpV(a.handR, b.handR, w),
    bat: {vis: m(a.bat.vis, b.bat.vis), grip: lerpV(a.bat.grip, b.bat.grip, w), theta: m(a.bat.theta, b.bat.theta)},
    lean: m(a.lean, b.lean), twist: m(a.twist, b.twist), headYaw: m(a.headYaw, b.headYaw), headPitch: m(a.headPitch, b.headPitch), headRoll: m(a.headRoll, b.headRoll),
    brow: m(a.brow, b.brow), smile: m(a.smile, b.smile), round: m(a.round, b.round), bob: m(a.bob, b.bob),
  };
}

export function evalGuide(c: GuideCtx): Vals {
  let i = -1;
  for (let j = 0; j < c.keys.length; j++) if (c.keys[j].t <= c.t) i = j;
  const cur = c.keys[Math.max(0, i)];
  const prev = i > 0 ? c.keys[i - 1] : cur;
  const w = i <= 0 ? 1 : ease.inOutCubic(clamp((c.t - cur.t) / 0.4));
  return w >= 1 ? poseOf(cur, c) : mixVals(poseOf(prev, c), poseOf(cur, c), w);
}

/** Merges the spec's guide keys with the batting keys implied by the module's hit event. */
export function buildKeys(keys: {t: number; k: GuideKey}[], hitT?: number): RKey[] {
  const out: RKey[] = keys.map(({t, k}) => ({t, pose: k.pose, look: k.look ?? 'camera', target: k.target, emote: k.emote ?? 'neutral'}));
  if (hitT !== undefined) {
    out.push({t: hitT - 0.9, pose: 'ready', look: 'forward', emote: 'neutral'}, {t: hitT - 0.55, pose: 'swing', look: 'ball', emote: 'wonder'});
  }
  return out.sort((a, b) => a.t - b.t);
}

// ---- two-bone IK: elbow position for a shoulder, a hand target and an outward/downward pole -----------------------------------------------
export function elbow(S: V3, T: V3, pole: V3): {hand: V3; elbow: V3} {
  const d0 = subV(T, S);
  let d = lenV(d0);
  const reach = UPPER + FORE - 0.005;
  const u = mulV(d0, 1 / Math.max(d, 1e-4));
  d = Math.min(Math.max(d, 0.12), reach);
  const hand = addV(S, mulV(u, d));
  const along = (UPPER * UPPER - FORE * FORE + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(UPPER * UPPER - along * along, 0));
  const dot = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
  const p = subV(pole, mulV(u, dot));
  const pl = lenV(p) || 1;
  return {hand, elbow: addV(addV(S, mulV(u, along)), mulV(p, h / pl))};
}

const Eye: React.FC<{x: number; blink: number; look: [number, number]}> = ({x, blink, look}) => (
  <group position={[x, 0.04, 0.245]} scale={[1, Math.max(0.12, blink), 1]}>
    <Part geo={<sphereGeometry args={[0.075, 16, 12]} />} color="#FFFFFF" scale={[1, 1.15, 0.6]} outline={0.05} cast={false} />
    <Part geo={<sphereGeometry args={[0.04, 12, 10]} />} color={PAL.night} pos={[look[0] * 0.025, look[1] * 0.025, 0.045]} outline={0} cast={false} />
    <mesh position={[look[0] * 0.025 + 0.012, look[1] * 0.025 + 0.014, 0.078]}>
      <sphereGeometry args={[0.012, 8, 6]} />
      <meshBasicMaterial color="#FFFFFF" />
    </mesh>
  </group>
);

export const Guide: React.FC<{ctx: GuideCtx; scale?: number}> = ({ctx, scale = 1}) => {
  const v = evalGuide(ctx);
  const open = clamp(ctx.amp * 1.5);
  const blink = ctx.t % 3.4 < 0.14 ? 0.1 : 1;
  const L = elbow(SH_L, v.handL, [0.7, -0.6, -0.3]);
  const R = elbow(SH_R, v.handR, [-0.7, -0.6, -0.3]);
  const sh = [0, v.bob, 0] as V3;
  const bat = v.bat;
  const sh_L = addV(SH_L, sh), sh_R = addV(SH_R, sh);
  const mv = (p: V3) => addV(p, sh);
  const eyeLook: [number, number] = [clamp(v.headYaw * -0.4, -1, 1) * 0, clamp(-v.headPitch, -1, 1) * 0.3];
  return (
    <group position={ctx.pos} rotation={[0, ctx.yaw, 0]} scale={scale}>
      {/* legs + shoes */}
      {[-0.1, 0.1].map((x) => (
        <group key={x}>
          <Part geo={<cylinderGeometry args={[0.085, 0.075, 0.72, 12]} />} color={PAL.pants} pos={[x, 0.38, 0]} />
          <Part geo={<boxGeometry args={[0.17, 0.1, 0.3]} />} color={PAL.shoe} pos={[x, 0.05, 0.07]} />
        </group>
      ))}
      {/* torso */}
      <group position={[0, 0.72 + v.bob, 0]} rotation={[v.lean, v.twist, 0]}>
        <Part geo={<capsuleGeometry args={[0.2, 0.3, 8, 16]} />} color={PAL.shirt} pos={[0, 0.27, 0]} scale={[1, 1, 0.85]} />
        <Part geo={<cylinderGeometry args={[0.07, 0.08, 0.1, 10]} />} color={PAL.skin} pos={[0, 0.58, 0]} outline={0.05} />
      </group>
      {/* arms */}
      <Limb a={sh_L} b={mv(L.elbow)} r={0.07} color={PAL.shirt} />
      <Limb a={mv(L.elbow)} b={mv(L.hand)} r={0.055} color={PAL.skin} />
      <Part geo={<sphereGeometry args={[0.07, 12, 10]} />} color={PAL.skin} pos={mv(L.hand)} />
      <Limb a={sh_R} b={mv(R.elbow)} r={0.07} color={PAL.shirt} />
      <Limb a={mv(R.elbow)} b={mv(R.hand)} r={0.055} color={PAL.skin} />
      <Part geo={<sphereGeometry args={[0.07, 12, 10]} />} color={PAL.skin} pos={mv(R.hand)} />
      {/* cricket bat, only while batting */}
      {bat.vis > 0.02 ? (
        <group position={mv(bat.grip)} rotation={[Math.PI / 2 - bat.theta, 0, 0]} scale={bat.vis}>
          <Part geo={<cylinderGeometry args={[0.027, 0.027, 0.32, 10]} />} color="#2B2F55" pos={[0, 0.12, 0]} />
          <Part geo={<boxGeometry args={[0.13, 0.56, 0.055]} />} color={PAL.wood} pos={[0, 0.58, 0]} />
        </group>
      ) : null}
      {/* head */}
      <group position={[0, 1.53 + v.bob, 0]} rotation={[v.headPitch, v.headYaw, v.headRoll]}>
        <Part geo={<sphereGeometry args={[0.3, 28, 20]} />} color={PAL.skin} />
        <Part geo={<sphereGeometry args={[0.318, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52]} />} color={PAL.hair} pos={[0, 0.02, -0.035]} rot={[-0.18, 0, 0]} outline={0.03} />
        <Part geo={<sphereGeometry args={[0.075, 10, 8]} />} color={PAL.skin} pos={[0.3, 0, 0]} scale={[0.5, 1, 1]} outline={0.05} />
        <Part geo={<sphereGeometry args={[0.075, 10, 8]} />} color={PAL.skin} pos={[-0.3, 0, 0]} scale={[0.5, 1, 1]} outline={0.05} />
        <Eye x={0.115} blink={blink} look={eyeLook} />
        <Eye x={-0.115} blink={blink} look={eyeLook} />
        {[1, -1].map((s) => (
          <Part key={s} geo={<boxGeometry args={[0.12, 0.028, 0.02]} />} color={PAL.hair} pos={[0.115 * s, 0.155 + v.brow * 0.035, 0.275]} rot={[0, 0, (v.brow * 0.18 + (v.brow < 0 ? -0.1 : 0.04)) * s * -1]} outline={0} cast={false} />
        ))}
        <Part geo={<sphereGeometry args={[0.04, 10, 8]} />} color="#E8A57C" pos={[0, -0.03, 0.3]} outline={0.05} cast={false} />
        {/* mouth: a smile when quiet, an open ellipse while speaking */}
        {open < 0.14 ? (
          <mesh position={[0, -0.075 + (1 - v.smile) * -0.02, 0.285]} rotation={[0, 0, Math.PI]} scale={[0.5 + v.smile * 0.6, 0.5 + v.smile * 0.5, 1]}>
            <torusGeometry args={[0.09, 0.014, 8, 20, Math.PI]} />
            <meshBasicMaterial color="#7A1F2B" />
          </mesh>
        ) : (
          <group position={[0, -0.13, 0.275]}>
            <mesh scale={[0.1 - v.round * 0.03, 0.015 + open * 0.085, 0.03]}>
              <sphereGeometry args={[1, 14, 10]} />
              <meshBasicMaterial color="#7A1F2B" />
            </mesh>
            <mesh position={[0, -open * 0.03, 0.012]} scale={[0.055, 0.02 + open * 0.025, 0.02]}>
              <sphereGeometry args={[1, 10, 8]} />
              <meshBasicMaterial color="#E86A7A" />
            </mesh>
          </group>
        )}
        {/* science goggles pushed up on the forehead */}
        <group position={[0, 0.205, 0.215]} rotation={[-0.55, 0, 0]}>
          <Part geo={<torusGeometry args={[0.078, 0.02, 10, 22]} />} color={PAL.teal} pos={[0.1, 0, 0.02]} outline={0.04} cast={false} />
          <Part geo={<torusGeometry args={[0.078, 0.02, 10, 22]} />} color={PAL.teal} pos={[-0.1, 0, 0.02]} outline={0.04} cast={false} />
          <mesh position={[0.1, 0, 0.02]}><circleGeometry args={[0.07, 18]} /><meshBasicMaterial color="#BFE8F2" transparent opacity={0.6} /></mesh>
          <mesh position={[-0.1, 0, 0.02]}><circleGeometry args={[0.07, 18]} /><meshBasicMaterial color="#BFE8F2" transparent opacity={0.6} /></mesh>
        </group>
        <mesh position={[0, 0.19, 0]} rotation={[0, 0, 0]}>
          <cylinderGeometry args={[0.318, 0.318, 0.045, 24, 1, true]} />
          <meshToonMaterial color={PAL.teal} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
};
