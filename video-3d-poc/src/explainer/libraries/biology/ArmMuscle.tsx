// Magnified side view of the elbow: bones, biceps with its tendon, triceps. flex (0..1) bends the forearm; the biceps shortens and
// bulges (volume preserved) and the triceps stretches. Origin = elbow joint; the upper arm hangs up (-y), the forearm rotates forward (+x).
import React from 'react';
import type {AssetCtx, AssetDef} from '../../engine/types';

type V = [number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]];
const len = (a: V) => Math.hypot(a[0], a[1]);

const SHOULDER_B: V = [18, -286], SHOULDER_T: V = [-22, -292];
const REF_B = 348, REF_T = 330;

/** Spindle-shaped muscle between two attachment points; `w` is the belly thickness. */
function belly(a: V, b: V, w: number, peak = 0.46): string {
  const d = sub(b, a), L = len(d), u: V = [d[0] / L, d[1] / L], n: V = [-u[1], u[0]];
  const m: V = [a[0] + d[0] * peak, a[1] + d[1] * peak];
  const p1: V = [m[0] + n[0] * w / 2, m[1] + n[1] * w / 2], p2: V = [m[0] - n[0] * w / 2, m[1] - n[1] * w / 2];
  const e1: V = [a[0] + d[0] * 0.1, a[1] + d[1] * 0.1], e2: V = [b[0] - d[0] * 0.12, b[1] - d[1] * 0.12];
  return `M ${e1[0]} ${e1[1]} Q ${p1[0] - u[0] * w * 0.2} ${p1[1] - u[1] * w * 0.2} ${e2[0]} ${e2[1]} Q ${p2[0] + u[0] * w * 0.2} ${p2[1] + u[1] * w * 0.2} ${e1[0]} ${e1[1]} Z`;
}

