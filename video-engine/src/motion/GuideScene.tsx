// A taught idea as cartoon cards hosted by the coach: the cards of a list, a comparison, a formula or a short example appear one by one on the words that name
// them, the card being spoken about is highlighted, and the coach gestures with the voice. It draws only what the scene's own parameters carry (derive.ts builds the
// cards); nothing here names a subject, a chapter or a question.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import {COL, Coach, FONT, speechAt, TitleChip, wrapLines} from './kit.tsx';
import {INK} from './figure.tsx';

export type GuideCard = {head: string; text: string; tone: 'indigo' | 'teal' | 'amber' | 'red' | 'green'; col?: 0 | 1};
export type GuideLayout = 'list' | 'columns' | 'formula' | 'banner';
export type GuideProps = {st: number[]; amp: number[]; fps: number; dur: number; title: string; layout: GuideLayout; cards: GuideCard[]; starts: number[]; headings: string[]; formula: string | null; numbered: boolean};

const TONE: Record<GuideCard['tone'], {fill: string; edge: string}> = {
  indigo: {fill: COL.indigoSoft, edge: COL.indigo}, teal: {fill: COL.tealSoft, edge: COL.teal}, amber: {fill: COL.amberSoft, edge: COL.amber}, red: {fill: COL.redSoft, edge: COL.red}, green: {fill: '#DDF3E0', edge: COL.green},
};
const ORDER: GuideCard['tone'][] = ['indigo', 'teal', 'amber', 'green', 'red', 'indigo'];

export const GuideScene: React.FC<GuideProps> = ({amp, title, layout, cards, starts, headings, formula, numbered}) => {
  const frame = useCurrentFrame();
  const current = cards.reduce((c, _, i) => (frame >= starts[i] ? i : c), -1);
  const speech = speechAt(amp, frame);
  const since = current >= 0 ? frame - starts[current] : 999;
  const mood = {explain: speech * 0.9, think: 0, brow: 0.25 * (1 - prog(since, 0, 20)), smile: 0.5, nod: Math.sin(prog(since, 0, 28) * Math.PI * 2) * (1 - prog(since, 0, 28))};

  const card = (c: GuideCard, i: number, x: number, y: number, w: number, h: number) => {
    const a = ease.outBack(prog(frame, starts[i], 18)), on = i === current, tone = TONE[c.tone];
    const textLines = wrapLines(c.text, Math.max(16, Math.floor((w - 150) / 21)), c.head ? 2 : 3);
    return (
      <g key={i} opacity={Math.min(1, a)} transform={`translate(${x + (1 - Math.min(1, a)) * -70} ${y})`}>
        <rect width={w} height={h} rx={28} fill={on ? COL.amberSoft : '#FFFFFF'} stroke={on ? COL.amber : INK} strokeWidth={on ? 8 : 5} />
        <rect x={0} y={0} width={20} height={h} rx={10} fill={tone.edge} />
        {numbered ? <><circle cx={78} cy={h / 2} r={32} fill={on ? COL.amber : tone.fill} stroke={INK} strokeWidth={4} /><text x={78} y={h / 2 + 13} textAnchor="middle" fontFamily={FONT} fontSize={36} fontWeight={800} fill={INK}>{i + 1}</text></> : null}
        {c.head ? <text x={numbered ? 132 : 54} y={textLines.length ? h / 2 - 8 : h / 2 + 12} fontFamily={FONT} fontSize={38} fontWeight={800} fill={INK}>{c.head}</text> : null}
        {textLines.map((l, k) => <text key={k} x={numbered ? 132 : 54} y={(c.head ? h / 2 + 34 : h / 2 + 12 - (textLines.length - 1) * 20) + k * 38} fontFamily={FONT} fontSize={c.head ? 30 : 36} fontWeight={c.head ? 600 : 700} fill={INK}>{l}</text>)}
      </g>
    );
  };

  const n = cards.length;
  let body: React.ReactNode = null;
  if (layout === 'columns') {
    const cols = [cards.map((c, i) => ({c, i})).filter((x) => (x.c.col ?? 0) === 0), cards.map((c, i) => ({c, i})).filter((x) => x.c.col === 1)];
    const rows = Math.max(cols[0].length, cols[1].length, 1), h = Math.min(130, (700 - 110) / rows - 14);
    body = cols.map((col, ci) => (
      <g key={ci}>
        <rect x={90 + ci * 620} y={110} width={580} height={74} rx={37} fill={ci ? COL.tealSoft : COL.indigoSoft} stroke={INK} strokeWidth={5} />
        <text x={90 + ci * 620 + 290} y={110 + 50} textAnchor="middle" fontFamily={FONT} fontSize={38} fontWeight={800} fill={INK}>{headings[ci] ?? ''}</text>
        {col.map((x, k) => card(x.c, x.i, 90 + ci * 620, 210 + k * (h + 14), 580, h))}
      </g>
    ));
  } else {
    const top = layout === 'formula' ? 300 : layout === 'banner' ? 330 : 130;
    const H = Math.min(150, Math.max(96, (860 - top) / Math.max(1, n) - 14));
    body = (
      <>
        {layout === 'formula' && formula ? (
          <g opacity={Math.min(1, ease.outCubic(prog(frame, 6, 24)))}>
            <rect x={100} y={120} width={1120} height={150} rx={36} fill="#FFFFFF" stroke={INK} strokeWidth={6} />
            <text x={660} y={222} textAnchor="middle" fontFamily={FONT} fontSize={wrapLines(formula, 40, 1)[0].length > 28 ? 60 : 78} fontWeight={800} fill={COL.indigo}>{formula}</text>
          </g>
        ) : null}
        {cards.map((c, i) => card(c, i, 100, top + i * (H + 14), 1120, H))}
      </>
    );
  }
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <circle cx={1700} cy={150} r={64} fill={COL.amber} opacity={0.9} />
      {[[1340, 120, 1], [1560, 330, 0.8]].map(([x, y, s], i) => <g key={i} transform={`translate(${x + Math.sin(frame / 90 + i) * 14} ${y}) scale(${s})`} fill="#FFFFFF" opacity={0.92}><ellipse rx={80} ry={28} /><ellipse cx={-38} cy={-18} rx={38} ry={28} /><ellipse cx={22} cy={-28} rx={46} ry={34} /></g>)}
      <rect y={1000} width={1920} height={80} fill="#8ED18F" /><rect y={1000} width={1920} height={6} fill={INK} opacity={0.4} />
      {body}
      <Coach frame={frame} amp={amp} x={1640} ground={1035} height={470} mood={mood} face={-1} point={0} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
