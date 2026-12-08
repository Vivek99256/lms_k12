// Motion on a circle in the cartoon style: a runner laps a track of radius R. Distance and displacement are read live from the geometry (arc 2*pi*R*u,
// chord 2*R*sin(pi*u)), so displacement really shrinks to zero at the start; then the velocity arrow is drawn along the tangent and the acceleration
// arrow points to the centre. Radius and unit come from the scene; without one the numbers are given in units of R. Nothing names a chapter.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, Coach, FONT, Pill, TitleChip} from './kit.tsx';
import {INK} from './figure.tsx';

export type CircleProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; radius: number | null; unit: string};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));

const Arrow: React.FC<{x1: number; y1: number; x2: number; y2: number; color: string; w?: number}> = ({x1, y1, x2, y2, color, w = 10}) => {
  const a = Math.atan2(y2 - y1, x2 - x1), h = 34;
  const bx = x2 - Math.cos(a) * h * 0.8, by = y2 - Math.sin(a) * h * 0.8;
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      <line x1={x1} y1={y1} x2={bx} y2={by} stroke={INK} strokeWidth={w + 8} /><line x1={x1} y1={y1} x2={bx} y2={by} stroke={color} strokeWidth={w} />
      <polygon points={`${x2},${y2} ${x2 - Math.cos(a - 0.5) * h},${y2 - Math.sin(a - 0.5) * h} ${x2 - Math.cos(a + 0.5) * h},${y2 - Math.sin(a + 0.5) * h}`} fill={color} stroke={INK} strokeWidth={5} />
    </g>
  );
};

