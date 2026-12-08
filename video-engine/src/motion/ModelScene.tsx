// "Keep only what matters": a real thing (a moving vehicle) starts with every detail attached, the details the model does not need peel away, and what is
// left is demonstrated: a fast steady jet (speed with no change, so acceleration 0), a car pulling away from a traffic light with a climbing speedometer,
// then the formula built piece by piece and its unit enlarged. Every word comes from the scene's own parameters, beats and on-screen text.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {Car, COL, Coach, FONT, Pill, RoadWorld, TitleChip} from './kit.tsx';
import {INK} from './figure.tsx';
import {Gauge} from './VehicleScene.tsx';
import {Jet, TrafficLight, VArrow} from './props.tsx';

export type ModelProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; real: string; removed: string[]; kept: string[]; overlay: string | null; jet: string[]; formula: {lhs: string; num: string; den: string} | null; unit: string | null; note: string | null};
const win = (f: number, a: number, b: number, fade = 14) => Math.min(prog(f, a, fade), 1 - prog(f, b - fade, fade));

export const ModelScene: React.FC<ModelProps> = ({st, amp, dur, title, real, removed, kept, overlay, jet, formula, unit, note}) => {
  const frame = useCurrentFrame();
  const A = win(frame, 0, st[2]), B = win(frame, st[2], st[3]), C = win(frame, st[3], st[4]), D = win(frame, st[4], st[5]), E = prog(frame, st[5], 14);
  // A: a vehicle with details, then the details peel away
  const peel = ease.inOutCubic(prog(frame, st[1] + 20, 50));
  const needle = 40 + 38 * Math.abs(Math.sin(frame / 7)) * (1 - peel * 0.4);
  const chipPos = [[330, 330], [330, 560], [1010, 330], [1010, 560]];
  // C: accelerate from the light
  const go = Math.max(0, frame - (st[3] + 50)), cx = 330 + 0.5 * 0.55 * go * go * 0.045 * 12;
  const carX = Math.min(1150, cx), v = Math.min(80, 0.55 * go * 0.9);
  const green = go > 0;
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      {A > 0 ? <g opacity={A}>
        <rect y={700} width={1920} height={380} fill="#8ED18F" /><rect y={700} width={1920} height={8} fill={INK} opacity={0.45} />
        <text x={660} y={170} textAnchor="middle" fontFamily={FONT} fontSize={44} fontWeight={800} fill={INK}>{real}</text>
        <Car x={520} y={640} scale={2.4} wheelRot={frame * 9} frame={frame} />
        <g transform="translate(1300 250)"><rect x={-30} y={-20} width={330} height={250} rx={26} fill="#FFFFFF" opacity={0.92} stroke={INK} strokeWidth={4} /><Gauge cx={135} cy={150} r={118} value={needle} max={120} unit="km" /></g>
        {removed.slice(0, 4).map((r, i) => { const [bx, by] = chipPos[i]; const a = ease.outBack(prog(frame, 20 + i * 14, 16)), off = peel; return (
          <g key={r} transform={`translate(${bx + (i % 2 ? 1 : -1) * 40 * off} ${by - 300 * off - 30 * i * off}) scale(${Math.max(0.001, a)})`} opacity={(1 - off) * Math.min(1, a)}>
            <Pill x={0} y={0} text={r} size={32} stroke={COL.red} fill={COL.redSoft} /><line x1={-r.length * 9} x2={r.length * 9} y1={0} y2={0} stroke={COL.red} strokeWidth={6} opacity={prog(frame, st[1], 20)} />
          </g>); })}
        {kept.slice(0, 3).map((k, i) => <g key={k} opacity={ease.outCubic(prog(frame, st[1] + 40 + i * 18, 16))}><Pill x={1560} y={560 + i * 90} text={`✓ ${k}`} size={34} stroke={COL.green} fill={COL.tealSoft} /></g>)}
        {overlay ? <g opacity={ease.outCubic(prog(frame, st[1] + 90, 18))}><Pill x={960} y={800} text={overlay} size={44} stroke={COL.indigo} fill={COL.indigoSoft} /></g> : null}
      </g> : null}
      {B > 0 ? <g opacity={B}>
        <rect width={1920} height={1080} fill="#9FD2FF" />
        {[0, 1, 2].map((i) => <rect key={i} x={((frame * (14 + i * 6) + i * 700) % 2600) - 500} y={150 + i * 230} width={380} height={14} rx={7} fill="#FFFFFF" opacity={0.7} />)}
        <Jet x={960} y={440 + 14 * Math.sin(frame / 22)} scale={1.7} tilt={-2} />
        {jet[0] ? <Pill x={640} y={780} text={jet[0]} size={52} stroke={COL.indigo} fill="#FFFFFF" /> : null}
        {jet[1] ? <Pill x={1280} y={780} text={jet[1]} size={52} stroke={COL.teal} fill={COL.tealSoft} opacity={ease.outCubic(prog(frame, st[2] + 70, 16))} /> : null}
        <VArrow x1={560} y1={690} x2={1360} y2={690} color={COL.green} w={12} />
      </g> : null}
      {C > 0 ? <g opacity={C}>
        <RoadWorld camX={0} frame={0} />
        <TrafficLight x={900} y={640} state={green ? 'green' : 'red'} />
        <Car x={carX} y={800} scale={1.7} wheelRot={go * 11} frame={frame} />
        <g transform="translate(1500 70)"><rect x={-30} y={-20} width={330} height={250} rx={26} fill="#FFFFFF" opacity={0.92} stroke={INK} strokeWidth={4} /><Gauge cx={135} cy={150} r={118} value={v} max={120} unit="km" /></g>
        {green ? <VArrow x1={carX + 200} y1={640} x2={carX + 200 + Math.min(200, v * 3)} y2={640} color={COL.amber} w={11} /> : null}
      </g> : null}
      {D > 0 && formula ? <g opacity={D}>
        <rect x={120} y={140} width={1680} height={560} rx={36} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
        <text x={570} y={470} textAnchor="end" fontFamily={FONT} fontSize={Math.min(84, 470 / (formula.lhs.length * 0.6))} fontWeight={800} fill={COL.indigo} opacity={ease.outCubic(prog(frame, st[4] + 4, 18))}>{formula.lhs}</text>
        <text x={620} y={470} fontFamily={FONT} fontSize={96} fontWeight={800} fill={INK} opacity={ease.outCubic(prog(frame, st[4] + 14, 18))}>=</text>
        <text x={1190} y={400} textAnchor="middle" fontFamily={FONT} fontSize={70} fontWeight={800} fill={COL.teal} opacity={ease.outCubic(prog(frame, st[4] + 40, 18))}>{formula.num}</text>
        <rect x={720} y={426} width={940 * ease.outCubic(prog(frame, st[4] + 34, 22))} height={10} rx={5} fill={INK} />
        <text x={1190} y={530} textAnchor="middle" fontFamily={FONT} fontSize={70} fontWeight={800} fill={COL.red} opacity={ease.outCubic(prog(frame, st[4] + 70, 18))}>{formula.den}</text>
        {note ? <Pill x={960} y={640} text={note} size={36} stroke={COL.amber} fill={COL.amberSoft} opacity={ease.outCubic(prog(frame, st[4] + 110, 18))} /> : null}
      </g> : null}
      {E > 0 && unit ? <g opacity={E}>
        <rect x={120} y={140} width={1680} height={560} rx={36} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
        <text x={960} y={470} textAnchor="middle" fontFamily={FONT} fontSize={230 * ease.outBack(prog(frame, st[5], 22))} fontWeight={800} fill={COL.indigo}>{unit}</text>
        <text x={960} y={610} textAnchor="middle" fontFamily={FONT} fontSize={44} fontWeight={700} fill={INK}>metres per second, every second</text>
      </g> : null}
      {A > 0 || C > 0 ? <Coach frame={frame} amp={amp} x={1740} ground={880 - (C > 0 ? 40 : 0)} height={C > 0 ? 260 : 300} face={-1} mood={{explain: 0.5}} /> : null}
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
