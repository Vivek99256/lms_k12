// Reusable cartoon character rig (teacher / student). Profile view facing right (flip with the actor placement).
// Arms are solved with two-bone IK from a hand target, so any asset can be reached, pointed at, touched or lifted without per-pose artwork.
// Mouth follows the narration loudness when the actor "speaks". No chapter knowledge lives here.
import React from 'react';
import {clamp} from '../../../lib/anim';
import type {AssetCtx, AssetDef} from '../../engine/types';

const INK = '#2a2440';
const L1 = 100, L2 = 92; // upper arm, forearm
const SHOULDER: [number, number] = [6, -372];

type Look = {skin: string; hair: string; top: string; bottom: string; accent: string; role: string};
const LOOKS: Record<string, Look> = {
  teacher: {role: 'teacher', skin: '#C98E6B', hair: '#241713', top: '#2E8F7B', bottom: '#2c3a63', accent: '#F2B134'},
  student: {role: 'student', skin: '#D9A07A', hair: '#1c1412', top: '#F4F1EA', bottom: '#26346B', accent: '#C8322B'},
};

function ik(tx: number, ty: number): {elbow: [number, number]; hand: [number, number]} {
  const d0 = Math.hypot(tx, ty) || 1;
  const d = clamp(d0, Math.abs(L1 - L2) + 2, L1 + L2 - 0.5);
  const a = Math.atan2(ty, tx);
  const alpha = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const ea = a + alpha; // bend toward the ground / back: the natural elbow side
  const elbow: [number, number] = [Math.cos(ea) * L1, Math.sin(ea) * L1];
  const hand: [number, number] = [Math.cos(a) * d, Math.sin(a) * d];
  return {elbow, hand};
}

const Arm: React.FC<{tx: number; ty: number; skin: string; sleeve: string; item: string; snip: number; shade?: boolean}> = ({tx, ty, skin, sleeve, item, snip, shade}) => {
  const {elbow, hand} = ik(tx, ty);
  const fa = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]);
  const deg = (fa * 180) / Math.PI;
  const mid = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const sleeveEnd = mid(elbow, hand, 0.18);
  return (
    <g transform={`translate(${SHOULDER[0]} ${SHOULDER[1]})`} opacity={shade ? 0.82 : 1}>
      <line x1={0} y1={0} x2={elbow[0]} y2={elbow[1]} stroke={sleeve} strokeWidth={30} strokeLinecap="round" />
      <line x1={elbow[0]} y1={elbow[1]} x2={hand[0]} y2={hand[1]} stroke={skin} strokeWidth={22} strokeLinecap="round" />
      <line x1={elbow[0]} y1={elbow[1]} x2={sleeveEnd[0]} y2={sleeveEnd[1]} stroke={sleeve} strokeWidth={28} strokeLinecap="round" />
      <circle cx={hand[0]} cy={hand[1]} r={14} fill={skin} />
      <g transform={`translate(${hand[0]} ${hand[1]}) rotate(${deg})`}>
        {item === 'pointer' ? <><line x1={4} y1={0} x2={150} y2={-6} stroke="#8a5a2b" strokeWidth={6} strokeLinecap="round" /><circle cx={150} cy={-6} r={5} fill="#d6453d" /></> : null}
        {item === 'scissors' ? (
          <g transform="translate(6 0)">
            <line x1={0} y1={0} x2={46} y2={-10 - snip * 14} stroke="#cfd6e4" strokeWidth={7} strokeLinecap="round" />
            <line x1={0} y1={0} x2={46} y2={10 + snip * 14} stroke="#aeb7c8" strokeWidth={7} strokeLinecap="round" />
            <circle cx={-10} cy={-9} r={9} fill="none" stroke="#d6453d" strokeWidth={4} />
            <circle cx={-10} cy={9} r={9} fill="none" stroke="#d6453d" strokeWidth={4} />
          </g>
        ) : null}
      </g>
      {item === 'glass' ? (
        <g transform={`translate(${hand[0] + 4} ${hand[1] - 20})`}>
          <path d="M -17 -26 L 17 -26 L 13 30 Q 0 36 -13 30 Z" fill="rgba(190,225,245,0.55)" stroke="#9bc3dc" strokeWidth={3} />
          <path d="M -14.5 -6 L 14.5 -6 L 12.5 28 Q 0 33 -12.5 28 Z" fill="rgba(74,160,214,0.65)" />
          <ellipse cx={0} cy={-26} rx={17} ry={4} fill="rgba(255,255,255,0.45)" />
        </g>
      ) : null}
      <circle cx={hand[0]} cy={hand[1]} r={14} fill={skin} opacity={item === 'glass' || item === 'pointer' || item === 'scissors' ? 0 : 0} />
    </g>
  );
};

