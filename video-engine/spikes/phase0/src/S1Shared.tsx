import React from 'react';
import {AbsoluteFill} from 'remotion';
// Relative imports that leave the Remotion project: the Next.js app's own lib, a new pure module, and a package folder with package.json.
import {layoutGroups, multiplesUpTo} from '../../../../lib/prayogshala/mathrules';
import {evaluate} from '../../../../lib/prayogshala/expr';
import {q, add, mul, toString as qs} from '../shared-sample/rational';
import {lcm, packageName} from '../pkg-sample';
import {FONT_SANS, PAPER} from './tokens';

export const S1Shared: React.FC = () => {
  const g = layoutGroups(14, 4, 700);
  const mult = multiplesUpTo(6, 40);
  const ev = evaluate('(3+4)*2/7 + abs(-5)', {});
  const r1 = add(q(3, 8), q(-5, 7));
  const r2 = mul(q(-3, 4), add(q(2, 3), q(-5, 6)));
  const row = (k: string, v: string) => (
    <div style={{display: 'flex', gap: 24, fontSize: 34, margin: '10px 0'}}><span style={{width: 520, color: PAPER.soft}}>{k}</span><span style={{fontWeight: 700, fontVariantNumeric: 'tabular-nums'}}>{v}</span></div>
  );
  return (
    <AbsoluteFill style={{background: PAPER.bg, color: PAPER.ink, fontFamily: FONT_SANS, padding: 80}}>
      <div style={{fontSize: 54, fontWeight: 700, marginBottom: 30}}>S1 · shared code imported from outside video-engine</div>
      {row('lib/prayogshala/mathrules.ts  layoutGroups(14,4)', `${g.groups} groups, ${g.leftover} left over`)}
      {row('lib/prayogshala/mathrules.ts  multiplesUpTo(6,40)', mult.join(', '))}
      {row('lib/prayogshala/expr.ts  evaluate("(3+4)*2/7 + abs(-5)")', String(ev))}
      {row('shared-sample/rational.ts  3/8 + (−5/7)', qs(r1))}
      {row('shared-sample/rational.ts  −3/4 × (2/3 + −5/6)', qs(r2))}
      {row('pkg-sample (own package.json)  lcm(8,12) / name', `${lcm(8, 12)} / ${packageName}`)}
      <svg width={800} height={300} style={{marginTop: 30}}>
        {g.boxes.map((b, i) => (
          <g key={i}><rect x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke={PAPER.indigo} strokeWidth={2} rx={6} transform="scale(2.2)" />
            {b.dots.map((d, j) => <circle key={j} cx={d.x * 2.2} cy={d.y * 2.2} r={9} fill={PAPER.teal} />)}</g>
        ))}
        {g.loose.map((d, j) => <circle key={'l' + j} cx={d.x * 2.2} cy={d.y * 2.2} r={9} fill={PAPER.amber} />)}
      </svg>
    </AbsoluteFill>
  );
};
