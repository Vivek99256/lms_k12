import React from 'react';
import type {PanelRenderProps, At} from '../../../types.ts';
import {useSurface} from '../../../theme.tsx';
import {Rational, toNumber} from '../../../maths-core.ts';
import {accent, clamp01, lerp} from '../common.ts';
import {TypedInk} from '../typeset/ink-view.tsx';
import {layoutExpression} from '../typeset/typeset-layout.ts';
import {arcGeometry, arcLevels, jumpText, labelEvery, needsStack, niceStep, rat, tickValues, valueText, type LabelMode} from './number-line-layout.ts';
import type {NumberLineParams} from './number-line.meta.ts';

/** An `At` moved earlier or later where that has a meaning (cue, sentence, beat, after, ms). */
const shift = (at: At | undefined, ms: number): At | undefined => {
  if (!at) return undefined;
  if ('ms' in at) return {ms: at.ms + ms};
  if ('fraction' in at) return at;
  return {...at, offsetMs: (at.offsetMs ?? 0) + ms} as At;
};

export const NumberLine: React.FC<PanelRenderProps<NumberLineParams>> = ({params, time, width, height}) => {
  const s = useSurface();
  const lo = rat(params.min), hi = rat(params.max);
  if (!lo || !hi || !lo.lt(hi)) return null;
  const step = (params.step ? rat(params.step) : null) ?? niceStep(lo, hi);
  const mode: LabelMode | 'none' = params.labels ?? 'auto';
  const pad = Math.max(40, width * 0.06);
  const x0 = pad, x1 = width - pad;
  const labelSize = Math.max(34, Math.min(height * 0.07, 52));
  const baseTicks = tickValues(lo, hi, step);
  const baseLabels = baseTicks.map((t) => (mode === 'none' ? '' : valueText(t, mode)));
  const stacked = needsStack(baseLabels) || (params.zoom ? needsStack([valueText(rat(params.zoom.step) ?? step, mode === 'none' ? 'auto' : mode)]) || (rat(params.zoom.step) !== null && !rat(params.zoom.step)!.isInteger()) : false) || (params.points ?? []).some((pt) => (pt.label ?? '').includes('/'));
  const labelH = mode === 'none' ? 0 : stacked ? labelSize * 2.3 : labelSize * 1.15;
  const distBand = params.distance ? labelH + 70 : 0;
  // Static vertical plan from the unzoomed positions, so the axis never jitters while the scale zooms.
  const jumpLabelSize = Math.max(36, labelSize * 0.95);
  const jumps = (params.jumps ?? []).map((j) => ({j, a: rat(j.from), b: rat(j.to)})).filter((x): x is {j: NonNullable<NumberLineParams['jumps']>[number]; a: Rational; b: Rational} => !!x.a && !!x.b);
  const staticX = (v: Rational) => x0 + (toNumber(v.sub(lo)) / toNumber(hi.sub(lo))) * (x1 - x0);
  const ups = jumps.filter(({j}) => (j.side ?? 'above') === 'above'), downs = jumps.filter(({j}) => j.side === 'below');
  const staticLevels = arcLevels(ups.map(({a, b}) => ({x1: staticX(a), x2: staticX(b)})));
  const jumpLabelH = (text: string) => layoutExpression(text, {size: jumpLabelSize}).height;
  const maxLabelH = Math.max(0, ...jumps.map(({j, a, b}) => jumpLabelH(j.label ?? jumpText(a, b))));
  const levelStep = maxLabelH + 56;
  const baseHOf = (xa: number, xb: number) => Math.max(46, Math.min(Math.abs(xb - xa) * 0.28, height * 0.16));
  const arcTop = Math.max(0, ...ups.map(({a, b}, i) => baseHOf(staticX(a), staticX(b)) + staticLevels[i] * levelStep + maxLabelH + 16));
  const pointLabelTop = (params.points ?? []).some((pt) => pt.label) ? labelSize * 2.3 + 34 : 0;
  const needTop = Math.max(arcTop + 16, pointLabelTop);
  const contentH = needTop + 24 + labelH + 16 + distBand;
  const axisY = Math.max(needTop + 10, (height - contentH) / 2 + needTop);

  // viewport: shows min..max, then zooms to the zoom range
  const zoom = params.zoom;
  const zf = zoom ? rat(zoom.from) : null, zt = zoom ? rat(zoom.to) : null, zs = zoom ? rat(zoom.step) : null;
  const t0 = 1500;
  const tAt = (i: number) => t0 + 900 * i;
  const zoomFallback = tAt((params.points?.length ?? 0) + (params.jumps?.length ?? 0) + (params.intervals?.length ?? 0));
  const zp = zoom && zf && zt ? time.progress(zoom.at, zoom.ms ?? 1600, {easing: 'inOut', fallbackMs: zoomFallback}) : 0;
  const vlo = lerp(toNumber(lo), zf ? toNumber(zf) : toNumber(lo), zp), vhi = lerp(toNumber(hi), zt ? toNumber(zt) : toNumber(hi), zp);
  const X = (v: Rational) => x0 + ((toNumber(v) - vlo) / (vhi - vlo)) * (x1 - x0);
  const inView = (x: number) => x >= x0 - 2 && x <= x1 + 2;

  const axisP = time.progress(params.enter, 700);
  const items: React.ReactNode[] = [];
  // zoom lens: a soft plate over the stretch about to be enlarged
  if (zoom && zf && zt) {
    const lensP = time.progress(shift(zoom.at, -900), 400, {fallbackMs: Math.max(0, zoomFallback - 900)}) * (1 - clamp01(zp * 2));
    if (lensP > 0.01 && zp < 0.5) items.push(<rect key="lens" x={X(zf)} y={axisY - 44} width={X(zt) - X(zf)} height={88} rx={12} fill={accent(s, 2).soft} opacity={lensP} />);
  }

  items.push(<line key="axis" x1={x0 - 14} x2={x0 - 14 + (x1 - x0 + 28) * axisP} y1={axisY} y2={axisY} stroke={s.ink} strokeWidth={4} strokeLinecap="round" />);

  const labelAt = (text: string, cx: number, top: number, o: number, color: string, key: string, size = labelSize) => {
    const l = layoutExpression(text, {size});
    return o > 0.01 ? <g key={key} transform={`translate(${cx - l.width / 2},${top})`}><TypedInk layout={l} ink={color} reveal={() => o} /></g> : null;
  };

  // base ticks, with labels thinned to fit and fading as they leave the zoomed view
  const spacing = ((x1 - x0) * toNumber(step)) / (vhi - vlo);
  const widest = Math.max(10, ...baseLabels.map((t) => (t ? layoutExpression(t, {size: labelSize}).width : 0)));
  const every = labelEvery(spacing, widest, labelSize * 0.5);
  baseTicks.forEach((t, i) => {
    const x = X(t);
    if (!inView(x)) return;
    const k = Number(t.div(step).num / t.div(step).den);
    const p = time.stagger(params.enter, i, 45, 350, {fallbackMs: 300});
    const major = k % every === 0;
    const edge = zp > 0 ? clamp01((x - x0) / 30) * clamp01((x1 - x) / 30) : 1;
    items.push(<line key={`t${i}`} x1={x} x2={x} y1={axisY - (major ? 16 : 10) * p} y2={axisY + (major ? 16 : 10) * p} stroke={s.ink} strokeWidth={major ? 3 : 2} opacity={edge} />);
    if (major && baseLabels[i]) items.push(labelAt(baseLabels[i], x, axisY + 24, p * edge, s.ink, `l${i}`));
  });

  // fine ticks that appear while zooming
  if (zoom && zf && zt && zs) {
    const fine = tickValues(zf, zt, zs, 40);
    const fp = clamp01((zp - 0.35) / 0.65);
    const baseSet = new Set(baseTicks.map((b) => b.toString()));
    const fineLabels = fine.map((t) => (mode === 'none' ? '' : valueText(t, mode === 'integer' ? 'auto' : mode)));
    const fspacing = ((x1 - x0) * toNumber(zs)) / (vhi - vlo);
    const fwidest = Math.max(10, ...fineLabels.map((t) => (t ? layoutExpression(t, {size: labelSize}).width : 0)));
    const fevery = labelEvery(fspacing, fwidest, labelSize * 0.5);
    fine.forEach((t, i) => {
      if (baseSet.has(t.toString())) return;
      const x = X(t);
      if (!inView(x)) return;
      const major = i % fevery === 0;
      items.push(<line key={`f${i}`} x1={x} x2={x} y1={axisY - 12} y2={axisY + 12} stroke={accent(s, 2).solid} strokeWidth={3} opacity={fp} />);
      if (major && fineLabels[i]) items.push(labelAt(fineLabels[i], x, axisY + 24, fp, accent(s, 2).solid, `fl${i}`));
    });
  }

  let order = 0;
  // intervals
  (params.intervals ?? []).forEach((iv, i) => {
    const a = rat(iv.from), b = rat(iv.to);
    if (!a || !b) return;
    const col = accent(s, iv.color ?? 3);
    const p = time.progress(iv.at, 700, {fallbackMs: tAt(order++)});
    const xa = X(a), xb = X(a) + (X(b) - X(a)) * p;
    items.push(<g key={`iv${i}`} opacity={p > 0 ? 1 : 0}>
      <rect x={Math.min(xa, xb)} y={axisY - 7} width={Math.abs(xb - xa)} height={14} fill={col.solid} rx={7} opacity={0.9} />
      <circle cx={xa} cy={axisY} r={13} fill={iv.fromOpen ? s.bg : col.solid} stroke={col.solid} strokeWidth={4} />
      {p > 0.98 ? <circle cx={X(b)} cy={axisY} r={13} fill={iv.toOpen ? s.bg : col.solid} stroke={col.solid} strokeWidth={4} /> : null}
    </g>);
  });

  // jumps (arcs with arrowheads and exact labels)
  const levelsUp = arcLevels(ups.map(({a, b}) => ({x1: X(a), x2: X(b)})));
  const levelsDown = arcLevels(downs.map(({a, b}) => ({x1: X(a), x2: X(b)})));
  jumps.forEach(({j, a, b}, idx) => {
    const up = (j.side ?? 'above') === 'above';
    const lvl = up ? levelsUp[ups.findIndex((u) => u.j === j)] : levelsDown[downs.findIndex((u) => u.j === j)];
    const col = accent(s, j.color ?? idx);
    const x1p = X(a), x2p = X(b);
    const g = arcGeometry(x1p, x2p, axisY - (up ? 14 : -14), baseHOf(staticX(a), staticX(b)) + lvl * levelStep, up);
    const p = time.progress(j.at, 800, {fallbackMs: tAt(order++)});
    const lp = clamp01((p - 0.6) / 0.4);
    const text = j.label ?? jumpText(a, b);
    const ah = 20;
    const nx = -g.tangent.y, ny = g.tangent.x;
    const tip = g.end;
    const arrow = `${tip.x},${tip.y} ${tip.x - g.tangent.x * ah + nx * ah * 0.5},${tip.y - g.tangent.y * ah + ny * ah * 0.5} ${tip.x - g.tangent.x * ah - nx * ah * 0.5},${tip.y - g.tangent.y * ah - ny * ah * 0.5}`;
    items.push(<g key={`j${idx}`}>
      <path d={g.path} fill="none" stroke={col.solid} strokeWidth={5} strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} />
      {lp > 0 ? <polygon points={arrow} fill={col.solid} opacity={lp} /> : null}
      {labelAt(text, g.apex.x, up ? g.apex.y - layoutExpression(text, {size: jumpLabelSize}).height - 8 : g.apex.y + 8, lp, col.solid, `jl${idx}`, jumpLabelSize)}
    </g>);
  });

  // points
  (params.points ?? []).forEach((pt, i) => {
    const v = rat(pt.value);
    if (!v) return;
    const col = accent(s, pt.color ?? i);
    const p = time.progress(pt.at, 450, {easing: 'back', fallbackMs: tAt(order++)});
    const x = X(v);
    if (!inView(x) || p <= 0) return;
    items.push(<g key={`p${i}`}><circle cx={x} cy={axisY} r={14 * Math.max(0, p)} fill={col.solid} stroke={s.bg} strokeWidth={3} />
      {pt.label ? labelAt(pt.label, x, axisY - (jumps.some(({a, b}) => a.eq(v) || b.eq(v)) ? 64 : 34) - layoutExpression(pt.label, {size: labelSize}).height, clamp01(p), col.solid, `pl${i}`) : null}</g>);
  });

  // distance bracket under the labels
  if (params.distance) {
    const a = rat(params.distance.from), b = rat(params.distance.to);
    if (a && b) {
      const col = accent(s, params.distance.color ?? 4);
      const p = time.progress(params.distance.at, 700, {fallbackMs: tAt(order++)});
      const y = axisY + 24 + labelH + 26;
      const xa = X(a), xb = X(a) + (X(b) - X(a)) * p;
      const text = params.distance.label ?? valueText(b.sub(a).abs(), 'auto');
      items.push(<g key="dist">
        <line x1={xa} x2={xb} y1={y} y2={y} stroke={col.solid} strokeWidth={4} />
        <line x1={xa} x2={xa} y1={y - 12} y2={y + 12} stroke={col.solid} strokeWidth={4} />
        <line x1={xb} x2={xb} y1={y - 12} y2={y + 12} stroke={col.solid} strokeWidth={4} opacity={p > 0.05 ? 1 : 0} />
        {labelAt(text, (xa + X(b)) / 2, y + 16, clamp01((p - 0.5) * 2), col.solid, 'dl')}
      </g>);
    }
  }
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{display: 'block'}}>{items}</svg>;
};
