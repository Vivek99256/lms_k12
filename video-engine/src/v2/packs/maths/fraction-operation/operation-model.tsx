// The picture half of maths.fraction_operation: three bars (first fraction, second fraction, result) drawn to the same scale. The bars split into equal
// parts when the denominators are made equal, the result bar is built from the parts, and parts cancel out or merge when the sum simplifies.
import React from 'react';
import type {PanelTime} from '../../../panel-time.ts';
import type {Surface} from '../../../theme.tsx';
import type {At} from '../../../types.ts';
import {fracText, operandText, type FractionOpPlan} from '../../../maths-core.ts';
import {accent, clamp01} from '../common.ts';
import {barParts} from '../fraction-model/fraction-model-layout.ts';
import type {Rect} from '../fraction-model/fraction-model-layout.ts';
import {TypedInk} from '../typeset/ink-view.tsx';
import {layoutExpression} from '../typeset/typeset-layout.ts';
import {mixedText} from './fraction-script.ts';

export type ModelTiming = {at: (id: 'problem' | 'improper' | 'common' | 'combine' | 'simplify' | 'mixed') => At | undefined; start: (id: 'problem' | 'improper' | 'common' | 'combine' | 'simplify' | 'mixed') => number; has: (id: string) => boolean};

export function modelWholes(plan: FractionOpPlan): number {
  return Math.max(1, Math.ceil(Math.max(plan.aImp.n / plan.aImp.d, plan.bImp.n / plan.bImp.d, plan.result.n / plan.result.d) - 1e-9));
}

type Props = {plan: FractionOpPlan; rect: Rect; s: Surface; time: PanelTime; timing: ModelTiming; mixedResult: boolean};

