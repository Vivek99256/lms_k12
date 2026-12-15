// Graph demonstrations in the cartoon style: a position-time or velocity-time graph drawn live while a car on a small road really moves the way the line says,
// and a step-by-step "how to draw the graph" scene. Every drawing step starts on a plan beat. Nothing here knows a chapter: the labels, the shape of the
// line and the numbers come from the scene's own parameters and beats.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {ease, prog} from '../lib/anim.ts';
import type {GraphSpec} from './derive.ts';
import {Car, COL, Coach, FONT, Pill, TitleChip} from './kit.tsx';
import {INK} from './figure.tsx';
import {tickStep} from './line.ts';

export type GraphProps = {graph: GraphSpec; st: number[]; stepStarts: number[]; beats: string[]; amp: number[]; fps: number; dur: number; title: string};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const OX = 250, OY = 760, GW = 940, GH = 540;           // graph origin and size in screen pixels
const ROAD = {x0: 1320, x1: 1870, y: 790, len: 390};   // the small road the car drives along

const Panel: React.FC<{axes: number; labels: number; xLabel: string; yLabel: string; ticks?: number; xTicks?: string[]; yTicks?: string[]}> = ({axes, labels, xLabel, yLabel, ticks = 0, xTicks = [], yTicks = []}) => (
  <g>
    <rect x={150} y={150} width={1120} height={700} rx={30} fill="#FFFFFF" opacity={0.93} stroke={INK} strokeWidth={4} />
    {Array.from({length: 6}, (_, i) => <line key={i} x1={OX} y1={OY - (GH / 5) * i} x2={OX + GW * Math.min(1, axes * 1.2)} y2={OY - (GH / 5) * i} stroke="#DDE1F8" strokeWidth={3} opacity={axes} />)}
    <line x1={OX} y1={OY} x2={OX + GW * axes} y2={OY} stroke={INK} strokeWidth={8} strokeLinecap="round" />
    <line x1={OX} y1={OY} x2={OX} y2={OY - GH * axes} stroke={INK} strokeWidth={8} strokeLinecap="round" />
    {axes > 0.9 ? <><polygon points="0,-12 28,0 0,12" fill={INK} transform={`translate(${OX + GW} ${OY})`} /><polygon points="-12,0 12,0 0,-28" fill={INK} transform={`translate(${OX} ${OY - GH})`} /></> : null}
    <circle cx={OX} cy={OY} r={11} fill={INK} opacity={axes} /><text x={OX - 34} y={OY + 38} fontFamily={FONT} fontSize={30} fontWeight={800} fill={INK} opacity={axes}>O</text>
    <g opacity={labels}><Pill x={OX + GW / 2} y={OY + 78} text={xLabel} fill={COL.indigoSoft} stroke={COL.indigo} size={30} />
      <g transform={`translate(${OX - 92} ${OY - GH / 2}) rotate(-90)`}><Pill x={0} y={0} text={yLabel} fill={COL.amberSoft} stroke={COL.amber} size={30} /></g></g>
    <g opacity={ticks}>
      {xTicks.map((t, i) => { const x = OX + (GW * (i + 1)) / (xTicks.length + 0.4); return <g key={`x${i}`}><line x1={x} y1={OY - 10} x2={x} y2={OY + 10} stroke={INK} strokeWidth={5} /><text x={x} y={OY + 40} textAnchor="middle" fontFamily={FONT} fontSize={26} fontWeight={700} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{t}</text></g>; })}
      {yTicks.map((t, i) => { const y = OY - (GH * (i + 1)) / (yTicks.length + 0.4); return <g key={`y${i}`}><line x1={OX - 10} y1={y} x2={OX + 10} y2={y} stroke={INK} strokeWidth={5} /><text x={OX - 20} y={y + 9} textAnchor="end" fontFamily={FONT} fontSize={26} fontWeight={700} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{t}</text></g>; })}
    </g>
  </g>
);

