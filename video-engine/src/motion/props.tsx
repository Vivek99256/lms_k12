// Props shared by the scene families (landmarks, tape, compass, clock, rail and air vehicles, arrows, highlight ring). Flat colours with ink outlines like the
// rest of the cartoon kit; every prop is a pure function of the numbers it is given. Nothing here knows a chapter.
import React from 'react';
import {ease, prog} from '../lib/anim.ts';
import {COL, FONT} from './kit.tsx';
import {INK} from './figure.tsx';

export const VArrow: React.FC<{x1: number; y1: number; x2: number; y2: number; color: string; w?: number}> = ({x1, y1, x2, y2, color, w = 10}) => {
  const a = Math.atan2(y2 - y1, x2 - x1), h = Math.max(22, w * 3.2), len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 4) return null;
  const bx = x2 - Math.cos(a) * h * 0.8, by = y2 - Math.sin(a) * h * 0.8, short = len < h;
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {short ? null : <><line x1={x1} y1={y1} x2={bx} y2={by} stroke={INK} strokeWidth={w + 8} /><line x1={x1} y1={y1} x2={bx} y2={by} stroke={color} strokeWidth={w} /></>}
      <polygon points={`${x2},${y2} ${x2 - Math.cos(a - 0.5) * h},${y2 - Math.sin(a - 0.5) * h} ${x2 - Math.cos(a + 0.5) * h},${y2 - Math.sin(a + 0.5) * h}`} fill={color} stroke={INK} strokeWidth={5} />
    </g>
  );
};

/** A dashed ring that draws itself around a box: "look at these together". */
export const Ring: React.FC<{x: number; y: number; w: number; h: number; t: number; color?: string; rx?: number}> = ({x, y, w, h, t, color = COL.red, rx}) => {
  if (t <= 0) return null;
  const per = 2 * (w + h);
  return <rect x={x} y={y} width={w} height={h} rx={rx ?? Math.min(w, h) / 2} fill="none" stroke={color} strokeWidth={8} strokeDasharray={`${per * ease.inOutCubic(t)} ${per}`} strokeLinecap="round" />;
};

export const Tag: React.FC<{x: number; y: number; text: string; t: number; color?: string; size?: number}> = ({x, y, text, t, color = COL.indigo, size = 32}) => {
  const k = ease.outBack(t);
  if (k <= 0.01) return null;
  const w = text.length * size * 0.56 + 44, h = size + 26;
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} opacity={Math.min(1, k)}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill="#FFFFFF" stroke={color} strokeWidth={5} />
      <text y={size * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={size} fontWeight={800} fill={INK}>{text}</text>
    </g>
  );
};

/** A flat school building, door centre at x (base on y). */
export const School: React.FC<{x: number; y: number; pulse?: number}> = ({x, y, pulse = 0}) => (
  <g transform={`translate(${x} ${y})`}>
    <rect x={-190} y={-250} width={380} height={250} fill="#F4C9A0" stroke={INK} strokeWidth={6} />
    <polygon points="-210,-250 0,-340 210,-250" fill={COL.red} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
    <rect x={-40} y={-120} width={80} height={120} rx={8} fill={COL.indigo} stroke={INK} strokeWidth={5} />
    {[-140, 90].map((wx) => <rect key={wx} x={wx} y={-200} width={52} height={60} rx={6} fill={COL.indigoSoft} stroke={INK} strokeWidth={4} />)}
    {[-140, 90].map((wx) => <rect key={wx + 'b'} x={wx} y={-110} width={52} height={60} rx={6} fill={COL.indigoSoft} stroke={INK} strokeWidth={4} />)}
    <rect x={-6} y={-390} width={6} height={60} fill={INK} /><polygon points="0,-390 52,-372 0,-354" fill={COL.amber} stroke={INK} strokeWidth={3} />
    {pulse > 0 ? <rect x={-215 - pulse * 14} y={-345 - pulse * 14} width={430 + pulse * 28} height={350 + pulse * 28} rx={18} fill="none" stroke={COL.amber} strokeWidth={8} opacity={1 - pulse} /> : null}
  </g>
);

