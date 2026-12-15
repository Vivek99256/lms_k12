// A flat cartoon person (side view, bold ink outline) built from joints, so every pose is a smooth function of the numbers it is given.
// The body height is set by the lowest foot, so the planted foot always touches the ground: no floating, no sliding of the body.
// Used by the Hybrid motion demo (small, flat) and the cartoon scene (large, with a camera). Not chapter specific.
import React from 'react';

export const INK = '#1B1F3B';
export type Look = {skin: string; shirt: string; shirtFar: string; shorts: string; hair: string; band: string | null; shoe: string; glasses?: boolean; plait?: boolean; bun?: boolean};
export const LOOKS: Record<string, Look> = {
  athlete: {skin: '#F6CFA3', shirt: '#3B4CCA', shirtFar: '#2B3AA3', shorts: '#1F9D8F', hair: '#2B2233', band: '#F2A33A', shoe: '#D6453D'},
  coach: {skin: '#E9B98C', shirt: '#F2A33A', shirtFar: '#D58A1F', shorts: '#4A4F73', hair: '#6B4A3A', band: null, shoe: '#FFFFFF'},
  // Story cast (a schoolgirl with a plait, an elderly grandmother in a sari with grey hair and spectacles, a friend): looks only, the same body.
  girl: {skin: '#E9B98C', shirt: '#E8618C', shirtFar: '#C94B75', shorts: '#3B4CCA', hair: '#2B2233', band: '#F2A33A', shoe: '#6B4A3A', plait: true},
  avva: {skin: '#D9A877', shirt: '#B5364A', shirtFar: '#8F2638', shorts: '#B5364A', hair: '#D8D8DE', band: null, shoe: '#6B4A3A', glasses: true, bun: true},
  friend: {skin: '#C98F5E', shirt: '#2E9E6E', shirtFar: '#1F7A53', shorts: '#8A5A9E', hair: '#2B2233', band: null, shoe: '#6B4A3A', bun: true},
};

