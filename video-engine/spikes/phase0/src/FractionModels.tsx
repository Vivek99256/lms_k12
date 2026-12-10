import React from 'react';
import {easeBack, easeInOut, easeOut, prog} from './tokens';

const COL = {sky: '#8CCBFF', yellow: '#FFD45E', mint: '#6FE3B5', coral: '#FF8C73', chalk: '#F4F1E8', dim: '#8FB0A6', bg: '#14302B', empty: 'rgba(244,241,232,0.13)'};
export {COL as MODEL_COL};

/** Bar model: a whole bar splits into d equal parts one after another, then n parts fill. */
export const BarModel: React.FC<{x: number; y: number; w: number; h: number; d: number; n: number; frame: number; splitStart: number; fillStart: number; color?: string; label?: string}> = ({x, y, w, h, d, n, frame, splitStart, fillStart, color = COL.sky, label}) => {
  const split = easeInOut(prog(frame, splitStart, 8 + d * 3));
  const cell = w / d;
  return (
    <g>
      {Array.from({length: d}, (_, i) => {
        const fillT = easeOut(prog(frame, fillStart + i * 5, 12));
        const show = i < n ? fillT : 0;
        const shown = Math.min(1, split * d - i + 0.001); // part i is "cut" when the split sweep reaches it
        const gap = 4 * Math.max(0, Math.min(1, shown));
        return (
          <g key={i}>
            <rect x={x + i * cell + gap / 2} y={y} width={cell - gap} height={h} rx={8} fill={COL.empty} />
            <rect x={x + i * cell + gap / 2} y={y} width={(cell - gap) * show} height={h} rx={8} fill={color} />
          </g>
        );
      })}
      {label ? <text x={x} y={y - 16} fontFamily="Inter, sans-serif" fontWeight={600} fontSize={26} fill={COL.dim}>{label}</text> : null}
    </g>
  );
};

const sector = (cx: number, cy: number, r: number, a0: number, a1: number, inset = 0) => {
  const mid = (a0 + a1) / 2;
  const ox = Math.cos(mid) * inset, oy = Math.sin(mid) * inset;
  const p = (a: number) => [cx + ox + r * Math.cos(a), cy + oy + r * Math.sin(a)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${cx + ox},${cy + oy} L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z`;
};

/** Pie of d equal sectors starting at 12 o'clock, `filled` of them coloured. `explode` pushes the sectors apart a little. */
export const Pie: React.FC<{cx: number; cy: number; r: number; d: number; filled: number[]; color: string; explode?: number; appear?: number; fillT?: number; dimEmpty?: boolean}> = ({cx, cy, r, d, filled, color, explode = 0, appear = 1, fillT = 1}) => {
  const a = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / d;
  return (
    <g opacity={Math.min(1, appear * 2)} transform={`translate(${cx} ${cy}) scale(${0.6 + 0.4 * appear}) translate(${-cx} ${-cy})`}>
      {Array.from({length: d}, (_, i) => (
        <path key={i} d={sector(cx, cy, r, a(i), a(i + 1), explode * 10)} fill={filled.includes(i) ? color : COL.empty} opacity={filled.includes(i) ? 0.35 + 0.65 * fillT : 1} stroke={COL.bg} strokeWidth={4} strokeLinejoin="round" />
      ))}
    </g>
  );
};

/** Area model for a product of fractions: a/b of the width (columns) and c/d of the height (rows); the overlap is the answer. */
export const GridModel: React.FC<{x: number; y: number; w: number; h: number; cols: number; rows: number; colsOn: number; rowsOn: number; frame: number; colStart: number; rowStart: number; overlapStart: number}> = ({x, y, w, h, cols, rows, colsOn, rowsOn, frame, colStart, rowStart, overlapStart}) => {
  const cw = w / cols, ch = h / rows;
  const ct = easeOut(prog(frame, colStart, 16)), rt = easeOut(prog(frame, rowStart, 16)), ot = easeBack(prog(frame, overlapStart, 14));
  return (
    <g>
      {Array.from({length: cols * rows}, (_, k) => {
        const c = k % cols, r = Math.floor(k / cols);
        const inCol = c < colsOn, inRow = r < rowsOn;
        const both = inCol && inRow;
        return (
          <g key={k}>
            <rect x={x + c * cw + 2} y={y + r * ch + 2} width={cw - 4} height={ch - 4} rx={6} fill={COL.empty} />
            {inCol ? <rect x={x + c * cw + 2} y={y + r * ch + 2} width={cw - 4} height={ch - 4} rx={6} fill={COL.sky} opacity={0.5 * ct} /> : null}
            {inRow ? <rect x={x + c * cw + 2} y={y + r * ch + 2} width={cw - 4} height={ch - 4} rx={6} fill={COL.yellow} opacity={0.5 * rt} /> : null}
            {both ? <rect x={x + c * cw + 2} y={y + r * ch + 2} width={(cw - 4)} height={(ch - 4)} rx={6} fill={COL.mint} opacity={ot > 0 ? Math.min(1, ot) : 0} /> : null}
          </g>
        );
      })}
    </g>
  );
};