/** A compass rose (screen position cx,cy; arrow turns to `dir`: east, west, north or south). */
export const Compass: React.FC<{cx: number; cy: number; r: number; dir: string; t: number}> = ({cx, cy, r, dir, t}) => {
  if (t <= 0) return null;
  const a = {east: 0, west: Math.PI, north: -Math.PI / 2, south: Math.PI / 2}[dir.toLowerCase() as 'east'] ?? 0, k = ease.outBack(t);
  return (
    <g transform={`translate(${cx} ${cy}) scale(${k})`} opacity={Math.min(1, k)}>
      <circle r={r} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
      {([['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]] as const).map(([l, dx, dy]) => <text key={l} x={dx * (r - 22)} y={dy * (r - 22) + 10} textAnchor="middle" fontFamily={FONT} fontSize={28} fontWeight={800} fill={l.toLowerCase() === dir[0]?.toLowerCase() ? COL.red : INK}>{l}</text>)}
      <VArrow x1={0} y1={0} x2={Math.cos(a) * (r - 46)} y2={Math.sin(a) * (r - 46)} color={COL.red} w={8} />
    </g>
  );
};

/** A measuring tape lying on the ground from x0, `len` px long (drawn up to `t`), one tick per `unitPx`. */
export const Tape: React.FC<{x0: number; y: number; len: number; unitPx: number; t: number; label?: string}> = ({x0, y, len, unitPx, t, label}) => {
  const L = len * ease.inOutCubic(t);
  if (L < 2) return null;
  const n = Math.floor(L / unitPx);
  return (
    <g>
      <rect x={x0} y={y - 16} width={L} height={32} fill={COL.amber} stroke={INK} strokeWidth={5} rx={4} />
      {Array.from({length: n + 1}, (_, i) => <line key={i} x1={x0 + i * unitPx} x2={x0 + i * unitPx} y1={y - 16} y2={y - (i % 5 === 0 ? 2 : 8)} stroke={INK} strokeWidth={i % 5 === 0 ? 4 : 2} />)}
      {Array.from({length: Math.floor(n / 5) + 1}, (_, i) => i * 5).filter((m) => m * unitPx <= L).map((m) => <text key={m} x={x0 + m * unitPx} y={y + 44} textAnchor="middle" fontFamily={FONT} fontSize={26} fontWeight={800} fill={INK}>{m}</text>)}
      <circle cx={x0 + L} cy={y} r={14} fill={COL.red} stroke={INK} strokeWidth={4} />
      {label ? <text x={x0 + L / 2} y={y - 34} textAnchor="middle" fontFamily={FONT} fontSize={30} fontWeight={800} fill="#8A5A00">{label}</text> : null}
    </g>
  );
};

/** A digital clock board: `text` like "04.0 s"; `lit` highlights it. */
export const Clock: React.FC<{x: number; y: number; w?: number; text: string; lit?: boolean; caption?: string}> = ({x, y, w = 420, text, lit = false, caption}) => (
  <g transform={`translate(${x} ${y})`}>
    <rect width={w} height={170} rx={26} fill={INK} stroke={lit ? COL.amber : INK} strokeWidth={8} />
    <rect x={20} y={22} width={w - 40} height={126} rx={14} fill="#0F2A24" />
    <text x={w / 2} y={118} textAnchor="middle" fontFamily="'Courier New', monospace" fontSize={84} fontWeight={700} fill="#7CF5C4" style={{fontVariantNumeric: 'tabular-nums'}}>{text}</text>
    {caption ? <text x={w / 2} y={206} textAnchor="middle" fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK}>{caption}</text> : null}
  </g>
);

/** A side-view train car (rear at x=0, ground y=0), `windows` windows; people are drawn by the caller through `children` in window coordinates. */
export const TrainCar: React.FC<{x: number; y: number; scale?: number; wheelRot: number; children?: React.ReactNode}> = ({x, y, scale = 1, wheelRot, children}) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <rect y={-210} width={620} height={170} rx={26} fill={COL.red} stroke={INK} strokeWidth={6} />
    <rect y={-60} width={620} height={26} fill={INK} />
    {[0, 1, 2, 3].map((i) => <rect key={i} x={40 + i * 140} y={-185} width={104} height={86} rx={14} fill={COL.indigoSoft} stroke={INK} strokeWidth={5} />)}
    {children}
    {[70, 190, 430, 550].map((wx) => <g key={wx} transform={`translate(${wx} -22) rotate(${wheelRot})`}><circle r={30} fill={INK} /><circle r={13} fill={COL.paper} />{[0, 1, 2, 3].map((k) => <line key={k} y2={-12} stroke="#4A4F73" strokeWidth={4} transform={`rotate(${k * 90})`} />)}</g>)}
  </g>
);

/** A cartoon jet in side view, nose to the right, centre at (x,y). */
export const Jet: React.FC<{x: number; y: number; scale?: number; tilt?: number}> = ({x, y, scale = 1, tilt = 0}) => (
  <g transform={`translate(${x} ${y}) scale(${scale}) rotate(${tilt})`}>
    <ellipse cx={0} cy={0} rx={230} ry={46} fill="#FFFFFF" stroke={INK} strokeWidth={6} />
    <path d="M150,-30 Q240,-10 236,6 Q200,24 150,28 Z" fill={COL.indigoSoft} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    <polygon points="-190,-30 -250,-120 -200,-120 -120,-30" fill={COL.red} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    <polygon points="-30,10 -110,120 -40,120 60,14" fill={COL.indigo} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    <polygon points="-20,-26 -90,-96 -40,-96 40,-28" fill={COL.indigo} stroke={INK} strokeWidth={5} strokeLinejoin="round" />
    {[-110, -60, -10, 40, 90].map((wx) => <circle key={wx} cx={wx} cy={-8} r={11} fill={COL.indigoSoft} stroke={INK} strokeWidth={3} />)}
  </g>
);

export const TrafficLight: React.FC<{x: number; y: number; state: 'red' | 'green'}> = ({x, y, state}) => (
  <g transform={`translate(${x} ${y})`}>
    <rect x={-8} y={-260} width={16} height={260} fill={INK} />
    <rect x={-40} y={-380} width={80} height={140} rx={18} fill={INK} />
    <circle cy={-340} r={22} fill={state === 'red' ? COL.red : '#5A3B3B'} /><circle cy={-280} r={22} fill={state === 'green' ? COL.green : '#2F4A38'} />
  </g>
);

export const fadeIn = (frame: number, at: number, dur = 16) => ease.outCubic(prog(frame, at, dur));
