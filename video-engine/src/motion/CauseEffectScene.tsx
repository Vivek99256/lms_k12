// A cause with its effects, shown as motion: a truck on the road with a velocity arrow; an acceleration arrow that points forward while it speeds up and
// flips backward (brake lights on) while it slows; a car on a circular track whose velocity keeps turning, so the arrow points inward; and a velocity-time
// line for constant acceleration. The cause and the effect cards are the scene's own; nothing names a chapter.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, Coach, FONT, GROUND, Pill, RoadWorld, TitleChip, Truck} from './kit.tsx';
import {INK} from './figure.tsx';
import {VArrow} from './props.tsx';

export type CauseProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; cause: string; effects: string[]; overlay: string | null; graphNote: string | null};
const win = (f: number, a: number, b: number, fade = 14) => Math.min(prog(f, a, fade), 1 - prog(f, b - fade, fade));
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export const CauseEffectScene: React.FC<CauseProps> = ({st, amp, title, cause, effects, overlay, graphNote}) => {
  const frame = useCurrentFrame();
  const road = win(frame, 0, st[4]), track = win(frame, st[4], st[5]), graph = prog(frame, st[5], 14);
  // speed (px per frame) as a piecewise-linear profile: cruise, speed up, brake to a crawl
  const speedAt = (f: number) => (f < st[1] ? 6 : f < st[2] ? 6 + 8 * ease.inOutCubic(prog(f, st[1], st[2] - st[1])) : 14 - 12 * ease.inOutCubic(prog(f, st[2], Math.max(60, st[3] - st[2] + 60))));
  let camX = 0; for (let f = 0; f < frame; f++) camX += speedAt(f);
  const v = speedAt(frame), a = frame < st[1] ? 0 : frame < st[2] ? 1 : -1;
  const aMag = a === 0 ? 0 : a > 0 ? ease.outCubic(prog(frame, st[1], 20)) : ease.outCubic(prog(frame, st[2], 20));
  const braking = frame >= st[2] && frame < st[4];
  const TX = 640, GY = GROUND + 10;
  const ang = (frame - st[4]) / 38, ox = 960 + 240 * Math.cos(ang), oy = 470 + 240 * Math.sin(ang);
  const active = frame < st[1] ? -1 : frame < st[2] ? 0 : frame < st[4] ? 1 : frame < st[5] ? 2 : 3;
  const gT = ease.inOutCubic(prog(frame, st[5] + 10, 90));
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      {road > 0 ? <g opacity={road}>
        <RoadWorld camX={camX} frame={frame} />
        <Truck x={TX} y={GY} scale={1.5} wheelRot={camX / 0.42} bounce={Math.sin(frame / 4) * 2 * Math.min(1, v / 6)} frame={frame} />
        {braking ? <rect x={TX - 14} y={GY - 120} width={18} height={30} rx={6} fill={COL.red} stroke={INK} strokeWidth={3} opacity={0.6 + 0.4 * Math.sin(frame / 3)} /> : null}
        <VArrow x1={TX + 200} y1={GY - 270} x2={TX + 200 + Math.max(50, v * 16)} y2={GY - 270} color={COL.green} w={12} />
        <Pill x={TX + 60} y={GY - 270} text="velocity" size={28} stroke={COL.green} fill={COL.tealSoft} />
        {a !== 0 ? <g opacity={aMag}>
          <VArrow x1={a > 0 ? TX + 200 : TX + 440} y1={GY - 350} x2={a > 0 ? TX + 200 + 240 * aMag : TX + 440 - 240 * aMag} y2={GY - 350} color={a > 0 ? COL.amber : COL.red} w={12} />
          <Pill x={TX + 60} y={GY - 350} text="acceleration" size={28} stroke={a > 0 ? COL.amber : COL.red} fill={a > 0 ? COL.amberSoft : COL.redSoft} />
        </g> : null}
      </g> : null}
      {track > 0 ? <g opacity={track}>
        <rect width={1920} height={1080} fill="#BFE3FF" />
        <circle cx={960} cy={470} r={240} fill="none" stroke={INK} strokeWidth={104} /><circle cx={960} cy={470} r={240} fill="none" stroke="#4A4F73" strokeWidth={92} />
        <circle cx={960} cy={470} r={240} fill="none" stroke={COL.paper} strokeWidth={4} strokeDasharray="22 18" />
        <circle cx={960} cy={470} r={170} fill="#8ED18F" stroke={INK} strokeWidth={5} />
        <g transform={`translate(${ox} ${oy}) rotate(${(ang * 180) / Math.PI + 90})`}><rect x={-22} y={-38} width={44} height={76} rx={14} fill={COL.indigo} stroke={INK} strokeWidth={5} /><rect x={-14} y={-26} width={28} height={22} rx={6} fill={COL.indigoSoft} /></g>
        <VArrow x1={ox} y1={oy} x2={ox - Math.sin(ang) * 130} y2={oy + Math.cos(ang) * 130} color={COL.green} w={11} />
        <VArrow x1={ox} y1={oy} x2={ox - Math.cos(ang) * 120} y2={oy - Math.sin(ang) * 120} color={COL.amber} w={11} />
        <Pill x={960} y={470} text="velocity turns, so acceleration points inward" size={26} stroke={COL.amber} fill={COL.amberSoft} />
      </g> : null}
      {graph > 0 ? <g opacity={graph}>
        <rect x={420} y={130} width={1080} height={640} rx={30} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
        <line x1={560} y1={680} x2={1420} y2={680} stroke={INK} strokeWidth={7} /><line x1={560} y1={680} x2={560} y2={200} stroke={INK} strokeWidth={7} />
        <text x={1420} y={730} textAnchor="end" fontFamily={FONT} fontSize={34} fontWeight={800} fill={INK}>time</text><text x={580} y={190} textAnchor="start" fontFamily={FONT} fontSize={34} fontWeight={800} fill={INK}>velocity</text>
        <line x1={560} y1={680} x2={560 + 780 * gT} y2={680 - 420 * gT} stroke={COL.teal} strokeWidth={12} strokeLinecap="round" />
        <circle cx={560 + 780 * gT} cy={680 - 420 * gT} r={14} fill={COL.red} stroke={INK} strokeWidth={4} />
      </g> : null}
      {overlay ? <g opacity={ease.outCubic(prog(frame, st[3], 18)) * (1 - prog(frame, st[4] - 14, 14))}><Pill x={960} y={150} text={overlay} size={52} stroke={COL.red} fill={COL.redSoft} /></g> : null}
      {graph > 0 && graphNote ? <Pill x={960} y={215} text={graphNote} size={38} stroke={COL.teal} fill={COL.tealSoft} opacity={ease.outCubic(prog(frame, st[5] + 60, 18))} /> : null}
      <Pill x={960} y={60} text={cut(cause, 56)} size={30} stroke={COL.indigo} fill={COL.indigoSoft} opacity={ease.outCubic(prog(frame, 4, 18))} />
      {effects.slice(0, 3).map((e, i) => { const on = active === i || (active === 3), x = 300 + i * 560; const y = 858; return (
        <g key={i} transform={`translate(${x} ${y})`} opacity={ease.outCubic(prog(frame, st[1] + i * 10, 16))}><Pill x={0} y={0} text={cut(e, 38)} size={24} stroke={on ? COL.amber : INK} fill={on ? COL.amberSoft : '#FFFFFF'} /></g>); })}
      {road > 0 ? <Coach frame={frame} amp={amp} x={1790} ground={GROUND + 10} height={280} face={-1} mood={{explain: 0.5}} /> : null}
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
