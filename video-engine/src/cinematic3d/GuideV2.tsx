// Guide v2: more poses, expressions that change the whole face, a walk cycle driven by real movement speed, spring-style blending between
// poses (small overshoot instead of a linear slide), and a mouth shaped by loudness AND a spectral hint (zero-crossing rate: high = wide "ee/s", low = round "oo/aa").
import React from 'react';
import * as THREE from 'three';
import type {GuideKey, V3} from './types.ts';
import {clamp, lerp} from './anim.ts';
import {BlobShadow, Limb, PAL, Part, addV, lenV, lerpV, mulV, subV} from './common.tsx';
import type {GuideOut} from './solve.ts';

// Two-bone arm reach (shoulder S to target T, elbow bent toward pole): moved here from the POC guide so this file stands alone.
const UPPER = 0.36, FORE = 0.34;
function elbow(S: V3, T: V3, pole: V3): {hand: V3; elbow: V3} {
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

const SH_L: V3 = [0.25, 1.17, 0], SH_R: V3 = [-0.25, 1.17, 0];
const FACE = {
  neutral: {brow: 0, smile: 0.55, round: 0, eye: 1, roll: 0, pitch: 0},
  happy: {brow: 0.3, smile: 1, round: 0, eye: 1, roll: 0, pitch: 0},
  wonder: {brow: 0.9, smile: 0.2, round: 0.5, eye: 1.2, roll: 0, pitch: -0.05},
  think: {brow: -0.3, smile: 0.25, round: 0, eye: 0.95, roll: 0.14, pitch: 0.05},
  surprised: {brow: 1, smile: 0, round: 1, eye: 1.4, roll: 0, pitch: -0.08},
  worried: {brow: -0.7, smile: 0, round: 0, eye: 1.05, roll: -0.08, pitch: 0.06},
  proud: {brow: 0.2, smile: 0.9, round: 0, eye: 0.9, roll: 0, pitch: -0.14},
} as const;

type Vals = {handL: V3; handR: V3; lean: number; headYaw: number; headPitch: number; headRoll: number; bob: number; shrug: number; brow: number; smile: number; round: number; eye: number; hopY: number};
type Ctx = {g: GuideOut; t: number; amp: number; zcr: number; intent: string; camPos: V3; lookAtPos: V3 | null; targetPos: V3 | null};

const spring = (x: number) => (x >= 1.3 ? 1 : x <= 0 ? 0 : 1 - Math.exp(-7 * x) * Math.cos(11 * x));
const toLocal = (d: V3, yaw: number): V3 => [d[0] * Math.cos(yaw) - d[2] * Math.sin(yaw), d[1], d[0] * Math.sin(yaw) + d[2] * Math.cos(yaw)];

function poseVals(key: GuideKey | null, c: Ctx, tk: number, tgt: V3 | null, lookP: V3 | null): Vals {
  const lt = Math.max(0, c.t - tk), pose = key?.pose ?? 'idle';
  const sway = Math.sin(c.t * 2.1) * 0.014;
  const f = FACE[(key?.emote ?? 'neutral') as keyof typeof FACE] ?? FACE.neutral;
  const base: Vals = {handL: [0.3, 0.78 + sway, 0.06], handR: [-0.3, 0.78 - sway, 0.06], lean: 0.02, headYaw: 0, headPitch: f.pitch, headRoll: f.roll, bob: Math.sin(c.t * 3.1) * 0.012, shrug: 0, brow: f.brow, smile: f.smile, round: f.round, eye: f.eye, hopY: 0};
  if (c.intent === 'question') { base.brow = Math.max(base.brow, 0.55); base.headRoll += 0.1; }
  const dirTo = (target: V3 | null, from: V3): V3 => {
    const d = toLocal(subV(target ?? addV(c.g.pos, [3, 1.5, 0]), addV(c.g.pos, mulV(from, c.g.scale))), c.g.yaw);
    const l = lenV(d) || 1;
    return mulV(d, 1 / l);
  };
  switch (pose) {
    case 'explain':
      base.handL = [0.34, 1.0 + 0.07 * Math.sin(lt * 2.4), 0.42];
      base.handR = [-0.34, 1.0 + 0.07 * Math.sin(lt * 2.4 + 1.5), 0.42];
      base.lean = 0.05; break;
    case 'point': { const d = dirTo(tgt, SH_R); base.handR = addV(SH_R, mulV(d, 0.66)); base.handL = [0.3, 0.95, 0.15]; base.lean = 0.08; break; }
    case 'present': { const d = dirTo(tgt, SH_R); base.handR = addV(SH_R, addV(mulV(d, 0.5), [0, -0.08, 0])); base.handL = [0.36, 0.98 + 0.04 * Math.sin(lt * 2), 0.3]; break; }
    case 'think': base.handR = [-0.09, 1.36, 0.24]; base.handL = [0.2, 1.0, 0.26]; base.headRoll += 0.08; break;
    case 'wave': base.handR = [-0.6 + 0.1 * Math.sin(lt * 8), 1.58, 0.14]; base.smile = Math.max(base.smile, 0.9); break;
    case 'cheer': { const hop = Math.abs(Math.sin(lt * 5.5)) * 0.1; base.handL = [0.38, 1.82 + hop, 0.06]; base.handR = [-0.38, 1.82 + hop, 0.06]; base.hopY = hop; base.smile = 1; break; }
    case 'shrug': { const k = spring(lt / 0.5); base.handL = [0.62, 0.92 + 0.12 * k, 0.12]; base.handR = [-0.62, 0.92 + 0.12 * k, 0.12]; base.shrug = 0.05 * k; base.headRoll += 0.16 * k; base.brow = Math.max(base.brow, 0.5); base.smile = 0.1; break; }
    case 'nod': base.headPitch += Math.sin(lt * 7) * 0.14 * Math.exp(-lt * 0.6); base.smile = Math.max(base.smile, 0.8); break;
    case 'surprised': { const k = spring(lt / 0.35); base.lean = -0.12 * k; base.handL = [0.3, 1.3, 0.22]; base.handR = [-0.3, 1.3, 0.22]; base.hopY = 0.05 * k * Math.exp(-lt * 2); base.brow = 1; base.round = 1; base.eye = 1.4; base.smile = 0; break; }
    case 'lean_in': { const k = spring(lt / 0.6); base.lean = 0.3 * k; base.handL = [0.25, 0.9, 0.35]; base.handR = [-0.25, 0.9, 0.35]; base.headPitch += 0.1 * k; base.brow = Math.max(base.brow, 0.4); break; }
    case 'count': { const n = Math.floor(lt / 0.55) % 4; base.handR = [-0.42, 1.2 + 0.16 * Math.abs(Math.sin(lt * Math.PI / 0.55)), 0.3]; base.handL = [0.3, 0.9, 0.2]; base.headPitch += n === 0 ? 0 : 0.02; break; }
    default: break;
  }
  // where the head points
  const head: V3 = addV(c.g.pos, [0, 1.55 * c.g.scale, 0]);
  const look = key?.look ?? 'camera';
  const aim = look === 'camera' ? c.camPos : look === 'object' ? lookP ?? tgt : null;
  if (look === 'down') base.headPitch += 0.4;
  else if (aim) {
    const d = toLocal(subV(aim, head), c.g.yaw);
    base.headYaw = clamp(Math.atan2(d[0], d[2]), -1.0, 1.0);
    base.headPitch += clamp(-Math.atan2(d[1], Math.hypot(d[0], d[2])), -0.5, 0.5);
  }
  return base;
}

function mix(a: Vals, b: Vals, w: number): Vals {
  const m = (x: number, y: number) => lerp(x, y, w);
  return {handL: lerpV(a.handL, b.handL, w), handR: lerpV(a.handR, b.handR, w), lean: m(a.lean, b.lean), headYaw: m(a.headYaw, b.headYaw), headPitch: m(a.headPitch, b.headPitch), headRoll: m(a.headRoll, b.headRoll), bob: m(a.bob, b.bob), shrug: m(a.shrug, b.shrug), brow: m(a.brow, b.brow), smile: m(a.smile, b.smile), round: m(a.round, b.round), eye: m(a.eye, b.eye), hopY: m(a.hopY, b.hopY)};
}

const Eye: React.FC<{x: number; blink: number; look: [number, number]; size: number}> = ({x, blink, look, size}) => (
  <group position={[x, 0.04, 0.245]} scale={[size, Math.max(0.12, blink) * size, 1]}>
    <Part geo={<sphereGeometry args={[0.075, 14, 10]} />} color="#FFFFFF" scale={[1, 1.15, 0.6]} outline={0.05} cast={false} />
    <Part geo={<sphereGeometry args={[0.04, 10, 8]} />} color={PAL.night} pos={[look[0] * 0.03, look[1] * 0.03, 0.045]} outline={0} cast={false} />
    <mesh position={[look[0] * 0.03 + 0.012, look[1] * 0.03 + 0.014, 0.078]}><sphereGeometry args={[0.012, 6, 5]} /><meshBasicMaterial color="#FFFFFF" /></mesh>
  </group>
);

export const GuideV2: React.FC<Ctx> = (c) => {
  const {g, t} = c;
  if (g.opacity <= 0) return null;
  const key = g.key, tk = g.keyT;
  const cur = poseVals(key, c, tk, g.targetPos, g.lookAtPos);
  const prev = poseVals(g.prevKey, c, tk, g.targetPos, g.lookAtPos);
  const w = key && g.prevKey ? spring((t - tk) / 0.55) : 1;
  const v = w >= 1 ? cur : mix(prev, cur, w);

  const gait = clamp(g.speed / 1.4);
  const ph = t * 8.5;
  const swing = Math.sin(ph) * 0.65 * gait;
  const open = clamp(c.amp * 1.6), speaking = open > 0.12;
  const bobW = Math.abs(Math.sin(ph)) * 0.05 * gait;
  const bob = v.bob + bobW + v.hopY;
  const blink = t % 3.3 < 0.13 ? 0.1 : 1;
  // arms: walking swings them unless the pose has occupied hands
  const free = key === null || key.pose === 'idle' || key.pose === 'nod';
  const armSwing = free ? Math.sin(ph) * 0.2 * gait : 0;
  const handL = addV(v.handL, [0, 0, armSwing]), handR = addV(v.handR, [0, 0, -armSwing]);
  const shL = addV(SH_L, [0, bob + v.shrug, 0]), shR = addV(SH_R, [0, bob + v.shrug, 0]);
  const L = elbow(SH_L, handL, [0.7, -0.6, -0.3]), R = elbow(SH_R, handR, [-0.7, -0.6, -0.3]);
  const mv = (p: V3) => addV(p, [0, bob + v.shrug, 0]);
  const beat = speaking ? Math.sin(t * 9) * 0.02 * open : 0;
  const talkNod = speaking ? Math.sin(t * 5.2) * 0.03 * open : 0;
  const eyeLook: [number, number] = [clamp(v.headYaw * 0.3, -1, 1), clamp(-v.headPitch * 0.8, -1, 1) * 0.4];
  const widen = clamp(c.zcr * 1.6);
  const mouthW = 0.1 - v.round * 0.035 + widen * 0.03, mouthH = 0.015 + open * 0.085 * (1 - widen * 0.35);
  return (
    <group position={g.pos} rotation={[0, g.yaw, 0]} scale={g.scale}>
      {/* contact shadow: the guide stands on the ground instead of floating over it */}
      <BlobShadow x={0} z={0} height={g.pos[1]} radius={0.42} />
      {[-1, 1].map((s) => {
        const a = swing * s;
        return (
          <group key={s} position={[0.1 * s, 0.74 + bobW * 0.2, 0]} rotation={[a, 0, 0]}>
            <Part geo={<cylinderGeometry args={[0.085, 0.075, 0.72, 10]} />} color={PAL.pants} pos={[0, -0.36, 0]} />
            <Part geo={<boxGeometry args={[0.17, 0.1, 0.3]} />} color={PAL.shoe} pos={[0, -0.69, 0.07]} />
          </group>
        );
      })}
      <group position={[0, 0.72 + bob + v.hopY * 0.0, 0]} rotation={[v.lean + beat, Math.sin(ph) * 0.12 * gait, 0]}>
        <Part geo={<capsuleGeometry args={[0.2, 0.3, 6, 12]} />} color={PAL.shirt} pos={[0, 0.27, 0]} scale={[1, 1, 0.85]} />
        <Part geo={<cylinderGeometry args={[0.07, 0.08, 0.1, 8]} />} color={PAL.skin} pos={[0, 0.58, 0]} outline={0.05} />
      </group>
      <Limb a={shL} b={mv(L.elbow)} r={0.07} color={PAL.shirt} />
      <Limb a={mv(L.elbow)} b={mv(L.hand)} r={0.055} color={PAL.skin} />
      <Part geo={<sphereGeometry args={[0.07, 10, 8]} />} color={PAL.skin} pos={mv(L.hand)} />
      <Limb a={shR} b={mv(R.elbow)} r={0.07} color={PAL.shirt} />
      <Limb a={mv(R.elbow)} b={mv(R.hand)} r={0.055} color={PAL.skin} />
      <Part geo={<sphereGeometry args={[0.07, 10, 8]} />} color={PAL.skin} pos={mv(R.hand)} />
      <group position={[0, 1.53 + bob + v.shrug * 0.4, 0]} rotation={[v.headPitch + talkNod, v.headYaw, v.headRoll]}>
        <Part geo={<sphereGeometry args={[0.3, 24, 16]} />} color={PAL.skin} />
        <Part geo={<sphereGeometry args={[0.318, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.52]} />} color={PAL.hair} pos={[0, 0.02, -0.035]} rot={[-0.18, 0, 0]} outline={0.03} />
        <Part geo={<sphereGeometry args={[0.075, 8, 6]} />} color={PAL.skin} pos={[0.3, 0, 0]} scale={[0.5, 1, 1]} outline={0.05} />
        <Part geo={<sphereGeometry args={[0.075, 8, 6]} />} color={PAL.skin} pos={[-0.3, 0, 0]} scale={[0.5, 1, 1]} outline={0.05} />
        <Eye x={0.115} blink={blink} look={eyeLook} size={v.eye} />
        <Eye x={-0.115} blink={blink} look={eyeLook} size={v.eye} />
        {[1, -1].map((s) => (
          <Part key={s} geo={<boxGeometry args={[0.12, 0.028, 0.02]} />} color={PAL.hair} pos={[0.115 * s, 0.155 + v.brow * 0.04, 0.275]} rot={[0, 0, (v.brow >= 0 ? v.brow * 0.18 + 0.04 : v.brow * 0.3) * s * -1]} outline={0} cast={false} />
        ))}
        <Part geo={<sphereGeometry args={[0.04, 8, 6]} />} color="#E8A57C" pos={[0, -0.03, 0.3]} outline={0.05} cast={false} />
        {!speaking ? (
          <mesh position={[0, -0.075 - (1 - v.smile) * 0.02, 0.285]} rotation={[0, 0, v.smile < 0.05 && v.brow < -0.3 ? 0 : Math.PI]} scale={[0.5 + v.smile * 0.6, 0.5 + v.smile * 0.5, 1]}>
            <torusGeometry args={[0.09, 0.014, 6, 16, Math.PI]} />
            <meshBasicMaterial color="#7A1F2B" />
          </mesh>
        ) : (
          <group position={[0, -0.13, 0.275]}>
            <mesh scale={[mouthW, mouthH, 0.03]}><sphereGeometry args={[1, 12, 8]} /><meshBasicMaterial color="#7A1F2B" /></mesh>
            <mesh position={[0, -open * 0.03, 0.012]} scale={[0.055, 0.02 + open * 0.025, 0.02]}><sphereGeometry args={[1, 8, 6]} /><meshBasicMaterial color="#E86A7A" /></mesh>
          </group>
        )}
        <group position={[0, 0.205, 0.215]} rotation={[-0.55, 0, 0]}>
          <Part geo={<torusGeometry args={[0.078, 0.02, 8, 18]} />} color={PAL.teal} pos={[0.1, 0, 0.02]} outline={0.04} cast={false} />
          <Part geo={<torusGeometry args={[0.078, 0.02, 8, 18]} />} color={PAL.teal} pos={[-0.1, 0, 0.02]} outline={0.04} cast={false} />
          <mesh position={[0.1, 0, 0.02]}><circleGeometry args={[0.07, 14]} /><meshBasicMaterial color="#BFE8F2" transparent opacity={0.6} /></mesh>
          <mesh position={[-0.1, 0, 0.02]}><circleGeometry args={[0.07, 14]} /><meshBasicMaterial color="#BFE8F2" transparent opacity={0.6} /></mesh>
        </group>
        <mesh position={[0, 0.19, 0]}><cylinderGeometry args={[0.318, 0.318, 0.045, 20, 1, true]} /><meshToonMaterial color={PAL.teal} side={THREE.DoubleSide} /></mesh>
      </group>
    </group>
  );
};
