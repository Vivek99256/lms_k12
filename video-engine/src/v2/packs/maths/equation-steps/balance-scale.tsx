// A balance scale for a chain of equations: both pans always weigh the same, and each step takes the same blocks off (or puts them on) both sides.
import React from 'react';
import {STACKS} from '../../../fonts.ts';
import type {Surface} from '../../../theme.tsx';
import {accent, clamp01} from '../common.ts';
import type {Rect} from '../fraction-model/fraction-model-layout.ts';
import type {BalanceState, Pan} from './balance-model.ts';

type Props = {states: BalanceState[]; stepP: (k: number) => number; variable: string; rect: Rect; s: Surface};

export const BalanceScale: React.FC<Props> = ({states, stepP, variable, rect, s}) => {
  let cur = 0;
  for (let k = 0; k < states.length; k++) if (stepP(k) > 0.001) cur = k;
  const nextP = cur + 1 < states.length ? stepP(cur + 1) : 0;
  const now = states[cur], next = states[Math.min(cur + 1, states.length - 1)];
  const cx = rect.x + rect.w / 2;
  const beamHalf = rect.w * 0.42;
  const beamY = rect.y + rect.h * 0.3;
  const panW = rect.w * 0.36;
  const bs = Math.max(20, Math.min(panW / 5.4, rect.h * 0.1));
  const cols = Math.max(2, Math.floor(panW / (bs * 1.15)));
  const panY = beamY + rect.h * 0.52;
  const colX = accent(s, 0), colO = accent(s, 1);

  const blocks = (pan: Pan, panNext: Pan, centreX: number) => {
    const items: {kind: 'x' | 'one'; i: number; fade: number}[] = [];
    const total = (kind: 'x' | 'one', a: number, b: number) => {
      for (let i = 0; i < Math.max(a, b); i++) items.push({kind, i, fade: i < a ? (i < b ? 1 : 1 - nextP) : nextP});
    };
    total('x', pan.x, panNext.x);
    total('one', pan.ones, panNext.ones);
    return items.map((it, n) => {
      const col = n % cols, row = Math.floor(n / cols);
      const size = it.kind === 'x' ? bs * 1.1 : bs * 0.8;
      const x = centreX - panW / 2 + 8 + col * bs * 1.15 + (bs * 1.1 - size) / 2;
      const y = panY - 6 - (row + 1) * bs * 1.15 + (bs * 1.1 - size);
      return (
        <g key={`${it.kind}${it.i}`} opacity={clamp01(it.fade)}>
          <rect x={x} y={y} width={size} height={size} rx={6} fill={it.kind === 'x' ? colX.solid : colO.solid} />
          {it.kind === 'x' ? <text x={x + size / 2} y={y + size * 0.72} fontSize={size * 0.7} fontStyle="italic" textAnchor="middle" fill={s.bg} fontFamily={STACKS.ui}>{variable}</text> : null}
        </g>
      );
    });
  };
  const lx = cx - beamHalf * 0.78, rx = cx + beamHalf * 0.78;
  const pan = (centreX: number) => (
    <g>
      <line x1={centreX - panW * 0.45} y1={panY} x2={centreX} y2={beamY} stroke={s.line} strokeWidth={3} />
      <line x1={centreX + panW * 0.45} y1={panY} x2={centreX} y2={beamY} stroke={s.line} strokeWidth={3} />
      <rect x={centreX - panW / 2} y={panY} width={panW} height={12} rx={6} fill={s.ink} />
    </g>
  );
  return (
    <g>
      <polygon points={`${cx},${beamY} ${cx - rect.w * 0.07},${rect.y + rect.h * 0.96} ${cx + rect.w * 0.07},${rect.y + rect.h * 0.96}`} fill={s.faint} stroke={s.line} strokeWidth={3} />
      <line x1={cx - beamHalf} y1={beamY} x2={cx + beamHalf} y2={beamY} stroke={s.ink} strokeWidth={8} strokeLinecap="round" />
      {pan(lx)}{pan(rx)}
      {blocks(now.left, next.left, lx)}
      {blocks(now.right, next.right, rx)}
      <circle cx={cx} cy={beamY} r={11} fill={s.ink} />
    </g>
  );
};
