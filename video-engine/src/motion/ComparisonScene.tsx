// Two viewpoints of the same event, side by side: the left panel looks at a vehicle from outside (a fixed observer sees it go past), the right looks from inside
// (the passenger and the cabin do not change position relative to each other, only the view through the window moves). Headings and the three facts under each
// panel come from the scene's `left` / `right`; nothing names a chapter.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, FONT, Pill, TitleChip} from './kit.tsx';
import {Figure, INK, LOOKS} from './figure.tsx';
import {Ring, Tag, TrainCar} from './props.tsx';

export type Side = {heading: string; items: string[]};
export type ComparisonProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; left: Side; right: Side};
const PW = 900, PH = 470, PY = 110, LX = 40, RX = 980;

export const ComparisonScene: React.FC<ComparisonProps> = ({st, amp, fps, dur, title, left, right}) => {
  const frame = useCurrentFrame();
  const open = ease.outCubic(prog(frame, 6, 24));
  const lt = frame - st[1], speed = 7;
  const trainX = (Math.max(0, lt) * speed) % 1500 - 450;
  const win = (frame - st[2]) * 9;
  const trainOn = ease.outCubic(prog(frame, st[1] - 10, 20)), cabinOn = ease.outCubic(prog(frame, st[2] - 10, 20));
  const hiL = ease.outCubic(prog(frame, st[3], 20)) * (1 - prog(frame, st[4], 14) * 0.5), hiR = ease.outCubic(prog(frame, st[4], 20));
  const card = (side: Side, x: number, i: number, at: number, hi: number, color: string) => {
    const a = ease.outBack(prog(frame, at + i * 12, 16)), on = i === 1 ? hi : 0;
    return (
      <g key={i} transform={`translate(${x} ${620 + i * 82}) scale(${Math.max(0.001, a)})`} opacity={Math.min(1, a)}>
        <rect width={PW} height={70} rx={22} fill={on > 0.3 ? COL.amberSoft : '#FFFFFF'} stroke={on > 0.3 ? COL.amber : color} strokeWidth={on > 0.3 ? 7 : 4} />
        <text x={32} y={47} fontFamily={FONT} fontSize={36} fontWeight={800} fill={INK}>{side.items[i]}</text>
      </g>
    );
  };
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <defs><clipPath id="cmpL"><rect x={LX} y={PY} width={PW} height={PH} rx={30} /></clipPath><clipPath id="cmpR"><rect x={RX} y={PY} width={PW} height={PH} rx={30} /></clipPath></defs>
      {/* left: outside view */}
      <g opacity={open}>
        <g clipPath="url(#cmpL)">
          <rect x={LX} y={PY} width={PW} height={PH} fill="#CFEAFF" />
          <rect x={LX} y={PY + 330} width={PW} height={150} fill="#B8B3A6" /><rect x={LX} y={PY + 322} width={PW} height={12} fill={COL.amber} />
          <rect x={LX} y={PY + 200} width={PW} height={120} fill="#8FCB93" opacity={0.7} />
          <g opacity={trainOn}><TrainCar x={LX + trainX} y={PY + 338} scale={0.62} wheelRot={lt * speed * 1.3} /></g>
          <rect x={LX} y={PY + 395} width={PW} height={86} fill="#CFC9B8" />
          <Figure x={LX + 640} ground={PY + 440} height={230} face={-1} frame={frame} />
        </g>
        <rect x={LX} y={PY} width={PW} height={PH} rx={30} fill="none" stroke={INK} strokeWidth={6} />
        <Pill x={LX + PW / 2} y={PY + 40} text={left.heading} size={32} stroke={COL.indigo} />
      </g>
      {/* right: inside view */}
      <g opacity={open}>
        <g clipPath="url(#cmpR)">
          <rect x={RX} y={PY} width={PW} height={PH} fill="#E9DFC8" />
          <rect x={RX} y={PY + 360} width={PW} height={110} fill="#8A6A52" />
          <rect x={RX + 140} y={PY + 80} width={620} height={230} rx={26} fill="#CFEAFF" stroke={INK} strokeWidth={7} />
          <g clipPath="url(#cmpWin)" opacity={cabinOn}>
            {Array.from({length: 7}, (_, i) => { const px = RX + 140 + ((((i * 140 - win) % 980) + 980) % 980) - 100; return <g key={i}><rect x={px} y={PY + 150} width={16} height={160} fill="#6B5A4A" /><circle cx={px + 8} cy={PY + 130} r={46} fill="#4FA66A" /></g>; })}
          </g>
          <rect x={RX + 140} y={PY + 285} width={620} height={30} fill="#8FCB93" opacity={cabinOn} />
          <Figure x={RX + 450} ground={PY + 470} height={300} face={1} frame={frame} look={LOOKS.coach} lively />
          <rect x={RX + 290} y={PY + 345} width={320} height={140} rx={22} fill={COL.red} stroke={INK} strokeWidth={5} />
        </g>
        <rect x={RX} y={PY} width={PW} height={PH} rx={30} fill="none" stroke={INK} strokeWidth={6} />
        <Pill x={RX + PW / 2} y={PY + 40} text={right.heading} size={32} stroke={COL.teal} />
      </g>
      <clipPath id="cmpWin"><rect x={RX + 140} y={PY + 80} width={620} height={230} rx={26} /></clipPath>
      {[0, 1, 2].map((i) => (left.items[i] ? card(left, LX, i, st[1] + 20, hiL, COL.indigo) : null))}
      {[0, 1, 2].map((i) => (right.items[i] ? card(right, RX, i, st[2] + 20, hiR, COL.teal) : null))}
      <Ring x={LX - 10} y={PY - 10} w={PW + 20} h={PH + 20} t={prog(frame, st[3], 36)} color={COL.amber} rx={38} />
      <Ring x={RX - 10} y={PY - 10} w={PW + 20} h={PH + 20} t={prog(frame, st[4], 36)} color={COL.amber} rx={38} />
      <Tag x={LX + PW / 2} y={PY + PH + 18} text={left.items[1] ?? ''} t={0} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
