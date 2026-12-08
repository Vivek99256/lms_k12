// Parts shared by the cartoon scenes of a vehicle or a graph: the side-scrolling road world, a car and a truck, flat labels and the talking coach.
// Flat colours with ink outlines, every pose a pure function of the frame (same look as CartoonRun). Nothing here knows a chapter.
import React from 'react';
import {ease, mulberry32, prog} from '../lib/anim.ts';
import {Figure, INK, LOOKS} from './figure.tsx';

export const FONT = 'Inter, "Segoe UI", Arial, sans-serif';
export const COL = {amber: '#F2A33A', indigo: '#3B4CCA', teal: '#1F9D8F', red: '#D6453D', green: '#58B06B', paper: '#F6F1E7', amberSoft: '#FFF3D6', indigoSoft: '#DDE1F8', tealSoft: '#D2EFEA', redSoft: '#F8D9D6'};
export const GROUND = 770; // wheels / feet line in screen pixels

export const talkAt = (amp: number[], frame: number): number => {
  let a = 0;
  for (let d = -1; d <= 1; d++) a += amp[Math.max(0, Math.min(amp.length - 1, frame + d))] ?? 0;
  return Math.min(1, (a / 3) * 1.25);
};

/** A flat label (pill). */
export const Pill: React.FC<{x: number; y: number; text: string; fill?: string; color?: string; stroke?: string; size?: number; opacity?: number; anchor?: 'middle' | 'start'}> = ({x, y, text, fill = '#FFFFFF', color = INK, stroke = INK, size = 34, opacity = 1, anchor = 'middle'}) => {
  const w = text.length * size * 0.56 + 40, h = size + 24, x0 = anchor === 'middle' ? x - w / 2 : x;
  return (
    <g opacity={opacity}>
      <rect x={x0} y={y - h / 2} width={w} height={h} rx={h / 2} fill={fill} stroke={stroke} strokeWidth={4} />
      <text x={x0 + w / 2} y={y + size * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={size} fontWeight={800} fill={color} style={{fontVariantNumeric: 'tabular-nums'}}>{text}</text>
    </g>
  );
};

/** The scene title, shown for the first moments like the journey scene. */
export const TitleChip: React.FC<{frame: number; title: string}> = ({frame, title}) => {
  if (frame >= 110) return null;
  return (
    <g opacity={Math.min(prog(frame, 6, 16), 1 - prog(frame, 92, 16))} transform={`translate(${60 - (1 - ease.outCubic(prog(frame, 6, 18))) * 80} 56)`}>
      <rect width={Math.max(380, title.length * 26 + 60)} height={84} rx={22} fill={INK} /><text x={30} y={55} fontFamily={FONT} fontSize={40} fontWeight={800} fill="#FFFFFF">{title}</text>
    </g>
  );
};

/** How much the narrator has been speaking around this frame (0..1); drives the talking gesture so hands move with the voice, not on a loop. */
export const speechAt = (amp: number[], frame: number, win = 18): number => {
  let a = 0, n = 0;
  for (let d = -win; d <= win; d += 3) { a += amp[Math.max(0, Math.min(amp.length - 1, frame + d))] ?? 0; n++; }
  return Math.min(1, (a / n) * 3);
};

export type CoachMood = {explain?: number; think?: number; brow?: number; smile?: number; nod?: number};
export const Coach: React.FC<{frame: number; amp: number[]; x: number; ground?: number; height?: number; point?: number; face?: number; mood?: CoachMood}> = ({frame, amp, x, ground = GROUND - 80, height = 250, point = 0, face = 1, mood}) => (
  <Figure x={x} ground={ground} height={height} face={face} frame={frame} look={LOOKS.coach} mouth={talkAt(amp, frame)} point={point} lean={0} lively={mood != null} {...mood} />
);

const rnd = mulberry32(11);
const TREES = Array.from({length: 60}, (_, i) => ({x: i * 360 + rnd() * 160, h: 120 + rnd() * 90}));
const CLOUDS = Array.from({length: 14}, (_, i) => ({x: i * 520 + rnd() * 200, y: 90 + rnd() * 200, s: 0.8 + rnd() * 0.8}));

/** Sky, hills, trees, road and lane dashes, scrolling with `camX` (world pixels). The sky colour is the composition background. */
export const RoadWorld: React.FC<{camX: number; frame: number}> = ({camX, frame}) => {
  const hills: string[] = [];
  for (let x = -60; x <= 1980; x += 60) hills.push(`${x},${520 - 80 * Math.sin((x + camX * 0.15) / 260) - 40 * Math.sin((x + camX * 0.15) / 110)}`);
  const cloudShift = (i: number) => ((((CLOUDS[i].x - camX * 0.06 - frame * 0.25) % 7300) + 7300) % 7300) - 300;
  const first = Math.floor((camX * 0.5) / 360) - 1;
  return (
    <g>
      <circle cx={1650} cy={130} r={58} fill={COL.amber} opacity={0.92} />
      {CLOUDS.map((c, i) => <g key={i} transform={`translate(${cloudShift(i)} ${c.y}) scale(${c.s})`} fill="#FFFFFF" opacity={0.92}><ellipse rx={80} ry={28} /><ellipse cx={-38} cy={-18} rx={38} ry={28} /><ellipse cx={22} cy={-28} rx={46} ry={34} /></g>)}
      <polygon points={`-60,720 ${hills.join(' ')} 1980,720`} fill="#9ED9C6" />
      {TREES.slice(Math.max(0, first), Math.max(0, first) + 8).map((t, i) => {
        const tx = t.x - camX * 0.5;
        return <g key={i} transform={`translate(${tx} 700)`}><rect x={-9} y={-t.h * 0.5} width={18} height={t.h * 0.5} fill="#7A5C4A" stroke={INK} strokeWidth={3} /><circle cy={-t.h * 0.78} r={t.h * 0.46} fill="#58B06B" stroke={INK} strokeWidth={4} /></g>;
      })}
      <rect y={690} width={1920} height={390} fill="#8ED18F" />
      <rect y={720} width={1920} height={170} fill="#4A4F73" /><rect y={720} width={1920} height={8} fill={INK} opacity={0.5} /><rect y={882} width={1920} height={8} fill={INK} opacity={0.4} />
      {Array.from({length: 17}, (_, i) => {
        const wx = (Math.floor(camX / 170) + i - 2) * 170;
        return <rect key={i} x={wx - camX} y={846} width={90} height={10} rx={5} fill={COL.paper} opacity={0.92} />;
      })}
    </g>
  );
};

/** A cartoon car, rear at x=0 on the ground line (y=0); wheelRot in degrees; nose dips by `pitch` degrees while braking. */
export const Car: React.FC<{x: number; y: number; scale?: number; wheelRot: number; braking?: boolean; pitch?: number; body?: string; frame: number}> = ({x, y, scale = 1.5, wheelRot, braking = false, pitch = 0, body = COL.indigo, frame}) => (
  <g transform={`translate(${x} ${y}) scale(${scale}) rotate(${pitch} 105 0)`}>
    <ellipse cx={105} cy={4} rx={118} ry={9} fill={INK} opacity={0.2} />
    <rect y={-66} width={210} height={46} rx={16} fill={body} stroke={INK} strokeWidth={4} />
    <path d="M42,-66 L72,-108 L142,-108 L174,-66 Z" fill={body} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
    <path d="M54,-70 L78,-100 L104,-100 L104,-70 Z M112,-70 L112,-100 L138,-100 L160,-70 Z" fill={COL.indigoSoft} />
    <circle cx={92} cy={-90} r={8} fill="#F6CFA3" stroke={INK} strokeWidth={2} />
    <rect x={-3} y={-56} width={13} height={20} rx={4} fill={braking ? COL.red : COL.redSoft} stroke={INK} strokeWidth={2} />
    {braking ? <circle cx={-6} cy={-46} r={28} fill={COL.red} opacity={0.2 + 0.1 * Math.sin(frame / 3)} /> : null}
    <rect x={200} y={-56} width={12} height={16} rx={4} fill={COL.amberSoft} stroke={INK} strokeWidth={2} />
    {[46, 164].map((wx) => (
      <g key={wx} transform={`translate(${wx} -26) rotate(${wheelRot})`}>
        <circle r={27} fill={INK} /><circle r={13} fill={COL.paper} />
        {[0, 1, 2, 3].map((k) => <line key={k} y2={-12} stroke="#4A4F73" strokeWidth={4} transform={`rotate(${k * 90})`} />)}
      </g>
    ))}
  </g>
);

/** A cartoon box truck, rear at x=0 on the ground line. */
export const Truck: React.FC<{x: number; y: number; scale?: number; wheelRot: number; bounce?: number; frame: number}> = ({x, y, scale = 1.3, wheelRot, bounce = 0, frame}) => (
  <g transform={`translate(${x} ${y - bounce}) scale(${scale})`}>
    <ellipse cx={150} cy={4 + bounce} rx={160} ry={10} fill={INK} opacity={0.2} />
    <rect y={-150} width={210} height={112} rx={10} fill={COL.amberSoft} stroke={INK} strokeWidth={4} />
    <rect x={214} y={-110} width={100} height={72} rx={14} fill={COL.red} stroke={INK} strokeWidth={4} />
    <path d="M232,-104 L296,-104 L304,-72 L232,-72 Z" fill={COL.indigoSoft} stroke={INK} strokeWidth={3} />
    <rect x={30} y={-122} width={150} height={16} rx={8} fill={COL.amber} opacity={0.9} />
    <rect x={300} y={-60} width={14} height={14} rx={4} fill={COL.amberSoft} stroke={INK} strokeWidth={2} />
    {[50, 140, 270].map((wx) => (
      <g key={wx} transform={`translate(${wx} -26) rotate(${wheelRot})`}>
        <circle r={28} fill={INK} /><circle r={13} fill={COL.paper} />
        {[0, 1, 2, 3].map((k) => <line key={k} y2={-12} stroke="#4A4F73" strokeWidth={4} transform={`rotate(${k * 90})`} />)}
      </g>
    ))}
    {[0, 1, 2].map((k) => { const p = (frame * 0.06 + k * 0.33) % 1; return <circle key={k} cx={-10 - p * 70} cy={-34 - p * 38} r={8 + p * 14} fill="#FFFFFF" stroke={INK} strokeWidth={2} opacity={0.6 * (1 - p)} />; })}
  </g>
);

/** Wraps text into at most `maxLines` lines of about `n` characters at word boundaries; any overflow is cut with an ellipsis. */
export const wrapLines = (text: string, n: number, maxLines = 2): string[] => {
  const lines: string[] = [''];
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const i = lines.length - 1;
    if (lines[i] === '' || (lines[i] + ' ' + w).length <= n) lines[i] = (lines[i] + ' ' + w).trim();
    else if (lines.length < maxLines) lines.push(w);
    else { lines[i] = (lines[i] + ' ' + w).trim(); }
  }
  const last = lines.length - 1;
  if (lines[last].length > n + 6) lines[last] = lines[last].slice(0, n + 3).trimEnd() + '…';
  return lines;
};
