// Biology introductions: one cell dividing into tissues, organs and a system; and the inside of a cell. Frame-driven SVG.
import React from 'react';
import {C, FONT_SANS} from '../lib/theme';
import {ease, prog} from '../lib/anim';
import {HeroProps, Label, SH, SW, at, cameraAt, hash, mix} from './common';

const GROUP_STAGES = ['Cell', 'Tissue', 'Organ', 'Organ system'];
const TISSUES = [{name: 'Protection', c: C.indigo}, {name: 'Movement', c: C.red}, {name: 'Signalling', c: C.amber}, {name: 'Support', c: C.teal}];

// 16 final cells; cell i descends from group floor(i / 2^(4-g)) at generation g, so the first split pairs neighbours of a 4x4 block.
const gridOf = (i: number) => ({col: (i & 1) + 2 * ((i >> 2) & 1), row: ((i >> 1) & 1) + 2 * ((i >> 3) & 1)});

export const TissueHero: React.FC<HeroProps> = ({frame, st}) => {
  const cx = 720, cy = 266;
  const tissueP = at(frame, st[1], 36), organP = at(frame, st[2], 44), callP = at(frame, st[3], 26);
  const spacing = mix(122, 106, tissueP);
  const finalPos = (i: number) => { const g = gridOf(i); return {x: (g.col - 1.5) * spacing, y: (g.row - 1.5) * spacing}; };
  const centroid = (i: number, gen: number) => {
    const size = 2 ** (4 - gen), first = Math.floor(i / size) * size;
    let sx = 0, sy = 0;
    for (let k = first; k < first + size; k++) { const p = finalPos(k); sx += p.x; sy += p.y; }
    return {x: sx / size, y: sy / size};
  };
  // the single cell is shown for the first sentence; the four divisions then spread over the rest of the opening phase
  const d0 = st[0] + Math.max(40, Math.round((st[1] - st[0]) * 0.3));
  const dgap = Math.max(34, (st[1] - d0 - 30) / 4);
  let gf = 0;
  for (let d = 1; d <= 4; d++) gf += at(frame, d0 + (d - 1) * dgap, 32);
  const g0 = Math.min(3, Math.floor(gf)), fr = gf - g0;
  const radius = (g: number) => 190 * Math.pow(50 / 190, g / 4);
  const rad = mix(radius(g0), radius(Math.min(4, g0 + 1)), fr) * mix(1, 0.97, tissueP);
  const shrink = mix(1, 0.78, organP);
  const intro = at(frame, 0, 26);
  const chips = [st[0] + 10, st[1], st[2], st[3]];
  const pulse = prog(frame, st[4] + 30, 80);
  const sys = ease.outBack(prog(frame, st[4], 26)), sysO = Math.min(1, sys);
  const labelX = cx - 300;
  const organs = [{x: 1100, y: 140, c: C.amber, soft: C.amberSoft}, {x: 1100, y: 392, c: C.teal, soft: C.tealSoft}];
  return (
    <g>
      <rect width={SW} height={SH} fill={C.paperDeep} />
      <g opacity={0.35}>{Array.from({length: 30}, (_, i) => <circle key={i} cx={hash(i) * SW} cy={hash(i + 40) * SH} r={5 + hash(i + 90) * 12} fill={C.white} />)}</g>
      {/* organ system: the organ joins two more organs through connecting tubes */}
      <g opacity={sysO}>
        <ellipse cx={900} cy={cy} rx={372} ry={236} fill="none" stroke={C.teal} strokeWidth={5} strokeDasharray="4 12" strokeLinecap="round" />
        {organs.map((o, i) => (
          <g key={i}>
            <path d={`M${cx + 190 * shrink},${cy} C${cx + 330},${cy} ${o.x - 240},${o.y} ${o.x - 78},${o.y}`} fill="none" stroke={o.c} strokeWidth={9} strokeLinecap="round" opacity={0.8} />
            <g transform={`translate(${o.x} ${o.y}) scale(${Math.max(0.001, sys)})`}>
              <rect x={-78} y={-60} width={156} height={120} rx={58} fill={o.soft} stroke={o.c} strokeWidth={6} />
              {[0, 1, 2, 3, 4, 5].map((k) => <circle key={k} cx={-42 + (k % 3) * 42} cy={-20 + Math.floor(k / 3) * 42} r={13} fill={o.c} opacity={0.55} />)}
            </g>
          </g>
        ))}
        <Label x={900} y={cy - 236} text="Organ system" color={C.teal} size={28} p={sysO} />
      </g>
      <g transform={`translate(${cx} ${cy})`} opacity={intro}>
        <rect x={-228 * shrink} y={-262 * shrink} width={456 * shrink} height={524 * shrink} rx={200 * shrink} fill={C.redSoft} opacity={0.55 * organP} stroke={C.red} strokeWidth={5} strokeDasharray="14 10" />
        {Array.from({length: 16}, (_, i) => {
          const a = centroid(i, g0), b = centroid(i, Math.min(4, g0 + 1));
          const x = mix(a.x, b.x, fr) * shrink, y = mix(a.y, b.y, fr) * shrink, t = TISSUES[gridOf(i).row];
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={rad * shrink} fill={C.greenSoft} stroke={C.green} strokeWidth={4} />
              <circle cx={x} cy={y} r={rad * shrink} fill={t.c} opacity={0.62 * tissueP} />
              <circle cx={x + rad * shrink * 0.12} cy={y - rad * shrink * 0.08} r={rad * shrink * 0.38} fill={C.white} opacity={0.75} stroke={C.ink} strokeWidth={2} />
            </g>
          );
        })}
      </g>
      {/* what each layer does, pointing from the left */}
      {TISSUES.map((t, r) => {
        const y = cy + (r - 1.5) * spacing * shrink, p = ease.outCubic(prog(frame, st[3] + r * 8, 18));
        return <g key={t.name} opacity={p * callP * (1 - 0.4 * sysO)}><line x1={labelX + 14} y1={y} x2={cx - 1.5 * spacing * shrink - rad * shrink - 6} y2={y} stroke={t.c} strokeWidth={4} strokeDasharray="6 8" /><Label x={labelX} y={y} text={t.name} color={t.c} size={25} anchor="end" p={p} /></g>;
      })}
      {/* the hierarchy: cell > tissue > organ > organ system, each named as it is spoken */}
      <g transform="translate(1300 0)">
        {GROUP_STAGES.map((s, i) => {
          const p = ease.outBack(prog(frame, chips[i], 22)), y = 66 + i * 124, on = pulse > 0 && Math.floor(pulse * 4) === i;
          return (
            <g key={s} opacity={Math.min(1, p)} transform={`translate(${(1 - Math.min(1, p)) * 60} 0)`}>
              {i > 0 ? <g opacity={Math.min(1, prog(frame, chips[i] - 4, 14))}><line x1={190} y1={y - 90} x2={190} y2={y - 48} stroke={C.ink} strokeWidth={5} /><polygon points="-10,0 10,0 0,14" fill={C.ink} transform={`translate(190 ${y - 48})`} /></g> : null}
              <rect x={0} y={y - 32} width={380} height={64} rx={20} fill={on ? C.amberSoft : C.white} stroke={on ? C.amber : C.indigo} strokeWidth={on ? 5 : 3} />
              <circle cx={38} cy={y} r={17} fill={[C.green, C.indigo, C.red, C.teal][i]} />
              <text x={70} y={y + 11} fontFamily={FONT_SANS} fontSize={32} fontWeight={800} fill={C.ink}>{s}</text>
            </g>
          );
        })}
      </g>
    </g>
  );
};