export const ArmMuscle: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const amt = ctx.num('flex', 'amount', 0);
  const theta = ((6 + amt * 104) * Math.PI) / 180;
  const u: V = [Math.sin(theta), Math.cos(theta)], n: V = [Math.cos(theta), -Math.sin(theta)];
  const insB: V = [u[0] * 58 + n[0] * 16, u[1] * 58 + n[1] * 16];
  const insT: V = [-u[0] * 14 - n[0] * 22, -u[1] * 14 - n[1] * 22];
  const Lb = len(sub(insB, SHOULDER_B)), Lt = len(sub(insT, SHOULDER_T));
  const wb = Math.min(120, 88 * Math.pow(REF_B / Lb, 1.3)), wt = Math.max(40, 66 * Math.pow(REF_T / Lt, 1.3));
  const active = ctx.keys('flex').some((k) => ctx.frame >= k.start && ctx.frame < k.end);
  const spark = active ? 0.55 + 0.45 * Math.sin(ctx.frame / 2.2) : 0;
  const R = Number(ctx.props.lens ?? 340);
  const forearmEnd: V = [u[0] * 360, u[1] * 360];
  const tdir = sub(insB, SHOULDER_B);
  const tl = len(tdir);
  const tStart: V = [SHOULDER_B[0] + (tdir[0] / tl) * tl * 0.86, SHOULDER_B[1] + (tdir[1] / tl) * tl * 0.86];
  return (
    <g>
      <defs><clipPath id="armClip"><circle r={R} /></clipPath></defs>
      <circle r={R + 22} fill="#0b2133" opacity={0.5} />
      <g clipPath="url(#armClip)">
        <rect x={-R} y={-R} width={R * 2} height={R * 2} fill="#f6e3d6" />
        <circle r={R} fill="rgba(255,255,255,0.18)" />
        {/* faint skin silhouette so the muscles read as part of an arm */}
        <line x1={0} y1={-340} x2={0} y2={0} stroke="#efc7a8" strokeWidth={190} strokeLinecap="round" opacity={0.55} />
        <line x1={0} y1={0} x2={forearmEnd[0]} y2={forearmEnd[1]} stroke="#efc7a8" strokeWidth={170} strokeLinecap="round" opacity={0.55} />
        {/* triceps (behind) */}
        <path d={belly(SHOULDER_T, insT, wt, 0.5)} fill="#b9453f" stroke="#8d2f2a" strokeWidth={4} />
        {/* humerus */}
        <rect x={-22} y={-340} width={50} height={340} rx={22} fill="#f4ecd8" stroke="#bfae86" strokeWidth={4} />
        {/* forearm bones */}
        <line x1={0} y1={0} x2={forearmEnd[0]} y2={forearmEnd[1]} stroke="#bfae86" strokeWidth={56} strokeLinecap="round" />
        <line x1={0} y1={0} x2={forearmEnd[0]} y2={forearmEnd[1]} stroke="#f4ecd8" strokeWidth={46} strokeLinecap="round" />
        <line x1={n[0] * 10} y1={n[1] * 10} x2={forearmEnd[0] * 0.8 + n[0] * 10} y2={forearmEnd[1] * 0.8 + n[1] * 10} stroke="#e4d9bd" strokeWidth={8} strokeLinecap="round" />
        {/* biceps + tendon */}
        <path d={belly(SHOULDER_B, insB, wb)} fill={`rgb(${Math.round(205 + 20 * amt)},${Math.round(74 - 14 * amt)},${Math.round(70 - 12 * amt)})`} stroke="#8d2f2a" strokeWidth={5} />
        {[-0.28, 0, 0.28].map((o, k) => {
          const d = sub(insB, SHOULDER_B), L = len(d), uu: V = [d[0] / L, d[1] / L], nn: V = [-uu[1], uu[0]];
          const a: V = [SHOULDER_B[0] + d[0] * 0.14 + nn[0] * wb * o, SHOULDER_B[1] + d[1] * 0.14 + nn[1] * wb * o], b: V = [SHOULDER_B[0] + d[0] * 0.8 + nn[0] * wb * o * 0.5, SHOULDER_B[1] + d[1] * 0.8 + nn[1] * wb * o * 0.5];
          return <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="rgba(120,30,30,0.5)" strokeWidth={4} strokeLinecap="round" />;
        })}
        <line x1={tStart[0]} y1={tStart[1]} x2={insB[0]} y2={insB[1]} stroke="#f7f3e8" strokeWidth={11} strokeLinecap="round" />
        {spark > 0 ? <path d={belly(SHOULDER_B, insB, wb + 14)} fill="none" stroke={`rgba(255,226,120,${spark * 0.8})`} strokeWidth={7} /> : null}
        {/* elbow joint */}
        <circle r={25} fill="#f4ecd8" stroke="#bfae86" strokeWidth={5} />
        <circle r={9} fill="#d9cdae" />
      </g>
      <circle r={R} fill="none" stroke="#d9b36a" strokeWidth={16} />
      <path d={`M ${-R * 0.72} ${-R * 0.5} A ${R * 0.88} ${R * 0.88} 0 0 1 ${-R * 0.2} ${-R * 0.86}`} stroke="rgba(255,255,255,0.55)" strokeWidth={8} fill="none" strokeLinecap="round" />
    </g>
  );
};

export const armMuscleAsset: AssetDef = {
  id: 'biology.arm-muscle',
  kind: 'model',
  subject: 'biology',
  title: 'Elbow: biceps, triceps, tendon and bones',
  concepts: ['muscle', 'skeletal muscle', 'muscle contraction', 'contract', 'relax', 'biceps', 'tendon', 'bone', 'joint', 'voluntary movement', 'arm'],
  description: 'Magnified side view of the elbow. flex bends the forearm; the biceps shortens and bulges while its tendon pulls the forearm bone, and the triceps stretches.',
  props: {lens: {kind: 'number', default: 340}},
  actions: {flex: {description: 'Flex amount (0 = relaxed straight arm, 1 = fully bent). Animate up to contract and back down to relax.', params: {amount: {kind: 'number', min: 0, max: 1}}}},
  renderer: 'svg',
  licence: {type: 'own'},
  size: {w: 720, h: 720},
  component: ArmMuscle,
};
