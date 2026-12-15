import React, {useMemo} from 'react';
import {easeInOut, prog} from './tokens';
import {analyse, inkCentre, pointAt, type Flat} from './textpath';

export type ShapedItem = {font: string; text: string; upem: number; width: number; glyphs: {gid: number; cluster: number; x: number; y: number; adv: number; d: string}[]};
export type HandMode = 'dash' | 'trace' | 'clip';

/** Marker pen drawn at its tip (tip = 0,0). Chisel body tilts up and to the right, like a right-handed grip. */
export const Marker: React.FC<{x: number; y: number; color: string; opacity?: number}> = ({x, y, color, opacity = 1}) => (
  <g transform={`translate(${x} ${y}) rotate(38)`} opacity={opacity}>
    <ellipse cx={4} cy={6} rx={34} ry={9} fill="#000" opacity={0.22} transform="rotate(-38)" />
    <path d="M-7,0 L7,0 L11,-18 L-11,-18 Z" fill={color} />
    <rect x={-13} y={-120} width={26} height={104} rx={9} fill="#ECE9DF" />
    <rect x={-13} y={-86} width={26} height={22} fill={color} />
    <rect x={-13} y={-120} width={26} height={12} rx={6} fill="#CFCBBE" />
  </g>
);

type Props = {item: ShapedItem; x: number; baseline: number; size: number; color: string; start: number; dur: number; mode: HandMode; frame: number; pen?: boolean; band?: number; id: string};

// Writes the shaped glyphs one after another. Time per glyph is proportional to its ink width, so a wide letter takes longer than a narrow one.
export const HandText: React.FC<Props> = ({item, x, baseline, size, color, start, dur, mode, frame, pen = true, band = 120, id}) => {
  const s = size / item.upem;
  const geo = useMemo(() => {
    const g = item.glyphs.map((gl) => ({gl, a: gl.d ? analyse(gl.d) : null}));
    const w = g.map(({gl, a}) => (a ? Math.max(180, a.bbox.x1 - a.bbox.x0) : gl.adv * 0.5));
    const tot = w.reduce((p, q) => p + q, 0);
    let acc = 0;
    return g.map(({gl, a}, i) => { const t0 = acc / tot; acc += w[i]; return {gl, a, t0, t1: acc / tot}; });
  }, [item]);
  const tAll = prog(frame, start, dur);
  let penPos: {x: number; y: number} | null = null;

  const nodes = geo.map(({gl, a, t0, t1}, i) => {
    if (!a) return null;
    // glyph's own 0..1 progress, with a short rest at its end (the pen lifts between letters)
    const raw = (tAll - t0) / Math.max(1e-6, (t1 - t0) * 0.88);
    const p = easeInOut(Math.min(1, Math.max(0, raw)));
    if (p <= 0) return null;
    const tf = `translate(${gl.x} ${-gl.y}) scale(1 -1)`; // font units are y-up; glyph origin at its pen position
    const active = true; // the pen stays at the end of the last letter written while it rests between letters
    if (mode === 'dash') {
      const fillOp = Math.max(0, (p - 0.55) / 0.45);
      if (active) penPos = {x: gl.x + pointAt(a, p).x, y: -(gl.y + pointAt(a, p).y)};
      return (
        <g key={i} transform={tf}>
          <path d={gl.d} pathLength={1} fill="none" stroke={color} strokeWidth={26} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 1" strokeDashoffset={1 - p} opacity={1 - fillOp} />
          <path d={gl.d} fill={color} opacity={fillOp} />
        </g>
      );
    }
    if (mode === 'trace') {
      const cid = `${id}-c${i}`;
      const settle = Math.max(0, (p - 0.9) / 0.1);
      if (active) { const q = pointAt(a, p); penPos = {x: gl.x + q.x, y: -(gl.y + q.y)}; }
      return (
        <g key={i} transform={tf}>
          <clipPath id={cid}><path d={gl.d} /></clipPath>
          <g clipPath={`url(#${cid})`}>
            <path d={gl.d} pathLength={1} fill="none" stroke={color} strokeWidth={band} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 1" strokeDashoffset={1 - p} />
          </g>
          <path d={gl.d} fill={color} opacity={settle} />
        </g>
      );
    }
    // clip: slanted left-to-right wipe across the glyph's own ink box; the pen sits on the wipe edge at the height of the ink there
    const b = a.bbox, w = b.x1 - b.x0, slant = (b.y1 - b.y0) * 0.22;
    const edge = b.x0 - slant + (w + slant * 2) * p; // x of the wipe line at mid-height (font units)
    const cid = `${id}-w${i}`;
    if (active) { const cx = Math.min(b.x1, Math.max(b.x0, b.x0 + w * p)); penPos = {x: gl.x + cx, y: -(gl.y + inkCentre(a, cx))}; }
    const poly = `${b.x0 - 400},${b.y0 - 60} ${edge - slant},${b.y0 - 60} ${edge + slant},${b.y1 + 60} ${b.x0 - 400},${b.y1 + 60}`;
    return (
      <g key={i} transform={tf}>
        <clipPath id={cid}><polygon points={poly} /></clipPath>
        <path d={gl.d} fill={color} clipPath={`url(#${cid})`} />
      </g>
    );
  });
  return (
    <g>
      <g transform={`translate(${x} ${baseline}) scale(${s})`} filter="url(#ink)">{nodes}</g>
      {pen && penPos && tAll > 0 && tAll < 1 ? <Marker x={x + (penPos as {x: number; y: number}).x * s} y={baseline + (penPos as {x: number; y: number}).y * s} color={color} /> : null}
    </g>
  );
};

/** Slight wobble + roughened edge so vector glyphs look like marker ink rather than perfect outlines. */
export const InkFilter: React.FC = () => (
  <defs>
    <filter id="ink" x="-2%" y="-10%" width="104%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves={2} seed={7} result="n" />
      <feDisplacementMap in="SourceGraphic" in2="n" scale={3.2} />
    </filter>
  </defs>
);
export type {Flat};
