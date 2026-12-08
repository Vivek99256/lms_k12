// A labelled diagram drawn as a place you can stand in: a landmark (the reference point), a measuring tape laid out from it (the distance), a compass
// (the direction) and a walker who ends up at the far end; then one ring around the distance and direction together. The parts come from the scene's
// own `parts`, and the distance / direction from their words; nothing names a chapter.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, Coach, FONT, TitleChip} from './kit.tsx';
import {Figure, INK, LOOKS} from './figure.tsx';
import {Compass, Ring, School, Tag, Tape, VArrow} from './props.tsx';

export type LabeledProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; subject: string; parts: {label: string; note: string}[]; direction: string; distance: number; unit: string};

export const LabeledScene: React.FC<LabeledProps> = ({st, amp, fps, title, parts, direction, distance, unit}) => {
  const frame = useCurrentFrame();
  const X0 = 300, GY = 690, TY = 770, unitPx = Math.min(36, 760 / Math.max(1, distance)), L = distance * unitPx;
  const pulse = frame >= st[0] && frame < st[1] ? (frame - st[0]) % 40 / 40 : 0;
  const drawLen = Math.max(40, Math.round((st[3] - st[2]) * 0.8));
  const tapeT = prog(frame, st[2], drawLen);
  const walkLen = Math.max(60, Math.min(Math.round(fps * 3), st[4] - st[3] - 10));
  const walk = ease.inOutCubic(prog(frame, st[3] + 20, walkLen));
  const wx = X0 + L * walk, moving = walk > 0 && walk < 1;
  const arrived = walk >= 1;
  const ringT = prog(frame, st[4], 40);
  const q = frame >= st[3] + 10 && frame < st[4] ? ease.outBack(prog(frame, st[3] + 10, 14)) : 0;
  const lead = (i: number) => parts[i]?.label ?? '';
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <rect y={GY} width={1920} height={400} fill="#8ED18F" /><rect y={GY} width={1920} height={8} fill={INK} opacity={0.45} />
      {[260, 1200, 1500, 1750].map((tx, i) => <g key={tx} transform={`translate(${tx} ${GY})`} opacity={0.95}><rect x={-8} y={-70 - i * 6} width={16} height={70 + i * 6} fill="#8A5A3B" /><circle cy={-100 - i * 6} r={52} fill="#4FA66A" stroke={INK} strokeWidth={4} /></g>).slice(1)}
      <School x={X0} y={GY} pulse={pulse} />
      <circle cx={X0} cy={GY + 4} r={11} fill={COL.red} stroke={INK} strokeWidth={4} opacity={prog(frame, st[1], 10)} />
      <Tag x={X0} y={GY - 410} text={lead(0)} t={prog(frame, st[0], 16)} color={COL.amber} />
      <Tag x={X0} y={TY + 100} text="Origin (0, 0)" t={prog(frame, st[1], 16)} color={COL.red} size={30} />
      <Tape x0={X0} y={TY} len={L} unitPx={unitPx} t={tapeT} label={`${distance} ${unit}`} />
      <Tag x={X0 + L / 2} y={TY + 100} text={lead(1)} t={prog(frame, st[2] + 40, 16)} color={COL.teal} size={30} />
      {direction ? <Compass cx={1180} cy={230} r={92} dir={direction} t={prog(frame, st[3], 20)} /> : null}
      {direction ? <Tag x={1180} y={370} text={lead(2)} t={prog(frame, st[3] + 24, 16)} color={COL.indigo} size={30} /> : null}
      {/* the walker, from the landmark's door to the far end of the tape */}
      {frame >= st[3] ? <Figure x={wx} ground={GY + 30} height={250} face={1} frame={frame} phase={(wx / 28) * 2} run={moving ? 0.45 : 0} lean={0.04} mouth={0.1} /> : null}
      {q > 0 ? <g transform={`translate(${wx} ${GY - 330}) scale(${q})`}><circle r={44} fill="#FFFFFF" stroke={INK} strokeWidth={5} /><text y={20} textAnchor="middle" fontFamily={FONT} fontSize={60} fontWeight={800} fill={COL.red}>?</text></g> : null}
      {arrived && ringT > 0 ? <VArrow x1={X0 + 40} y1={GY - 24} x2={X0 + L - 40} y2={GY - 24} color={COL.red} w={7} /> : null}
      <Ring x={X0 - 40} y={GY - 60} w={L + 140} h={170} t={ringT} />
      {ringT > 0.6 ? <Tag x={X0 + L / 2 + 60} y={GY - 410} text={`${distance} ${unit}${direction ? ` ${direction.toLowerCase()}` : ""} of the origin`} t={prog(frame, st[4] + 24, 16)} color={COL.red} size={34} /> : null}
      <Coach frame={frame} amp={amp} x={1660} ground={GY + 60} height={340} point={ease.inOutCubic(prog(frame, st[2], 20)) * (1 - ease.inOutCubic(prog(frame, st[4], 20)))} face={-1} mood={{explain: 0.5}} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
void LOOKS;
