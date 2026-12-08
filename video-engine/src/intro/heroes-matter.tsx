// Matter introductions: sugar dissolving and sand settling in two beakers, plus the concept map used when no picture family names the topic.
import React from 'react';
import {C, FONT_SANS} from '../lib/theme';
import {ease, prog} from '../lib/anim';
import {HeroProps, Label, SH, SW, at, cameraAt, hash, mix} from './common';

const BEAKER = {w: 270, top: 150, water: 270, bottom: 430};
const BX = [560, 1170];

const Beaker: React.FC<{x: number}> = ({x}) => (
  <g>
    <path d={`M${x - BEAKER.w / 2 - 10},${BEAKER.top - 8} L${x - BEAKER.w / 2},${BEAKER.top} L${x - BEAKER.w / 2},${BEAKER.bottom - 18} Q${x - BEAKER.w / 2},${BEAKER.bottom} ${x - BEAKER.w / 2 + 20},${BEAKER.bottom} L${x + BEAKER.w / 2 - 20},${BEAKER.bottom} Q${x + BEAKER.w / 2},${BEAKER.bottom} ${x + BEAKER.w / 2},${BEAKER.bottom - 18} L${x + BEAKER.w / 2},${BEAKER.top} L${x + BEAKER.w / 2 + 10},${BEAKER.top - 8}`} fill="none" stroke={C.ink} strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
    {[1, 2, 3].map((k) => <line key={k} x1={x + BEAKER.w / 2 - 38} y1={BEAKER.top + k * 70} x2={x + BEAKER.w / 2} y2={BEAKER.top + k * 70} stroke={C.ink} strokeWidth={4} opacity={0.5} />)}
  </g>
);