const RoadStrip: React.FC<{frame: number; carFrac: number; speedFrac: number; show: number}> = ({frame, carFrac, speedFrac, show}) => (
  <g opacity={show}>
    <rect x={ROAD.x0 - 30} y={ROAD.y - 78} width={ROAD.x1 - ROAD.x0 + 60} height={120} rx={20} fill="#4A4F73" stroke={INK} strokeWidth={4} />
    {Array.from({length: 7}, (_, i) => <rect key={i} x={ROAD.x0 + i * 90 - ((frame * speedFrac * 7) % 90)} y={ROAD.y + 18} width={46} height={7} rx={3} fill={COL.paper} opacity={i === 0 ? 0 : 0.9} />)}
    <rect x={ROAD.x0 - 4} y={ROAD.y - 150} width={8} height={70} fill={INK} /><polygon points={`${ROAD.x0 + 4},${ROAD.y - 150} ${ROAD.x0 + 52},${ROAD.y - 132} ${ROAD.x0 + 4},${ROAD.y - 114}`} fill={COL.green} stroke={INK} strokeWidth={3} />
    <Car x={ROAD.x0 + 6 + carFrac * ROAD.len} y={ROAD.y + 8} scale={0.78} wheelRot={(carFrac * ROAD.len / 20) * (180 / Math.PI)} frame={frame} />
  </g>
);

const nice = (max: number, n = 5): string[] => { const s = tickStep(max, n); const out: string[] = []; for (let v = s; v <= max + 1e-9; v += s) out.push(String(Math.round(v * 10) / 10)); return out; };

// ---- position-time: the line's slope is the speed, and the car moves exactly that way ---------------------------------------------------------
const POSITION_SEGMENTS = [
  {rate: (u: number) => 1, name: 'Steady speed', color: COL.indigo},
  {rate: (u: number) => 2, name: 'Faster', color: COL.teal},
  {rate: (u: number) => 0, name: 'Stopped', color: COL.amber},
  {rate: (u: number) => 3 * u, name: 'Speeding up', color: COL.red},
];

