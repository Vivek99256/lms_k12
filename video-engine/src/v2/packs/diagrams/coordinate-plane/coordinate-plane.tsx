import React, {useId, useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {CoordinatePlaneParams, PlaneCurve} from './coordinate-plane.meta.ts';
import {Canvas, Title, Txt, accentOf, arrowHeadPath, clamp01, lerp, readable, reveal, useBase} from '../lib/kit.tsx';
import {planeLayout} from '../lib/plane-layout.ts';
import {parseExpression} from '../lib/expr.ts';
import {areaUnder, clipPolyline, sampleFunction, toPath, truncateByLength, valueAt, type Pt} from '../lib/curve.ts';
import {placeLabels, polylineBoxes, type Box, type LabelReq} from '../lib/labels.ts';
import {formatNumber} from '../lib/ticks.ts';
import {textWidth} from '../lib/text.ts';

const num = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);
const fmtVal = (v: number) => formatNumber(num(Number(v.toFixed(2))), Number.isInteger(Number(v.toFixed(2))) ? 0 : 2);

/** Data-space pieces of a curve, clipped to the view (expression or samples). */
function curvePieces(c: PlaneCurve, view: {xmin: number; xmax: number; ymin: number; ymax: number}): Pt[][] {
  const [d0, d1] = c.domain ?? [view.xmin, view.xmax];
  let raw: Pt[][] = [];
  if (c.expr) {
    const r = parseExpression(c.expr);
    if (r.ok) raw = sampleFunction(r.fn, Math.max(d0, view.xmin - (view.xmax - view.xmin) * 0.02), Math.min(d1, view.xmax + (view.xmax - view.xmin) * 0.02), view, 520);
  } else if (c.samples) {
    raw = [c.samples.filter((s) => Number.isFinite(s[0]) && Number.isFinite(s[1])).map((s) => [s[0], s[1]] as Pt)];
  }
  return raw.flatMap((piece) => clipPolyline(piece, view));
}