export const MixtureHero: React.FC<HeroProps> = ({frame, fps, st}) => {
  const cam = cameraAt(frame, st, [{x: BX[0], y: 280, z: 1.18}, {x: BX[1], y: 280, z: 1.18}, {x: 864, y: 270, z: 1}, {x: 864, y: 270, z: 1}, {x: 864, y: 270, z: 1}], 46);
  const intro = at(frame, 0, 24);
  const inner = BEAKER.w - 14, L = BX[0] - inner / 2, R = BX[1] - inner / 2;
  const wH = BEAKER.bottom - BEAKER.water;
  // sugar: eight crystals fall into the left beaker, then dissolve into dots spread evenly through the water
  const sugar = Array.from({length: 9}, (_, i) => {
    const t0 = st[0] + 6 + i * 7, x = BX[0] - 60 + (i % 3) * 60 + (hash(i) - 0.5) * 16;
    const fall = prog(frame, t0, 24), dissolve = prog(frame, t0 + 24, 40);
    return {i, x, y: mix(60, BEAKER.water + 40 + (i % 3) * 20, ease.inQuad(fall)), fall, dissolve};
  });
  const dots: {x: number; y: number; i: number}[] = [];
  for (let i = 0; i < 54; i++) dots.push({i, x: L + 16 + ((i % 9) + 0.5 * ((i / 9) % 2 | 0)) * ((inner - 32) / 9), y: BEAKER.water + 22 + Math.floor(i / 9) * ((wH - 44) / 5)});
  const dissolved = prog(frame, st[0] + 34, 80);
  // sand: grains fall to the right beaker's floor and pile up; stirring later lifts them in a swirl
  const stir = at(frame, st[4], 40);
  const grains = Array.from({length: 46}, (_, i) => {
    const t0 = st[1] + 4 + i * 2.2, gx = R + 22 + hash(i + 3) * (inner - 44), ground = BEAKER.bottom - 10 - hash(i + 11) * 26 - (1 - Math.abs(gx - BX[1]) / (inner / 2)) * 12;
    const fall = prog(frame, t0, 36 + hash(i) * 12);
    const a = frame / 9 + i, sw = stir * (0.5 + 0.5 * Math.sin(a * 0.5));
    // stirred grains stay inside the glass and below the water surface
    const lift = stir * (40 + 150 * hash(i + 5)) * sw;
    return {i, x: Math.min(R + inner - 12, Math.max(R + 12, gx + stir * 70 * Math.sin(a))), y: Math.max(BEAKER.water + 14, mix(60, ground, ease.inQuad(fall)) - lift), fall};
  });
  const cloudy = at(frame, st[4] + 10, 70);
  const hi = at(frame, st[3], 24);
  const view = ease.outBack(prog(frame, st[3] + 20, 24));
  const spoon = at(frame, st[0] - 6, 14) * (1 - prog(frame, st[0] + 60, 16));
  return (
    <g>
      <rect width={SW} height={SH} fill={C.tealSoft} />
      <g transform={cam}>
        <rect x={-500} y={BEAKER.bottom} width={SW + 1000} height={SH - BEAKER.bottom + 120} fill={C.paperDeep} /><rect x={-500} y={BEAKER.bottom} width={SW + 1000} height={8} fill={C.ink} opacity={0.25} />
        {/* shelf with lab glassware, so the scene reads as a laboratory */}
        <g opacity={0.55}>
          <rect x={60} y={196} width={260} height={8} fill={C.inkSoft} /><rect x={1420} y={196} width={260} height={8} fill={C.inkSoft} />
          <path d="M120,196 L120,150 L98,110 L98,96 L142,96 L142,110 L120,150" fill={C.white} stroke={C.ink} strokeWidth={4} transform="translate(30 0)" />
          <path d="M120,196 L96,140 L144,140 Z" fill={C.amberSoft} stroke={C.ink} strokeWidth={4} transform="translate(120 0)" />
          {[0, 1, 2].map((k) => <rect key={k} x={1450 + k * 62} y={110} width={26} height={86} rx={13} fill={[C.indigoSoft, C.redSoft, C.greenSoft][k]} stroke={C.ink} strokeWidth={4} />)}
        </g>
        <g opacity={intro}>
          {/* water */}
          <rect x={L} y={BEAKER.water} width={inner} height={wH} fill={C.indigoSoft} opacity={0.85} />
          <rect x={R} y={BEAKER.water} width={inner} height={wH} fill={C.indigoSoft} opacity={0.85} />
          <rect x={R} y={BEAKER.water} width={inner} height={wH} fill={C.amber} opacity={0.0 + 0.5 * cloudy} />
          {dots.map((d) => <circle key={d.i} cx={d.x + Math.sin(frame / 20 + d.i) * 3} cy={d.y + Math.cos(frame / 24 + d.i) * 3} r={4} fill={C.white} stroke={C.indigo} strokeWidth={1.5} opacity={dissolved * 0.95} />)}
          <Beaker x={BX[0]} /><Beaker x={BX[1]} />
        </g>
        {sugar.map((s) => <rect key={s.i} x={s.x - 8 * (1 - s.dissolve)} y={s.y - 8 * (1 - s.dissolve)} width={16 * (1 - s.dissolve)} height={16 * (1 - s.dissolve)} rx={2} fill={C.white} stroke={C.ink} strokeWidth={2.5} opacity={s.fall > 0 ? 1 - s.dissolve : 0} transform={`rotate(${frame * 5 + s.i * 30} ${s.x} ${s.y})`} />)}
        {grains.map((g) => <circle key={g.i} cx={g.x} cy={g.y} r={6.5} fill={C.inkSoft} stroke={C.ink} strokeWidth={1.5} opacity={g.fall > 0 ? 1 : 0} />)}
        <g opacity={spoon} transform={`translate(${BX[0] + 40} ${60 - 30 * (1 - spoon)}) rotate(-28)`}><ellipse rx={34} ry={20} fill={C.white} stroke={C.ink} strokeWidth={5} /><rect x={20} y={-5} width={110} height={11} rx={5} fill={C.ink} /></g>
        {/* the first and the last sip of the sugar water */}
        <g opacity={hi}>
          {[{y: BEAKER.water + 14, t: 'First sip: sweet'}, {y: BEAKER.bottom - 24, t: 'Last sip: sweet'}].map((m, i) => (
            <g key={i}><line x1={L - 22} y1={m.y} x2={L - 4} y2={m.y} stroke={C.red} strokeWidth={6} strokeLinecap="round" /><polygon points="0,-10 18,0 0,10" fill={C.red} transform={`translate(${L - 4} ${m.y})`} /><Label x={L - 34} y={m.y} text={m.t} anchor="end" color={C.red} size={24} p={hi} /></g>
          ))}
        </g>
      </g>
      {/* particle view: what the particles of each mixture are doing */}
      <g transform={`translate(${BX[0]} 70) scale(${view * 0.86})`}>
        <circle r={66} fill={C.white} stroke={C.indigo} strokeWidth={6} />
        {Array.from({length: 25}, (_, i) => <circle key={i} cx={-44 + (i % 5) * 22 + Math.sin(frame / 12 + i) * 3} cy={-44 + Math.floor(i / 5) * 22 + Math.cos(frame / 14 + i) * 3} r={4.5} fill={C.indigo} />)}
        <Label x={150} y={0} text="Evenly spread" color={C.indigo} size={25} anchor="start" />
      </g>
      <g transform={`translate(${BX[1]} 70) scale(${view * 0.86})`}>
        <circle r={66} fill={C.white} stroke={C.red} strokeWidth={6} />
        {Array.from({length: 18}, (_, i) => <circle key={i} cx={(i < 9 ? -26 : 24) + Math.sin(i * 2.1) * 20} cy={(i < 9 ? 22 : -14) + Math.cos(i * 1.7) * 20} r={7.5} fill={C.inkSoft} />)}
        <Label x={150} y={0} text="Clumps settle" color={C.red} size={25} anchor="start" />
      </g>
    </g>
  );
};

