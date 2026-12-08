// The cartoon scene for a journey along a line: one athlete really runs the legs on a track, a coach explains, the camera follows and then pulls back
// to show the path and the straight-line displacement. A side-scrolling 2.5D world (parallax layers, flat colours, ink outlines), so it renders quickly
// and every frame is a pure function of the frame number. Nothing here knows a chapter: the legs, names and timings all come from the scene.
import React from 'react';
import {useCurrentFrame} from 'remotion';
import {mulberry32, prog, ease} from '../lib/anim.ts';
import {Figure, INK, LOOKS} from './figure.tsx';
import {cameraAt, planShots} from './camera.ts';
import {legTimes, samplePath, type LineMotion, type Stages} from './line.ts';

const FONT = 'Inter, "Segoe UI", Arial, sans-serif';
const G = 770;                 // the line the feet stand on, in world pixels at zoom 1
const PXM = 14;                // world pixels per metre
const ATH = 215, COACH = 205;  // figure heights in world pixels
const CYCLE = 160;             // world pixels covered by one full stride cycle
const AMBER = '#F2A33A', INDIGO = '#3B4CCA', PAPER = '#F6F1E7';

export type CartoonProps = {motion: LineMotion; stages: Stages; amp: number[]; fps: number; title: string};

const rnd = mulberry32(7);
const CLOUDS = Array.from({length: 14}, (_, i) => ({x: -1600 + i * 380 + rnd() * 160, y: 110 + rnd() * 200, s: 0.8 + rnd() * 0.9}));
const CROWD = (() => {
  const r = mulberry32(21);
  const cols = ['#F2A33A', '#D6453D', '#3B4CCA', '#1F9D8F', '#F28CB1', '#FFD166', '#8B6FE0'];
  const out: {x: number; y: number; c: string; ph: number}[] = [];
  for (let row = 0; row < 4; row++) for (let x = -2400; x < 6200; x += 24) out.push({x: x + (row % 2) * 12 + r() * 6, y: 612 + row * 20, c: cols[Math.floor(r() * cols.length)], ph: r() * 6.28});
  return out;
})();
const BUSHES = Array.from({length: 40}, (_, i) => ({x: -2000 + i * 190 + rnd() * 90, s: 0.7 + rnd() * 0.7}));

/** A layer that moves with the camera by `p` (1 = the track, smaller = further away) and scales with it by the same share. */
const Layer: React.FC<{cx: number; z: number; p: number; children: React.ReactNode}> = ({cx, z, p, children}) => {
  const zb = 1 + (z - 1) * p;
  return <g transform={`translate(${960 - cx * p * zb} ${G}) scale(${zb}) translate(0 ${-G})`}>{children}</g>;
};

const hillPath = (seed: number, base: number, amp: number, from: number, to: number) => {
  const r = mulberry32(seed);
  let d = `M ${from} ${base + 400} L ${from} ${base}`;
  for (let x = from; x < to; x += 220) d += ` Q ${x + 110} ${base - amp * (0.4 + r())} ${x + 220} ${base - amp * 0.25 * r()}`;
  return `${d} L ${to} ${base + 400} Z`;
};

const Flag: React.FC<{x: number; name: string; color: string; frame: number; grow: number; z: number}> = ({x, name, color, frame, grow, z}) => {
  if (grow <= 0.01) return null;
  const top = G - 250 * grow;
  const sway = Math.sin(frame / 7 + x * 0.01) * 9;
  return (
    <g>
      <ellipse cx={x} cy={G - 24} rx={26} ry={7} fill={INK} opacity={0.18} />
      <line x1={x} y1={G - 24} x2={x} y2={top} stroke={INK} strokeWidth={9} strokeLinecap="round" />
      <path d={`M ${x} ${top} Q ${x + 52} ${top + 6 + sway} ${x + 112} ${top + 30 + sway * 1.4} Q ${x + 52} ${top + 54 + sway} ${x} ${top + 66}`} fill={color} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      <text x={x + 44} y={top + 46 + sway * 0.6} textAnchor="middle" fontFamily={FONT} fontSize={40} fontWeight={800} fill="#FFFFFF" stroke={INK} strokeWidth={2} paintOrder="stroke" opacity={Math.min(1, grow * 1.4)}>{name}</text>
    </g>
  );
};

