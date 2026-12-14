import React from 'react';
import {useCurrentFrame} from 'remotion';
import {BoardSurface} from './Board';
import {NumberLine, LINE_DARK} from './NumberLine';
import {BarModel, GridModel, MODEL_COL, Pie} from './FractionModels';
import {add, q, toString as qs, type Q} from '../shared-sample/rational';
import {easeInOut, easeOut, prog} from './tokens';
import {Expr, MATH_DARK, tq, op} from './Math';

// the hop example is derived, not typed: -3/4 + 2/3
const A = q(-3, 4), B = q(2, 3), SUM = add(A, B);
if (qs(SUM) !== '\u22121/12') throw new Error('number line example sum');

const sans = 'Inter, sans-serif';
const Caption: React.FC<{x: number; y: number; text: string; opacity?: number; size?: number; color?: string; anchor?: 'start' | 'middle'}> = ({x, y, text, opacity = 1, size = 28, color = '#8FB0A6', anchor = 'start'}) => (
  <text x={x} y={y} fontFamily={sans} fontSize={size} fontWeight={500} fill={color} opacity={opacity} textAnchor={anchor}>{text}</text>
);

/** General number line used twice with different ranges/steps: a hop example (-1..1 by 1/12) and a highlighted interval (0..2 by 1/8). */
export const S4NumberLine: React.FC = () => {
  const frame = useCurrentFrame();
  const eq = easeOut(prog(frame, 150, 16));
  return (
    <BoardSurface surface="green">
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        <Caption x={110} y={96} text="Number line with a tick every 1/12" size={34} />
        <NumberLine min={q(-1)} max={q(1)} step={q(1, 12)} labelEvery={q(1, 4)} extraLabels={[SUM]} x0={170} x1={1750} y={400} frame={frame} start={4} labelSize={34}
          startPoint={{at: A, start: 30}}
          hops={[{from: A, to: B.n ? add(A, B) : A, start: 70, dur: 50, label: B, lift: 150}]}
          answer={{at: SUM, start: 122}} />
        {/* the equation, assembled below the line */}
        <foreignObject x={0} y={530} width={1920} height={150}>
          <div style={{display: 'flex', justifyContent: 'center', opacity: eq, transform: `translateY(${(1 - eq) * 10}px)`}}>
            <Expr toks={[...tq(A), op('+'), ...tq(B), op('='), ...tq(SUM)]} size={76} th={MATH_DARK} />
          </div>
        </foreignObject>
        <Caption x={110} y={740} text="Interval with a tick every 1/8: from 3/8 (included) up to 5/4 (not included)" size={34} />
        <NumberLine min={q(0)} max={q(2)} step={q(1, 8)} labelEvery={q(1, 4)} extraLabels={[]} x0={170} x1={1750} y={890} frame={frame} start={20} labelSize={28}
          interval={{from: q(3, 8), to: q(5, 4), start: 60, label: 'length 7/8', closedFrom: true, closedTo: false}} />
      </svg>
    </BoardSurface>
  );
};

