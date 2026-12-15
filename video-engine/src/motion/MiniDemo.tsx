// Small teaching animations for the quiz and recap scenes: a concept is shown in a card the way it was explained (a vehicle going out and back, a runner on a
// circle, an origin on a line, distance against displacement, velocity and acceleration arrows, a formula with a vehicle, a falling ball, a graph being drawn).
// Chosen from the words of a question or a summary point by `miniKindFor`, so any chapter that talks about these ideas gets the right picture. Each demo is a
// pure function of the seconds since it started and holds its final picture afterwards, so students get a still moment to think.
import React from 'react';
import {ease, prog} from '../lib/anim.ts';
import {Car, COL, FONT, Pill} from './kit.tsx';
import {INK} from './figure.tsx';

import type {MiniKind} from './mini.ts';
export {miniKindFor, type MiniKind} from './mini.ts';

const CAPTION: Record<MiniKind, string> = {
  trip: 'Back at the start: displacement is zero', circle: 'Speed is steady, direction keeps changing', origin: 'Position needs a reference point',
  compare: 'Displacement is the shortest path', vectors: 'Velocity and acceleration have a direction', equation: 'The equation gives the speed at any time',
  fall: 'Gravity adds the same speed every second', graph: 'A steeper line means faster motion',
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const MiniDemo: React.FC<{kind: MiniKind; f: number; fps: number; x: number; y: number; w: number; h: number}> = ({kind, f, fps, x, y, w, h}) => {
  const secs = f / fps;
  const p = clamp(secs / 5, 0, 1); // plays once over 5 s, then holds
  const on = ease.outCubic(prog(f, 0, 14));
  const cx = w / 2, gy = h * 0.66;
  let body: React.ReactNode = null;
  if (kind === 'trip') {
    const L0 = 90, L1 = w - 90, out = p < 0.5, u = out ? p / 0.5 : (1 - p) / 0.5, pos = L0 + (L1 - L0) * ease.inOutCubic(clamp(u, 0, 1));
    const dist = (L1 - L0) * (out ? ease.inOutCubic(u) : 1 + (1 - ease.inOutCubic(u))), disp = pos - L0;
    body = (
      <g>
        <rect x={50} y={gy} width={w - 100} height={16} rx={8} fill="#4A4F73" stroke={INK} strokeWidth={3} />
        {[L0, L1].map((px, i) => <g key={i}><rect x={px - 3} y={gy - 70} width={6} height={70} fill={INK} /><polygon points={`${px + 3},${gy - 70} ${px + 40},${gy - 56} ${px + 3},${gy - 42}`} fill={i ? COL.red : COL.green} stroke={INK} strokeWidth={3} /></g>)}
        <g transform={`translate(${pos} ${gy}) scale(${out ? 1 : -1} 1)`}><Car x={-52} y={0} scale={0.5} wheelRot={pos * 3} frame={Math.round(f)} /></g>
        <text x={40} y={60} fontFamily={FONT} fontSize={26} fontWeight={800} fill="#8A5A00">Distance</text><rect x={240} y={40} width={Math.max(2, (dist / (2 * (L1 - L0))) * (w - 310))} height={26} rx={13} fill={COL.amber} stroke={INK} strokeWidth={3} />
        <text x={40} y={112} fontFamily={FONT} fontSize={26} fontWeight={800} fill={COL.indigo}>Displacement</text><rect x={240} y={92} width={Math.max(2, (disp / (2 * (L1 - L0))) * (w - 310))} height={26} rx={13} fill={COL.indigo} stroke={INK} strokeWidth={3} />
      </g>
    );
  } else if (kind === 'circle') {
    const R = Math.min(w, h) * 0.27, c = {x: cx, y: h * 0.5}, th = -Math.PI / 2 + 2 * Math.PI * (secs / 6), me = {x: c.x + Math.cos(th) * R, y: c.y + Math.sin(th) * R};
    const vx = -Math.sin(th), vy = Math.cos(th), a2 = ease.outCubic(prog(f, fps * 2.5, 16));
    body = (
      <g>
        <circle cx={c.x} cy={c.y} r={R} fill="none" stroke={INK} strokeWidth={5} strokeDasharray="12 12" />
        <line x1={me.x} y1={me.y} x2={me.x + vx * 90} y2={me.y + vy * 90} stroke={COL.teal} strokeWidth={9} strokeLinecap="round" />
        <circle cx={me.x + vx * 90} cy={me.y + vy * 90} r={9} fill={COL.teal} />
        {a2 > 0 ? <line x1={me.x} y1={me.y} x2={me.x + (c.x - me.x) * 0.3 * a2} y2={me.y + (c.y - me.y) * 0.3 * a2} stroke={COL.red} strokeWidth={9} strokeLinecap="round" /> : null}
        <circle cx={me.x} cy={me.y} r={22} fill={COL.amber} stroke={INK} strokeWidth={4} />
      </g>
    );
  } else if (kind === 'origin') {
    const O = w * 0.38, mx = O + (w * 0.4) * ease.inOutCubic(prog(f, fps * 1.5, fps * 2));
    body = (
      <g>
        <line x1={50} y1={gy} x2={w - 50} y2={gy} stroke={INK} strokeWidth={6} />
        {[-2, -1, 0, 1, 2, 3, 4].map((i) => <line key={i} x1={O + i * 85} y1={gy - 10} x2={O + i * 85} y2={gy + 10} stroke={INK} strokeWidth={4} />)}
        <circle cx={O} cy={gy} r={14} fill={COL.red} stroke={INK} strokeWidth={4} /><text x={O} y={gy + 52} textAnchor="middle" fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK}>O</text>
        <text x={w - 90} y={gy - 24} textAnchor="middle" fontFamily={FONT} fontSize={34} fontWeight={800} fill={COL.teal}>+</text><text x={80} y={gy - 24} textAnchor="middle" fontFamily={FONT} fontSize={34} fontWeight={800} fill={COL.red}>−</text>
        <line x1={O} y1={gy - 50} x2={mx} y2={gy - 50} stroke={COL.indigo} strokeWidth={8} strokeLinecap="round" /><circle cx={mx} cy={gy - 50} r={16} fill={COL.amber} stroke={INK} strokeWidth={4} />
      </g>
    );
  } else if (kind === 'compare') {
    const A = {x: 90, y: gy}, B = {x: w - 90, y: gy}, d = ease.inOutCubic(clamp(p / 0.6, 0, 1)), n = 40;
    const pts = Array.from({length: n + 1}, (_, i) => { const u = i / n; return {x: A.x + (B.x - A.x) * u, y: gy - Math.sin(u * Math.PI * 3) * 70 - Math.sin(u * Math.PI) * 30}; });
    const shown = pts.slice(0, Math.max(2, Math.round(d * n) + 1)), s = ease.outCubic(prog(f, fps * 3.2, 16));
    body = (
      <g>
        <polyline points={shown.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={COL.amber} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
        <line x1={A.x} y1={A.y} x2={A.x + (B.x - A.x) * s} y2={A.y} stroke={COL.indigo} strokeWidth={9} strokeLinecap="round" strokeDasharray="4 14" />
        <circle cx={A.x} cy={A.y} r={14} fill={COL.green} stroke={INK} strokeWidth={4} /><circle cx={B.x} cy={B.y} r={14} fill={COL.red} stroke={INK} strokeWidth={4} />
        <text x={cx} y={60} textAnchor="middle" fontFamily={FONT} fontSize={28} fontWeight={800} fill="#8A5A00">Distance: the path walked</text>
        {s > 0 ? <text x={cx} y={gy + 54} textAnchor="middle" fontFamily={FONT} fontSize={28} fontWeight={800} fill={COL.indigo} opacity={s}>Displacement: start to end</text> : null}
      </g>
    );
  } else if (kind === 'vectors') {
    const speed = p < 0.5 ? 0.35 + 0.65 * ease.inOutCubic(p / 0.5) : 1 - 0.8 * ease.inOutCubic((p - 0.5) / 0.5);
    body = (
      <g>
        <rect x={50} y={gy} width={w - 100} height={16} rx={8} fill="#4A4F73" stroke={INK} strokeWidth={3} />
        <g transform={`translate(${cx - 60} ${gy})`}><Car x={0} y={0} scale={0.55} wheelRot={secs * 200} frame={Math.round(f)} braking={p >= 0.5} /></g>
        <line x1={cx} y1={gy - 140} x2={cx + 180 * speed} y2={gy - 140} stroke={COL.teal} strokeWidth={11} strokeLinecap="round" /><polygon points={`${cx + 180 * speed + 26},${gy - 140} ${cx + 180 * speed - 6},${gy - 158} ${cx + 180 * speed - 6},${gy - 122}`} fill={COL.teal} />
        <text x={cx - 20} y={gy - 128} textAnchor="end" fontFamily={FONT} fontSize={32} fontWeight={800} fill={COL.teal}>v</text>
        <line x1={cx} y1={gy - 80} x2={cx + (p < 0.5 ? 110 : -110)} y2={gy - 80} stroke={COL.red} strokeWidth={11} strokeLinecap="round" /><polygon points={p < 0.5 ? `${cx + 136},${gy - 80} ${cx + 104},${gy - 98} ${cx + 104},${gy - 62}` : `${cx - 136},${gy - 80} ${cx - 104},${gy - 98} ${cx - 104},${gy - 62}`} fill={COL.red} />
        <text x={cx - 20} y={gy - 68} textAnchor="end" fontFamily={FONT} fontSize={32} fontWeight={800} fill={COL.red}>a</text>
      </g>
    );
  } else if (kind === 'equation') {
    const t = 3 * ease.inOutCubic(clamp(p / 0.8, 0, 1)), v = 2 + 1 * t, X = 80 + (w - 330) * ((2 * t + 0.5 * t * t) / (2 * 3 + 4.5));
    body = (
      <g>
        <text x={cx} y={h * 0.26} textAnchor="middle" fontFamily={FONT} fontSize={68} fontWeight={800} fill={INK}>v = u + at</text>
        <rect x={50} y={gy} width={w - 100} height={16} rx={8} fill="#4A4F73" stroke={INK} strokeWidth={3} />
        <g transform={`translate(${X} ${gy})`}><Car x={0} y={0} scale={0.55} wheelRot={X * 3} frame={Math.round(f)} /></g>
        <Pill x={cx} y={h * 0.44} text={`u = 2 m/s · a = 1 m/s² · t = ${t.toFixed(1)} s · v = ${v.toFixed(1)} m/s`} size={24} stroke={COL.teal} fill={COL.tealSoft} />
      </g>
    );
  } else if (kind === 'fall') {
    const g = 9.8, s = 2 * clamp(p / 0.8, 0, 1), top = 70, bot = gy - 24, K = (bot - top) / (0.5 * g * 4), yb = top + 0.5 * g * s * s * K;
    body = (
      <g>
        <rect x={50} y={gy} width={w - 100} height={14} rx={7} fill="#8ED18F" stroke={INK} strokeWidth={3} />
        {[1, 2].map((sec) => <g key={sec} opacity={s >= sec - 0.001 ? 1 : 0.25}><line x1={cx + 40} y1={top + 0.5 * g * sec * sec * K} x2={cx + 160} y2={top + 0.5 * g * sec * sec * K} stroke={COL.teal} strokeWidth={4} strokeDasharray="8 8" /><text x={cx + 176} y={top + 0.5 * g * sec * sec * K + 9} fontFamily={FONT} fontSize={26} fontWeight={800} fill={INK}>{sec} s</text></g>)}
        <circle cx={cx} cy={yb} r={24} fill={COL.red} stroke={INK} strokeWidth={4} />
        <text x={cx - 60} y={h * 0.3} textAnchor="end" fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK}>v = {(g * s).toFixed(1)} m/s</text>
      </g>
    );
  } else {
    const d = ease.inOutCubic(clamp(p / 0.7, 0, 1)), O = {x: 90, y: h * 0.72}, E = {x: w - 70, y: 60};
    body = (
      <g>
        <line x1={O.x} y1={O.y} x2={O.x} y2={E.y - 10} stroke={INK} strokeWidth={6} /><line x1={O.x} y1={O.y} x2={E.x} y2={O.y} stroke={INK} strokeWidth={6} />
        <line x1={O.x} y1={O.y} x2={O.x + (w - 200) * d} y2={O.y - (O.y - 120) * 0.55 * d} stroke={COL.indigo} strokeWidth={10} strokeLinecap="round" />
        <line x1={O.x} y1={O.y} x2={O.x + (w - 200) * d} y2={O.y - (O.y - 120) * 0.2 * d} stroke={COL.teal} strokeWidth={10} strokeLinecap="round" />
        <text x={O.x + (w - 200) * 0.75} y={O.y - (O.y - 120) * 0.55 * 0.75 - 18} fontFamily={FONT} fontSize={26} fontWeight={800} fill={COL.indigo} opacity={d}>Faster</text>
        <text x={O.x + (w - 200) * 0.75} y={O.y - (O.y - 120) * 0.2 * 0.75 + 38} fontFamily={FONT} fontSize={26} fontWeight={800} fill={COL.teal} opacity={d}>Slower</text>
      </g>
    );
  }
  const cap = ease.outBack(prog(f, fps * 4.3, 18));
  return (
    <g transform={`translate(${x} ${y})`} opacity={on}>
      <rect width={w} height={h} rx={28} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
      <clipPath id={`mini-${kind}`}><rect width={w} height={h} rx={28} /></clipPath>
      <g clipPath={`url(#mini-${kind})`}>{body}</g>
      <g transform={`translate(${cx} ${h - 40}) scale(${Math.max(0.001, cap)})`} opacity={Math.min(1, cap)}><Pill x={0} y={0} text={CAPTION[kind]} size={26} fill={COL.amberSoft} stroke={COL.amber} /></g>
    </g>
  );
};
