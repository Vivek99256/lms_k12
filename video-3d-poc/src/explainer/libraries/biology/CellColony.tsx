// Cells that divide (1 -> 16), differentiate into two tissues, and arrange into an organ wall. Concept-level asset: it knows about
// "cells, tissue, organ", not about any chapter. Everything is a pure function of the action progress.
import React, {useMemo} from 'react';
import {clamp, ease, lerp} from '../../../lib/anim';
import type {AssetCtx, AssetDef} from '../../engine/types';

const N = 16;
type P = {x: number; y: number};

/** Final blob positions: phyllotaxis, then ordered by recursive median splits so siblings (2i, 2i+1) are neighbours. */
function blobPositions(R: number): P[] {
  const pts: P[] = [];
  for (let i = 0; i < N; i++) {
    const r = R * Math.sqrt((i + 0.5) / N), a = i * 2.39996;
    pts.push({x: Math.cos(a) * r, y: Math.sin(a) * r * 0.92});
  }
  const order = (items: P[], axis: 'x' | 'y'): P[] => {
    if (items.length <= 1) return items;
    const s = [...items].sort((a, b) => a[axis] - b[axis]);
    const h = s.length / 2;
    const next = axis === 'x' ? 'y' : 'x';
    return [...order(s.slice(0, h), next), ...order(s.slice(h), next)];
  };
  return order(pts, 'x');
}

const posAt = (g: number, i: number, blob: P[]): P => {
  const size = N / 2 ** g;
  let x = 0, y = 0;
  for (let j = i * size; j < (i + 1) * size; j++) { x += blob[j].x; y += blob[j].y; }
  return {x: x / size, y: y / size};
};
const radiusAt = (g: number) => 56 * Math.sqrt(N / 2 ** g) * 0.9;

type Shape = {x: number; y: number; w: number; h: number; rot: number; corner: number; mix: number}; // mix: 0 = cell colour A (pink), 1 = B (red)

function tissueLayout(i: number): Shape {
  if (i < 8) { // epithelial-like sheet: one row of squares
    return {x: -296 + i * 84.5, y: -84, w: 78, h: 78, rot: 0, corner: 8, mix: 0};
  }
  const k = i - 8; // muscle-like fibres: parallel, side by side
  return {x: -280 + k * 80, y: 92, w: 42, h: 190, rot: 0, corner: 21, mix: 1};
}

function organPath(t: number, s: number): P { // stomach-like bean outline
  return {x: Math.cos(t) * 300 * s + Math.cos(2 * t) * 34 * s, y: Math.sin(t) * 190 * s + (Math.cos(t) > 0 ? 54 * Math.cos(t) * s : 0) - 10};
}
function organLayout(i: number): Shape {
  if (i < 8) { // inner lining: squares along an inner ring
    const t = -Math.PI / 2 + (i / 8) * Math.PI * 2, p = organPath(t, 0.66), q = organPath(t + 0.01, 0.66);
    return {x: p.x, y: p.y, w: 74, h: 74, rot: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI, corner: 10, mix: 0};
  }
  const t = -Math.PI / 2 + ((i - 8 + 0.5) / 8) * Math.PI * 2, p = organPath(t, 1.04), q = organPath(t + 0.01, 1.04);
  return {x: p.x, y: p.y, w: 250, h: 62, rot: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI, corner: 31, mix: 1};
}

const mixHex = (a: string, b: string, t: number) => {
  const pa = [1, 3, 5].map((k) => parseInt(a.slice(k, k + 2), 16)), pb = [1, 3, 5].map((k) => parseInt(b.slice(k, k + 2), 16));
  return '#' + pa.map((v, k) => Math.round(lerp(v, pb[k], t)).toString(16).padStart(2, '0')).join('');
};

const Cell: React.FC<{x: number; y: number; w: number; h: number; rot: number; corner: number; mix: number; seed: number; nuclei: number; spread: number; tint: number}> = ({x, y, w, h, rot, corner, mix, seed, nuclei, spread, tint}) => {
  const fill = mixHex(mixHex('#BFE8D8', '#F4B6C2', tint), mixHex('#F08A7A', '#E0614F', 0.2), mix * tint);
  const stroke = mixHex('#2f8f78', '#a8322b', Math.max(tint, mix * tint));
  const r = Math.min(w, h) / 2;
  const corners = Math.min(corner, r);
  const nr = Math.max(9, Math.min(w, h) * 0.17);
  const dots = [[-0.25, -0.18, 0], [0.22, 0.2, 1], [-0.2, 0.26, 2], [0.28, -0.22, 3]];
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={corners} fill={fill} stroke={stroke} strokeWidth={5} />
      <ellipse cx={-w * 0.14} cy={-h * 0.3} rx={Math.min(w, h) * 0.22} ry={Math.min(w, h) * 0.07} fill="rgba(255,255,255,0.32)" transform={`rotate(-18 ${-w * 0.14} ${-h * 0.3})`} />
      {dots.map(([dx, dy, k]) => <ellipse key={k} cx={dx * w * 0.9} cy={dy * h * 0.9} rx={nr * 0.55} ry={nr * 0.28} fill={stroke} opacity={0.28} transform={`rotate(${(seed * 37 + (k as number) * 50) % 180} ${dx * w * 0.9} ${dy * h * 0.9})`} />)}
      {Array.from({length: nuclei}).map((_, k) => {
        const off = nuclei === 2 ? (k === 0 ? -1 : 1) * spread : 0;
        return (
          <g key={k} transform={`translate(${off} 0)`}>
            <circle r={nr} fill={mixHex('#6c63c9', '#8f3d6b', mix * tint)} stroke="#3b3680" strokeWidth={3} />
            <circle r={nr * 0.38} cx={nr * 0.15} cy={-nr * 0.1} fill="#3b3680" />
          </g>
        );
      })}
    </g>
  );
};