const ORGANELLES = [
  {name: 'Cell membrane', x: 340, y: 200, lx: 1130, ly: 90, c: C.green},
  {name: 'Nucleus', x: 560, y: 250, lx: 1130, ly: 190, c: C.indigo},
  {name: 'Mitochondria', x: 760, y: 330, lx: 1130, ly: 290, c: C.red},
  {name: 'Vacuole', x: 790, y: 196, lx: 1130, ly: 390, c: C.teal},
  {name: 'Cytoplasm', x: 440, y: 380, lx: 1130, ly: 490, c: C.amber},
];

export const CellHero: React.FC<HeroProps> = ({frame, st}) => {
  const cx = 600, cy = 270;
  const cam = cameraAt(frame, st, [{x: 864, y: 270, z: 1}, {x: 720, y: 262, z: 1.05}, {x: 760, y: 290, z: 1.07}, {x: 760, y: 280, z: 1.04}, {x: 864, y: 270, z: 1}]);
  const intro = at(frame, 0, 30);
  const drift = (i: number, ax: number, ay: number) => ({x: Math.sin(frame / (46 + i * 9) + i) * ax, y: Math.cos(frame / (52 + i * 7) + i * 2) * ay});
  return (
    <g>
      <rect width={SW} height={SH} fill={C.paperDeep} />
      <g transform={cam}>
        <g transform={`translate(${cx} ${cy}) scale(${mix(0.86, 1, intro)}) translate(${-cx} ${-cy})`} opacity={intro}>
          <ellipse cx={cx} cy={cy} rx={330} ry={206} fill={C.greenSoft} stroke={C.green} strokeWidth={12} />
          <ellipse cx={cx} cy={cy} rx={316} ry={193} fill="none" stroke={C.green} strokeWidth={3} opacity={0.6} />
          {Array.from({length: 34}, (_, i) => { const d = drift(i, 7, 6); return <circle key={i} cx={cx - 270 + hash(i) * 540 + d.x} cy={cy - 150 + hash(i + 30) * 300 + d.y} r={3 + hash(i + 60) * 4} fill={C.green} opacity={0.35} />; })}
          <path d={`M${cx - 120},${cy + 120} q30,-40 60,0 t60,0 t60,0 t60,0`} fill="none" stroke={C.amber} strokeWidth={7} strokeLinecap="round" />
          <g transform={`translate(${ORGANELLES[1].x + drift(1, 3, 3).x} ${ORGANELLES[1].y + drift(1, 3, 3).y})`}><circle r={84} fill={C.indigoSoft} stroke={C.indigo} strokeWidth={7} /><circle cx={-14} cy={-6} r={28} fill={C.indigo} /><circle cx={30} cy={26} r={9} fill={C.indigo} opacity={0.6} /></g>
          {[0, 1].map((i) => { const d = drift(i + 2, 14, 10); return <g key={i} transform={`translate(${(i === 0 ? ORGANELLES[2].x : 400) + d.x} ${(i === 0 ? ORGANELLES[2].y : 340) + d.y}) rotate(${-20 + i * 55})`}><rect x={-52} y={-26} width={104} height={52} rx={26} fill={C.redSoft} stroke={C.red} strokeWidth={6} /><path d="M-34,0 q10,-16 20,0 t20,0 t20,0" fill="none" stroke={C.red} strokeWidth={5} /></g>; })}
          <g transform={`translate(${ORGANELLES[3].x + drift(5, 4, 4).x} ${ORGANELLES[3].y + drift(5, 4, 4).y})`}><ellipse rx={74} ry={56} fill={C.tealSoft} stroke={C.teal} strokeWidth={6} /></g>
        </g>
        {ORGANELLES.map((o, i) => <circle key={o.name} cx={o.x} cy={o.y} r={(i === 1 ? 104 : i === 0 ? 24 : 70) + 5 * Math.sin(frame / 6 + i)} fill="none" stroke={o.c} strokeWidth={6} opacity={prog(frame, st[Math.min(4, i)] + 8, 10) * (1 - prog(frame, st[Math.min(4, i)] + 110, 40))} />)}
      </g>
      {ORGANELLES.map((o, i) => {
        const p = ease.outBack(prog(frame, st[Math.min(4, i)] + (i === 4 ? 40 : 0), 20)), pp = Math.min(1, p);
        return (
          <g key={o.name} opacity={pp}>
            <Label x={o.lx} y={o.ly} text={o.name} color={o.c} size={32} anchor="start" p={pp} />
          </g>
        );
      })}
    </g>
  );
};