export const CoordinatePlane: React.FC<PanelRenderProps<CoordinatePlaneParams>> = ({params, time, width, height}) => {
  const base = useBase(width, height);
  const {s, fs, u} = base;
  const uid = useId().replace(/:/g, '');
  const key = JSON.stringify(params);
  const L = useMemo(() => planeLayout(params.x, params.y, {width, height, fs, u, hasTitle: !!params.title, equal: !!params.equalAspect}), [key, width, height]);
  const curves = params.curves ?? [], pts = params.points ?? [], lines = params.lines ?? [], regions = params.regions ?? [], intervals = params.intervals ?? [];
  const pieces = useMemo(() => curves.map((c) => curvePieces(c, L.view)), [key, width, height]);
  const {X, Y} = L;
  const stroke = 5 * u + 1;
  const axisP = time.progress(undefined, 800, {easing: 'out'});
  const gridP = time.progress(undefined, 900, {easing: 'out'});
  const dotR = 9 * u + 2;

  // sequential order of the data layers, so items without a cue still come one after another
  let order = 0;
  const idx = {lines: lines.map(() => order++), curves: curves.map(() => order++), regions: regions.map(() => order++), intervals: intervals.map(() => order++), points: pts.map(() => order++)};
  const rev = (at: Parameters<typeof reveal>[1], i: number, ms = 700) => reveal(time, at, i, {baseMs: 900, gapMs: 700, ms});

  // labels: points and curves, solved together so none overlap
  const plot: Box = {x: L.x0 + 4, y: L.y0 + 4, w: L.pw - 8, h: L.ph - 8};
  const labelPlan = useMemo(() => {
    const reqs: LabelReq[] = [];
    const text = new Map<string, string>();
    pts.forEach((pt, i) => {
      if (!pt.label) return;
      const t = pt.label === 'auto' ? `(${fmtVal(pt.x)}, ${fmtVal(pt.y)})` : pt.label;
      text.set('p' + i, t);
      reqs.push({id: 'p' + i, ax: X(pt.x), ay: Y(pt.y), w: textWidth(t, fs, 600) + 8, h: fs * 1.3, r: dotR, prefer: [315, 225, 45, 135]});
    });
    curves.forEach((c, i) => {
      if (!c.label) return;
      text.set('c' + i, c.label);
      const ps = pieces[i];
      const xAt = (c.domain?.[1] ?? L.view.xmax) - ((c.domain?.[1] ?? L.view.xmax) - (c.domain?.[0] ?? L.view.xmin)) * 0.08;
      let ay = valueAt(ps, xAt);
      let ax = xAt;
      if (ay === null && ps.length) { const last = ps[ps.length - 1]; ax = last[last.length - 1][0]; ay = last[last.length - 1][1]; }
      if (ay === null) return;
      reqs.push({id: 'c' + i, ax: X(ax), ay: Y(ay), w: textWidth(c.label, fs, 600) + 8, h: fs * 1.3, r: 6, prefer: [270, 315]});
    });
    lines.forEach((ln, i) => {
      if (!ln.label) return;
      text.set('l' + i, ln.label);
      reqs.push({id: 'l' + i, ax: X((ln.from[0] + ln.to[0]) / 2), ay: Y((ln.from[1] + ln.to[1]) / 2), w: textWidth(ln.label, fs, 600) + 8, h: fs * 1.3, r: 6, prefer: [270, 0]});
    });
    const obstacles: Box[] = [
      ...pts.map((pt) => ({x: X(pt.x) - dotR - 2, y: Y(pt.y) - dotR - 2, w: 2 * dotR + 4, h: 2 * dotR + 4})),
      {x: L.x0, y: L.xAxisY - 5, w: L.pw, h: 10}, {x: L.yAxisX - 5, y: L.y0, w: 10, h: L.ph},       // keep labels off the axes
      ...pieces.flatMap((ps) => ps.flatMap((pc) => polylineBoxes(pc.map(([x, y]) => [X(x), Y(y)] as [number, number]), 18, 5))),
      ...lines.flatMap((ln) => polylineBoxes([[X(ln.from[0]), Y(ln.from[1])], [X(ln.to[0]), Y(ln.to[1])]], 18, 5)),
    ];
    const placed = placeLabels(reqs, {bounds: plot, obstacles, gap: 6});
    return {placed: new Map(placed.map((q) => [q.id, q])), text};
  }, [key, width, height]);

  const labelNode = (id: string, p: number, color: string) => {
    const q = labelPlan.placed.get(id);
    if (!q || p <= 0.01) return null;
    return <Txt key={'lab' + id} x={q.cx} y={q.cy} text={labelPlan.text.get(id)!} fs={fs} fill={readable(s, color)} halo={s.bg} weight={600} opacity={clamp01(p * 1.4)} />;
  };

  return (
    <Canvas width={width} height={height}>
      <defs>
        <clipPath id={`${uid}plot`}><rect x={L.x0 - 1} y={L.y0 - 1} width={L.pw + 2} height={L.ph + 2} /></clipPath>
      </defs>
      <Title title={params.title} base={base} opacity={axisP} />

      {/* grid */}
      {params.grid !== false && (
        <g opacity={gridP * 0.9} stroke={s.line} strokeWidth={1.5 * u} strokeOpacity={0.55}>
          {L.xt.ticks.map((v, i) => <line key={'gx' + i} x1={X(v)} x2={X(v)} y1={L.y0} y2={L.y1} />)}
          {L.yt.ticks.map((v, i) => <line key={'gy' + i} x1={L.x0} x2={L.x1} y1={Y(v)} y2={Y(v)} />)}
        </g>
      )}

      {/* regions */}
      <g clipPath={`url(#${uid}plot)`}>
        {regions.map((r, i) => {
          const p = rev(r.at, idx.regions[i], 900);
          if (p <= 0.001) return null;
          const col = accentOf(s, r.color ?? i + 1);
          let polys: Pt[][] = [];
          if (r.kind === 'under' && r.curve !== undefined && pieces[r.curve]) polys = areaUnder(pieces[r.curve], r.from ?? L.view.xmin, r.to ?? L.view.xmax, r.baseline ?? 0);
          else if (r.kind === 'polygon' && r.points) polys = [r.points.map((q) => [q[0], q[1]] as Pt)];
          const xa = r.kind === 'under' ? X(r.from ?? L.view.xmin) : L.x0, xb = r.kind === 'under' ? X(r.to ?? L.view.xmax) : L.x1;
          return (
            <g key={'rg' + i}>
              <clipPath id={`${uid}r${i}`}><rect x={r.kind === 'under' ? xa : L.x0} y={L.y0} width={r.kind === 'under' ? (xb - xa) * p : L.pw} height={L.ph} /></clipPath>
              <g clipPath={`url(#${uid}r${i})`} opacity={r.kind === 'under' ? 1 : p}>
                {polys.map((poly, k) => <path key={k} d={toPath(poly.map(([a, b]) => [X(a), Y(b)] as Pt)) + 'Z'} fill={col.soft} fillOpacity={0.85} stroke={col.solid} strokeWidth={1.5 * u} strokeOpacity={0.5} />)}
              </g>
              {r.label && r.kind === 'under' && r.curve !== undefined && pieces[r.curve] && (() => {
                const mx = ((r.from ?? L.view.xmin) + (r.to ?? L.view.xmax)) / 2;
                const top = valueAt(pieces[r.curve], mx) ?? 0, bl = r.baseline ?? 0;
                return <Txt x={X(mx)} y={Y(bl + (top - bl) * 0.35)} text={r.label} fs={fs} fill={readable(s, col.solid)} weight={700} halo={col.soft} opacity={clamp01((p - 0.5) * 2)} />;
              })()}
            </g>
          );
        })}
      </g>

      {/* axes */}
      <g stroke={s.ink} strokeWidth={2.6 * u} strokeLinecap="round">
        <line x1={lerp(L.yAxisX, L.x0, axisP)} x2={lerp(L.yAxisX, L.x1, axisP)} y1={L.xAxisY} y2={L.xAxisY} />
        <line x1={L.yAxisX} x2={L.yAxisX} y1={lerp(L.xAxisY, L.y1, axisP)} y2={lerp(L.xAxisY, L.y0, axisP)} />
      </g>
      {axisP > 0.95 && <g fill={s.ink} opacity={clamp01((axisP - 0.95) * 20)}>
        <path d={arrowHeadPath(L.x1 + 6, L.xAxisY, 1, 0, 14 * u + 4)} />
        <path d={arrowHeadPath(L.yAxisX, L.y0 - 6, 0, -1, 14 * u + 4)} />
      </g>}
      {params.x.label && <Txt x={L.x1 + 16} y={L.xAxisY - fs * 0.15} text={params.x.label} fs={fs} fill={s.ink} anchor="start" weight={600} opacity={axisP} />}
      {params.y.label && <Txt x={L.yAxisX + 14} y={L.y0 - fs * 0.55} text={params.y.label} fs={fs} fill={s.ink} anchor="start" weight={600} opacity={axisP} />}

      {/* tick marks and numbers */}
      <g opacity={axisP}>
        {L.xt.ticks.map((v, i) => {
          const atOriginX = Math.abs(v) < 1e-9 && !L.yAxisAtEdge;
          return (
            <g key={'tx' + i}>
              <line x1={X(v)} x2={X(v)} y1={L.xAxisY - 6 * u} y2={L.xAxisY + 6 * u} stroke={s.ink} strokeWidth={2 * u} />
              {i % L.xEvery === 0 && !atOriginX && <Txt x={X(v)} y={L.xAxisY + 12 * u + L.tfs * 0.75} text={L.xLabels[i]} fs={L.tfs} fill={s.inkSoft} halo={s.bg} />}
            </g>
          );
        })}
        {L.yt.ticks.map((v, i) => {
          const atOriginY = Math.abs(v) < 1e-9 && !L.xAxisAtEdge;
          return (
            <g key={'ty' + i}>
              <line x1={L.yAxisX - 6 * u} x2={L.yAxisX + 6 * u} y1={Y(v)} y2={Y(v)} stroke={s.ink} strokeWidth={2 * u} />
              {i % L.yEvery === 0 && !atOriginY && <Txt x={L.yAxisX - 14 * u} y={Y(v)} text={L.yLabels[i]} fs={L.tfs} fill={s.inkSoft} halo={s.bg} anchor="end" />}
            </g>
          );
        })}
        {!L.xAxisAtEdge && !L.yAxisAtEdge && <Txt x={L.yAxisX - 14 * u} y={L.xAxisY + 12 * u + L.tfs * 0.75} text="0" fs={L.tfs} fill={s.inkSoft} halo={s.bg} anchor="end" />}
      </g>

      {/* intervals on an axis */}
      {intervals.map((iv, i) => {
        const p = rev(iv.at, idx.intervals[i], 600);
        if (p <= 0.001) return null;
        const col = accentOf(s, iv.color ?? i + 2).solid;
        const horizontal = iv.axis === 'x';
        const a = horizontal ? X(iv.from) : Y(iv.from), b = horizontal ? X(iv.to) : Y(iv.to);
        const mid = a + (b - a) * 0.5, half = Math.abs(b - a) * 0.5 * p;
        const lo = mid - half, hi = mid + half;
        const t = 11 * u;
        return (
          <g key={'iv' + i}>
            {horizontal ? <rect x={lo} y={L.xAxisY - t / 2} width={Math.max(0, hi - lo)} height={t} rx={t / 2} fill={col} /> : <rect x={L.yAxisX - t / 2} y={lo} width={t} height={Math.max(0, hi - lo)} rx={t / 2} fill={col} />}
            {horizontal && iv.label && <Txt x={mid} y={L.xAxisY - fs * 0.95} text={iv.label} fs={fs} fill={col} halo={s.bg} weight={700} opacity={p} />}
            {!horizontal && iv.label && <Txt x={L.yAxisX + 18} y={mid} text={iv.label} fs={fs} fill={col} halo={s.bg} weight={700} anchor="start" opacity={p} />}
          </g>
        );
      })}

      <g clipPath={`url(#${uid}plot)`}>
        {/* lines */}
        {lines.map((ln, i) => {
          const p = reveal(time, ln.at, idx.lines[i], {baseMs: 900, gapMs: 700, ms: ln.ms ?? 800, easing: 'inOut'});
          if (p <= 0.001) return null;
          const col = accentOf(s, ln.color ?? i).solid;
          let a: Pt = ln.from, b: Pt = ln.to;
          if (ln.kind === 'line' || ln.kind === 'ray') {
            const dx = b[0] - a[0], dy = b[1] - a[1], big = (L.view.xmax - L.view.xmin + L.view.ymax - L.view.ymin) * 4;
            const l = Math.hypot(dx, dy) || 1;
            const far: Pt = [a[0] + (dx / l) * big, a[1] + (dy / l) * big];
            const near: Pt = ln.kind === 'line' ? [a[0] - (dx / l) * big, a[1] - (dy / l) * big] : a;
            [a, b] = [near, far];
          }
          const clipped = clipPolyline([a, b], L.view).map((pc) => pc.map(([x, y]) => [X(x), Y(y)] as Pt));
          const t = truncateByLength(clipped, p);
          return <g key={'ln' + i} stroke={col} strokeWidth={stroke * 0.85} strokeLinecap="round" fill="none" strokeDasharray={ln.dashed ? `${14 * u} ${11 * u}` : undefined}>{t.pieces.map((pc, k) => <path key={k} d={toPath(pc)} />)}</g>;
        })}
        {/* curves */}
        {curves.map((c, i) => {
          const p = reveal(time, c.at, idx.curves[i], {baseMs: 900, gapMs: 700, ms: c.ms ?? 1600, easing: 'inOut'});
          if (p <= 0.001) return null;
          const col = accentOf(s, c.color ?? i).solid;
          const screen = pieces[i].map((pc) => pc.map(([x, y]) => [X(x), Y(y)] as Pt));
          const t = truncateByLength(screen, p);
          return (
            <g key={'cv' + i}>
              <g stroke={col} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={c.dashed ? `${16 * u} ${12 * u}` : undefined}>{t.pieces.map((pc, k) => <path key={k} d={toPath(pc)} />)}</g>
              {t.head && p < 0.999 && <circle cx={t.head[0]} cy={t.head[1]} r={dotR * 0.9} fill={col} stroke={s.bg} strokeWidth={2.5 * u} />}
            </g>
          );
        })}
      </g>

      {/* points */}
      {pts.map((pt, i) => {
        const p = rev(pt.at, idx.points[i], 500);
        if (p <= 0.001 || pt.x < L.view.xmin || pt.x > L.view.xmax || pt.y < L.view.ymin || pt.y > L.view.ymax) return null;
        const col = accentOf(s, pt.color ?? i + 3).solid;
        const h = pt.highlightAt ? time.progress(pt.highlightAt, 900, {easing: 'out'}) : 0;
        const pop = 1 + 0.35 * h;
        const cx = X(pt.x), cy = Y(pt.y);
        const guides = pt.guides && h > 0;
        const onYAxis = Math.abs(pt.x) < 1e-9, onXAxis = Math.abs(pt.y) < 1e-9;
        return (
          <g key={'pt' + i}>
            {guides && (
              <g stroke={col} strokeWidth={2.5 * u} strokeDasharray={`${9 * u} ${8 * u}`} opacity={h} fill="none">
                {!onXAxis && <line x1={cx} x2={cx} y1={cy} y2={cy + (L.xAxisY - cy) * h} />}{!onYAxis && <line x1={cx} x2={cx + (L.yAxisX - cx) * h} y1={cy} y2={cy} />}
              </g>
            )}
            {guides && h > 0.6 && <>
              {!onYAxis && <Txt x={cx} y={L.xAxisY + 12 * u + L.tfs * 0.75} text={fmtVal(pt.x)} fs={L.tfs} fill={col} halo={s.bg} weight={700} opacity={(h - 0.6) * 2.5} />}
              {!onXAxis && <Txt x={L.yAxisX - 14 * u} y={cy} text={fmtVal(pt.y)} fs={L.tfs} fill={col} halo={s.bg} weight={700} anchor="end" opacity={(h - 0.6) * 2.5} />}
            </>}
            {h > 0 && h < 1 && <circle cx={cx} cy={cy} r={dotR * (1.4 + 2.2 * h)} fill="none" stroke={col} strokeWidth={3 * u} opacity={1 - h} />}
            <circle cx={cx} cy={cy} r={dotR * pop * (0.35 + 0.65 * p)} fill={col} stroke={s.bg} strokeWidth={3 * u} opacity={clamp01(p * 2)} />
            {h > 0.5 && <circle cx={cx} cy={cy} r={dotR * pop + 8 * u} fill="none" stroke={col} strokeWidth={3 * u} opacity={0.7} />}
          </g>
        );
      })}
      {pts.map((pt, i) => labelNode('p' + i, rev(pt.at, idx.points[i], 500), accentOf(s, pt.color ?? i + 3).solid))}
      {curves.map((c, i) => labelNode('c' + i, reveal(time, c.at, idx.curves[i], {baseMs: 900, gapMs: 700, ms: c.ms ?? 1600}) > 0.7 ? 1 : 0, accentOf(s, c.color ?? i).solid))}
      {lines.map((ln, i) => labelNode('l' + i, reveal(time, ln.at, idx.lines[i], {baseMs: 900, gapMs: 700, ms: ln.ms ?? 800}) > 0.8 ? 1 : 0, accentOf(s, ln.color ?? i).solid))}
    </Canvas>
  );
};