export const CellColony: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const lensBase = Number(ctx.props.lens ?? 380);
  const g = clamp(ctx.num('divide', 'generation', 0), 0, 4);
  const org = ctx.num('organize', 'amount', 0), orgn = ctx.num('organ', 'amount', 0);
  const blob = useMemo(() => blobPositions(250), []);
  const lens = lensBase + 130 * ease.inOutCubic(orgn);
  const gi = Math.min(3, Math.floor(g)), f = g >= 4 ? 1 : g - gi; // transition gi -> gi+1
  const e = ease.inOutCubic(f);
  const count = g >= 4 ? N : 2 ** (gi + 1);
  const cells: Shape[] & {seed?: number}[] = [];
  for (let j = 0; j < count; j++) {
    const gg = g >= 4 ? 3 : gi; // parent generation for position interpolation
    const parent = posAt(gg, Math.floor(j / 2), blob), child = posAt(gg + 1, j, blob);
    const pr = radiusAt(gg), cr = radiusAt(gg + 1);
    const x = lerp(parent.x, child.x, e), y = lerp(parent.y, child.y, e), r = lerp(pr, cr, e);
    cells.push({x, y, w: r * 2, h: r * 2, rot: 0, corner: r, mix: 0});
  }
  // a generation-0 cell before any division
  const single = g < 0.001 && count <= 2 ? [{x: 0, y: 0, w: radiusAt(0) * 2, h: radiusAt(0) * 2, rot: 0, corner: radiusAt(0), mix: 0}] : null;
  const eo = ease.inOutCubic(org), ep = ease.inOutCubic(orgn);
  const shapes = (single ?? cells).map((c, i) => {
    if (single || g < 4) return {...c, tint: 0};
    const t = tissueLayout(i), o = organLayout(i);
    const a = (k: keyof Shape) => lerp(lerp(c[k] as number, t[k] as number, eo), o[k] as number, ep);
    return {x: a('x'), y: a('y'), w: a('w'), h: a('h'), rot: a('rot'), corner: a('corner'), mix: a('mix'), tint: eo};
  });
  const organPoly = useMemo(() => Array.from({length: 60}, (_, k) => { const p = organPath((k / 60) * Math.PI * 2, 1.0); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`; }).join(' '), []);
  return (
    <g>
      <defs><clipPath id="lensClip"><circle r={lens} /></clipPath></defs>
      <circle r={lens + 22} fill="#0a2236" opacity={0.55} />
      <g clipPath="url(#lensClip)">
        <circle r={lens} fill="#e9f7f3" opacity={0.14} />
        {orgn > 0 ? <polygon points={organPoly} fill="#f6c9c2" opacity={0.55 * ep} stroke="#b46a63" strokeWidth={6} /> : null}
        {shapes.map((s, i) => (
          <Cell key={i} {...s} seed={i} nuclei={1} spread={0} tint={s.tint} />
        ))}
      </g>
      <circle r={lens} fill="none" stroke="#d9b36a" strokeWidth={16} />
      <circle r={lens + 9} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth={3} />
      <path d={`M ${-lens * 0.72} ${-lens * 0.52} A ${lens * 0.9} ${lens * 0.9} 0 0 1 ${-lens * 0.2} ${-lens * 0.88}`} stroke="rgba(255,255,255,0.45)" strokeWidth={9} fill="none" strokeLinecap="round" />
    </g>
  );
};

export const cellColonyAsset: AssetDef = {
  id: 'biology.cell-colony',
  kind: 'model',
  subject: 'biology',
  title: 'Cells dividing, forming tissues and an organ',
  concepts: ['cell', 'cell division', 'division', 'tissue', 'organ', 'organisation', 'levels of organisation', 'multicellular', 'epithelial', 'muscle tissue'],
  description: 'A microscope lens view. One cell divides repeatedly into 16 cells; they differentiate into two tissues (a sheet of square cells and parallel fibres), then arrange into the wall of an organ.',
  props: {lens: {kind: 'number', default: 380}},
  actions: {
    divide: {description: 'Division stage (0 = one cell, 4 = sixteen cells). Animate the number to show repeated division.', params: {generation: {kind: 'number', min: 0, max: 4}}},
    organize: {description: 'Cells differentiate and arrange into two tissues (0..1).', params: {amount: {kind: 'number', min: 0, max: 1}}},
    organ: {description: 'Tissues form the wall of an organ and the lens widens to show it (0..1).', params: {amount: {kind: 'number', min: 0, max: 1}}},
  },
  renderer: 'svg',
  licence: {type: 'own'},
  size: {w: 900, h: 900},
  component: CellColony,
};
