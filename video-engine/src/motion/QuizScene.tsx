// A knowledge check in the cartoon style, hosted by the coach: the question, the options appearing one by one, a quiet thinking moment, then the right
// answer marked with a tick while the others dim. A small teaching animation for the question's concept plays beside it and holds its last picture, so the
// answer is explained as well as announced. The coach gestures with the voice, thinks while the options are open and nods at the answer.
// The answer index comes from the scene; nothing here names a chapter or a question.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, Coach, FONT, speechAt, TitleChip, wrapLines} from './kit.tsx';
import {INK} from './figure.tsx';
import {MiniDemo} from './MiniDemo.tsx';
import type {MiniKind} from './mini.ts';

export type QuizProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; question: string; options: string[]; answerIndex: number; mini: MiniKind | null};

export const QuizScene: React.FC<QuizProps> = ({st, amp, fps, dur, title, question, options, answerIndex, mini}) => {
  const frame = useCurrentFrame();
  const q = ease.outCubic(prog(frame, 8, 22));
  const lines = wrapLines(question, 38, 3);
  const qH = 76 + lines.length * 56;
  const n = Math.min(4, options.length), gap = Math.max(24, (st[3] - st[1]) / n);
  const reveal = ease.outBack(prog(frame, st[4], 18)), revealed = frame >= st[4];
  const optH = n > 3 ? 96 : 112, oy0 = 110 + qH + 34;
  const speech = speechAt(amp, frame);
  const thinking = ease.inOutCubic(prog(frame, st[3], 20)) * (1 - ease.inOutCubic(prog(frame, st[4] - 6, 14)));
  const nodPulse = Math.sin(prog(frame, st[4], 36) * Math.PI * 2) * (1 - prog(frame, st[4], 36));
  const mood = {explain: speech * (1 - thinking) * 0.9, think: thinking, brow: 0.5 * thinking + 0.3 * prog(frame, st[4], 10), smile: ease.outCubic(prog(frame, st[4], 20)), nod: nodPulse};
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <g opacity={q} transform={`translate(0 ${(1 - q) * -30})`}>
        <rect x={100} y={110} width={1010} height={qH} rx={30} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
        <text x={150} y={110 + 44} fontFamily={FONT} fontSize={24} fontWeight={800} fill={COL.indigo}>Question</text>
        {lines.map((l, i) => <text key={i} x={150} y={110 + 54 + (i + 1) * 52} fontFamily={FONT} fontSize={42} fontWeight={800} fill={INK}>{l}</text>)}
      </g>
      {options.slice(0, n).map((o, i) => {
        const a = ease.outBack(prog(frame, st[1] + i * gap, 18)), right = i === answerIndex;
        const dim = revealed && !right ? 0.4 : 1, fill = revealed && right ? COL.tealSoft : '#FFFFFF', stroke = revealed && right ? COL.teal : INK;
        return (
          <g key={i} opacity={Math.min(1, a) * dim} transform={`translate(${(1 - Math.min(1, a)) * -60} ${oy0 + i * (optH + 16)})`}>
            <rect x={100} width={1010} height={optH} rx={28} fill={fill} stroke={stroke} strokeWidth={revealed && right ? 8 : 5} />
            <circle cx={166} cy={optH / 2} r={32} fill={revealed && right ? COL.teal : COL.indigoSoft} stroke={INK} strokeWidth={4} />
            <text x={166} y={optH / 2 + 13} textAnchor="middle" fontFamily={FONT} fontSize={36} fontWeight={800} fill={revealed && right ? '#FFFFFF' : INK}>{String.fromCharCode(65 + i)}</text>
            {wrapLines(o, 34, 2).map((l, k, all) => <text key={k} x={226} y={optH / 2 + 12 + (k - (all.length - 1) / 2) * 42} fontFamily={FONT} fontSize={all.length > 1 ? 32 : 38} fontWeight={700} fill={INK}>{l}</text>)}
            {revealed && right ? <g transform={`translate(1042 ${optH / 2}) scale(${reveal})`}><circle r={34} fill={COL.green} stroke={INK} strokeWidth={5} /><path d="M-15,2 L-4,14 L17,-12" fill="none" stroke="#FFFFFF" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" /></g> : null}
          </g>
        );
      })}
      {mini ? <MiniDemo kind={mini} f={Math.max(0, frame - (st[0] + 40))} fps={fps} x={1160} y={110} w={720} h={470} /> : null}
      <Coach frame={frame} amp={amp} x={1790} ground={1035} height={370} mood={mood} face={-1} point={0} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