export type FigureProps = {
  x: number; ground: number; height: number;
  /** -1..1: 1 faces right, -1 faces left, in between is the turn. */
  face?: number;
  /** Run cycle phase in radians (advance it with distance covered). */
  phase?: number;
  /** 0 = standing, 1 = running (blend, so starting and stopping never pop). */
  run?: number;
  /** Frame number, for breathing and blinking. */
  frame?: number;
  look?: Look;
  /** 0..1 mouth opening (speech). */
  mouth?: number;
  /** 0..1 arm raised to point forward. */
  point?: number;
  /** 0..1 both arms up. */
  cheer?: number;
  /** Forward lean when running, radians. */
  lean?: number;
  opacity?: number;
  /** Opt-in expressive mode (natural blinks, head bob while speaking, brows, idle sway) and its gestures; off keeps the exact original drawing. */
  lively?: boolean;
  /** 0..1 talking gesture: the near hand lifts and moves gently, the far hand follows a little. */
  explain?: number;
  /** 0..1 thinking pose: hand at the chin. */
  think?: number;
  /** -1..1 eyebrows (raised or worried). */
  brow?: number;
  /** 0..1 wider smile when the mouth is closed. */
  smile?: number;
  /** -1..1 head nod. */
  nod?: number;
  /** 0..1 bows forward from the hips (a respectful touch of the feet); 0 draws exactly as before. */
  bow?: number;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const P = (x: number, y: number, len: number, a: number): [number, number] => [x + Math.sin(a) * len, y + Math.cos(a) * len];

export const Figure: React.FC<FigureProps> = ({
  x, ground, height, face = 1, phase = 0, run = 0, frame = 0, look = LOOKS.athlete, mouth = 0.15, point = 0, cheer = 0, lean = 0.14, opacity = 1, lively = false, explain = 0, think = 0, brow = 0, smile = 0, nod = 0, bow = 0,
}) => {
  const r = Math.min(1, Math.max(0, run));
  const breathe = Math.sin(frame / 14) * 0.006 * (1 - r) * (lively ? 1.6 : 1);
  const THIGH = 0.25, SHIN = 0.25, TORSO = 0.31, UARM = 0.17, FARM = 0.16;

  const leg = (ph: number, idleAngle: number) => {
    const swing = 0.78 * Math.sin(ph);
    const flex = 0.18 + 1.15 * Math.pow(Math.max(0, Math.cos(ph)), 1.2);
    const thigh = lerp(idleAngle, swing, r);
    const kneeFlex = lerp(0.02, flex, r);
    const hip: [number, number] = [0, 0];
    const knee = P(hip[0], hip[1], THIGH, thigh);
    const ankle = P(knee[0], knee[1], SHIN, thigh - kneeFlex);
    return {hip, knee, ankle};
  };
  const near = leg(phase, 0.05), far = leg(phase + Math.PI, -0.05);
  const lowest = Math.max(near.ankle[1], far.ankle[1]);
  // A little air time between strides while running, and the planted foot on the ground otherwise.
  const air = r * 0.035 * Math.max(0, Math.sin(2 * phase + 0.6));
  const hipY = -lowest - air;
  const leanA = lean * r;
  const shoulder: [number, number] = [Math.sin(leanA) * TORSO, -Math.cos(leanA) * TORSO + breathe];
  const talking = lively ? Math.min(1, Math.max(0, mouth)) : 0;
  const bob = lively ? Math.sin(frame / 5) * 0.005 * talking + 0.012 * nod + Math.sin(frame / 37) * 0.004 : 0; // small head movement while speaking and a slow idle drift
  const head: [number, number] = [shoulder[0] + 0.035 + Math.sin(leanA) * 0.06 + (lively ? Math.sin(frame / 53) * 0.003 : 0), shoulder[1] - 0.135 + bob];

  const arm = (ph: number, isNear: boolean) => {
    const swing = -0.95 * Math.sin(ph);
    let upper = lerp(0.06, swing, r);
    let elbow = lerp(0.2, 1.45, r);
    if (isNear) { upper = lerp(upper, 1.5, point); elbow = lerp(elbow, 0.12, point); }
    if (lively) {
      const wave = Math.sin(frame / 9 + (isNear ? 0 : 1.7));
      upper = lerp(upper, isNear ? 0.95 + 0.2 * wave : 0.55 + 0.14 * wave, explain * (isNear ? 1 : 0.55));
      elbow = lerp(elbow, isNear ? 1.15 : 0.9, explain * (isNear ? 1 : 0.55));
      if (isNear) { upper = lerp(upper, 1.0, think); elbow = lerp(elbow, 2.3, think); }
    }
    upper = lerp(upper, 2.85, cheer); elbow = lerp(elbow, 0.25, cheer);
    const el = P(shoulder[0], shoulder[1], UARM, upper);
    const hand = P(el[0], el[1], FARM, upper + elbow);
    return {el, hand};
  };
  const nearArm = arm(phase + Math.PI, true), farArm = arm(phase, false);

  const outline = 0.036;
  const limb = (pts: [number, number][], w: number, fill: string) => {
    const d = pts.map((p, i) => `${i ? 'L' : 'M'} ${p[0]} ${p[1]}`).join(' ');
    return (
      <>
        <path d={d} fill="none" stroke={INK} strokeWidth={w + outline} strokeLinecap="round" strokeLinejoin="round" />
        <path d={d} fill="none" stroke={fill} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  };
  const shoe = (a: [number, number]) => limb([[a[0] - 0.01, a[1] + 0.005], [a[0] + 0.075, a[1] + 0.005]], 0.062, look.shoe);
  const s = height / 1.03;
  // lively: a blink every 2.4-4.3 s (irregular), closing and opening smoothly over 7 frames; the plain mode keeps its fixed blink
  const period = lively ? 74 + ((Math.floor(frame / 74) * 37) % 55) : 150;
  const into = lively ? frame % period : frame % 150;
  const blink = lively ? 1 - 0.85 * Math.max(0, 1 - Math.abs(into - (period - 4)) / 3.5) : frame % 150 > 144 ? 0.15 : 1;
  const mouthOpen = Math.min(1, Math.max(0, mouth));
  const Up: React.FC<{children: React.ReactNode}> = ({children}) => (bow > 0 ? <g transform={`rotate(${Math.min(1, bow) * 82} 0 0)`}>{children}</g> : <>{children}</>);

  return (
    <g transform={`translate(${x} ${ground}) scale(${s * face} ${s})`} opacity={opacity}>
      <ellipse cx={0.02} cy={0.005} rx={0.27 - air * 2} ry={0.034} fill="#1B1F3B" opacity={0.16} />
      <g transform={`translate(0 ${hipY})`}>
        <Up>{limb([shoulder, farArm.el, farArm.hand], 0.062, look.skin)}</Up>
        {limb([far.hip, far.knee, far.ankle], 0.088, look.shorts)}
        {shoe(far.ankle)}
        <Up>{limb([[0, 0], shoulder], 0.2, look.shirt)}</Up>
        {limb([[0, 0.005], [0.003, 0.085]], 0.215, look.shorts)}
        {limb([near.hip, near.knee, near.ankle], 0.092, look.skin)}
        {limb([[near.hip[0], near.hip[1] + 0.01], [near.knee[0] * 0.55, near.knee[1] * 0.55 + 0.01]], 0.12, look.shorts)}
        {shoe(near.ankle)}
        <Up><g transform={`translate(${head[0]} ${head[1]})`}>
          {look.bun ? <circle cx={-0.1} cy={-0.07} r={0.056} fill={look.hair} stroke={INK} strokeWidth={outline} /> : null}
          {look.plait ? <path d="M -0.08 0 Q -0.17 0.1 -0.13 0.28" fill="none" stroke={INK} strokeWidth={0.062} strokeLinecap="round" /> : null}
          {look.plait ? <path d="M -0.08 0 Q -0.17 0.1 -0.13 0.28" fill="none" stroke={look.hair} strokeWidth={0.04} strokeLinecap="round" /> : null}
          <circle cx={-0.018} cy={-0.018} r={0.112} fill={look.hair} stroke={INK} strokeWidth={outline} />
          <circle cx={0.008} cy={0.008} r={0.104} fill={look.skin} stroke={INK} strokeWidth={outline} />
          {lively ? <path d={`M 0.036 ${-0.04 - 0.014 * brow} Q 0.054 ${-0.05 - 0.02 * brow} 0.074 ${-0.04 - 0.006 * brow}`} fill="none" stroke={INK} strokeWidth={0.011} strokeLinecap="round" /> : null}
          {look.band ? <path d="M -0.088 -0.036 L 0.1 -0.05" stroke={look.band} strokeWidth={0.03} strokeLinecap="round" /> : null}
          <ellipse cx={0.052} cy={-0.004} rx={0.0135} ry={0.0135 * blink + 0.002} fill={INK} />
          {look.glasses ? <g fill="none" stroke={INK} strokeWidth={0.01}><circle cx={0.052} cy={-0.004} r={0.03} /><path d="M 0.022 -0.006 L -0.05 -0.016" /></g> : null}
          <ellipse cx={0.075} cy={0.04} rx={0.018} ry={0.012} fill="#F28CB1" opacity={0.55} />
          {mouthOpen > 0.3
            ? <ellipse cx={0.058} cy={0.048} rx={0.018} ry={0.004 + 0.02 * mouthOpen} fill="#8A2B2B" stroke={INK} strokeWidth={0.008} />
            : <path d={`M 0.036 0.046 Q 0.06 ${0.066 + 0.016 * smile} 0.082 ${0.044 - 0.004 * smile}`} fill="none" stroke={INK} strokeWidth={0.012} strokeLinecap="round" />}
        </g></Up>
        <Up>{limb([shoulder, nearArm.el, nearArm.hand], 0.066, look.skin)}
        <path d={`M ${shoulder[0]} ${shoulder[1]} L ${(shoulder[0] + nearArm.el[0]) / 2} ${(shoulder[1] + nearArm.el[1]) / 2}`} fill="none" stroke={look.shirt} strokeWidth={0.092} strokeLinecap="round" /></Up>
      </g>
    </g>
  );
};
