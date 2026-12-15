// A tree with its roots in soil: water is absorbed by the roots and rises to the leaves; a magnified cutaway shows the xylem vessels.
// Origin = ground level at the foot of the trunk. Concept-level asset (water and mineral transport in plants).
import React, {useMemo} from 'react';
import {clamp, ease, lerp, mulberry32} from '../../../lib/anim';
import type {AssetCtx, AssetDef} from '../../engine/types';

const TOP = -548; // top of the trunk

const frac = (v: number) => v - Math.floor(v);

export const PlantXylem: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const f = ctx.frame;
  const flow = ctx.p('flow'), cut = ease.outCubic(ctx.p('cutaway')), strength = ctx.p('strength');
  const speed = ctx.num('flow', 'speed', 1);
  const leafGlow = clamp((flow - 0.55) / 0.45);
  const drops = useMemo(() => {
    const r = mulberry32(5);
    return Array.from({length: 34}, (_, i) => ({u0: i / 34 + r() * 0.01, sx: (r() - 0.5) * 560, lx: (r() - 0.5) * 420, ly: -640 - r() * 190, w: r() * 6.28, s: 0.8 + r() * 0.5}));
  }, []);
  const leaves = useMemo(() => {
    const r = mulberry32(21);
    return Array.from({length: 46}, () => ({x: (r() - 0.5) * 560, y: -600 - r() * 250, rr: 38 + r() * 40, k: r()}));
  }, []);
  const pos = (d: (typeof drops)[number]) => {
    const u = frac(d.u0 + (f / 150) * speed * d.s);
    if (u < 0.2) { const t = ease.inOutCubic(u / 0.2); return {x: lerp(d.sx, 0, t), y: lerp(150, 24, t), a: u < 0.05 ? u / 0.05 : 1}; }
    if (u < 0.78) { const t = (u - 0.2) / 0.58; return {x: Math.sin(t * 12 + d.w) * 5, y: lerp(24, TOP + 20, t), a: 1}; }
    const t = ease.inOutCubic((u - 0.78) / 0.22);
    return {x: lerp(0, d.lx, t), y: lerp(TOP + 20, d.ly, t), a: 1 - Math.max(0, (t - 0.8) / 0.2)};
  };
  const lensR = 250, lensX = 430, lensY = -300;
  const vessels = [-96, 0, 96];
  return (
    <g>
      {/* soil cutaway */}
      <rect x={-520} y={0} width={1040} height={280} fill="#8a6038" />
      <rect x={-520} y={0} width={1040} height={26} fill="#6f4a2a" />
      {Array.from({length: 22}).map((_, i) => <circle key={i} cx={-480 + ((i * 97) % 960)} cy={60 + ((i * 53) % 190)} r={5 + (i % 4) * 3} fill={i % 3 ? '#a47a4c' : '#6f4a2a'} />)}
      <rect x={-520} y={-14} width={1040} height={18} rx={6} fill="#6cb866" />
      {/* roots with root hairs */}
      <g stroke="#e8d6b5" strokeLinecap="round" fill="none">
        <path d="M 0 0 C -10 60 -80 90 -190 130 M 0 0 C 6 80 -10 130 -30 210 M 0 0 C 20 60 90 100 200 120 M -100 98 C -140 140 -150 190 -170 230 M 110 108 C 150 150 170 200 190 236" strokeWidth={10} />
        <path d="M -190 130 l -26 14 M -190 130 l -18 -18 M -30 210 l -22 12 M -30 210 l 18 20 M 200 120 l 24 16 M 200 120 l 20 -18 M -170 230 l -16 8 M 190 236 l 18 6 M -120 110 l -12 -22 M 140 118 l 12 -22" strokeWidth={4} />
      </g>
      {/* trunk: bark with a lighter water channel */}
      <path d={`M -38 0 L -26 ${TOP} L 26 ${TOP} L 38 0 Z`} fill="#8f5f3a" stroke="#6f4528" strokeWidth={5} />
      <path d={`M -12 0 L -9 ${TOP} L 9 ${TOP} L 12 0 Z`} fill={`rgba(120,200,255,${0.28 + 0.4 * flow})`} />
      <path d={`M -26 ${TOP} C -90 ${TOP - 70} -150 ${TOP - 120} -210 ${TOP - 190} L -190 ${TOP - 200} C -130 ${TOP - 140} -70 ${TOP - 80} -10 ${TOP}`} fill="#8f5f3a" />
      <path d={`M 26 ${TOP} C 90 ${TOP - 70} 150 ${TOP - 120} 210 ${TOP - 190} L 190 ${TOP - 200} C 130 ${TOP - 140} 70 ${TOP - 80} 10 ${TOP}`} fill="#8f5f3a" />
      {/* canopy */}
      {leaves.map((l, i) => <circle key={i} cx={l.x} cy={l.y} r={l.rr} fill={`hsl(${112 + l.k * 22} ${48 + leafGlow * 20}% ${34 + l.k * 10 + leafGlow * 12}%)`} opacity={0.96} />)}
      {leafGlow > 0 ? <ellipse cx={0} cy={-740} rx={340} ry={190} fill={`rgba(190,255,150,${0.16 * leafGlow})`} /> : null}
      {/* rising water */}
      {flow > 0 ? drops.map((d, i) => { const p = pos(d); return <circle key={i} cx={p.x} cy={p.y} r={7} fill="#4aa8f0" stroke="#d8f0ff" strokeWidth={2} opacity={p.a * clamp(flow * 1.4)} />; }) : null}
      {/* xylem cutaway lens */}
      {cut > 0 ? (
        <g transform={`translate(${lensX} ${lensY}) scale(${cut})`} opacity={cut}>
          <line x1={-lensX + 36} y1={0} x2={-lensR} y2={0} stroke="#d9b36a" strokeWidth={8} strokeDasharray="14 10" opacity={0.9} transform="translate(0 0)" />
          <defs><clipPath id="xyClip"><circle r={lensR} /></clipPath></defs>
          <circle r={lensR + 20} fill="#0b2133" opacity={0.5} />
          <g clipPath="url(#xyClip)">
            <rect x={-lensR} y={-lensR} width={lensR * 2} height={lensR * 2} fill="#f1e2c4" />
            {Array.from({length: 7}).map((_, k) => Array.from({length: 7}).map((__, j) => <rect key={`${k}-${j}`} x={-300 + k * 90 + (j % 2) * 45} y={-300 + j * 90} width={44} height={44} rx={10} fill="#e0c595" stroke="#c9a56d" strokeWidth={4} />))}
            {vessels.map((vx, vi) => (
              <g key={vi} transform={`translate(${vx} 0)`}>
                <rect x={-34} y={-lensR - 20} width={68} height={lensR * 2 + 40} fill="#bfe3fb" stroke="#7b4f2c" strokeWidth={10 + 8 * strength} />
                {Array.from({length: 14}).map((_, k) => <line key={k} x1={-34} y1={-260 + k * 38} x2={34} y2={-260 + k * 38 + 12} stroke="#7b4f2c" strokeWidth={6 + 6 * strength} opacity={0.85} />)}
                {Array.from({length: 7}).map((_, k) => {
                  const u = frac(k / 7 + f / 90 * speed + vi * 0.31);
                  return <circle key={k} cx={Math.sin(u * 9 + vi) * 8} cy={lensR - u * (lensR * 2 + 20)} r={9} fill="#3d9bec" stroke="#e9f6ff" strokeWidth={2} opacity={clamp(flow * 1.5 + 0.1)} />;
                })}
                {Array.from({length: 4}).map((_, k) => {
                  const u = frac(k / 4 + 0.18 + f / 120 * speed + vi * 0.2);
                  return <circle key={`m${k}`} cx={-8 + k * 5} cy={lensR - u * (lensR * 2 + 20)} r={5} fill="#f2b134" opacity={clamp(flow * 1.5)} />;
                })}
              </g>
            ))}
            {strength > 0 ? vessels.map((vx, vi) => <rect key={vi} x={vx - 44} y={-lensR} width={88} height={lensR * 2} fill="none" stroke={`rgba(255,200,90,${0.75 * strength * (0.6 + 0.4 * Math.sin(f / 6))})`} strokeWidth={6} />) : null}
          </g>
          <circle r={lensR} fill="none" stroke="#d9b36a" strokeWidth={16} />
          <path d={`M ${-lensR * 0.7} ${-lensR * 0.5} A ${lensR * 0.88} ${lensR * 0.88} 0 0 1 ${-lensR * 0.2} ${-lensR * 0.86}`} stroke="rgba(255,255,255,0.5)" strokeWidth={8} fill="none" strokeLinecap="round" />
        </g>
      ) : null}
    </g>
  );
};

export const plantXylemAsset: AssetDef = {
  id: 'biology.plant-xylem',
  kind: 'model',
  subject: 'biology',
  title: 'Tree with roots: water rising through xylem',
  concepts: ['xylem', 'water transport', 'transport in plants', 'vascular tissue', 'conducting tissue', 'roots', 'tree', 'plant', 'minerals', 'thick-walled cells'],
  description: 'Tree and soil cutaway. flow starts water rising from the roots to the leaves; cutaway opens a magnified view of three xylem vessels with thick lignified walls; strength highlights the thick walls.',
  props: {},
  actions: {
    flow: {description: 'Start (and keep) water rising from the roots to the leaves. speed scales the rate.', params: {speed: {kind: 'number', min: 0.2, max: 3}}},
    cutaway: {description: 'Open the magnified xylem view beside the trunk.', params: {}},
    strength: {description: 'Highlight the thick vessel walls.', params: {}},
  },
  renderer: 'svg',
  licence: {type: 'own'},
  size: {w: 1100, h: 1100},
  component: PlantXylem,
};
