// A straight-line sign convention drawn on a number line: the origin pulses, plus signs fill the right and minus signs the left, a digital clock freezes on one
// instant, a bar then runs between two instants (the interval), and a marker lands on a signed position. The numbers come from the scene's own words.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, Coach, FONT, TitleChip} from './kit.tsx';
import {INK} from './figure.tsx';
import {Clock, Tag, VArrow} from './props.tsx';

export type NumberLineProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; items: {label: string; note: string}[]; clock: {from: number; to: number} | null; marker: {value: number; unit: string} | null};
const CX = 960, LY = 540, U = 100;
const f1 = (v: number) => v.toFixed(1).padStart(4, '0');

export const NumberLineScene: React.FC<NumberLineProps> = ({st, amp, dur, title, items, clock, marker}) => {
  const frame = useCurrentFrame();
  const grow = ease.inOutCubic(prog(frame, st[0], Math.max(50, st[1] - st[0] - 20)));
  const half = 780 * grow;
  const pulse = frame >= st[1] && frame < st[2] ? 1 + 0.35 * Math.abs(Math.sin((frame - st[1]) / 9)) : 1;
  const signs = ease.outCubic(prog(frame, st[2], 40));
  const ivStart = st[4], ivLen = Math.max(60, Math.min(260, Math.round((st[5] ?? dur) - st[4] - 40)));
  const ivT = prog(frame, ivStart, ivLen);
  const cT = clock ? (frame < ivStart ? clock.from : clock.from + (clock.to - clock.from) * ease.inOutCubic(ivT)) : 0;
  const mk = marker ? ease.outBack(prog(frame, st[5] ?? dur - 150, 20)) : 0;
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <rect y={LY + 70} width={1920} height={200} fill="#8ED18F" opacity={0.0} />
      <line x1={CX - half} y1={LY} x2={CX + half} y2={LY} stroke={INK} strokeWidth={12} strokeLinecap="round" />
      {grow > 0.9 ? <><polygon points={`${CX + 800},${LY} ${CX + 760},${LY - 28} ${CX + 760},${LY + 28}`} fill={INK} /><polygon points={`${CX - 800},${LY} ${CX - 760},${LY - 28} ${CX - 760},${LY + 28}`} fill={INK} /></> : null}
      {Array.from({length: 17}, (_, i) => i - 8).filter((n) => Math.abs(n * U) <= half - 10).map((n) => (
        <g key={n}><line x1={CX + n * U} x2={CX + n * U} y1={LY - (n === 0 ? 26 : 16)} y2={LY + (n === 0 ? 26 : 16)} stroke={INK} strokeWidth={n === 0 ? 8 : 5} />
          <text x={CX + n * U} y={LY + 64} textAnchor="middle" fontFamily={FONT} fontSize={30} fontWeight={800} fill={n > 0 ? COL.green : n < 0 ? COL.red : INK}>{n > 0 ? `+${n}` : n}</text></g>
      ))}
      {/* origin */}
      <g transform={`translate(${CX} ${LY}) scale(${pulse})`}><circle r={24} fill={COL.amber} stroke={INK} strokeWidth={6} /><text y={-44} textAnchor="middle" fontFamily={FONT} fontSize={48} fontWeight={800} fill={INK}>O</text></g>
      <Tag x={CX} y={LY - 130} text={items[0]?.label ?? 'Origin'} t={prog(frame, st[1], 16)} color={COL.amber} size={34} />
      {/* signs */}
      {[1, 2, 3, 4, 5, 6, 7].map((n) => <g key={n} opacity={Math.min(1, Math.max(0, signs * 8 - n * 0.9))}><text x={CX + n * U} y={LY - 40} textAnchor="middle" fontFamily={FONT} fontSize={56} fontWeight={800} fill={COL.green}>+</text><text x={CX - n * U} y={LY - 40} textAnchor="middle" fontFamily={FONT} fontSize={56} fontWeight={800} fill={COL.red}>−</text></g>)}
      <g opacity={signs}><VArrow x1={CX + 130} y1={LY - 200} x2={CX + 130 + 380 * signs} y2={LY - 200} color={COL.green} w={9} /><VArrow x1={CX - 130} y1={LY - 200} x2={CX - 130 - 380 * signs} y2={LY - 200} color={COL.red} w={9} /></g>
      <Tag x={CX + 460} y={LY - 270} text={items[1]?.label ?? 'Positive (+)'} t={signs} color={COL.green} size={32} />
      <Tag x={CX - 460} y={LY - 270} text={items[2]?.label ?? 'Negative (−)'} t={signs} color={COL.red} size={32} />
      {/* clock and interval */}
      {clock ? <g opacity={ease.outCubic(prog(frame, st[3], 16))}>
        <Clock x={150} y={650} w={400} text={`${f1(cT)} s`} lit={frame >= st[3] && frame < ivStart + 20} caption={frame < ivStart ? 'An instant' : 'Time passing'} />
        <g opacity={ease.outCubic(prog(frame, ivStart - 10, 16))}>
          <rect x={650} y={740} width={800} height={46} rx={23} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
          <rect x={654} y={744} width={Math.max(0, 792 * ivT)} height={38} rx={19} fill={COL.teal} />
          <text x={650} y={826} fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK}>{clock.from} s</text>
          <text x={1450} y={826} textAnchor="end" fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK}>{clock.to} s</text>
          <text x={1050} y={826} textAnchor="middle" fontFamily={FONT} fontSize={30} fontWeight={800} fill={COL.teal}>{ivT >= 1 ? `Interval: ${+(clock.to - clock.from).toFixed(1)} s` : 'Interval'}</text>
        </g>
      </g> : null}
      {marker && mk > 0 ? <g transform={`translate(${CX + marker.value * U} ${LY}) scale(${mk})`}>
        <line y1={-10} y2={-170} stroke={INK} strokeWidth={6} /><polygon points="0,-170 70,-146 0,-122" fill={COL.red} stroke={INK} strokeWidth={4} />
        <circle r={20} fill={COL.red} stroke={INK} strokeWidth={5} />
        <text y={110} textAnchor="middle" fontFamily={FONT} fontSize={44} fontWeight={800} fill={INK}>{`${marker.value > 0 ? '+' : ''}${marker.value} ${marker.unit}`}</text>
      </g> : null}
      <Coach frame={frame} amp={amp} x={230} ground={430} height={250} point={0} face={1} mood={{explain: 0.5}} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
