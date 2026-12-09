import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import * as THREE from 'three';
import tp from '../generated/textpaths.json';
import {CameraRig} from '../../../src/cinematic3d/common';
import {BoardSurface} from './Board';
import {HandText, InkFilter, type ShapedItem} from './HandText';
import {Expr, MATH_DARK, op, tq} from './Math';
import {NumberLine} from './NumberLine';
import {Lights, N, Plate, ShadowFloor, Slice, TH} from './S53D';
import {TimingProvider, useActiveSentence, useBeat, useBeatOrCue, type Timing} from './timing';
import {easeInOut, easeOut, prog} from './tokens';
import {q} from '../shared-sample/rational';

const prob = (tp as unknown as Record<string, ShapedItem>).prob;
type V3 = [number, number, number];

export const DEFAULT_TIMING: Timing = {
  beats: [
    {frame: 6, action: 'write_problem'}, {frame: 38, action: 'pizza_in'}, {frame: 60, action: 'take_three'}, {frame: 80, action: 'take_two'},
    {frame: 98, action: 'think'}, {frame: 134, action: 'reveal'},
  ],
  sentences: [],
  words: [],
};
/** The same scene given voice timing: sentences for the captions, one marker word ("answer") spoken earlier than the authored beat. */
export const VOICED_TIMING: Timing = {
  beats: DEFAULT_TIMING.beats,
  sentences: [
    {id: 's1', text: 'Let us add three eighths and one quarter.', startFrame: 6, endFrame: 58},
    {id: 's2', text: 'One quarter is the same as two eighths.', startFrame: 60, endFrame: 96},
    {id: 's3', text: 'Pause and think: how many eighths altogether?', startFrame: 98, endFrame: 124},
    {id: 's4', text: 'Five eighths.', startFrame: 126, endFrame: 178},
  ],
  words: [
    {text: 'Let', startFrame: 6, endFrame: 12}, {text: 'quarter', startFrame: 48, endFrame: 56},
    {text: 'altogether', startFrame: 112, endFrame: 124}, {text: 'Five', startFrame: 126, endFrame: 134, marker: 'reveal'}, {text: 'eighths', startFrame: 134, endFrame: 146},
  ],
};

const Ring: React.FC<{cx: number; cy: number; r: number; frame: number; start: number; end: number}> = ({cx, cy, r, frame, start, end}) => {
  const p = prog(frame, start, end - start);
  if (frame < start - 6) return null;
  const fade = Math.min(easeOut(prog(frame, start - 6, 8)), 1 - easeOut(prog(frame, end, 8)));
  const secs = Math.max(1, Math.ceil(3 * (1 - p)));
  const C = 2 * Math.PI * r;
  return (
    <g opacity={fade}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(244,241,232,0.14)" strokeWidth={10} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#FFD45E" strokeWidth={10} strokeLinecap="round" strokeDasharray={`${C * (1 - p)} ${C}`} transform={`rotate(-90 ${cx} ${cy})`} />
      <text x={cx} y={cy + 24} textAnchor="middle" fontFamily="Inter, sans-serif" fontWeight={650} fontSize={72} fill="#F4F1E8" style={{fontVariantNumeric: 'tabular-nums'}}>{secs}</text>
      <text x={cx + r + 30} y={cy + 12} fontFamily="Inter, sans-serif" fontWeight={500} fontSize={40} fill="#B7CEC6">Think: how many eighths in all?</text>
    </g>
  );
};

const Pizza6: React.FC<{frame: number; pizzaIn: number; take3: number; take2: number; reveal: number}> = ({frame, pizzaIn, take3, take2, reveal}) => {
  const drop = easeOut(prog(frame, pizzaIn, 24));
  const a = easeInOut(prog(frame, take3, 22)), b = easeInOut(prog(frame, take2, 22)), all = easeInOut(prog(frame, reveal, 26));
  const push = easeInOut(prog(frame, reveal, 40));
  const az = 0.25 - 0.2 * push, R = 5.6 - 0.9 * push, el = 0.8 - 0.1 * push;
  const cam: V3 = [Math.sin(az) * R * Math.cos(el), R * Math.sin(el), Math.cos(az) * R * Math.cos(el)];
  return (
    <>
      <CameraRig pos={cam} look={[0, 0.15, 0.2]} fov={34} />
      <Lights />
      <ShadowFloor />
      <Plate scale={0.5 + 0.5 * drop} />
      <group rotation={[0, Math.PI + TH * 1.0 + Math.sin(frame / 50) * 0.04, 0]} position={[0, 0.05 + (1 - drop) * 1.4, 0]} scale={0.6 + 0.4 * drop}>
        {Array.from({length: N}, (_, i) => {
          const inA = i <= 2, inB = i === 3 || i === 4;
          const t = inA ? a : inB ? b : 0;
          // after the reveal the five slices are brought together in one lifted group, tinted in the answer colour
          const out = 0.04 * Math.min(1, drop) + (t > 0 ? 0.5 * t * (1 - all * 0.6) : 0);
          return <Slice key={i} i={i} out={out} lift={t * 0.3 * (1 + 0.5 * all)} dim={1} tilt={0} tint={all > 0.5 ? '#6FE3B5' : inA ? '#8CCBFF' : '#FFD45E'} tintAmt={inA || inB ? (all > 0.5 ? 0.3 : 0.55 * t) : 0} />;
        })}
      </group>
    </>
  );
};

