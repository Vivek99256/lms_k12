// Shared pieces of the concept introductions. Every picture is a pure function of the frame and of `st`, the start frames of its five phases, which
// ScenePhases derives from the plan's beats (so each step appears while the narrator talks about it).
import React from 'react';
import {C, FONT_SANS} from '../lib/theme';
import {ease, prog} from '../lib/anim';

export const SW = 1728; // art area drawn by a hero (the question panel sits below it)
export const SH = 540;
export type HeroProps = {frame: number; fps: number; dur: number; st: number[]};

/** Eased 0..1 progress of a phase that starts at `start`. */
export const at = (frame: number, start: number, d = 24, fn: (t: number) => number = ease.inOutCubic) => fn(prog(frame, start, d));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Cheap deterministic hash in 0..1 for scenery that must not change between renders. */
export const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** A rounded label that grows in; width follows the text so nothing is clipped. */
export const Label: React.FC<{x: number; y: number; text: string; p?: number; color?: string; fill?: string; size?: number; anchor?: 'start' | 'middle' | 'end'}> = ({x, y, text, p = 1, color = C.ink, fill = C.white, size = 28, anchor = 'middle'}) => {
  const w = text.length * size * 0.56 + 36, h = size * 1.55;
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
  return (
    <g opacity={p} transform={`translate(0 ${(1 - p) * 10})`}>
      <rect x={x0} y={y - h / 2} width={w} height={h} rx={h / 2} fill={fill} stroke={color} strokeWidth={2.5} />
      <text x={x0 + w / 2} y={y + size * 0.36} textAnchor="middle" fontFamily={FONT_SANS} fontSize={size} fontWeight={700} fill={color}>{text}</text>
    </g>
  );
};

/** Horizontal dimension line with end ticks; `p` draws it from left to right. */
export const Span: React.FC<{x1: number; x2: number; y: number; p?: number; color: string; label?: string; size?: number}> = ({x1, x2, y, p = 1, color, label, size = 26}) => {
  const xe = x1 + (x2 - x1) * p;
  return (
    <g opacity={Math.min(1, p * 3)}>
      <line x1={x1} y1={y} x2={xe} y2={y} stroke={color} strokeWidth={5} strokeLinecap="round" />
      <line x1={x1} y1={y - 12} x2={x1} y2={y + 12} stroke={color} strokeWidth={5} strokeLinecap="round" />
      <line x1={xe} y1={y - 12} x2={xe} y2={y + 12} stroke={color} strokeWidth={5} strokeLinecap="round" />
      {label && p > 0.85 ? <Label x={(x1 + x2) / 2} y={y - 34} text={label} color={color} size={size} p={Math.min(1, (p - 0.85) / 0.15)} /> : null}
    </g>
  );
};

/** Smooth camera: eases between focus points (x, y, zoom) as the phases start, so the view never jumps. */
export function cameraAt(frame: number, st: number[], foci: {x: number; y: number; z: number}[], d = 40) {
  let cur = foci[0];
  for (let k = 1; k < foci.length; k++) {
    const t = at(frame, st[k] - Math.round(d * 0.4), d);
    cur = {x: mix(cur.x, foci[k].x, t), y: mix(cur.y, foci[k].y, t), z: mix(cur.z, foci[k].z, t)};
  }
  return `translate(${SW / 2} ${SH / 2}) scale(${cur.z}) translate(${-cur.x} ${-cur.y})`;
}

export const Cloud: React.FC<{x: number; y: number; s?: number; o?: number}> = ({x, y, s = 1, o = 0.9}) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={o} fill={C.white}>
    <ellipse cx={0} cy={0} rx={70} ry={26} /><ellipse cx={-34} cy={-16} rx={34} ry={26} /><ellipse cx={20} cy={-26} rx={42} ry={32} />
  </g>
);