export const Character: React.FC<{ctx: AssetCtx}> = ({ctx}) => {
  const role = String(ctx.props.role ?? 'student');
  const look = {...(LOOKS[role] ?? LOOKS.student)};
  for (const k of ['skin', 'hair', 'top', 'bottom', 'accent'] as const) if (typeof ctx.props[k] === 'string') look[k] = ctx.props[k] as string;
  const f = ctx.frame;
  const dx = ctx.num('pose', 'dx', 0), dy = ctx.num('pose', 'dy', 0);
  const rx = ctx.num('pose', 'rx', 12), ry = ctx.num('pose', 'ry', 186);
  const lx = ctx.num('pose', 'lx', -10), ly = ctx.num('pose', 'ly', 186);
  const turn = ctx.num('pose', 'turn', 0);
  const lean = ctx.num('pose', 'lean', 0), head = ctx.num('pose', 'head', 0), snip = ctx.num('pose', 'snip', 0);
  const expr = ctx.str('pose', 'expr', 'smile');
  const item = ctx.str('hold', 'item', String(ctx.props.item ?? 'none'));
  const breathe = Math.sin(f / 22) * 1.6;
  const blink = f % 118 > 112 ? 0.1 : 1;
  const speaking = ctx.speaking;
  const open = speaking ? clamp(ctx.amp * 1.5) : 0;
  const nod = speaking ? Math.sin(f / 6) * 1.8 * ctx.amp : 0;
  const teacher = look.role === 'teacher';
  const mouthShape = expr === 'surprised' ? 8 : 0;
  const browLift = expr === 'surprised' ? -5 : expr === 'worried' ? 3 : 0;
  const browTilt = expr === 'worried' ? 10 : expr === 'think' ? -6 : 0;
  return (
    <g transform={`translate(${dx} ${dy}) scale(${1 - 2 * clamp(turn)} 1)`}>
      <ellipse cx={4} cy={4} rx={86} ry={11} fill="rgba(0,0,0,0.22)" />
      {/* legs */}
      <g>
        <rect x={-22} y={-196} width={26} height={170} rx={12} fill={teacher ? look.bottom : look.skin} />
        <rect x={0} y={-196} width={26} height={170} rx={12} fill={teacher ? look.bottom : look.skin} opacity={0.88} />
        {teacher ? null : <><rect x={-26} y={-196} width={56} height={84} rx={14} fill={look.bottom} /></>}
        <path d="M -30 -30 h 44 q 14 0 14 14 v 12 h -58 z" fill={teacher ? '#3a2a22' : '#f6f1e7'} />
        <path d="M -4 -30 h 44 q 14 0 14 14 v 12 h -58 z" fill={teacher ? '#3a2a22' : '#f6f1e7'} opacity={0.92} />
      </g>
      <Arm tx={lx} ty={ly} skin={look.skin} sleeve={look.top} item="none" snip={0} shade />
      {/* torso, leaning from the hips */}
      <g transform={`rotate(${lean} 0 -196)`}>
        <path d={teacher ? 'M -34 -196 L 40 -196 L 52 -372 Q 6 -400 -40 -372 Z' : 'M -32 -196 L 36 -196 L 44 -372 Q 6 -398 -36 -372 Z'} fill={look.top} transform={`scale(1 ${1 + breathe * 0.002})`} />
        {teacher ? <path d="M -34 -196 L 40 -196 L 44 -150 L -38 -150 Z" fill={look.accent} opacity={0.9} /> : <path d="M 2 -372 L 14 -300 L 2 -290 L -6 -300 Z" fill={look.accent} />}
        {teacher ? <path d="M -30 -372 Q -4 -330 44 -358 L 52 -372 Q 6 -400 -40 -372 Z" fill={look.accent} opacity={0.85} /> : null}
        {/* neck and head */}
        <g transform={`rotate(${head + nod} 6 -396)`}>
          <rect x={-2} y={-410} width={22} height={34} rx={10} fill={look.skin} />
          <circle cx={8} cy={-452} r={54} fill={look.skin} />
          <path d={`M 62 -452 q 14 8 4 20 q -8 4 -14 -2 z`} fill={look.skin} />
          <circle cx={-34} cy={-448} r={11} fill={look.skin} />
          {/* hair */}
          <path d="M -50 -452 Q -52 -516 8 -512 Q 52 -510 58 -470 Q 36 -490 6 -486 Q -22 -482 -34 -450 Q -40 -430 -50 -452 Z" fill={look.hair} />
          {teacher ? <circle cx={-46} cy={-500} r={20} fill={look.hair} /> : <path d="M -50 -452 Q -58 -470 -44 -498 Q -50 -440 -44 -420 Z" fill={look.hair} />}
          {/* face */}
          <ellipse cx={32} cy={-458} rx={7} ry={8 * blink} fill={INK} />
          <circle cx={34} cy={-460} r={2.2} fill="#fff" opacity={blink} />
          <path d={`M ${22} ${-476 + browLift} L ${44} ${-480 + browLift + browTilt * 0.4}`} stroke={look.hair} strokeWidth={5} strokeLinecap="round" />
          {expr === 'worried' ? <path d="M 24 -478 L 44 -472" stroke={look.hair} strokeWidth={5} strokeLinecap="round" /> : null}
          <ellipse cx={38} cy={-440} rx={8} ry={5} fill="#e8836f" opacity={0.35} />
          {speaking || mouthShape ? (
            <ellipse cx={40} cy={-424} rx={7 + open * 2} ry={2.5 + Math.max(open * 9, mouthShape)} fill="#7a2f33" />
          ) : expr === 'worried' ? (
            <path d="M 33 -420 Q 41 -426 49 -420" stroke={INK} strokeWidth={3.5} fill="none" strokeLinecap="round" />
          ) : (
            <path d="M 32 -426 Q 41 -418 50 -426" stroke={INK} strokeWidth={3.5} fill="none" strokeLinecap="round" />
          )}
          {teacher ? <g stroke="#3a2a22" strokeWidth={3} fill="rgba(255,255,255,0.16)"><circle cx={30} cy={-458} r={15} /><line x1={45} y1={-458} x2={62} y2={-462} /></g> : null}
        </g>
      </g>
      <Arm tx={rx} ty={ry} skin={look.skin} sleeve={look.top} item={item} snip={snip} />
    </g>
  );
};