const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const write = useBeat('write_problem'), pizzaIn = useBeat('pizza_in'), take3 = useBeat('take_three'), take2 = useBeat('take_two'), think = useBeat('think');
  const reveal = useBeatOrCue('reveal'); // the voice's marker word, when there is one
  const cap = useActiveSentence();
  const eight = (n: string) => ({t: 'frac' as const, n: [{t: 'int' as const, v: n}], d: [{t: 'int' as const, v: '8'}]});
  const r1 = easeOut(prog(frame, take2, 14)), r2 = easeOut(prog(frame, reveal, 16));
  // camera move: slow push-in at the start, then a punch-in on the answer that eases back
  const intro = 1.05 - 0.05 * easeOut(prog(frame, 0, 24));
  const punch = easeInOut(prog(frame, reveal + 4, 14)) - easeInOut(prog(frame, reveal + 30, 16));
  const zoom = intro + 0.07 * punch;
  const ox = 640, oy = 520;
  return (
    <BoardSurface surface="green">
      <div style={{position: 'absolute', inset: 0, transformOrigin: `${ox}px ${oy}px`, transform: `scale(${zoom}) translate(${-4 * punch}px, ${-2 * punch}px)`}}>
        <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
          <InkFilter />
          <HandText id="p6" frame={frame} item={prob} x={100} baseline={250} size={150} color="#F4F1E8" mode="trace" start={write} dur={30} />
          <Ring cx={190} cy={560} r={62} frame={frame} start={think} end={reveal} />
          <NumberLine min={q(0)} max={q(1)} step={q(1, 8)} labelEvery={q(1, 4)} extraLabels={[q(3, 8), q(5, 8)]} x0={170} x1={1750} y={880} frame={frame} start={pizzaIn} labelSize={26}
            startPoint={{at: q(3, 8), start: take3}}
            interval={frame >= take2 ? {from: q(3, 8), to: q(5, 8), start: take2, label: frame < reveal ? '+ 2/8' : undefined, closedFrom: true, closedTo: true} : undefined}
            hops={Number.isFinite(reveal) ? [{from: q(3, 8), to: q(5, 8), start: reveal, dur: 22, label: undefined, lift: 70}] : []}
            answer={{at: q(5, 8), start: reveal + 22}} />
        </svg>
        <div style={{position: 'absolute', left: 100, top: 360, opacity: r1, transform: `translateY(${(1 - r1) * 10}px)`}}>
          <Expr toks={[eight('1').n.length ? {t: 'frac', n: [{t: 'int', v: '1'}], d: [{t: 'int', v: '4'}]} : {t: 'int', v: ''}, op('='), eight('2')]} size={72} th={MATH_DARK} />
        </div>
        <div style={{position: 'absolute', left: 100, top: 500, opacity: r2, transform: `translateY(${(1 - r2) * 12}px)`}}>
          <Expr toks={[eight('3'), op('+'), eight('2'), op('='), {...eight('5'), role: 'ans'}]} size={96} th={{...MATH_DARK}} />
          <svg width={620} height={22} style={{display: 'block', marginTop: 8, clipPath: `inset(0 ${(1 - easeOut(prog(frame, reveal + 10, 18))) * 100}% 0 0)`}} viewBox="0 0 100 20" preserveAspectRatio="none"><path d="M0,6 Q50,2 100,7" stroke="#6FE3B5" strokeWidth={4} fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" /><path d="M4,15 Q55,11 98,15" stroke="#6FE3B5" strokeWidth={4} fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" /></svg>
        </div>
        <div style={{position: 'absolute', left: 1040, top: 90, width: 800, height: 660}}>
          <ThreeCanvas width={800} height={660} shadows="variance" gl={{antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05}} camera={{fov: 34, position: [3, 3.3, 5]}}>
            <Pizza6 frame={frame} pizzaIn={pizzaIn} take3={take3} take2={take2} reveal={reveal} />
          </ThreeCanvas>
        </div>
      </div>
      {/* narration caption sits on the marker rail, outside the camera move */}
      {cap ? <div style={{position: 'absolute', left: 0, right: 0, top: 1022, textAlign: 'center', fontFamily: 'Inter, sans-serif', fontSize: 30, fontWeight: 500, color: '#D5E5DF', opacity: Math.min(easeOut(prog(frame, cap.startFrame, 6)), 1 - easeOut(prog(frame, cap.endFrame - 6, 6)))}}>{cap.text}</div> : null}
    </BoardSurface>
  );
};
export const _tq = tq;

export const S6Composite: React.FC<{timing?: Timing}> = ({timing = DEFAULT_TIMING}) => (
  <TimingProvider timing={timing}><Scene /></TimingProvider>
);
