// Deciding what matters, then sorting it: a braking car leaves skid marks and stops (v = 0), the governing equation appears with the term that matters picked
// out and a doubled-speed comparison, and then a whiteboard takes over where each candidate factor is moved into a Keep or an Ignore column. The factors, the
// equation and the question all come from the scene's own parameters; nothing names a chapter.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {Car, COL, Coach, FONT, Pill, TitleChip} from './kit.tsx';
import {INK} from './figure.tsx';
import {Ring} from './props.tsx';

export type SortProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; question: string; keep: string[]; ignore: string[]; equation: string | null; proportion: string | null; stopLabel: string | null};
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const SortScene: React.FC<SortProps> = ({st, amp, title, question, keep, ignore, equation, proportion, stopLabel}) => {
  const frame = useCurrentFrame();
  const board = ease.inOutCubic(prog(frame, st[3] - 24, 26));
  const brakeLen = Math.max(60, st[1] - st[0] + 20), e = 1 - Math.pow(1 - prog(frame, st[0] + 20, brakeLen), 2);
  const X0 = 360, X1 = 1250, carX = lerp(X0, X1, e), braking = e > 0 && e < 0.995;
  const stopOn = ease.outBack(prog(frame, st[1], 18));
  const eqOn = ease.outCubic(prog(frame, st[1] + 30, 20)), hl = prog(frame, st[2], 20);
  const bars = ease.outCubic(prog(frame, st[2] + 50, 30));
  const cards = [...keep.slice(0, 3).map((t, i) => ({t, k: true, i})), ...ignore.slice(0, 3).map((t, i) => ({t, k: false, i}))].sort((a, b) => a.i - b.i || (a.k ? -1 : 1));
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <g opacity={1 - board}>
        {equation ? <g opacity={eqOn}>
          <rect x={100} y={100} width={1020} height={150} rx={30} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
          <text x={610} y={200} textAnchor="middle" fontFamily={FONT} fontSize={80} fontWeight={800} fill={INK}>{equation}</text>
          <Ring x={430} y={118} w={150} h={116} t={hl} color={COL.red} />
        </g> : null}
        {proportion ? <g opacity={ease.outCubic(prog(frame, st[2] + 20, 20))}><rect x={1180} y={100} width={420} height={150} rx={30} fill={COL.amberSoft} stroke={COL.amber} strokeWidth={5} /><text x={1390} y={200} textAnchor="middle" fontFamily={FONT} fontSize={70} fontWeight={800} fill={INK}>{proportion}</text></g> : null}
        <rect y={560} width={1920} height={170} fill="#4A4F73" /><rect y={552} width={1920} height={10} fill={INK} />
        {Array.from({length: 14}, (_, i) => <rect key={i} x={i * 150 + 20} y={640} width={70} height={8} rx={4} fill={COL.paper} opacity={0.85} />)}
        <rect x={X0 - 160} y={696} width={Math.max(0, carX - X0 + 90)} height={9} rx={4} fill={INK} opacity={0.75} />
        <rect x={X0 - 160} y={712} width={Math.max(0, carX - X0 + 90)} height={9} rx={4} fill={INK} opacity={0.75} />
        <g opacity={stopOn > 0 ? 1 : 0}><rect x={X1 + 260} y={560} width={10} height={170} fill={COL.amber} /><polygon points={`${X1 + 270},560 ${X1 + 340},585 ${X1 + 270},610`} fill={COL.red} stroke={INK} strokeWidth={4} /></g>
        <Car x={carX} y={700} scale={1.35} wheelRot={e * 900} braking={braking} pitch={braking ? 3 : 0} frame={frame} />
        {stopLabel ? <g transform={`translate(${X1 + 150} 500) scale(${Math.max(0.001, stopOn)})`}><Pill x={0} y={0} text={stopLabel} size={50} stroke={COL.red} fill={COL.redSoft} /></g> : null}
        <g opacity={bars}>
          {[['u', 150], ['2u', 300]].map(([l, w], i) => <g key={String(l)}><Pill x={170} y={790 + i * 60} text={String(l)} size={26} stroke={COL.indigo} fill={COL.indigoSoft} /><rect x={250} y={768 + i * 60} width={(Number(w) * (i === 0 ? 1 : 4) / 4) * bars * 2} height={44} rx={12} fill={i === 0 ? COL.teal : COL.red} stroke={INK} strokeWidth={4} /><text x={260 + (Number(w) * (i === 0 ? 1 : 4) / 4) * 2} y={802 + i * 60} fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK}>{i === 0 ? 's' : '4s'}</text></g>)}
        </g>
        <Coach frame={frame} amp={amp} x={1700} ground={540} height={300} face={-1} mood={{explain: 0.5}} />
      </g>
      {board > 0 ? <g opacity={board}>
        <rect x={80} y={90} width={1760} height={780} rx={34} fill="#FFFFFF" stroke={INK} strokeWidth={8} />
        <text x={960} y={170} textAnchor="middle" fontFamily={FONT} fontSize={50} fontWeight={800} fill={INK}>{cut(question, 48)}</text>
        {[['Keep', 150, COL.green], ['Ignore', 1230, COL.red]].map(([h, x, c]) => <g key={String(h)}><rect x={Number(x)} y={210} width={540} height={70} rx={22} fill={String(c)} stroke={INK} strokeWidth={5} /><text x={Number(x) + 270} y={260} textAnchor="middle" fontFamily={FONT} fontSize={42} fontWeight={800} fill="#FFFFFF">{String(h)}</text><rect x={Number(x)} y={280} width={540} height={560} rx={22} fill="none" stroke={String(c)} strokeWidth={4} strokeDasharray="14 10" /></g>)}
        {cards.map((c, n) => {
          const pool = {x: 710, y: 320 + n * 82}, dest = c.k ? {x: 170, y: 310 + c.i * 100} : {x: 1250, y: 310 + c.i * 100};
          const at = (c.k ? st[3] : st[4]) + 6 + c.i * 20, m = ease.inOutCubic(prog(frame, at, 30)), appear = ease.outBack(prog(frame, st[3] - 8 + n * 5, 14));
          const x = lerp(pool.x, dest.x, m), y = lerp(pool.y, dest.y, m), done = m >= 1;
          return (
            <g key={n} transform={`translate(${x} ${y}) scale(${Math.max(0.001, appear)})`} opacity={c.k || !done ? 1 : 0.7}>
              <rect width={500} height={70} rx={20} fill={done ? (c.k ? COL.tealSoft : '#EDEDED') : '#FFFFFF'} stroke={done ? (c.k ? COL.green : COL.red) : INK} strokeWidth={5} />
              <text x={28} y={47} fontFamily={FONT} fontSize={34} fontWeight={800} fill={INK}>{cut(c.t, 26)}</text>
              {done ? <text x={468} y={49} textAnchor="middle" fontFamily={FONT} fontSize={40} fontWeight={800} fill={c.k ? COL.green : COL.red}>{c.k ? '✓' : '✕'}</text> : null}
              {done && !c.k ? <line x1={26} x2={26 + Math.min(430, c.t.length * 17)} y1={38} y2={38} stroke={COL.red} strokeWidth={5} /> : null}
            </g>
          );
        })}
      </g> : null}
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