/** A billboard label: always the same size on screen, whatever the zoom. */
const Tag: React.FC<{x: number; y: number; z: number; text: string; fill?: string; color?: string; stroke?: string; size?: number; opacity?: number}> = ({x, y, z, text, fill = '#FFFFFF', color = INK, stroke = INK, size = 40, opacity = 1}) => {
  const w = text.length * size * 0.56 + 44, h = size + 26;
  return (
    <g transform={`translate(${x} ${y}) scale(${1 / z})`} opacity={opacity}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={h / 2} fill={fill} stroke={stroke} strokeWidth={5} />
      <text y={size * 0.35} textAnchor="middle" fontFamily={FONT} fontSize={size} fontWeight={800} fill={color} style={{fontVariantNumeric: 'tabular-nums'}}>{text}</text>
    </g>
  );
};

const arcPath = (a: number, b: number, y: number, lift: number) => `M ${a} ${y} Q ${(a + b) / 2} ${y - lift} ${b} ${y}`;
const num = (v: number, unit: string) => `${Math.round(v * 10) / 10} ${unit}`;

export const CartoonRun: React.FC<CartoonProps> = ({motion: m, stages: st, amp, fps, title}) => {
  const frame = useCurrentFrame();
  const turn = Math.round(fps * 0.45);
  const shots = React.useMemo(() => planShots(m, st, PXM, turn), [m, st, turn]);
  const {cx, z} = cameraAt(shots, frame);
  const s = samplePath(m, frame, st.run, st.runEnd, turn);
  const times = legTimes(m, st.run, st.runEnd, turn);
  const x = s.x * PXM;
  const running = Math.min(1, s.speed * fps / 4);
  const phase = (s.travelled * PXM / CYCLE) * Math.PI * 2;
  const done = frame >= st.runEnd;
  const cheer = done ? ease.inOutCubic(prog(frame, st.runEnd, 14)) * (1 - ease.inOutCubic(prog(frame, st.runEnd + 54, 14))) : 0;
  const ready = ease.inOutCubic(prog(frame, st.run - 40, 30)); // crouches slightly before the start
  const endX = m.legs[m.legs.length - 1].to * PXM;
  const talk = (() => { let a = 0; for (let d = -1; d <= 1; d++) a += amp[Math.max(0, Math.min(amp.length - 1, frame + d))] ?? 0; return Math.min(1, (a / 3) * 1.25); })();
  const coachPoint = ease.inOutCubic(prog(frame, st.path - 10, 24)) * (1 - ease.inOutCubic(prog(frame, st.conclusion, 24)));
  const pathP = (i: number) => ease.inOutCubic(prog(frame, st.path + i * 22, 46));
  const dispP = ease.inOutCubic(prog(frame, st.displacement, 42));
  const labelP = ease.outCubic(prog(frame, st.label, 14));
  const lo = Math.min(...m.points.map((p) => p.pos)) * PXM - 3200, hi = Math.max(...m.points.map((p) => p.pos)) * PXM + 3200;
  const tickM: number[] = [];
  for (let v = Math.ceil(m.min / 10) * 10; v <= m.max; v += 10) tickM.push(v);
  const fadeIn = prog(frame, 0, 12);
  const dust = Array.from({length: 8}, (_, k) => ({k, q: samplePath(m, frame - k * 3, st.run, st.runEnd, turn)}));

  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{position: 'absolute', left: 0, top: 0, opacity: fadeIn}}>
      <rect width={1920} height={1080} fill="#BFE3FF" />
      <rect y={500} width={1920} height={260} fill="#D8F0FF" />
      <circle cx={1580} cy={150} r={62} fill="#FFD166" stroke={INK} strokeWidth={5} />

      <Layer cx={cx} z={z} p={0.06}>
        {CLOUDS.map((c, i) => {
          const dx = ((c.x + frame * 0.35 * c.s + 5000) % 6000) - 2200;
          return (
            <g key={i} transform={`translate(${dx} ${c.y}) scale(${c.s})`} fill="#FFFFFF" stroke={INK} strokeWidth={4} opacity={0.95}>
              <ellipse cx={0} cy={0} rx={90} ry={34} /><ellipse cx={-48} cy={-16} rx={44} ry={30} /><ellipse cx={30} cy={-26} rx={52} ry={36} />
            </g>
          );
        })}
      </Layer>
      <Layer cx={cx} z={z} p={0.16}><path d={hillPath(3, 690, 520, -2600, 6800)} fill="#B8DFC2" /></Layer>
      <Layer cx={cx} z={z} p={0.3}><path d={hillPath(9, 700, 330, -2600, 6800)} fill="#8CCBA2" /></Layer>
      <Layer cx={cx} z={z} p={0.5}>
        <rect x={-2600} y={560} width={9000} height={140} fill="#8E93B5" />
        <rect x={-2600} y={536} width={9000} height={28} fill="#4A4F73" />
        {CROWD.map((c, i) => <circle key={i} cx={c.x} cy={c.y + Math.sin(frame / 6 + c.ph) * 2.5} r={8} fill={c.c} />)}
        <rect x={-2600} y={684} width={9000} height={26} fill="#6B6F95" />
      </Layer>
      <Layer cx={cx} z={z} p={0.78}>
        {BUSHES.map((b, i) => <g key={i} transform={`translate(${b.x} 722) scale(${b.s})`}><circle r={38} cy={-30} fill="#4FAF6E" stroke={INK} strokeWidth={4} /><circle r={26} cx={34} cy={-18} fill="#5BBF7C" stroke={INK} strokeWidth={4} /></g>)}
      </Layer>

      <Layer cx={cx} z={z} p={1}>
        <rect x={lo} y={706} width={hi - lo} height={200} fill="#E07B5F" />
        <rect x={lo} y={900} width={hi - lo} height={1700} fill="#7CC67A" />
        <rect x={lo} y={700} width={hi - lo} height={10} fill="#FFFFFF" />
        <rect x={lo} y={896} width={hi - lo} height={10} fill="#FFFFFF" />
        {[752, 880].map((y) => <line key={y} x1={lo} y1={y} x2={hi} y2={y} stroke="#FFFFFF" strokeWidth={5} strokeDasharray="38 26" opacity={0.7} />)}
        {tickM.map((v) => (
          <g key={v}>
            <rect x={v * PXM - 4} y={706} width={8} height={190} fill="#FFFFFF" opacity={0.4} />
            <rect x={v * PXM - 46} y={634} width={92} height={62} rx={12} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
            <text x={v * PXM} y={680} textAnchor="middle" fontFamily={FONT} fontSize={40} fontWeight={800} fill={INK}>{v}</text>
          </g>
        ))}
        {m.points.map((p, i) => {
          const at = i === 0 ? 0 : times[i - 1].depart;
          const grow = ease.outBack(prog(frame, Math.max(0, at - 14), 22));
          return <Flag key={i} x={p.pos * PXM} name={p.name} color={i === 0 ? '#2E9E5B' : i === m.points.length - 1 ? '#D6453D' : '#1F9D8F'} frame={frame} grow={i === 0 ? 1 : grow} z={z} />;
        })}

        {dust.map(({k, q}) => q.speed * fps < 3 ? null : (
          <circle key={k} cx={q.x * PXM - Math.sign(q.face || 1) * 34} cy={G - 6 - k * 2.5} r={9 + k * 4} fill="#F2E3C6" stroke="#CDBB98" strokeWidth={3} opacity={(1 - k / 8) * 0.85} />
        ))}

        <Figure x={-250} ground={G} height={COACH} face={1} frame={frame} look={LOOKS.coach} mouth={talk} point={coachPoint} lean={0} />
        <Figure x={x} ground={G + 4} height={ATH} face={s.face} phase={phase} run={running} frame={frame} look={LOOKS.athlete} mouth={running > 0.3 ? 0.65 : 0.12} cheer={cheer} lean={0.14 + 0.1 * ready * (1 - running)} />

        {m.legs.map((L, i) => {
          const p = pathP(i);
          if (p <= 0.01) return null;
          const a = L.from * PXM, b = L.to * PXM, y = G - 50, lift = 520 - i * 150;
          const dir = Math.sign(b - a) || 1;
          const hx = b, hy = y;
          const tx = dir * 1, ty = 0.9; // arrives heading down and along the leg
          const norm = Math.hypot(tx, ty);
          const ux = tx / norm, uy = ty / norm;
          return (
            <g key={i}>
              <path d={arcPath(a, b, y, lift)} pathLength={1} fill="none" stroke={INK} strokeWidth={20} strokeLinecap="round" strokeDasharray={1} strokeDashoffset={1 - p} opacity={0.9} />
              <path d={arcPath(a, b, y, lift)} pathLength={1} fill="none" stroke={AMBER} strokeWidth={13} strokeLinecap="round" strokeDasharray={1} strokeDashoffset={1 - p} />
              {p > 0.96 ? (
                <path d={`M ${hx - ux * 46 - uy * 24} ${hy - uy * 46 + ux * 24} L ${hx} ${hy} L ${hx - ux * 46 + uy * 24} ${hy - uy * 46 - ux * 24}`} fill="none" stroke={AMBER} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" />
              ) : null}
              <Tag x={(a + b) / 2} y={y - lift / 2 - 22} z={z} text={num(L.meters, m.unit)} fill="#FFF3D6" color="#8A5A00" stroke={AMBER} size={38} opacity={Math.min(1, Math.max(0, (p - 0.5) * 4))} />
            </g>
          );
        })}

        {dispP > 0.01 ? (() => {
          const a = 0, b = endX, y = G + 44, dir = Math.sign(b - a) || 1, e = a + (b - a) * dispP;
          return (
            <g>
              <line x1={a} y1={y} x2={e - dir * 12} y2={y} stroke={INK} strokeWidth={26} strokeLinecap="round" />
              <line x1={a} y1={y} x2={e - dir * 12} y2={y} stroke={INDIGO} strokeWidth={17} strokeLinecap="round" />
              <path d={`M ${e - dir * 40} ${y - 30} L ${e} ${y} L ${e - dir * 40} ${y + 30}`} fill="none" stroke={INK} strokeWidth={24} strokeLinecap="round" strokeLinejoin="round" />
              <path d={`M ${e - dir * 40} ${y - 30} L ${e} ${y} L ${e - dir * 40} ${y + 30}`} fill="none" stroke={INDIGO} strokeWidth={15} strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={a} cy={y} r={13} fill="#FFFFFF" stroke={INK} strokeWidth={5} />
            </g>
          );
        })() : null}
        {labelP > 0.01 ? <Tag x={endX / 2} y={G + 44} z={z} text={`Displacement = ${num(m.displacement, m.unit)}`} fill={INDIGO} color="#FFFFFF" size={40} opacity={labelP} /> : null}
        {frame >= st.run && frame < st.path + 6 ? <Tag x={x} y={G - ATH - 70} z={z} text={num(s.travelled, m.unit)} size={36} opacity={Math.min(prog(frame, st.run, 10), 1 - prog(frame, st.path - 10, 14))} /> : null}
      </Layer>

      {/* foreground grass edge for depth, drifting faster than the track */}
      <Layer cx={cx} z={z} p={1.35}>
        {Array.from({length: 40}, (_, i) => <path key={i} d={`M ${-2600 + i * 190} 1010 l 12 -34 l 12 34 l 12 -40 l 12 40 Z`} fill="#58B06B" stroke={INK} strokeWidth={3} />)}
      </Layer>

      {/* live readouts, kept small: the scene itself carries the explanation */}
      {frame >= st.run - 6 ? (
        <g opacity={prog(frame, st.run - 6, 14)}>
          <g transform="translate(60 60)"><rect width={290} height={86} rx={22} fill="#FFF3D6" stroke={AMBER} strokeWidth={4} /><text x={20} y={32} fontFamily={FONT} fontSize={20} fontWeight={700} fill="#8A5A00">Distance covered</text><text x={20} y={70} fontFamily={FONT} fontSize={38} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{num(s.travelled, m.unit)}</text></g>
          <g transform="translate(374 60)"><rect width={330} height={86} rx={22} fill="#DDE1F8" stroke={INDIGO} strokeWidth={4} /><text x={20} y={32} fontFamily={FONT} fontSize={20} fontWeight={700} fill={INDIGO}>Displacement from {m.points[0].name}</text><text x={20} y={70} fontFamily={FONT} fontSize={38} fontWeight={800} fill={INK} style={{fontVariantNumeric: 'tabular-nums'}}>{num(Math.abs(s.x), m.unit)}</text></g>
        </g>
      ) : null}
      {frame < 110 ? (
        <g opacity={Math.min(prog(frame, 6, 16), 1 - prog(frame, 92, 16))} transform={`translate(${60 - (1 - ease.outCubic(prog(frame, 6, 18))) * 80} 60)`}>
          <rect width={Math.max(380, title.length * 26 + 60)} height={84} rx={22} fill={INK} /><text x={30} y={55} fontFamily={FONT} fontSize={40} fontWeight={800} fill="#FFFFFF">{title}</text>
        </g>
      ) : null}
    </svg>
  );
};
