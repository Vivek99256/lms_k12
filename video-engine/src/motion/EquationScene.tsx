// An equation walked through in the cartoon style: the formula written large, each term picked out with its meaning, and a small road demonstration of the
// same numbers (a vehicle speeding up from u to v, or braking to rest with the distance s growing). The demo's numbers come from the scene's own beats;
// the vehicle's motion is the equation itself (x = u t + a t^2 / 2), not a decoration. Nothing names a chapter.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import type {EquationDemo} from './derive.ts';
import {Car, COL, Coach, FONT, Pill, TitleChip} from './kit.tsx';
import {INK} from './figure.tsx';

export type EquationProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; rows: string[]; terms: {label: string; note: string}[]; demo: EquationDemo};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** Wrap a note into at most two lines of about `n` characters (word boundaries); the rest is cut with an ellipsis. */
const wrap2 = (s: string, n: number): string[] => {
  const words = s.split(/\s+/), lines: string[] = [''];
  for (const w of words) { const i = lines.length - 1; if ((lines[i] + ' ' + w).trim().length <= n || lines[i] === '') lines[i] = (lines[i] + ' ' + w).trim(); else if (lines.length < 2) lines.push(w); else lines[1] = cut(`${lines[1]} ${w}`, n); }
  return lines;
};

