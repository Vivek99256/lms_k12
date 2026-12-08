// Free fall in the cartoon style: a ball released from a hand, the 1 s and 2 s marks on a ruler, a speedometer that reads 0, g, 2g, then a stone and a
// pebble dropped together. Positions follow y = g t^2 / 2 and speed = g t on a slowed clock, so the picture is the physics. Nothing names a chapter.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, Coach, FONT, Pill, TitleChip} from './kit.tsx';
import {INK} from './figure.tsx';
import {Gauge} from './VehicleScene.tsx';

export type FallProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; g: number; items: string[]};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const f1 = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));

const Ball: React.FC<{x: number; y: number; r: number; fill: string; stripe?: boolean; opacity?: number}> = ({x, y, r, fill, stripe = true, opacity = 1}) => (
  <g opacity={opacity}><circle cx={x} cy={y} r={r} fill={fill} stroke={INK} strokeWidth={5} />{stripe ? <path d={`M${x - r * 0.8},${y - r * 0.3} Q${x},${y + r * 0.2} ${x + r * 0.8},${y - r * 0.3}`} fill="none" stroke={INK} strokeWidth={3} /> : null}</g>
);

export const FallScene: React.FC<FallProps> = ({st, amp, fps, dur, title, g, items}) => {
  const frame = useCurrentFrame();
  const Y0 = 230, Y1 = 740, S = 2; // release height, landing height, seconds of simulated fall
  const K = (Y1 - Y0) / (0.5 * g * S * S); // px per metre, chosen so S seconds of fall exactly fill the column
  const T = Math.round(fps * 2.6); // real frames for S simulated seconds (slow motion)
  const fall = (f: number, start: number, len = T) => { const s = clamp((f - start) / len, 0, 1) * S; return {s, y: Y0 + 0.5 * g * s * s * K, v: g * s}; };
  const t1 = st[0] + 12, t2 = Math.max(st[3], t1 + T + 30), t3 = Math.max(st[4], t2 + 20);
  const a1 = fall(frame, t1), a2 = fall(frame, t2), a3 = fall(frame, t3, clamp(T, fps, dur - 20 - t3));
  const replay = frame >= t2 && frame < t3 + 10;
  const dropOne = !replay && frame < t3;
  const hand = ease.inOutCubic(prog(frame, t1 - 12, 12));
  const glow = prog(frame, st[1], 14) * (0.75 + 0.25 * Math.sin(frame / 5));
  const eq = ease.outBack(prog(frame, st[2], 18));
  const gauge = ease.outCubic(prog(frame, t2 - 10, 14)) * (1 - prog(frame, t3 + 40, 14) * 0.0);
  const pair = ease.outCubic(prog(frame, t3 - 10, 14));
  const BX = 640, dropV = replay ? a2.v : a1.v, label = items[0] ?? 'Gravity';
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <rect y={Y1 + 30} width={1920} height={300} fill="#8ED18F" /><rect y={Y1 + 30} width={1920} height={10} fill={INK} opacity={0.5} />
      {/* ruler: 5 m steps */}
      <g>
        <rect x={BX - 140} y={Y0} width={14} height={Y1 - Y0 + 30} fill={INK} opacity={0.65} rx={4} />
        {Array.from({length: Math.floor((0.5 * g * S * S) / 5) + 1}, (_, i) => i * 5).map((m) => (
          <g key={m}><line x1={BX - 150} x2={BX - 100} y1={Y0 + m * K} y2={Y0 + m * K} stroke={INK} strokeWidth={5} /><text x={BX - 168} y={Y0 + m * K + 11} textAnchor="end" fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{m} m</text></g>
        ))}
      </g>
      {/* hand */}
      <g transform={`translate(${BX} ${Y0 - 84})`} opacity={Math.max(1 - prog(frame, t1 + 14, 14), prog(frame, t2 - 24, 12) * (1 - prog(frame, t2 + 18, 14)))}>
        <rect x={-34} y={-70} width={68} height={70} rx={20} fill="#F6CFA3" stroke={INK} strokeWidth={5} />
        <rect x={-34 - hand * 18} y={-6} width={22} height={50} rx={11} fill="#F6CFA3" stroke={INK} strokeWidth={5} /><rect x={12 + hand * 18} y={-6} width={22} height={50} rx={11} fill="#F6CFA3" stroke={INK} strokeWidth={5} />
      </g>
      {/* time marks of the first drop */}
      {[1, 2].map((sec) => { const y = Y0 + 0.5 * g * sec * sec * K, on = (replay ? a2.s : a1.s) >= sec - 0.001 || frame >= t3; return (
        <g key={sec} opacity={on ? 1 : 0}><line x1={BX + 50} x2={BX + 190} y1={y} y2={y} stroke={COL.teal} strokeWidth={5} strokeDasharray="10 8" />
          <Pill x={BX + 330} y={y} text={`${sec} s: ${f1(0.5 * g * sec * sec)} m`} stroke={COL.teal} size={30} /></g>); })}
      {dropOne || replay ? <Ball x={BX} y={replay ? a2.y : a1.y} r={34} fill={COL.red} /> : <Ball x={BX} y={Y0 + 0.5 * g * S * S * K} r={34} fill={COL.red} opacity={0.35} />}
      {/* the pull of gravity */}
      {glow > 0 ? (
        <g opacity={glow} transform={`translate(1370 0)`}>
          <circle cx={0} cy={500} r={150} fill={COL.amber} opacity={0.18} />
          <line x1={0} y1={330} x2={0} y2={610} stroke={INK} strokeWidth={22} strokeLinecap="round" /><line x1={0} y1={330} x2={0} y2={610} stroke={COL.red} strokeWidth={12} strokeLinecap="round" />
          <polygon points="-44,590 44,590 0,672" fill={COL.red} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
          <Pill x={0} y={290} text={label.replace(/\s*\(.*\)/, '') || 'Gravity'} stroke={COL.red} size={32} />
        </g>
      ) : null}
      {eq > 0 ? <g transform={`translate(1050 130) scale(${eq})`}><rect x={-230} y={-50} width={460} height={100} rx={30} fill={COL.amberSoft} stroke={COL.amber} strokeWidth={5} /><text y={18} textAnchor="middle" fontFamily={FONT} fontSize={52} fontWeight={800} fill={INK}>g = {f1(g)} m/s²</text></g> : null}
      {/* speedometer on the replay */}
      {gauge > 0 ? (
        <g opacity={gauge} transform="translate(1520 60)">
          <rect x={-30} y={-20} width={380} height={250} rx={26} fill="#FFFFFF" opacity={0.92} stroke={INK} strokeWidth={4} />
          <Gauge cx={160} cy={150} r={118} value={dropV} max={2 * g * 1.1} unit="m/s" suffix="" decimals={1} />
          {[0, 1, 2].map((sec) => { const reached = frame >= t3 || a2.s >= sec - 0.001 && frame >= t2; return <Pill key={sec} x={20 + sec * 130} y={290} text={f1(g * sec)} fill={reached ? COL.tealSoft : '#FFFFFF'} stroke={reached ? COL.teal : INK} size={30} opacity={reached ? 1 : 0.4} />; })}
        </g>
      ) : null}
      {/* stone and pebble */}
      {pair > 0 ? (
        <g opacity={pair}>
          <line x1={1090} x2={1480} y1={Y1 + 36} y2={Y1 + 36} stroke={INK} strokeWidth={0} />
          <Ball x={1180} y={a3.y} r={52} fill="#9AA0B8" stripe={false} /><Ball x={1320} y={a3.y} r={20} fill="#B9B2A6" stripe={false} />
          <Pill x={1180} y={Y1 + 72} text="Stone" size={30} /><Pill x={1320} y={Y1 + 72} text="Pebble" size={30} />
          {frame >= t3 + T ? <Pill x={1180} y={540} text="Land together" fill={COL.tealSoft} stroke={COL.teal} size={38} opacity={prog(frame, t3 + T, 10)} /> : null}
        </g>
      ) : null}
      <Coach frame={frame} amp={amp} x={1790} ground={1040} height={220} point={0} face={-1} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