/** Bar model, pie split-and-combine, and grid (area) model, all on beats. */
export const S4Models: React.FC = () => {
  const frame = useCurrentFrame();
  const col = MODEL_COL;
  // beats: 10 bar splits, 40 bar fills, 70 pies appear, 100 pie A splits to sixths, 130 combine, 170 grid columns, 190 grid rows, 215 overlap
  const pieA = prog(frame, 70, 16), pieB = prog(frame, 78, 16);
  const resplit = easeInOut(prog(frame, 100, 18));
  const fly = easeInOut(prog(frame, 130, 28));
  const showEq = easeOut(prog(frame, 128, 14));
  const pieC = easeOut(prog(frame, 128, 14));
  const px = [330, 790, 1250];
  return (
    <BoardSurface surface="green">
      <svg width={1920} height={1080} style={{position: 'absolute', inset: 0}}>
        {/* 1 bar model */}
        <Caption x={110} y={96} text="Bar model: split the whole into 8 equal parts, shade 3" size={32} />
        <BarModel x={110} y={140} w={900} h={86} d={8} n={3} frame={frame} splitStart={10} fillStart={44} color={col.sky} />
        <foreignObject x={1060} y={118} width={400} height={140}><div style={{opacity: easeOut(prog(frame, 70, 14)), display: 'flex', alignItems: 'center', height: 130}}><Expr toks={[{t: 'frac', n: [{t: 'int', v: '3'}], d: [{t: 'int', v: '8'}]}]} size={64} th={MATH_DARK} /></div></foreignObject>
        {/* 2 pies: 1/3 + 1/6 = 1/2 */}
        <Caption x={110} y={360} text="Pie model: 1/3 + 1/6, same-size parts first, then combine" size={32} />
        <g transform="translate(0 20)">
          <Pie cx={px[0]} cy={590} r={150} d={resplit < 0.5 ? 3 : 6} filled={resplit < 0.5 ? [0] : [0, 1]} color={col.sky} explode={0.5 * Math.sin(Math.PI * resplit)} appear={easeOut(pieA)} fillT={1 - fly} />
          <Pie cx={px[1]} cy={590} r={150} d={6} filled={[0]} color={col.yellow} explode={0} appear={easeOut(pieB)} fillT={1 - fly} />
          <Pie cx={px[2]} cy={590} r={150} d={6} filled={[]} color={col.mint} appear={pieC} />
          {/* the three shaded sixths travel into the result pie */}
          {fly > 0 ? [0, 1].map((i) => <FlySector key={'a' + i} from={[px[0], 590]} to={[px[2], 590]} t={fly} i={i} d={6} r={150} color={col.sky} />) : null}
          {fly > 0 ? <FlySector from={[px[1], 590]} to={[px[2], 590]} t={fly} i={2} d={6} r={150} color={col.yellow} srcIndex={0} /> : null}
          {fly >= 1 ? <Pie cx={px[2]} cy={590} r={150} d={6} filled={[0, 1, 2]} color={col.mint} appear={1} /> : null}
          <g opacity={easeOut(prog(frame, 100, 14))}><text x={(px[0] + px[1]) / 2} y={610} textAnchor="middle" fontFamily={sans} fontSize={64} fontWeight={500} fill={col.dim}>+</text></g>
          <g opacity={showEq}><text x={(px[1] + px[2]) / 2} y={610} textAnchor="middle" fontFamily={sans} fontSize={64} fontWeight={500} fill={col.dim}>=</text></g>
        </g>
        <foreignObject x={px[2] - 80} y={810} width={300} height={140}><div style={{opacity: easeOut(prog(frame, 160, 14)), display: 'flex', justifyContent: 'center'}}><Expr toks={[{t: 'frac', n: [{t: 'int', v: '3'}], d: [{t: 'int', v: '6'}]}, op('='), {t: 'frac', n: [{t: 'int', v: '1'}], d: [{t: 'int', v: '2'}]}]} size={60} th={{...MATH_DARK, num: col.mint, den: col.mint, bar: col.mint, op: col.mint}} /></div></foreignObject>
        {/* 3 grid */}
        <Caption x={1500} y={360} text="Area model: 3/4 of 2/3" size={30} />
        <GridModel x={1500} y={430} w={320} h={240} cols={4} rows={3} colsOn={3} rowsOn={2} frame={frame} colStart={175} rowStart={195} overlapStart={220} />
        <foreignObject x={1480} y={700} width={380} height={170}><div style={{opacity: easeOut(prog(frame, 235, 14)), display: 'flex', justifyContent: 'center'}}><Expr toks={[{t: 'frac', n: [{t: 'int', v: '6'}], d: [{t: 'int', v: '12'}]}, op('='), {t: 'frac', n: [{t: 'int', v: '1'}], d: [{t: 'int', v: '2'}]}]} size={58} th={{...MATH_DARK, num: col.mint, den: col.mint, bar: col.mint, op: col.mint}} /></div></foreignObject>
      </svg>
    </BoardSurface>
  );
};

/** One shaded sector travelling from its source pie to slot i of the result pie. */
const FlySector: React.FC<{from: [number, number]; to: [number, number]; t: number; i: number; d: number; r: number; color: string; srcIndex?: number}> = ({from, to, t, i, d, r, color, srcIndex}) => {
  const turn = ((i - (srcIndex ?? i)) * 360) / d; // rotate from the source slot to the destination slot
  const s = srcIndex ?? i;
  const a = (k: number) => -Math.PI / 2 + (k * 2 * Math.PI) / d;
  const path = (cx: number, cy: number, k: number) => `M${cx},${cy} L${cx + r * Math.cos(a(k))},${cy + r * Math.sin(a(k))} A${r},${r} 0 0 1 ${cx + r * Math.cos(a(k + 1))},${cy + r * Math.sin(a(k + 1))} Z`;
  // lift the sector off the pie in an arc so the motion reads as "moved", not "faded"
  const arc = Math.sin(Math.PI * t) * -90;
  const dx = (to[0] - from[0]) * t, dy = (to[1] - from[1]) * t + arc;
  return <g transform={`translate(${dx} ${dy}) rotate(${turn * t} ${from[0]} ${from[1]})`}><path d={path(from[0], from[1], s)} fill={color} stroke="#14302B" strokeWidth={4} strokeLinejoin="round" opacity={1 - Math.max(0, (t - 0.92) / 0.08)} />{void i}</g>;
};