// ---- Fallback: the topic's own words as a connected map, used when no picture family names the topic --------------------------------------------
export const ConceptMapHero: React.FC<HeroProps & {title: string; nodes: string[]; main: string; soft: string}> = ({frame, st, title, nodes, main, soft}) => {
  const items = nodes.filter((n) => n.trim() !== '').slice(0, 5);
  const cx = SW / 2, cy = 262;
  const centre = ease.outBack(prog(frame, 6, 26));
  const place = (i: number, n: number) => { const a = -Math.PI / 2 + ((i + 0.5) / n) * Math.PI * 2 - Math.PI / n * 0; return {x: cx + Math.cos(a) * 560, y: cy + Math.sin(a) * 190}; };
  const size = title.length > 34 ? 34 : 42;
  return (
    <g>
      <rect width={SW} height={SH} fill={soft} />
      {items.map((t, i) => {
        const p = place(i, items.length), s = st[Math.min(4, i)], k = at(frame, s, 24), kk = ease.outBack(prog(frame, s + 8, 22)), wob = Math.sin(frame / 30 + i) * 5;
        const w = Math.min(420, t.length * 20 + 70);
        return (
          <g key={i}>
            <line x1={cx} y1={cy} x2={mix(cx, p.x, k)} y2={mix(cy, p.y + wob, k)} stroke={main} strokeWidth={5} strokeDasharray="4 10" strokeLinecap="round" />
            <g transform={`translate(${p.x} ${p.y + wob}) scale(${Math.max(0.001, kk)})`}>
              <rect x={-w / 2} y={-42} width={w} height={84} rx={26} fill={C.white} stroke={main} strokeWidth={4} />
              <circle cx={-w / 2 + 38} cy={0} r={20} fill={main} /><text x={-w / 2 + 38} y={9} textAnchor="middle" fontFamily={FONT_SANS} fontSize={26} fontWeight={800} fill={C.white}>{i + 1}</text>
              <text x={-w / 2 + 70} y={9} fontFamily={FONT_SANS} fontSize={t.length > 26 ? 24 : 28} fontWeight={700} fill={C.ink}>{t.length > 30 ? `${t.slice(0, 29)}…` : t}</text>
            </g>
          </g>
        );
      })}
      <g transform={`translate(${cx} ${cy}) scale(${Math.max(0.001, centre)})`}>
        <rect x={-250} y={-72} width={500} height={144} rx={38} fill={main} />
        <foreignObject x={-230} y={-60} width={460} height={120}><div style={{height: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontFamily: FONT_SANS, fontWeight: 800, fontSize: size, lineHeight: 1.15, color: C.white}}>{title}</div></foreignObject>
      </g>
    </g>
  );
};
