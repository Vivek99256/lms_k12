// Hybrid demonstration for a journey along a line (distance vs displacement and the like): the person actually runs along a measured track,
// the path and the straight-line change of position are drawn as they are spoken, and the readouts follow the person. Used by experiment_demo
// only when its setup steps describe such a journey (src/motion/line.ts); every other scene keeps its catalogue layout.
import React from 'react';
import {C, FONT_SANS} from '../lib/theme';
import {ease, prog} from '../lib/anim';
import {fitSize, list, str, useScene} from '../components/scene';
import {Layer, Text} from '../components/ui';
import {Figure, INK, LOOKS} from '../motion/figure';
import {deriveLineMotion, legTimes, samplePath, stagesFrom, tickStep, type LineMotion} from '../motion/line';

const CARD = {x: 96, y: 196, w: 1728, h: 612};
const GROUND = 520, X0 = 220, X1 = 1700, HEIGHT = 150;
const PX_PER_CYCLE = 250; // track pixels covered by one full stride cycle: keeps the legs in step with the ground

export const hasLineDemo = (params: Record<string, unknown>): boolean => deriveLineMotion(list(params.setup)) !== null;

const num = (v: number, unit: string) => `${Math.round(v * 10) / 10} ${unit}`;

export const LineMotionDemo: React.FC = () => {
  const {params, scene, frame, fps, appear} = useScene();
  const m = deriveLineMotion(list(params.setup)) as LineMotion;
  const dur = scene.durationInFrames;
  const st = stagesFrom(scene.beats.map((b) => b.frame), dur);
  const turn = Math.round(fps * 0.45);
  const span = Math.max(1e-6, m.max - m.min);
  const px = (X1 - X0) / span;
  const xOf = (v: number) => X0 + (v - m.min) * px;
  const s = samplePath(m, frame, st.run, st.runEnd, turn);
  const times = legTimes(m, st.run, st.runEnd, turn);
  const runX = xOf(s.x);
  const phase = (s.travelled * px / PX_PER_CYCLE) * Math.PI * 2;
  const running = Math.min(1, s.speed * fps / 4); // metres per second -> pose blend
  const step = tickStep(span);
  const ticks: number[] = [];
  for (let v = Math.ceil(m.min / step) * step; v <= m.max + 1e-9; v += step) ticks.push(v);

  const unit = m.unit;
  const pathP = ease.inOutCubic(prog(frame, st.path, 44));
  const dispP = ease.inOutCubic(prog(frame, st.displacement, 40));
  const labelP = appear(st.label, 14);
  const concP = appear(st.conclusion, 16);
  const done = frame >= st.runEnd;
  const odometer = s.travelled;
  const displaced = Math.abs(s.x);
  const activeStep = frame < st.run ? 0 : Math.min(m.legs.length, 1 + s.leg);
  const lane = (i: number) => GROUND + 118 + i * 50;
  const laneY = lane;
  const dispY = lane(m.legs.length) + 4;

  const steps = list(params.setup).slice(0, 5);
  const chipW = Math.min(330, Math.floor(1060 / Math.max(1, steps.length)) - 12);

  return (
    <>
      <div style={{position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, boxSizing: 'border-box', background: C.white, border: `3px solid ${C.indigo}`, borderRadius: 24, boxShadow: '0 14px 28px -8px rgba(27,31,59,0.14)', opacity: appear(2, 14)}} />

      {/* the steps of the journey: the current one is lit while it is happening */}
      <div style={{position: 'absolute', left: CARD.x + 28, top: CARD.y + 22, display: 'flex', gap: 12, opacity: appear(6, 14)}}>
        {steps.map((t, i) => {
          const on = i === activeStep;
          return (
            <div key={i} style={{width: chipW, boxSizing: 'border-box', padding: '10px 14px', borderRadius: 16, background: on ? C.indigo : C.indigoSoft, color: on ? C.white : C.ink, fontFamily: FONT_SANS, fontWeight: 700, fontSize: fitSize(t, 24, 17, 22), lineHeight: 1.15, display: 'flex', alignItems: 'center', gap: 10}}>
              <span style={{width: 30, height: 30, borderRadius: 30, flex: 'none', background: on ? C.amber : C.indigo, color: C.white, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18}}>{i + 1}</span>
              <span>{t}</span>
            </div>
          );
        })}
      </div>

      {/* live readouts: they count while the person runs, then hold the answer */}
      <div style={{position: 'absolute', right: CARD.x + 28, top: CARD.y + 22, display: 'flex', gap: 14, opacity: appear(st.run - 6, 14)}}>
        <div style={{padding: '8px 20px', borderRadius: 16, background: C.amberSoft, border: `3px solid ${C.amber}`, minWidth: 250}}>
          <Text size={18} weight={700} color="#8A5A00">Distance covered</Text>
          <Text size={38} weight={800} color={C.ink} style={{fontVariantNumeric: 'tabular-nums'}}>{num(odometer, unit)}</Text>
        </div>
        <div style={{padding: '8px 20px', borderRadius: 16, background: C.indigoSoft, border: `3px solid ${C.indigo}`, minWidth: 250}}>
          <Text size={18} weight={700} color={C.indigo}>Displacement from {m.points[0].name}</Text>
          <Text size={38} weight={800} color={C.ink} style={{fontVariantNumeric: 'tabular-nums'}}>{num(displaced, unit)}</Text>
        </div>
      </div>

      <Layer>
        {/* the measured track */}
        <line x1={X0 - 60} y1={GROUND} x2={X1 + 60} y2={GROUND} stroke={INK} strokeWidth={8} strokeLinecap="round" opacity={appear(4, 18)} />
        <rect x={X0 - 60} y={GROUND + 6} width={X1 - X0 + 120} height={16} fill={C.paperDeep} opacity={appear(4, 18)} />
        {ticks.map((v) => (
          <g key={v} opacity={appear(8, 18)}>
            <line x1={xOf(v)} y1={GROUND + 6} x2={xOf(v)} y2={GROUND + 28} stroke={INK} strokeWidth={3} />
            <text x={xOf(v)} y={GROUND + 56} textAnchor="middle" fontFamily={FONT_SANS} fontSize={22} fontWeight={600} fill={C.inkSoft}>{v}</text>
          </g>
        ))}
        <text x={X1 + 60} y={GROUND + 56} textAnchor="end" fontFamily={FONT_SANS} fontSize={20} fontWeight={700} fill={C.inkSoft}>{unit}</text>

        {/* the points, each rises when the person is about to need it */}
        {m.points.map((p, i) => {
          const at = i === 0 ? st.intro : times[i - 1].depart;
          const pp = ease.outBack(prog(frame, Math.max(0, at - 10), 18));
          if (pp <= 0.01) return null;
          const fx = xOf(p.pos), top = GROUND - 200 * pp;
          const col = i === 0 ? C.green : i === m.points.length - 1 ? C.red : C.teal;
          return (
            <g key={i}>
              <line x1={fx} y1={GROUND} x2={fx} y2={top} stroke={INK} strokeWidth={6} strokeLinecap="round" />
              <path d={`M ${fx} ${top} L ${fx + 96} ${top + 28} L ${fx} ${top + 56} Z`} fill={col} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
              <circle cx={fx} cy={GROUND} r={11} fill={col} stroke={INK} strokeWidth={4} />
              <text x={fx + 26} y={top + 38} textAnchor="middle" fontFamily={FONT_SANS} fontSize={32} fontWeight={800} fill={C.white} stroke={INK} strokeWidth={2} paintOrder="stroke">{p.name}</text>
            </g>
          );
        })}

        {/* the path actually travelled, one lane per leg, drawn as it is spoken */}
        {m.legs.map((L, i) => {
          const y = laneY(i);
          const a = xOf(L.from), b = xOf(L.to);
          const lp = ease.inOutCubic(prog(frame, st.path + i * 18, 34));
          const e = a + (b - a) * lp;
          if (lp <= 0.02) return null;
          const dir = Math.sign(b - a) || 1;
          return (
            <g key={i}>
              <line x1={a} y1={y} x2={e - dir * 8} y2={y} stroke={C.amber} strokeWidth={14} strokeLinecap="round" />
              <path d={`M ${e - dir * 26} ${y - 18} L ${e} ${y} L ${e - dir * 26} ${y + 18}`} fill="none" stroke={C.amber} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={a} cy={y} r={9} fill={C.white} stroke={C.amber} strokeWidth={5} />
              <line x1={xOf(L.to)} y1={GROUND + 28} x2={xOf(L.to)} y2={y} stroke={C.amber} strokeWidth={3} strokeDasharray="6 8" opacity={lp} />
            </g>
          );
        })}
        {m.legs.map((L, i) => {
          const lp = ease.inOutCubic(prog(frame, st.path + i * 18, 34));
          if (lp < 0.55) return null;
          return <text key={i} x={(xOf(L.from) + xOf(L.to)) / 2} y={laneY(i) - 20} textAnchor="middle" fontFamily={FONT_SANS} fontSize={30} fontWeight={800} fill="#8A5A00" opacity={Math.min(1, (lp - 0.55) * 4)}>{num(L.meters, unit)}</text>;
        })}

        {/* the displacement: one straight arrow from where it started to where it ended */}
        {dispP > 0.02 ? (() => {
          const a = xOf(0), b = xOf(m.legs[m.legs.length - 1].to);
          const dir = Math.sign(b - a) || 1;
          const e = a + (b - a) * dispP;
          return (
            <g>
              <line x1={a} y1={dispY} x2={e - dir * 10} y2={dispY} stroke={C.indigo} strokeWidth={16} strokeLinecap="round" />
              <path d={`M ${e - dir * 30} ${dispY - 22} L ${e} ${dispY} L ${e - dir * 30} ${dispY + 22}`} fill="none" stroke={C.indigo} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={a} cy={dispY} r={10} fill={C.white} stroke={C.indigo} strokeWidth={5} />
            </g>
          );
        })() : null}

        {/* dust behind the runner */}
        {Array.from({length: 7}, (_, k) => {
          const f0 = frame - k * 3;
          const q = samplePath(m, f0, st.run, st.runEnd, turn);
          if (q.speed * fps < 3) return null;
          const age = k / 7;
          return <circle key={k} cx={xOf(q.x) - Math.sign(q.face || 1) * 26} cy={GROUND - 6 - age * 16} r={7 + age * 12} fill={C.paperDeep} stroke="#D9CFB8" strokeWidth={2} opacity={(1 - age) * 0.9} />;
        })}
        <Figure x={runX} ground={GROUND + 2} height={HEIGHT} face={s.face} phase={phase} run={running} frame={frame} look={LOOKS.athlete} mouth={running > 0.3 ? 0.6 : 0.1} cheer={done ? ease.inOutCubic(prog(frame, st.runEnd, 16)) * (1 - ease.inOutCubic(prog(frame, st.runEnd + 50, 16))) : 0} />
      </Layer>

      {/* names of the two answers, beside their arrows */}
      <div style={{position: 'absolute', left: CARD.x, top: 0, width: CARD.w, opacity: labelP}}>
        <div style={{position: 'absolute', left: xOf(m.legs[m.legs.length - 1].to) + 40, top: dispY - 24, display: 'flex', alignItems: 'center', gap: 14}}>
          <Text size={32} weight={800} color={C.indigo}>Displacement = {num(m.displacement, unit)}</Text>
          <Text size={26} weight={600} color={C.inkSoft}>{m.legs[m.legs.length - 1].to >= 0 ? 'to the right' : 'to the left'}</Text>
        </div>
      </div>
      {done ? (
        <div style={{position: 'absolute', left: 940, top: 336, width: 700, boxSizing: 'border-box', opacity: concP, transform: `translateY(${(1 - concP) * 16}px)`, padding: '12px 22px', borderRadius: 18, background: C.tealSoft, border: `3px solid ${C.teal}`}}>
          <Text size={fitSize(str(params.conclusion), 26, 19, 52)} weight={700} color="#0B5E55">{str(params.conclusion)}</Text>
        </div>
      ) : null}
    </>
  );
};
