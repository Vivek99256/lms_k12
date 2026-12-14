import React from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {PanelTime} from '../../../panel-time.ts';
import {useSurface} from '../../../theme.tsx';
import type {Surface} from '../../../theme.tsx';
import {accent, clamp01} from '../common.ts';
import {TypedInk} from '../typeset/ink-view.tsx';
import {layoutExpression} from '../typeset/typeset-layout.ts';
import {barParts, circleCentres, compareFractions, gridParts, pieSlicePath, readModelFraction, sliceAngle, wholesFor} from './fraction-model-layout.ts';
import type {ModelFrac, Rect} from './fraction-model-layout.ts';
import type {FractionModelParams} from './fraction-model.meta.ts';

type Pict = {kind: 'bar' | 'circle' | 'grid'; frac: ModelFrac; wholes: number; area: Rect; color: {solid: string; soft: string}; s: Surface; time: PanelTime; params: FractionModelParams; shade: boolean};

/** One fraction drawn as bar / circle / grid inside `area`. Partition lines grow in first, then parts are shaded one after another. */
export const FractionPicture: React.FC<Pict> = ({kind, frac, wholes, area, color, s, time, params, shade}) => {
  const part = time.progress(params.enter, 800);
  const lineW = Math.max(2, Math.min(area.w, area.h) * 0.012);
  const shadeP = (i: number) => (shade ? time.stagger(params.shadeAt, i, 170, 320, {fallbackMs: 1000}) : 0);
  const gap = Math.max(10, area.w * 0.03);
  const total = frac.d * wholes;
  const fillFor = (i: number) => (i < frac.n ? clamp01(shadeP(i)) : 0);
  if (kind === 'circle') {
    const cs = circleCentres(area, wholes, gap);
    return (
      <g>
        {cs.map((c, k) => (
          <g key={k}>
            <circle cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke={s.ink} strokeWidth={lineW * 1.5} opacity={clamp01(part * 3)} />
            {Array.from({length: frac.d}, (_, i) => {
              const idx = k * frac.d + i;
              const f = fillFor(idx);
              if (f <= 0.001) return null;
              const d = pieSlicePath(c.cx, c.cy, c.r, i, frac.d);
              return d ? <path key={`s${i}`} d={d} fill={color.solid} opacity={f} /> : <circle key={`s${i}`} cx={c.cx} cy={c.cy} r={c.r} fill={color.solid} opacity={f} />;
            })}
            {frac.d > 1 && Array.from({length: frac.d}, (_, i) => {
              const a = sliceAngle(i, frac.d) - Math.PI / 2;
              const p = clamp01(part * 1.4 - (i / frac.d) * 0.4);
              return <line key={`l${i}`} x1={c.cx} y1={c.cy} x2={c.cx + c.r * Math.cos(a) * p} y2={c.cy + c.r * Math.sin(a) * p} stroke={s.ink} strokeWidth={lineW} />;
            })}
            <circle cx={c.cx} cy={c.cy} r={c.r} fill="none" stroke={s.ink} strokeWidth={lineW * 1.5} opacity={clamp01(part * 3)} />
          </g>
        ))}
      </g>
    );
  }
  const geo = kind === 'grid' ? gridParts(area, frac.d, wholes, gap) : barParts(area, frac.d, wholes, gap);
  return (
    <g>
      {geo.parts.map((r, i) => {
        const f = fillFor(i);
        return f > 0.001 ? <rect key={`f${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={color.solid} opacity={f} /> : null;
      })}
      {geo.parts.map((r, i) => {
        const p = clamp01(part * 1.5 - (i / Math.max(1, total)) * 0.5);
        return <rect key={`c${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={s.ink} strokeWidth={lineW} opacity={p} />;
      })}
      {geo.wholes.map((r, i) => <rect key={`w${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke={s.ink} strokeWidth={lineW * 1.8} opacity={clamp01(part * 3)} />)}
    </g>
  );
};

export const FractionModel: React.FC<PanelRenderProps<FractionModelParams>> = ({params, time, width, height}) => {
  const s = useSurface();
  const kind = params.kind ?? 'bar';
  const fr = params.fractions.map((f) => ({src: f, m: readModelFraction(f)})).filter((x): x is {src: string; m: ModelFrac} => x.m !== null);
  if (!fr.length) return null;
  const K = fr.length;
  const wholes = Math.min(4, Math.max(...fr.map((f) => wholesFor(f.m))));
  const showLabels = params.showLabels !== false;
  const shade = params.shade !== false;
  const relation = params.relation !== false && K === 2;
  const pad = Math.min(width, height) * 0.05;
  const relH = relation ? Math.min(height * 0.22, 130) : 0;
  const inner: Rect = {x: pad, y: pad, w: width - 2 * pad, h: height - 2 * pad - relH};
  const labelP = time.progress(params.labelAt, 420, {fallbackMs: 300});
  const items: React.ReactNode[] = [];

  if (kind === 'bar') {
    const rowH = inner.h / K;
    const barH = Math.min(rowH * 0.62, 150);
    const labelSize = Math.max(44, Math.min(barH * 0.8, 84));
    const labels = fr.map((f) => layoutExpression(f.src, {size: labelSize}));
    const labelW = showLabels ? Math.max(...labels.map((l) => l.width)) + pad : 0;
    fr.forEach((f, i) => {
      const y = inner.y + i * rowH + (rowH - barH) / 2;
      const area: Rect = {x: inner.x + labelW, y, w: inner.w - labelW, h: barH};
      if (showLabels) items.push(<g key={`l${i}`} transform={`translate(${inner.x + (labelW - pad - labels[i].width) / 2},${y + barH / 2 - labels[i].height / 2})`}><TypedInk layout={labels[i]} ink={accent(s, i).solid} reveal={() => labelP} /></g>);
      items.push(<FractionPicture key={`p${i}`} kind="bar" frac={f.m} wholes={wholes} area={area} color={accent(s, i)} s={s} time={time} params={params} shade={shade} />);
    });
    if (params.overlay && K > 1 && shade) {
      const first = fr[0].m;
      const bars = barParts({x: inner.x + labelW, y: 0, w: inner.w - labelW, h: 1}, first.d, wholes, Math.max(10, (inner.w - labelW) * 0.03));
      const idx = Math.min(first.n, bars.parts.length) - 1;
      const edge = idx >= 0 ? bars.parts[idx].x + bars.parts[idx].w : inner.x + labelW;
      const gp = time.progress(params.shadeAt, 500, {fallbackMs: 1000 + 170 * first.n + 400});
      const top = inner.y + (rowH - barH) / 2 - 12, bottom = inner.y + (K - 1) * rowH + (rowH - barH) / 2 + barH + 12;
      items.push(<line key="guide" x1={edge} x2={edge} y1={top} y2={bottom} stroke={s.ink} strokeWidth={3} strokeDasharray="10 8" opacity={gp * 0.8} />);
    }
  } else {
    const colW = inner.w / K;
    const labelSize = Math.max(48, Math.min(colW * 0.22, 84));
    const labels = fr.map((f) => layoutExpression(f.src, {size: labelSize}));
    const labelH = showLabels ? Math.max(...labels.map((l) => l.height)) + pad * 0.6 : 0;
    const side = Math.min(colW * 0.86, inner.h - labelH);
    fr.forEach((f, i) => {
      const area: Rect = {x: inner.x + i * colW + (colW - Math.min(colW * 0.9, side * wholes * 1.0)) / 2, y: inner.y + (inner.h - labelH - side) / 2 + (wholes > 1 ? side * 0.15 : 0), w: Math.min(colW * 0.9, side * wholes * 1.0), h: wholes > 1 ? side * 0.7 : side};
      items.push(<FractionPicture key={`p${i}`} kind={kind} frac={f.m} wholes={wholes} area={area} color={accent(s, i)} s={s} time={time} params={params} shade={shade} />);
      if (showLabels) items.push(<g key={`l${i}`} transform={`translate(${inner.x + i * colW + (colW - labels[i].width) / 2},${inner.y + inner.h - labelH + pad * 0.6})`}><TypedInk layout={labels[i]} ink={accent(s, i).solid} reveal={() => labelP} /></g>);
    });
  }

  let rel: React.ReactNode = null;
  if (relation) {
    const sym = compareFractions(fr[0].m, fr[1].m);
    const size = Math.max(48, relH * 0.5);
    const l = layoutExpression(`${fr[0].src} ${sym} ${fr[1].src}`, {size});
    const p = time.progress(params.labelAt, 450, {fallbackMs: 2400});
    rel = <g transform={`translate(${(width - l.width) / 2},${height - pad - relH / 2 - l.height / 2})`}><TypedInk layout={l} ink={s.ink} reveal={() => p} /></g>;
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{display: 'block'}}>
      {items}
      {rel}
    </svg>
  );
};