export const OperationModel: React.FC<Props> = ({plan, rect, s, time, timing, mixedResult}) => {
  const W = modelWholes(plan);
  const pitch = rect.h / 3;
  const barH = Math.min(pitch * 0.5, 96);
  const labelSize = Math.max(34, Math.min(barH * 0.62, pitch * 0.34, 60));
  const candidates = [operandText(plan.a), fracText(plan.aImp), fracText(plan.aConv), operandText(plan.b), fracText(plan.bImp), fracText(plan.bConv), fracText(plan.combined), fracText(plan.result), plan.mixed ? mixedText(plan.mixed) : ''];
  const labelW = Math.max(...candidates.filter(Boolean).map((c) => layoutExpression(c, {size: labelSize}).width)) + 28;
  const lineW = 2.5;
  const bx = rect.x + labelW, bw = Math.max(40, rect.w - labelW);
  const gapW = Math.max(10, bw * 0.03);
  const rowY = (i: number) => rect.y + i * pitch + (pitch - barH) / 2;
  const colA = accent(s, 0), colB = accent(s, 1);

  const prog = (id: 'problem' | 'improper' | 'common' | 'combine' | 'simplify' | 'mixed', ms: number) => time.progress(timing.at(id), ms, {fallbackMs: timing.start(id)});
  const stag = (id: 'problem' | 'combine', i: number, gap: number, ms: number) => time.stagger(timing.at(id), i, gap, ms, {fallbackMs: timing.start(id)});
  const pProblem = prog('problem', 650);
  const pCommon = timing.has('common') ? prog('common', 900) : 0;
  const pCombine = prog('combine', 500);
  const pSimplify = timing.has('simplify') ? prog('simplify', 900) : 0;

  const dividers = (area: Rect, d: number, keep: (m: number) => number, o: number) => {
    const geo = barParts(area, d, W, gapW);
    const out: React.ReactNode[] = [];
    geo.parts.forEach((r, i) => { const m = i % d; if (m === 0) return; out.push(<line key={i} x1={r.x} x2={r.x} y1={r.y} y2={r.y + r.h * clamp01(o)} stroke={s.ink} strokeWidth={lineW * 0.7} opacity={keep(m)} />); });
    geo.wholes.forEach((r, i) => out.push(<rect key={`w${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={s.ink} strokeWidth={lineW} opacity={clamp01(o * 3)} />));
    return out;
  };

  // one operand row: shading on its own parts, then extra dividers when the parts are split to the common denominator
  const operandRow = (i: number, frac: {n: number; d: number}, conv: {n: number; d: number}, color: {solid: string; soft: string}, textBefore: string, textImproper: string) => {
    const area: Rect = {x: bx, y: rowY(i), w: bw, h: barH};
    const own = barParts(area, frac.d, W, gapW);
    const fine = barParts(area, conv.d, W, gapW);
    const extra = conv.d === frac.d ? [] : fine.parts.map((r, k) => ({r, k})).filter(({k}) => (k % conv.d) % (conv.d / frac.d) !== 0 && (k % conv.d) !== 0);
    const showImproper = timing.has('improper') ? prog('improper', 600) : 0;
    const showConv = timing.has('common') ? pCommon : 0;
    const lab = (text: string, o: number, key: string) => { const l = layoutExpression(text, {size: labelSize}); return o > 0.01 ? <g key={key} transform={`translate(${rect.x + (labelW - 28 - l.width) / 2},${area.y + barH / 2 - l.height / 2})`}><TypedInk layout={l} ink={color.solid} reveal={() => o} /></g> : null; };
    const next0 = timing.has('improper') ? showImproper : showConv;
    const l0 = clamp01(pProblem * 2) * (1 - next0), l1 = showImproper * (1 - showConv), l2 = showConv;
    return (
      <g key={`op${i}`}>
        {own.parts.map((r, k) => (k < frac.n ? <rect key={`f${k}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={color.solid} opacity={stag('problem', k, 140, 320) * 0.95} /> : null))}
        {dividers(area, frac.d, () => 1, pProblem)}
        {extra.map(({r, k}) => <line key={`x${k}`} x1={r.x} x2={r.x} y1={r.y} y2={r.y + r.h * clamp01(pCommon * 1.3 - (k / fine.parts.length) * 0.3)} stroke={s.inkSoft} strokeWidth={lineW * 0.55} strokeDasharray="6 5" />)}
        {lab(textBefore, l0, 'a')}{timing.has('improper') ? lab(textImproper, l1, 'b') : null}{timing.has('common') ? lab(fracText(conv), l2, 'c') : null}
      </g>
    );
  };

  const resArea: Rect = {x: bx, y: rowY(2), w: bw, h: barH};
  const res = barParts(resArea, plan.lcd, W, gapW);
  const aN = plan.aConv.n, bN = plan.bConv.n;
  const subtract = plan.op === '-';
  const keepLine = (m: number) => (m % plan.simplifyBy === 0 ? 1 : 1 - pSimplify);
  const resParts: React.ReactNode[] = [];
  res.parts.forEach((r, j) => {
    let colour: string | null = null; let removed = false; let order = j;
    if (!subtract) { if (j < aN) colour = colA.solid; else if (j < aN + bN) colour = colB.solid; }
    else if (j < aN) { colour = colA.solid; if (j >= aN - bN) { removed = true; order = aN + (j - (aN - bN)); } }
    if (!colour) return;
    const pj = stag('combine', order, 110, 320);
    const crossP = removed ? clamp01(stag('combine', order, 110, 320)) : 0;
    const dy = (1 - pj) * -pitch * 0.35;
    resParts.push(
      <g key={`r${j}`} transform={`translate(0,${dy})`} opacity={pj}>
        <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={removed ? 'none' : colour} stroke={removed ? colB.solid : 'none'} strokeWidth={lineW} strokeDasharray={removed ? '8 6' : undefined} />
        {removed ? <><line x1={r.x + 4} y1={r.y + 4} x2={r.x + r.w - 4} y2={r.y + r.h - 4} stroke={colB.solid} strokeWidth={lineW * 1.2} opacity={crossP} /><line x1={r.x + r.w - 4} y1={r.y + 4} x2={r.x + 4} y2={r.y + r.h - 4} stroke={colB.solid} strokeWidth={lineW * 1.2} opacity={crossP} /></> : null}
      </g>,
    );
  });
  const resultLabel = (text: string, o: number, key: string) => { const l = layoutExpression(text, {size: labelSize}); return o > 0.01 ? <g key={key} transform={`translate(${rect.x + (labelW - 28 - l.width) / 2},${resArea.y + barH / 2 - l.height / 2})`}><TypedInk layout={l} ink={s.ink} reveal={() => o} /></g> : null; };
  const pMixed = timing.has('mixed') ? prog('mixed', 600) : 0;
  const rl0 = pCombine * (1 - (plan.simplifyBy > 1 ? pSimplify : pMixed)), rl1 = pSimplify * (1 - pMixed), rl2 = pMixed;
  const opSign = (text: string, y: number, o: number) => { const l = layoutExpression(text, {size: Math.max(32, labelSize * 0.8)}); return <g transform={`translate(${bx},${y - l.height / 2})`}><TypedInk layout={l} ink={s.inkSoft} reveal={() => o} /></g>; };
  void mixedResult;
  return (
    <g>
      {operandRow(0, plan.aImp, plan.aConv, colA, operandText(plan.a), fracText(plan.aImp))}
      {operandRow(1, plan.bImp, plan.bConv, colB, operandText(plan.b), fracText(plan.bImp))}
      {opSign(plan.op === '+' ? '+' : '−', rowY(1) - (pitch - barH) / 2, clamp01(pProblem * 2))}
      <line x1={rect.x} x2={rect.x + rect.w} y1={rect.y + 2 * pitch + 2} y2={rect.y + 2 * pitch + 2} stroke={s.line} strokeWidth={2} opacity={pCombine} />
      <g opacity={pCombine}>{dividers(resArea, plan.lcd, keepLine, 1)}</g>
      {resParts}
      {resultLabel(fracText(plan.combined), rl0, 'r0')}
      {plan.simplifyBy > 1 ? resultLabel(fracText(plan.result), rl1, 'r1') : null}
      {plan.mixed && timing.has('mixed') ? resultLabel(mixedText(plan.mixed), rl2, 'r2') : null}
    </g>
  );
};