export const EquationScene: React.FC<EquationProps> = ({st, amp, fps, dur, title, rows, terms, demo}) => {
  const frame = useCurrentFrame();
  const shownTerms = terms.slice(0, 4);
  const hasDemo = demo != null;
  const rowSize = rows.length > 1 ? 66 : 96;
  const write = (i: number) => ease.outCubic(prog(frame, st[0] + 6 + i * 30, 26));
  const hl = (i: number) => { const w = Math.max(30, (st[3] - st[2]) / Math.max(1, shownTerms.length)); return frame >= st[2] + i * w && frame < st[2] + (i + 1) * w ? 1 : 0; };
  // demo timeline: runs from st[3] for about 6 s (or until the end of the scene)
  const dStart = st[3], dLen = clamp(Math.round(fps * 6), fps * 3, Math.max(fps * 3, dur - dStart - 90));
  const d = clamp((frame - dStart) / dLen, 0, 1);
  let carX = 140, speed = 0, sLen = 0, calc: string | null = null;
  const roadX0 = 140, roadW = 880;
  if (demo?.kind === 'speedup') {
    const T = demo.t ?? (demo.a ? (demo.v - demo.u) / demo.a : 3), a = (demo.v - demo.u) / (T || 1);
    const tt = d * T;
    speed = demo.u + a * tt;
    const total = demo.u * T + 0.5 * a * T * T;
    carX = roadX0 + ((demo.u * tt + 0.5 * a * tt * tt) / (total || 1)) * (roadW - 330);
    calc = demo.a != null && demo.t != null ? `${num(demo.u)} + (${num(demo.a)} × ${num(demo.t)}) = ${num(demo.v)}` : `${num(demo.u)} m/s → ${num(demo.v)} m/s`;
  } else if (demo?.kind === 'brake') {
    const e = 1 - (1 - d) * (1 - d); // constant deceleration: position = 1 - (1 - d)^2, speed = 1 - d
    speed = 1 - d; carX = roadX0 + e * (roadW - 360); sLen = e * (roadW - 360);
  }
  const calcOn = ease.outBack(prog(frame, st[4], 18));
  const rowsH = rows.length * (rowSize + 34);
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <rect x={100} y={120} width={1180} height={rowsH + 60} rx={30} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
      {rows.map((r, i) => (
        <text key={i} x={690} y={150 + i * (rowSize + 34) + rowSize * 0.8} textAnchor="middle" fontFamily={FONT} fontSize={rowSize} fontWeight={800} fill={INK} opacity={write(i)} style={{fontVariantNumeric: 'tabular-nums'}}>{r}</text>
      ))}
      {shownTerms.map((t, i) => {
        const x = 100 + (i % 2) * 600, y = 120 + rowsH + 90 + Math.floor(i / 2) * (hasDemo ? 92 : 130), lf = t.label.length > 8 ? (hasDemo ? 32 : 40) : hasDemo ? 40 : 52, lw = Math.min(330, 36 + Math.min(t.label.length, 16) * lf * 0.6), on = hl(i), a = ease.outBack(prog(frame, st[1] + i * 10, 16));
        return (
          <g key={i} transform={`translate(${x} ${y}) scale(${Math.max(0.001, a)})`} opacity={Math.min(1, a)}>
            <rect width={580} height={hasDemo ? 78 : 112} rx={24} fill={on ? COL.amberSoft : '#FFFFFF'} stroke={on ? COL.amber : INK} strokeWidth={on ? 6 : 4} />
            <text x={26} y={hasDemo ? 50 : 70} fontFamily={FONT} fontSize={lf} fontWeight={800} fill={COL.indigo}>{cut(t.label, 16)}</text>
            {wrap2(t.note, Math.max(8, Math.floor((560 - lw - 26) / ((hasDemo ? 25 : 32) * 0.52)))).map((ln, k, all) => <text key={k} x={26 + lw} y={(hasDemo ? 50 : 68) + (k - (all.length - 1) / 2) * (hasDemo ? 27 : 36) + (all.length > 1 ? (hasDemo ? -8 : -6) : 0) + (all.length > 1 ? 0 : 0)} fontFamily={FONT} fontSize={hasDemo ? 25 : 32} fontWeight={700} fill={INK}>{ln}</text>)}
          </g>
        );
      })}
      {hasDemo ? (
        <g opacity={ease.outCubic(prog(frame, dStart - 20, 20))}>
          <rect x={100} y={650} width={1180} height={170} rx={24} fill="#4A4F73" stroke={INK} strokeWidth={5} />
          {Array.from({length: 8}, (_, i) => <rect key={i} x={140 + i * 150 - ((demo?.kind === 'speedup' ? frame * (2 + speed * 2.4) : frame * speed * 7) % 150)} y={788} width={70} height={8} rx={4} fill={COL.paper} opacity={0.85} />)}
          {demo?.kind === 'brake' ? <g><rect x={roadX0 + roadW - 120} y={666} width={10} height={130} fill={COL.amber} opacity={0.9} /><text x={roadX0 + roadW - 150} y={690} textAnchor="middle" fontFamily={FONT} fontSize={26} fontWeight={800} fill="#FFFFFF">stop</text></g> : null}
          <Car x={carX} y={782} scale={0.9} wheelRot={(carX / 22) * (180 / Math.PI)} braking={demo?.kind === 'brake' && d > 0 && d < 1} frame={frame} />
          {demo?.kind === 'brake' && sLen > 6 ? <g><line x1={roadX0 + 200} y1={845} x2={roadX0 + 200 + sLen} y2={845} stroke={COL.red} strokeWidth={10} strokeLinecap="round" /><Pill x={roadX0 + 200 + sLen / 2} y={872} text="s" fill={COL.redSoft} stroke={COL.red} size={30} /></g> : null}
          {demo?.kind === 'speedup' ? <Pill x={1120} y={710} text={`v = ${num(speed)} m/s`} stroke={COL.teal} fill={COL.tealSoft} size={34} /> : null}
          {demo?.kind === 'brake' ? <Pill x={1120} y={710} text={speed < 0.02 ? 'v = 0' : 'v → 0'} stroke={COL.red} fill={COL.redSoft} size={34} /> : null}
        </g>
      ) : null}
      {calc && calcOn > 0 ? <g transform={`translate(1560 250) scale(${calcOn})`}><rect x={-250} y={-52} width={500} height={104} rx={30} fill={COL.tealSoft} stroke={COL.teal} strokeWidth={5} /><text y={17} textAnchor="middle" fontFamily={FONT} fontSize={46} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{calc}</text></g> : null}
      <Coach frame={frame} amp={amp} x={1560} ground={700} height={300} point={ease.inOutCubic(prog(frame, st[2] - 6, 20)) * (1 - ease.inOutCubic(prog(frame, st[3], 20)))} face={-1} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