export const PositionGraphScene: React.FC<GraphProps> = ({graph, st, amp, dur, title}) => {
  const frame = useCurrentFrame();
  const t0 = st[1], tEnd = Math.min(dur - 50, st[4] + Math.max(130, Math.round((st[3] - st[2]) * 1.2)));
  const edges = [t0, st[2], st[3], st[4], tEnd];
  // distance gained per frame in each segment (arbitrary units): the total is then scaled to the graph height, so slopes keep their true ratios
  const gain = (k: number, f: number) => { const a = edges[k], b = edges[k + 1], fr = clamp((f - a) / Math.max(1, b - a), 0, 1); return POSITION_SEGMENTS[k].rate(fr) * 1; };
  const total = (() => { let s = 0; for (let k = 0; k < 4; k++) { const n = edges[k + 1] - edges[k]; for (let i = 0; i < n; i++) s += gain(k, edges[k] + i); } return s; })();
  const posAt = (f: number) => { let s = 0; for (let k = 0; k < 4; k++) { const a = edges[k], b = Math.min(edges[k + 1], f); for (let i = a; i < b; i++) s += gain(k, i); } return s / total; };
  const axes = ease.inOutCubic(prog(frame, st[0], 36)), labels = ease.outCubic(prog(frame, st[0] + 30, 20));
  const fx = (f: number) => OX + ((clamp(f, t0, tEnd) - t0) / (tEnd - t0)) * GW;
  const fy = (f: number) => OY - posAt(f) * GH * 0.92;
  const tip = clamp(frame, t0, tEnd);
  const pts = (k: number) => { const a = edges[k], b = Math.min(edges[k + 1], tip); if (b <= a) return ''; const out: string[] = []; for (let f = a; f <= b; f += Math.max(1, Math.round((b - a) / 36))) out.push(`${fx(f)},${fy(f)}`); out.push(`${fx(b)},${fy(b)}`); return out.join(' '); };
  const carFrac = posAt(tip);
  const speed = (posAt(Math.min(tEnd, tip + 3)) - posAt(Math.max(t0, tip - 3))) / 6 * 60;
  const point = ease.inOutCubic(prog(frame, st[1], 24)) * (1 - ease.inOutCubic(prog(frame, tEnd, 30)));
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <Panel axes={axes} labels={labels} xLabel={graph.xLabel} yLabel={graph.yLabel} />
      {POSITION_SEGMENTS.map((s, k) => frame > edges[k] ? <polyline key={k} points={pts(k)} fill="none" stroke={INK} strokeWidth={17} strokeLinecap="round" strokeLinejoin="round" /> : null)}
      {POSITION_SEGMENTS.map((s, k) => frame > edges[k] ? <polyline key={`c${k}`} points={pts(k)} fill="none" stroke={s.color} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" /> : null)}
      {frame > t0 ? <g><circle cx={fx(tip)} cy={fy(tip)} r={18 + 4 * Math.sin(frame / 4)} fill={COL.red} opacity={0.3} /><circle cx={fx(tip)} cy={fy(tip)} r={11} fill={COL.red} stroke={INK} strokeWidth={4} /></g> : null}
      {POSITION_SEGMENTS.map((s, k) => {
        const f = (edges[k] + edges[k + 1]) / 2, p = ease.outBack(prog(frame, edges[k] + (edges[k + 1] - edges[k]) * 0.5, 16));
        return p > 0 ? <g key={k} transform={`translate(${fx(f) + (k === 3 ? -150 : 40)} ${fy(f) + (k === 2 ? -64 : 74)}) scale(${Math.min(1, p)})`}><Pill x={0} y={0} text={s.name} stroke={s.color} size={28} /></g> : null;
      })}
      <Coach frame={frame} amp={amp} x={1560} ground={560} height={270} point={point} face={-1} />
      <RoadStrip frame={frame} carFrac={carFrac} speedFrac={Math.max(0, speed)} show={ease.outCubic(prog(frame, st[1] - 10, 20))} />
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};

// ---- velocity-time: a flat line is no acceleration, a tilted line is acceleration, the area under it is the displacement ----------------------
export const VelocityGraphScene: React.FC<GraphProps> = ({graph, st, beats, amp, dur, title}) => {
  const frame = useCurrentFrame();
  const t0 = st[1], tEnd = Math.min(dur - 50, st[4] + 150);
  const U = 0.28, V1 = 0.9; // start and end velocity as fractions of the graph height
  const Lf = (f: number) => U + (V1 - U) * ((f - t0) / (tEnd - t0));
  const tilt = ease.inOutCubic(prog(frame, st[2], Math.max(30, st[3] - st[2] - 6)));
  const vAt = (f: number) => U + tilt * (Lf(f) - U) * (f >= st[2] ? 1 : 0) * 1;
  const fx = (f: number) => OX + ((clamp(f, t0, tEnd) - t0) / (tEnd - t0)) * GW;
  const fy = (v: number) => OY - v * GH;
  const tip = clamp(frame, t0, tEnd);
  const draw = ease.inOutCubic(prog(frame, st[1], Math.max(24, st[2] - st[1] - 10)));
  const tipX = mixX(t0, tEnd, draw);
  const total = React.useMemo(() => { let s = 0; for (let f = t0; f < tEnd; f++) { const tl = ease.inOutCubic(prog(f, st[2], Math.max(30, st[3] - st[2] - 6))); s += U + tl * (Lf(f) - U) * (f >= st[2] ? 1 : 0); } return s; }, [t0, tEnd, st[2], st[3]]);
  const carFrac = (() => { let s = 0; for (let f = t0; f < Math.min(frame, tEnd); f++) { const tl = ease.inOutCubic(prog(f, st[2], Math.max(30, st[3] - st[2] - 6))); s += U + tl * (Lf(f) - U) * (f >= st[2] ? 1 : 0); } return s / total; })();
  const axes = ease.inOutCubic(prog(frame, st[0], 36)), labels = ease.outCubic(prog(frame, st[0] + 30, 20));
  const area = ease.inOutCubic(prog(frame, st[3], 36));
  const mark = ease.outBack(prog(frame, st[4], 20)), eq = ease.outBack(prog(frame, st[4] + 40, 20));
  const interval = /(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?\s*to\s*(\d+(?:\.\d+)?)\s*(s|sec|seconds)/i.exec(beats.join(' '));
  const fa = 0.3, fb = 0.72, ta = t0 + (tEnd - t0) * fa, tb = t0 + (tEnd - t0) * fb;
  const lineEnd = Math.min(tipX, tEnd);
  const pathPts = (a: number, b: number, n = 40) => Array.from({length: n + 1}, (_, i) => { const f = a + ((b - a) * i) / n; return `${fx(f)},${fy(vAt(f))}`; }).join(' ');
  const point = ease.inOutCubic(prog(frame, st[2], 24)) * (1 - ease.inOutCubic(prog(frame, tEnd, 30)));
  const speed = vAt(tip);
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <Panel axes={axes} labels={labels} xLabel={graph.xLabel} yLabel={graph.yLabel} />
      {area > 0 ? <polygon points={`${fx(ta)},${OY} ${pathPts(ta, tb, 24)} ${fx(tb)},${OY}`} fill={COL.amber} opacity={0.55 * area} /> : null}
      {frame > t0 ? <><polyline points={pathPts(t0, Math.max(t0 + 1, lineEnd))} fill="none" stroke={INK} strokeWidth={17} strokeLinecap="round" /><polyline points={pathPts(t0, Math.max(t0 + 1, lineEnd))} fill="none" stroke={COL.indigo} strokeWidth={10} strokeLinecap="round" /></> : null}
      {frame > t0 ? <circle cx={fx(lineEnd)} cy={fy(vAt(lineEnd))} r={11} fill={COL.red} stroke={INK} strokeWidth={4} /> : null}
      {area > 0.8 ? <g opacity={Math.min(1, (area - 0.8) * 5)}><line x1={fx(ta)} y1={OY} x2={fx(ta)} y2={fy(vAt(ta))} stroke={INK} strokeWidth={4} strokeDasharray="6 9" /><line x1={fx(tb)} y1={OY} x2={fx(tb)} y2={fy(vAt(tb))} stroke={INK} strokeWidth={4} strokeDasharray="6 9" />
        <text x={fx(ta)} y={OY + 42} textAnchor="middle" fontFamily={FONT} fontSize={28} fontWeight={800} fill={INK}>{interval ? `${interval[1]} s` : 't1'}</text><text x={fx(tb)} y={OY + 42} textAnchor="middle" fontFamily={FONT} fontSize={28} fontWeight={800} fill={INK}>{interval ? `${interval[2]} s` : 't2'}</text></g> : null}
      {frame >= st[1] + 40 && frame < st[2] + 10 ? <Pill x={fx((t0 + st[2]) / 2)} y={fy(U) - 52} text="Same speed, no change" stroke={COL.indigo} size={28} opacity={Math.min(1, prog(frame, st[1] + 40, 14)) * (1 - prog(frame, st[2], 10))} /> : null}
      {tilt > 0.4 ? <Pill x={fx(tEnd) - 150} y={fy(vAt(tEnd)) - 60} text="Speeding up steadily" stroke={COL.teal} size={28} opacity={Math.min(1, (tilt - 0.4) * 3)} /> : null}
      {mark > 0 ? <g transform={`translate(${fx((ta + tb) / 2)} ${fy(vAt((ta + tb) / 2) / 2 * 0 + 0.12)}) scale(${Math.min(1, mark)})`}><Pill x={0} y={0} text="Area = displacement" fill={COL.amber} stroke={INK} size={34} /></g> : null}
      <Coach frame={frame} amp={amp} x={1560} ground={560} height={270} point={point} face={-1} />
      <RoadStrip frame={frame} carFrac={carFrac} speedFrac={speed} show={ease.outCubic(prog(frame, st[1] - 10, 20))} />
      {eq > 0 ? <g transform={`translate(1560 ${360}) scale(${Math.min(1, eq)})`}><Pill x={0} y={0} text="Distance = speed × time" fill={COL.tealSoft} stroke={COL.teal} size={30} /></g> : null}
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};

const mixX = (a: number, b: number, t: number) => mix(a, b, t);

// ---- how to draw a graph: axes, labels, scale, points, line -----------------------------------------------------------------------------------
const ACTIONS = [
  {key: 'axes', re: /axes|axis|perpendicular|origin/i},
  {key: 'labels', re: /label|assign|time|quantity/i},
  {key: 'scale', re: /scale|unit|mark/i},
  {key: 'points', re: /plot|point|data/i},
  {key: 'line', re: /connect|join|line|curve/i},
] as const;

export const BuildGraphScene: React.FC<GraphProps> = ({graph, stepStarts, beats, amp, dur, title}) => {
  const frame = useCurrentFrame();
  const steps = graph.steps;
  // each drawing action starts with the plan step that names it; an action no step names follows the previous one
  const start: Record<string, number> = {};
  let last = Math.max(8, stepStarts[0] ?? 8);
  for (const a of ACTIONS) {
    const i = steps.findIndex((s, idx) => !Object.values(start).includes(stepStarts[idx] ?? -1) && a.re.test(s));
    last = i >= 0 ? (stepStarts[i] ?? last) : last + 36;
    start[a.key] = last;
  }
  const quoted = Array.from(beats.join(' ').matchAll(/'([^']+)'/g)).map((m) => m[1]);
  const xLabel = quoted[0] ?? graph.xLabel, yLabel = quoted[1] ?? graph.yLabel;
  const pair = /\((\d+(?:\.\d+)?)\s*s?\s*,\s*(\d+(?:\.\d+)?)\s*m?\)/i.exec(beats.join(' '));
  const k = pair ? Number(pair[2]) / Number(pair[1]) : 20;
  const N = 5, ymax = k * (N + 0.4);
  const px = (x: number) => OX + (GW * x) / (N + 0.4), py = (y: number) => OY - (GH * y) / ymax;
  const axes = ease.inOutCubic(prog(frame, start.axes, 40)), labels = ease.outCubic(prog(frame, start.labels, 24)), ticks = ease.outCubic(prog(frame, start.scale, 24));
  const ptP = (i: number) => ease.outBack(prog(frame, start.points + i * 22, 16));
  const lineP = ease.inOutCubic(prog(frame, start.line, 50));
  const done = (a: string) => frame >= start[a];
  const point = ease.inOutCubic(prog(frame, start.points - 10, 24)) * (1 - ease.inOutCubic(prog(frame, start.line + 60, 24)));
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0}}>
      <Panel axes={axes} labels={labels} xLabel={xLabel} yLabel={yLabel} ticks={ticks} xTicks={Array.from({length: N}, (_, i) => String(i + 1))} yTicks={nice(ymax)} />
      {lineP > 0 ? <><line x1={px(1)} y1={py(k)} x2={mix(px(1), px(N), lineP)} y2={mix(py(k), py(k * N), lineP)} stroke={INK} strokeWidth={15} strokeLinecap="round" /><line x1={px(1)} y1={py(k)} x2={mix(px(1), px(N), lineP)} y2={mix(py(k), py(k * N), lineP)} stroke={COL.indigo} strokeWidth={9} strokeLinecap="round" /></> : null}
      {Array.from({length: N}, (_, i) => { const p = ptP(i); return p > 0 ? <g key={i} transform={`translate(${px(i + 1)} ${py(k * (i + 1))}) scale(${Math.min(1.15, p)})`}><circle r={16} fill={COL.red} stroke={INK} strokeWidth={4} /></g> : null; })}
      {done('points') && frame < start.points + 70 ? <Pill x={px(1) + 120} y={py(k) - 70} text={`(1, ${Math.round(k * 10) / 10})`} stroke={COL.red} size={28} opacity={Math.min(prog(frame, start.points, 10), 1 - prog(frame, start.points + 56, 14))} /> : null}
      <Coach frame={frame} amp={amp} x={1500} ground={470} height={270} point={point} face={-1} />
      <g transform="translate(1290 520)">
        {steps.slice(0, 6).map((s, i) => {
          const on = frame >= (stepStarts[i] ?? Infinity), cur = on && !(frame >= (stepStarts[i + 1] ?? Infinity)), a = ease.outCubic(prog(frame, (stepStarts[i] ?? 0) - 8, 14));
          return (
            <g key={i} transform={`translate(0 ${i * 54})`} opacity={0.35 + 0.65 * a}>
              <rect width={560} height={46} rx={16} fill={cur ? COL.amberSoft : '#FFFFFF'} stroke={cur ? COL.amber : INK} strokeWidth={cur ? 4 : 2.5} />
              <circle cx={26} cy={23} r={13} fill={on ? COL.green : '#DDE1F8'} stroke={INK} strokeWidth={2.5} />{on ? <path d="M19,23 l5,6 l10,-12" fill="none" stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" /> : null}
              <text x={52} y={31} fontFamily={FONT} fontSize={s.length > 32 ? 22 : 25} fontWeight={700} fill={INK}>{s.length > 40 ? `${s.slice(0, 39)}…` : s}</text>
            </g>
          );
        })}
      </g>
      <TitleChip frame={frame} title={title} />
    </svg>
  );
};
