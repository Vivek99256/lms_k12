// Original animated drawings for the offline video, chosen by the words being said. Made in code, so they need no picture file or licence.
import React from 'react';
import {C} from '../lib/theme';
import {SceneIllustration3D, hasIllustration} from '../components/Visuals3D';

/** `t` is seconds since the scene began. Every drawing fills a 400 x 400 box. */
type Art = React.FC<{t: number}>;

const line = {strokeWidth: 10, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none'};

const Observe: Art = ({t}) => {
  const x = 200 + Math.sin(t * 0.9) * 80, y = 190 + Math.cos(t * 1.3) * 55;
  return (
    <>
      {Array.from({length: 25}, (_, i) => {
        const cx = 80 + (i % 5) * 60, cy = 80 + Math.floor(i / 5) * 60;
        const near = Math.hypot(cx - x, cy - y) < 62;
        return <circle key={i} cx={cx} cy={cy} r={near ? 17 : 9} fill={i === 12 ? C.amber : near ? C.indigo : C.inkSoft} opacity={near ? 1 : 0.45} />;
      })}
      <circle cx={x} cy={y} r={72} fill="#FFFFFF" fillOpacity={0.2} stroke={C.ink} strokeWidth={14} />
      <path d={`M ${x + 52} ${y + 52} l 62 62`} {...line} stroke={C.ink} strokeWidth={26} />
    </>
  );
};

const Measure: Art = ({t}) => (
  <>
    <circle cx={200} cy={165} r={112} fill="#FFFFFF" stroke={C.indigo} strokeWidth={14} />
    <rect x={182} y={22} width={36} height={30} rx={8} fill={C.indigo} />
    {Array.from({length: 12}, (_, i) => <path key={i} d="M 200 72 v 16" {...line} strokeWidth={7} stroke={C.inkSoft} transform={`rotate(${i * 30} 200 165)`} />)}
    <path d="M 200 165 v -78" {...line} stroke={C.red} transform={`rotate(${t * 60} 200 165)`} />
    <circle cx={200} cy={165} r={13} fill={C.ink} />
    <rect x={40} y={312} width={320} height={62} rx={10} fill={C.amber} />
    {Array.from({length: 17}, (_, i) => <path key={i} d={`M ${56 + i * 18} 312 v ${i % 4 === 0 ? 32 : 18}`} {...line} strokeWidth={5} stroke={C.ink} />)}
  </>
);

const Equation: Art = ({t}) => {
  const tilt = Math.sin(t * 2) * 9 * Math.exp(-t / 5);
  const pan = (x: number, label: string, color: string) => {
    const y = 130 + Math.sin((tilt * Math.PI) / 180) * (x - 200);
    return (
      <>
        <path d={`M ${x} ${y} l -52 92 M ${x} ${y} l 52 92`} {...line} strokeWidth={5} stroke={C.inkSoft} />
        <path d={`M ${x - 68} ${y + 92} q 68 52 136 0 z`} fill={color} />
        <text x={x} y={y + 80} textAnchor="middle" fontSize={54} fontWeight={800} fill={C.ink}>{label}</text>
      </>
    );
  };
  return (
    <>
      <path d="M 200 130 v 220 M 135 355 h 130" {...line} strokeWidth={16} stroke={C.ink} />
      <path d="M 70 130 h 260" {...line} stroke={C.ink} transform={`rotate(${tilt} 200 130)`} />
      <circle cx={200} cy={130} r={16} fill={C.amber} />
      {pan(70, 'x', C.indigo)}
      {pan(330, 'y', C.teal)}
    </>
  );
};

const Model: Art = ({t}) => {
  const p = Math.min(1, Math.max(0, (t - 1) / 1.5));
  return (
    <>
      <circle cx={100} cy={200} r={80} fill={C.teal} />
      {[[70, 165, 24], [125, 190, 30], [85, 235, 18], [135, 240, 12], [110, 145, 10]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={C.amber} opacity={0.85} />)}
      <path d="M 188 200 h 46 m -18 -18 l 20 18 l -20 18" {...line} stroke={C.ink} />
      <circle cx={318} cy={200} r={66} fill={C.indigo} opacity={p} />
      <circle cx={318} cy={200} r={66} {...line} strokeWidth={6} stroke={C.ink} strokeDasharray="16 14" />
    </>
  );
};

const Experiment: Art = ({t}) => (
  <>
    <path d="M 165 60 h 70 M 178 60 v 100 L 92 320 q -14 34 24 34 h 168 q 38 0 24 -34 L 222 160 V 60" {...line} stroke={C.ink} strokeWidth={12} />
    <path d="M 137 236 h 126 L 297 318 q 8 24 -18 24 H 121 q -26 0 -18 -24 Z" fill={C.teal} />
    {Array.from({length: 7}, (_, i) => {
      const rise = (t * 0.45 + i / 7) % 1;
      return <circle key={i} cx={165 + ((i * 37) % 75)} cy={325 - rise * 250} r={8 + (i % 3) * 4} fill={C.amber} opacity={1 - rise} />;
    })}
  </>
);

const People: Art = ({t}) => (
  <>
    <path d="M 90 250 L 200 130 L 310 250 Z" {...line} strokeWidth={6} stroke={C.inkSoft} strokeDasharray="14 14" strokeDashoffset={-t * 30} />
    {[[200, 90, C.indigo], [80, 270, C.teal], [320, 270, C.amber]].map(([x, y, color], i) => {
      const bob = Math.sin(t * 2 + i * 2) * 6;
      return (
        <g key={i} transform={`translate(${x} ${Number(y) + bob})`} fill={String(color)}>
          <circle r={34} />
          <path d="M -52 96 q 0 -54 52 -54 q 52 0 52 54 z" />
        </g>
      );
    })}
  </>
);

const Branches: Art = ({t}) => (
  <>
    {[[200, 62, C.teal], [62, 300, C.amber], [338, 300, C.green]].map(([x, y, color], i) => (
      <g key={i}>
        <path d={`M 200 215 L ${x} ${y}`} {...line} stroke={C.inkSoft} strokeDasharray="4 22" strokeDashoffset={-t * 40} />
        <circle cx={Number(x)} cy={Number(y)} r={50 + Math.sin(t * 2 + i * 2) * 5} fill={String(color)} />
      </g>
    ))}
    <circle cx={200} cy={215} r={62} fill={C.indigo} />
    <g transform={`rotate(${t * 35} 200 215)`} {...line} strokeWidth={5} stroke="#FFFFFF">
      {[0, 60, 120].map((a) => <ellipse key={a} cx={200} cy={215} rx={42} ry={15} transform={`rotate(${a} 200 215)`} />)}
    </g>
  </>
);

const Question: Art = ({t}) => (
  <>
    <path d="M 135 140 q 0 -80 68 -80 q 68 0 68 66 q 0 40 -36 62 q -32 20 -32 62" {...line} stroke={C.indigo} strokeWidth={38} />
    <circle cx={203} cy={330} r={25} fill={C.amber} />
    {[0, 1, 2, 3].map((i) => <circle key={i} cx={200 + Math.cos(t + i * 1.57) * 165} cy={200 + Math.sin(t + i * 1.57) * 140} r={14} fill={i % 2 ? C.teal : C.amber} />)}
  </>
);

const History: Art = ({t}) => (
  <>
    <path d="M 40 250 H 360" {...line} stroke={C.ink} />
    {[C.indigo, C.teal, C.amber, C.green].map((color, i) => {
      const p = Math.min(1, Math.max(0, t - i * 0.7));
      return (
        <g key={i} opacity={p}>
          <path d={`M ${65 + i * 90} 250 v ${-55 - (i % 2) * 55}`} {...line} strokeWidth={6} stroke={color} />
          <circle cx={65 + i * 90} cy={195 - (i % 2) * 55} r={34 * p} fill={color} />
          <circle cx={65 + i * 90} cy={250} r={14} fill={C.ink} />
        </g>
      );
    })}
  </>
);

const Book: Art = ({t}) => (
  <>
    <path d="M 200 120 q -75 -48 -160 -20 v 200 q 85 -28 160 20 z" fill={C.indigo} />
    <path d="M 200 120 q 75 -48 160 -20 v 200 q -85 -28 -160 20 z" fill={C.teal} />
    {[150, 190, 230].map((y) => <path key={y} d={`M 70 ${y} q 55 -14 105 8 M 330 ${y} q -55 -14 -105 8`} {...line} strokeWidth={7} stroke="#FFFFFF" />)}
    <circle cx={200} cy={62 + Math.sin(t * 2) * 10} r={24} fill={C.amber} />
  </>
);

// Checked in order: the more particular subject first.
const BY_WORDS: [RegExp, Art][] = [
  [/equation|formula|express\w* .*relationship|mathemat/i, Equation],
  [/experiment|trial|\btest|predict|evidence/i, Experiment],
  [/observ|notic|magnif|pattern|looking closely/i, Observe],
  [/\bunits?\b|symbol|quantit|measur/i, Measure],
  [/\bmodel|simplif|ignor|assumption/i, Model],
  [/human|collective|together|people|scientists|collaborat|communit/i, People],
  [/branch|domain|physics|chemistry|biology|connects/i, Branches],
  [/histor|centur|over time/i, History],
  [/question|\bask|curios|explor|discover/i, Question],
];

const match = (text: string) => BY_WORDS.find(([words]) => words.test(text))?.[1];

/** The drawing for the line being said, else for the scene's title, else an open book. */
export const OfflineArt: React.FC<{line: string; title: string; frame: number; fps: number; size: number}> = ({line: said, title, frame, fps, size}) => {
  const own = match(said);
  const engine = own ? null : [said, title].find(hasIllustration);
  if (engine) return <SceneIllustration3D hint={engine} frame={frame} fps={fps} size={size} primary={C.indigo} secondary={C.amber} />;
  const Art = own ?? match(title) ?? Book;
  return (
    <svg width={size} height={size} viewBox="0 0 400 400">
      <Art t={frame / fps} />
    </svg>
  );
};