export const CircleScene: React.FC<CircleProps> = ({st, amp, fps, dur, title, radius, unit}) => {
  const frame = useCurrentFrame();
  const C = {x: 600, y: 520}, R = 300;
  const lapStart = st[1], lapLen = clamp(st[2] - st[1], fps * 4, fps * 12), lapEnd = lapStart + lapLen;
  const u = frame < lapStart ? 0 : (frame - lapStart) / lapLen; // laps completed; keeps running after the first lap
  const lap = Math.min(u, 1);
  const th = -Math.PI / 2 + 2 * Math.PI * u;
  const P = (a: number, r = R) => ({x: C.x + Math.cos(a) * r, y: C.y + Math.sin(a) * r});
  const A = P(-Math.PI / 2), me = P(th);
  const draw = ease.inOutCubic(prog(frame, st[0], 40));
  const circ = 2 * Math.PI * R;
  const arc = `M ${A.x} ${A.y} A ${R} ${R} 0 1 1 ${A.x - 0.01} ${A.y}`;
  const dist = 2 * Math.PI * (radius ?? 1) * lap, disp = 2 * (radius ?? 1) * Math.abs(Math.sin(Math.PI * lap));
  const shown = (v: number) => (radius == null ? `${num(v / (radius ?? 1))} R` : `${num(v)} ${unit}`);
  const dispOn = frame >= lapStart && u < 1 ? 1 : 0, back = prog(frame, lapEnd - 10, 14);
  const tan = ease.outCubic(prog(frame, st[3], 16)), inward = ease.outCubic(prog(frame, st[4], 16)), zero = ease.outBack(prog(frame, st[3] - 10, 18));
  const vx = -Math.sin(th), vy = Math.cos(th); // clockwise tangent
  const runner = frame >= st[0] + 30;
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <circle cx={C.x} cy={C.y} r={R + 62} fill="#FFF3D6" stroke={INK} strokeWidth={5} opacity={draw} /><circle cx={C.x} cy={C.y} r={R - 62} fill="#8ED18F" stroke={INK} strokeWidth={5} opacity={draw} />
      <path d={arc} fill="none" stroke={INK} strokeWidth={6} strokeDasharray="14 14" strokeDashoffset={(1 - draw) * 40} opacity={draw} />
      {/* the path walked so far */}
      {frame >= lapStart ? <path d={arc} fill="none" stroke={COL.amber} strokeWidth={16} strokeLinecap="round" strokeDasharray={`${circ * lap} ${circ * 2}`} /> : null}
      {/* radius */}
      <g opacity={ease.outCubic(prog(frame, st[0] + 20, 20))}><line x1={C.x} y1={C.y} x2={P(Math.PI * 0.75).x} y2={P(Math.PI * 0.75).y} stroke={INK} strokeWidth={5} /><circle cx={C.x} cy={C.y} r={9} fill={INK} />
        <Pill x={P(Math.PI * 0.75, R * 0.5).x - 10} y={P(Math.PI * 0.75, R * 0.5).y - 36} text={radius == null ? 'R' : `R = ${num(radius)} ${unit}`} size={30} stroke={COL.indigo} /></g>
      {/* start point A */}
      <g><rect x={A.x - 4} y={A.y - 150} width={8} height={90} fill={INK} /><polygon points={`${A.x + 4},${A.y - 150} ${A.x + 62},${A.y - 128} ${A.x + 4},${A.y - 106}`} fill={COL.green} stroke={INK} strokeWidth={4} /><text x={A.x + 20} y={A.y - 117} fontFamily={FONT} fontSize={26} fontWeight={800} fill="#FFFFFF">A</text></g>
      {/* displacement: the straight line from A to the runner */}
      {dispOn && disp > 0.02 ? <g opacity={1 - back}><Arrow x1={A.x} y1={A.y} x2={me.x} y2={me.y} color={COL.indigo} w={9} /></g> : null}
      {tan > 0 ? <g opacity={tan}><Arrow x1={me.x} y1={me.y} x2={me.x + vx * 170 * tan} y2={me.y + vy * 170 * tan} color={COL.teal} /></g> : null}
      {inward > 0 ? <g opacity={inward}><Arrow x1={me.x} y1={me.y} x2={me.x + (C.x - me.x) * 0.36 * inward} y2={me.y + (C.y - me.y) * 0.36 * inward} color={COL.red} /></g> : null}
      {runner ? <g><circle cx={me.x} cy={me.y} r={30} fill={COL.amber} stroke={INK} strokeWidth={5} /><circle cx={me.x - 8} cy={me.y - 6} r={4} fill={INK} /><circle cx={me.x + 8} cy={me.y - 6} r={4} fill={INK} /><path d={`M${me.x - 9},${me.y + 8} Q${me.x},${me.y + 17} ${me.x + 9},${me.y + 8}`} fill="none" stroke={INK} strokeWidth={3} /></g> : null}
      {/* readouts */}
      <g transform="translate(1130 170)" opacity={ease.outCubic(prog(frame, st[0] + 30, 16))}>
        <rect width={360} height={104} rx={22} fill={COL.amberSoft} stroke={COL.amber} strokeWidth={4} /><text x={22} y={38} fontFamily={FONT} fontSize={24} fontWeight={700} fill="#8A5A00">Distance covered</text>
        <text x={22} y={86} fontFamily={FONT} fontSize={46} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{shown(dist)}</text>
        <g transform="translate(390 0)"><rect width={360} height={104} rx={22} fill={COL.indigoSoft} stroke={COL.indigo} strokeWidth={4} /><text x={22} y={38} fontFamily={FONT} fontSize={24} fontWeight={700} fill={COL.indigo}>Displacement from A</text>
          <text x={22} y={86} fontFamily={FONT} fontSize={46} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{shown(frame >= lapEnd ? 0 : disp)}</text></g>
      </g>
      {zero > 0 ? <g transform={`translate(1500 400) scale(${zero})`}><rect x={-370} y={-46} width={740} height={92} rx={28} fill={COL.tealSoft} stroke={COL.teal} strokeWidth={5} /><text y={16} textAnchor="middle" fontFamily={FONT} fontSize={42} fontWeight={800} fill={INK}>Back at A: displacement = 0</text></g> : null}
      {tan > 0.3 ? <Pill x={1500} y={510} text="Speed stays constant" fill={COL.tealSoft} stroke={COL.teal} size={36} opacity={tan} /> : null}
      {inward > 0.3 ? <Pill x={1500} y={610} text="Direction keeps changing" fill={COL.redSoft} stroke={COL.red} size={36} opacity={inward} /> : null}
      <Coach frame={frame} amp={amp} x={1780} ground={1030} height={230} point={0} face={-1} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
