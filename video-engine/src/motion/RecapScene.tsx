// A chapter recap in the cartoon style, hosted by the coach: each summary point appears when its sentence is spoken, and the idea it names is shown again
// as a small animation (the same pictures used to teach it) that plays once and holds, so the recap demonstrates rather than lists. Points with no matching
// picture simply show their card. The coach gestures with the voice and nods as each point lands.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, Coach, FONT, speechAt, TitleChip, wrapLines} from './kit.tsx';
import {INK} from './figure.tsx';
import {MiniDemo} from './MiniDemo.tsx';
import type {MiniKind} from './mini.ts';

export type RecapProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; points: string[]; pointStarts: number[]; minis: (MiniKind | null)[]};

export const RecapScene: React.FC<RecapProps> = ({amp, fps, title, points, pointStarts, minis}) => {
  const frame = useCurrentFrame();
  const list = points.slice(0, 6), H = list.length > 5 ? 104 : 120, step = H + 14;
  const current = list.reduce((c, _, i) => (frame >= pointStarts[i] ? i : c), -1);
  const speech = speechAt(amp, frame);
  const since = current >= 0 ? frame - pointStarts[current] : 999;
  const mood = {explain: speech * 0.9, think: 0, brow: 0.25 * (1 - prog(since, 0, 20)), smile: 0.5, nod: Math.sin(prog(since, 0, 28) * Math.PI * 2) * (1 - prog(since, 0, 28))};
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <text x={100} y={112} fontFamily={FONT} fontSize={30} fontWeight={800} fill={COL.indigo}>What we learnt</text>
      {list.map((p, i) => {
        const a = ease.outBack(prog(frame, pointStarts[i], 18)), on = i === current;
        return (
          <g key={i} opacity={Math.min(1, a)} transform={`translate(${(1 - Math.min(1, a)) * -80} ${140 + i * step})`}>
            <rect x={100} width={940} height={H} rx={28} fill={on ? COL.amberSoft : '#FFFFFF'} stroke={on ? COL.amber : INK} strokeWidth={on ? 8 : 5} />
            <circle cx={166} cy={H / 2} r={34} fill={on ? COL.amber : COL.indigoSoft} stroke={INK} strokeWidth={4} />
            <text x={166} y={H / 2 + 13} textAnchor="middle" fontFamily={FONT} fontSize={38} fontWeight={800} fill={INK}>{i + 1}</text>
            {wrapLines(p, 30, 2).map((l, k, all) => <text key={k} x={224} y={H / 2 + 12 + (k - (all.length - 1) / 2) * 42} fontFamily={FONT} fontSize={all.length > 1 ? 32 : 38} fontWeight={700} fill={INK}>{l}</text>)}
          </g>
        );
      })}
      {list.map((_, i) => (minis[i] && i === current ? <MiniDemo key={i} kind={minis[i] as MiniKind} f={since} fps={fps} x={1090} y={130} w={790} h={470} /> : null))}
      <Coach frame={frame} amp={amp} x={1790} ground={1035} height={370} mood={mood} face={-1} point={0} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