const handParams = {
  rx: {kind: 'number' as const, min: -260, max: 260}, ry: {kind: 'number' as const, min: -260, max: 260},
  lx: {kind: 'number' as const, min: -260, max: 260}, ly: {kind: 'number' as const, min: -260, max: 260},
};

export const characterAsset: AssetDef = {
  id: 'common.character',
  kind: 'character',
  subject: 'common',
  title: 'Cartoon teacher / student',
  concepts: ['teacher', 'student', 'person', 'child', 'human', 'demonstrate', 'explain', 'point'],
  description: 'Profile-view cartoon character. Arms reach any hand target (rx, ry relative to the shoulder) with two-bone IK; can hold a pointer, glass or scissors; mouth follows the voice when speaks=true.',
  props: {role: {kind: 'string', options: ['teacher', 'student'], default: 'student'}, skin: {kind: 'string'}, hair: {kind: 'string'}, top: {kind: 'string'}, bottom: {kind: 'string'}, accent: {kind: 'string'}, item: {kind: 'string', options: ['none', 'pointer', 'glass', 'scissors']}},
  actions: {
    pose: {description: 'Move to a pose: right/left hand targets (rx, ry, lx, ly), lean, head tilt, shift (dx, dy), turn around (turn 0..1), scissors opening, expression.', params: {...handParams, lean: {kind: 'number', min: -30, max: 30}, head: {kind: 'number', min: -30, max: 30}, dx: {kind: 'number', min: -1500, max: 1500}, dy: {kind: 'number', min: -600, max: 600}, snip: {kind: 'number', min: 0, max: 1}, turn: {kind: 'number', min: 0, max: 1}, expr: {kind: 'string', options: ['smile', 'neutral', 'surprised', 'worried', 'think']}}},
    hold: {description: 'Pick up an item in the near hand.', params: {item: {kind: 'string', options: ['none', 'pointer', 'glass', 'scissors']}}},
  },
  renderer: 'svg',
  licence: {type: 'own'},
  size: {w: 220, h: 560},
  component: Character,
};
