// An onion bulb over a jar of water with growing roots; supports measuring and cutting the root tips.
// Origin = middle of the jar mouth. 30 px = 1 cm on the jar's ruler. Concept-level asset (root growth / apical meristem experiments).
import React from 'react';
import {clamp} from '../../../lib/anim';
import type {AssetCtx, AssetDef} from '../../engine/types';

const CM = 30;
const FACTORS = [1, 0.86, 0.95, 0.74, 0.92, 0.8];
const X0 = [-46, -28, -9, 11, 30, 47];
const DRIFT = [-14, -6, -2, 3, 8, 15];

export function rootLength(ctx: AssetCtx): {len: number; cutP: number; day: number} {
  const day = ctx.num('day', 'd', 0);
  const cutDay = Number(ctx.props.cutDay ?? -1);
  const cutP = cutDay >= 0 ? ctx.p('cut') : 0;
  const grown = 24 + 30 * (cutDay >= 0 ? Math.min(day, cutDay) : day);
  return {len: grown - CM * cutP, cutP, day};
}

const rootPath = (i: number, len: number) => {
  const pts: string[] = [];
  const steps = 14;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps, y = len * FACTORS[i] * t;
    const x = X0[i] + DRIFT[i] * t + Math.sin(t * 5 + i * 1.7) * 5 * t;
    pts.push(`${s === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
};

export const OnionJar: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const label = String(ctx.props.label ?? '');
  const {len, cutP} = rootLength(ctx);
  const hi = ctx.p('highlight');
  const meas = ctx.p('measure');
  const f = ctx.frame;
  const deepest = len * FACTORS[0];
  const drop = cutP > 0 && cutP < 1 ? cutP : cutP >= 1 ? 1 : 0;
  const ws = Math.sin(f / 14) * 2.5;
  const lift = ctx.num('lift', 'amount', 0) * 150;
  return (
    <g>
      <defs>
        <linearGradient id="oniSkin" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#E0A862" /><stop offset="1" stopColor="#B87440" /></linearGradient>
        <clipPath id={`jarClip${label}`}><rect x={-96} y={-480} width={192} height={778} rx={28} /></clipPath>
      </defs>
      {/* jar back + water */}
      <rect x={-100} y={0} width={200} height={300} rx={30} fill="rgba(210,235,250,0.30)" stroke="#a9cde2" strokeWidth={6} />
      <g clipPath={`url(#jarClip${label})`}>
        <path d={`M -100 ${70 + ws} Q -50 ${60 - ws} 0 ${70 + ws} T 100 ${70 + ws} L 100 300 L -100 300 Z`} fill="rgba(70,160,225,0.50)" />
        {/* roots (they leave the water when the onion is lifted) */}
        <g transform={`translate(0 ${-lift})`}>
        {FACTORS.map((_, i) => (
          <g key={i}>
            <path d={rootPath(i, len)} stroke="#F3EAD2" strokeWidth={6} fill="none" strokeLinecap="round" />
            {len > 40 ? (() => {
              const t = 1, y = len * FACTORS[i] * t, x = X0[i] + DRIFT[i] * t + Math.sin(t * 5 + i * 1.7) * 5 * t;
              return <g><circle cx={x} cy={y} r={7} fill="#E9C46A" />{hi > 0 ? <circle cx={x} cy={y} r={12 + 8 * hi + Math.sin(f / 5) * 3} fill="rgba(255,214,102,0.45)" /> : null}</g>;
            })() : null}
          </g>
        ))}
        </g>
        {/* cut tips falling */}
        {drop > 0 && drop < 1 ? FACTORS.map((_, i) => {
          const y0 = len * FACTORS[i] - lift, fall = drop * drop * 150;
          return <rect key={i} x={X0[i] + DRIFT[i] - 3} y={y0 + fall} width={6} height={CM * FACTORS[i]} rx={3} fill="#E9C46A" opacity={1 - drop} transform={`rotate(${drop * (i % 2 ? 40 : -40)} ${X0[i] + DRIFT[i]} ${y0 + fall})`} />;
        }) : null}
      </g>
      <path d={`M -100 70 L -100 270 Q -100 300 -70 300`} stroke="rgba(255,255,255,0.55)" strokeWidth={6} fill="none" opacity={0.5} />
      <ellipse cx={0} cy={0} rx={104} ry={14} fill="rgba(255,255,255,0.35)" stroke="#a9cde2" strokeWidth={6} />
      {/* ruler: one tick per centimetre */}
      <g opacity={0.9}>
        <rect x={112} y={0} width={30} height={288} rx={4} fill="#f3e4a8" stroke="#b9a15a" strokeWidth={2} />
        {Array.from({length: 10}).map((_, k) => <line key={k} x1={112} y1={k * CM} x2={k % 5 === 0 ? 142 : 130} y2={k * CM} stroke="#7d6b2a" strokeWidth={2.5} />)}
      </g>
      {meas > 0 ? (
        <g opacity={meas}>
          <line x1={-100} y1={deepest * meas} x2={144} y2={deepest * meas} stroke="#E04F4F" strokeWidth={4} strokeDasharray="10 8" />
          <polygon points={`150,${deepest * meas} 168,${deepest * meas - 9} 168,${deepest * meas + 9}`} fill="#E04F4F" />
        </g>
      ) : null}
      {/* onion bulb on the jar mouth */}
      <g transform={`translate(0 ${-6 - lift})`}>
        <path d="M 0 -152 C 18 -112 68 -92 68 -42 C 68 -8 38 8 0 8 C -38 8 -68 -8 -68 -42 C -68 -92 -18 -112 0 -152 Z" fill="url(#oniSkin)" stroke="#8a5530" strokeWidth={4} />
        <path d="M 0 -150 C -26 -100 -36 -40 -22 6 M 0 -150 C 22 -100 40 -40 24 6 M 0 -150 C -4 -90 -4 -30 0 8" stroke="rgba(110,60,30,0.40)" strokeWidth={3} fill="none" />
        <path d="M -2 -152 q -6 -22 4 -40" stroke="#6aa84f" strokeWidth={5} fill="none" strokeLinecap="round" />
      </g>
      {label ? (
        <g transform="translate(0 190)">
          <circle r={27} fill="#fff" stroke="#3b4a9c" strokeWidth={5} />
          <text textAnchor="middle" dominantBaseline="central" fontFamily="Inter, sans-serif" fontWeight={800} fontSize={32} fill="#3b4a9c">{label}</text>
        </g>
      ) : null}
    </g>
  );
};

export const onionJarAsset: AssetDef = {
  id: 'biology.onion-jar',
  kind: 'model',
  subject: 'biology',
  title: 'Onion bulb over a jar (root growth experiment)',
  concepts: ['onion', 'root', 'root growth', 'root tip', 'apical meristem', 'meristem', 'growth zone', 'jar', 'experiment', 'measure'],
  description: 'Onion bulb over a jar of water. day.d grows the roots (1 cm = 30 px on the ruler); with prop cutDay, roots stop growing at that day and cut shortens them by 1 cm.',
  props: {label: {kind: 'string'}, cutDay: {kind: 'number', default: -1}},
  actions: {
    day: {description: 'Set the experiment day (0..7); roots grow with the day.', params: {d: {kind: 'number', min: 0, max: 14}}},
    cut: {description: 'Cut the root tips by 1 cm (only when the jar has cutDay).', params: {}},
    measure: {description: 'Draw the measuring line at the longest root tip.', params: {}},
    highlight: {description: 'Glow the root tips (growth zones).', params: {}},
    lift: {description: 'Lift the onion with its roots out of the jar (0 = in the jar, 1 = fully out), e.g. to cut the tips in the air.', params: {amount: {kind: 'number', min: 0, max: 1}}},
  },
  renderer: 'svg',
  licence: {type: 'own'},
  size: {w: 260, h: 480},
  component: OnionJar,
};
export {clamp};
