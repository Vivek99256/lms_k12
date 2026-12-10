import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {ChartParams} from './chart.meta.ts';
import {Canvas, Title, Txt, accentOf, clamp01, lerp, readable, useBase, type Base} from '../lib/kit.tsx';
import {measureBlock, textWidth} from '../lib/text.ts';
import {decimalsFor, formatNumber, type Ticks} from '../lib/ticks.ts';
import {histogramBins, pieSlices, valueDomain} from '../lib/chart-data.ts';
import {chooseBarOrientation, legendRows, pieRadius} from '../lib/chart-layout.ts';
import {placeLabels, polylineBoxes, spread1D, type Box} from '../lib/labels.ts';
import {toPath, truncateByLength, type Pt} from '../lib/curve.ts';
import type {PanelTime} from '../../../panel-time.ts';

type Ctx = {params: ChartParams; time: PanelTime; base: Base; fmt: (v: number) => string; hp: number};

const seriesColor = (base: Base, params: ChartParams, i: number) => accentOf(base.s, params.series?.[i]?.color ?? i);

function useFormat(params: ChartParams) {
  const vals = (params.series ?? []).flatMap((s) => s.values).concat(params.bins?.map((b) => b.count) ?? []);
  const decimals = params.decimals ?? Math.min(2, Math.max(0, ...vals.filter(Number.isFinite).map((v) => decimalsFor(Math.abs(v)))));
  return (v: number) => formatNumber(v, decimals, {indian: params.indian, prefix: params.prefix, suffix: params.suffix, group: true});
}

const Legend: React.FC<{names: string[]; colors: string[]; base: Base; x: number; y: number; maxW: number; opacity: number}> = ({names, colors, base, x, y, maxW, opacity}) => {
  const {fs, s} = base;
  const rows = legendRows(names, fs, maxW);
  return (
    <g opacity={opacity}>
      {rows.items.map((it, i) => (
        <g key={i}>
          <rect x={x + it.x} y={y + it.y + fs * 0.25} width={fs * 0.9} height={fs * 0.9} rx={fs * 0.18} fill={colors[i]} />
          <Txt x={x + it.x + fs * 1.4} y={y + it.y + fs * 0.7} text={it.label} fs={fs} fill={s.ink} anchor="start" />
        </g>
      ))}
    </g>
  );
};
const legendHeight = (names: string[], fs: number, maxW: number) => legendRows(names, fs, maxW).h + fs * 0.4;

// ------------------------------------------------------------------------------------------------ bars (vertical, horizontal, histogram)

const Bars: React.FC<Ctx & {width: number; height: number; histogram: boolean}> = ({params, time, base, fmt, hp, width, height, histogram}) => {
  const {fs, u, s} = base;
  const tfs = fs * 0.88;
  const hl = params.highlight;
  const bins = useMemo(() => (histogram ? (params.bins ?? histogramBins(params.data ?? [], {binWidth: params.binWidth, start: params.binStart})) : []), [JSON.stringify([histogram, params.bins, params.data, params.binWidth, params.binStart])]);
  const cats = histogram ? bins.map((b) => `${b.from}–${b.to}`) : params.categories ?? [];
  const series = histogram ? [{name: params.axis?.label ?? '', values: bins.map((b) => b.count), color: 0}] : params.series ?? [];
  const nS = series.length, nC = cats.length;
  const showLegend = !histogram && (params.legend ?? nS > 1);
  const names = series.map((x) => x.name);
  const dom: Ticks = valueDomain(series.map((x) => x.values), 'bar', {min: params.axis?.min, max: params.axis?.max, step: params.axis?.step, target: 5});
  const maxLabel = Math.max(0, ...series.flatMap((x) => x.values.map((v) => textWidth(fmt(v), fs, 600))));
  const top = (params.title ? fs * 1.9 : 0) + (showLegend ? legendHeight(names, fs, width - 40) : 0) + fs * 0.7;
  const tickW = Math.max(...dom.ticks.map((v) => textWidth(fmt(v), tfs))) + 22;
  const rightPad = histogram ? Math.max(28, textWidth(String(bins[bins.length - 1]?.to ?? ''), tfs) / 2 + 10) : 28;
  const axisTitleH = params.axis?.label && !histogram ? fs * 1.3 : 0;
  const orient: 'v' | 'h' = histogram ? 'v' : chooseBarOrientation({kind: params.kind === 'hbar' ? 'hbar' : 'bar', categories: cats, nSeries: nS, valueLabelWidth: maxLabel, valueLabels: params.valueLabels !== false, plotWidth: width - tickW - rightPad, fs});
  const vert = orient === 'v';
  const t = time.progress(params.at, 400, {fallbackMs: 0});
  const axisIn = clamp01(t * 1.6 + 0.0);

  // plot rectangle
  let x0: number, x1: number, y0: number, y1: number;
  let catLines: string[][] = [], catH = 0, catW = 0;
  if (vert) {
    const pwGuess = width - tickW - rightPad;
    const band = pwGuess / Math.max(1, nC);
    catLines = cats.map((c) => histogram ? [c] : measureBlock(c, fs, band * 0.96, 500, 2).lines);
    catH = histogram ? tfs * 1.5 : Math.max(1, ...catLines.map((l) => l.length)) * fs * 1.3 + 14;
    x0 = tickW; x1 = width - rightPad; y0 = top + fs * 0.5 + (params.axis?.label ? fs * 1.0 : 0); y1 = height - catH - (params.categoryLabel ? fs * 1.4 : 0) - 10;
  } else {
    const wrapW = width * 0.34;
    const blocks = cats.map((c) => measureBlock(c, fs, wrapW, 500, 3));
    catLines = blocks.map((b) => b.lines);
    catW = Math.max(0, ...blocks.map((b) => b.w)) + 20;
    x0 = catW + 6; x1 = width - rightPad - maxLabel * 0.4; y0 = top; y1 = height - tfs * 1.5 - 16 - axisTitleH;
  }
  const pw = x1 - x0, ph = y1 - y0;
  const v0 = dom.min, v1 = dom.max;
  const V = (v: number) => (vert ? y1 - ((v - v0) / (v1 - v0)) * ph : x0 + ((v - v0) / (v1 - v0)) * pw);
  const base0 = Math.min(v1, Math.max(v0, 0));
  const band = (vert ? pw : ph) / Math.max(1, nC);
  const groupFrac = histogram ? 1 : 0.78;
  const slot = (band * groupFrac) / nS;
  const hlCat = hl?.category ?? -1, hlSer = hl?.series;

  return (
    <g>
      {/* value axis: grid, ticks, labels */}
      <g opacity={axisIn}>
        {dom.ticks.map((v, i) => {
          const q = V(v);
          return (
            <g key={'gt' + i}>
              {vert ? <line x1={x0} x2={x1} y1={q} y2={q} stroke={s.line} strokeOpacity={0.6} strokeWidth={1.5 * u} /> : <line x1={q} x2={q} y1={y0} y2={y1} stroke={s.line} strokeOpacity={0.6} strokeWidth={1.5 * u} />}
              {vert ? <Txt x={x0 - 12} y={q} text={fmt(v)} fs={tfs} fill={s.inkSoft} halo={s.bg} anchor="end" /> : <Txt x={q} y={y1 + 12 + tfs * 0.75} text={fmt(v)} fs={tfs} fill={s.inkSoft} halo={s.bg} />}
            </g>
          );
        })}
        {vert ? <line x1={x0} x2={x1} y1={V(base0)} y2={V(base0)} stroke={s.ink} strokeWidth={2.6 * u} /> : <line x1={V(base0)} x2={V(base0)} y1={y0} y2={y1} stroke={s.ink} strokeWidth={2.6 * u} />}
        {params.axis?.label && !histogram && (vert
          ? <Txt x={x0 - tickW + 4} y={y0 - fs * 0.95} text={params.axis.label} fs={fs * 0.95} fill={s.inkSoft} anchor="start" weight={600} />
          : <Txt x={(x0 + x1) / 2} y={height - axisTitleH / 2 - 2} text={params.axis.label} fs={fs * 0.95} fill={s.inkSoft} weight={600} />)}
        {histogram && params.axis?.label && <Txt x={x0 - tickW + 4} y={y0 - fs * 0.95} text={params.axis.label} fs={fs * 0.95} fill={s.inkSoft} anchor="start" weight={600} />}
        {params.categoryLabel && vert && <Txt x={(x0 + x1) / 2} y={height - fs * 0.7} text={params.categoryLabel} fs={fs * 0.95} fill={s.inkSoft} weight={600} />}
      </g>

      {/* category labels */}
      {cats.map((c, ci) => {
        if (histogram) return null;
        const cp = clamp01(time.stagger(params.at, ci, 300, 400, {fallbackMs: 300}));
        const dim = hlCat >= 0 ? 1 - 0.55 * hp * (ci === hlCat ? 0 : 1) : 1;
        return vert
          ? <Txt key={'cl' + ci} x={x0 + band * (ci + 0.5)} y={y1 + 10} vAlign="top" text={catLines[ci]} fs={fs} fill={s.ink} opacity={cp * dim} weight={ci === hlCat && hp > 0.5 ? 700 : 500} />
          : <Txt key={'cl' + ci} x={x0 - 14} y={y0 + band * (ci + 0.5)} text={catLines[ci]} fs={fs} fill={s.ink} anchor="end" opacity={cp * dim} weight={ci === hlCat && hp > 0.5 ? 700 : 500} />;
      })}
      {histogram && bins.map((b, i) => (i % Math.max(1, Math.ceil(textWidth(String(b.from), tfs) * 1.6 / band)) === 0) && <Txt key={'he' + i} x={x0 + band * i} y={y1 + 12 + tfs * 0.75} text={String(b.from)} fs={tfs} fill={s.inkSoft} halo={s.bg} opacity={axisIn} />)}
      {histogram && bins.length > 0 && <Txt x={x0 + band * bins.length} y={y1 + 12 + tfs * 0.75} text={String(bins[bins.length - 1].to)} fs={tfs} fill={s.inkSoft} halo={s.bg} opacity={axisIn} />}

      {/* bars */}
      {cats.map((_c, ci) => series.map((sr, si) => {
        const val = sr.values[ci];
        if (!Number.isFinite(val)) return null;
        const g = clamp01(time.stagger(params.at, ci * nS + si, histogram ? 160 : 260, 750, {easing: 'out', fallbackMs: 650}));
        if (g <= 0.001) return null;
        const col = seriesColor(base, params, si);
        const isHl = ci === hlCat && (hlSer === undefined || hlSer === si);
        const dim = hlCat >= 0 ? 1 - 0.62 * hp * (isHl ? 0 : 1) : 1;
        const inset = histogram ? 0 : (band - band * groupFrac) / 2;
        const gapPx = histogram ? 2 : Math.min(12, Math.max(6, slot * 0.12));
        const lead = (vert ? x0 : y0) + band * ci + inset + slot * si + gapPx / 2;
        const thick = slot - gapPx;
        const a = V(base0), bEnd = lerp(V(base0), V(val), g);
        const rect = vert ? {x: lead, y: Math.min(a, bEnd), w: thick, h: Math.abs(bEnd - a)} : {x: Math.min(a, bEnd), y: lead, w: Math.abs(bEnd - a), h: thick};
        const lblVisible = params.valueLabels !== false && g > 0.8 && (!vert || textWidth(fmt(val), fs, 600) <= (histogram ? band : slot) * 1.3 || isHl);
        const lp = clamp01((g - 0.8) * 5);
        const lw = textWidth(fmt(val), fs, 600);
        const up = val >= base0;
        let lx: number, ly: number, anchor: 'middle' | 'start' | 'end' = 'middle', inside = false;
        if (vert) { lx = rect.x + rect.w / 2; ly = up ? rect.y - fs * 0.75 : rect.y + rect.h + fs * 0.75; }
        else {
          const endX = up ? rect.x + rect.w : rect.x;
          if (up && endX + 10 + lw > width - 4) { inside = true; lx = endX - 10; anchor = 'end'; } else { lx = endX + (up ? 10 : -10); anchor = up ? 'start' : 'end'; }
          ly = rect.y + rect.h / 2;
        }
        const pop = isHl ? hp : 0;
        return (
          <g key={`b${ci}_${si}`} opacity={dim}>
            <rect x={rect.x} y={rect.y} width={rect.w} height={rect.h} rx={Math.min(5 * u, thick / 3)} fill={col.solid} />
            {isHl && hp > 0 && <rect x={rect.x - 3} y={rect.y - 3} width={rect.w + 6} height={rect.h + 6} rx={7 * u} fill="none" stroke={s.ink} strokeWidth={2.5 * u} opacity={hp * 0.9} />}
            {lblVisible && <Txt x={lx} y={ly} text={fmt(val)} fs={isHl ? fs * (1 + 0.12 * hp) : fs} fill={inside ? s.bg : s.ink} halo={inside ? col.solid : s.bg} anchor={anchor} weight={700} opacity={lp} />}
          </g>
        );
      }))}
      {nS > 1 && showLegend && <Legend names={names} colors={series.map((_, i) => seriesColor(base, params, i).solid)} base={base} x={20} y={(params.title ? fs * 1.9 : 0) + fs * 0.3} maxW={width - 40} opacity={axisIn} />}
    </g>
  );
};

// ------------------------------------------------------------------------------------------------ line chart

const Lines: React.FC<Ctx & {width: number; height: number}> = ({params, time, base, fmt, hp, width, height}) => {
  const {fs, u, s} = base;
  const tfs = fs * 0.88;
  const cats = params.categories ?? [], series = params.series ?? [];
  const nC = cats.length, nS = series.length;
  const direct = nS > 1 && !(params.legend === true);
  const dom = valueDomain(series.map((x) => x.values), 'line', {min: params.axis?.min, max: params.axis?.max, step: params.axis?.step, target: 5});
  const wrapName = width * 0.22;
  const nameBlocks = series.map((x) => measureBlock(x.name, fs, wrapName, 700, 2));
  const showLegend = params.legend === true;
  const top = (params.title ? fs * 1.9 : 0) + (showLegend ? legendHeight(series.map((x) => x.name), fs, width - 40) : 0) + fs * 1.4;
  const tickW = Math.max(...dom.ticks.map((v) => textWidth(fmt(v), tfs))) + 22;
  const right = direct ? Math.max(...nameBlocks.map((b) => b.w)) + 34 : 36;
  const bottom = fs * 1.5 + 14 + (params.categoryLabel ? fs * 1.3 : 0);
  const x0 = tickW, x1 = width - right, y0 = top, y1 = height - bottom;
  const pw = x1 - x0, ph = y1 - y0;
  const step = nC > 1 ? pw / nC : pw;
  const X = (i: number) => x0 + step * (i + 0.5);
  const Y = (v: number) => y1 - ((v - dom.min) / (dom.max - dom.min)) * ph;
  const axisIn = clamp01(time.progress(params.at, 400, {fallbackMs: 0}) * 1.6);
  const every = Math.max(1, Math.ceil((Math.max(...cats.map((c) => textWidth(c, fs))) + 16) / step));
  const hlC = params.highlight?.category ?? -1, hlS = params.highlight?.series ?? 0;
  const screen = series.map((sr) => sr.values.map((v, i) => [X(i), Y(v)] as Pt));

  const key = JSON.stringify(params);
  const plan = useMemo(() => {
    // value labels around the markers, avoiding every line
    const obstacles: Box[] = [...screen.flatMap((pts) => polylineBoxes(pts, 16, 5)), ...screen.flatMap((pts) => pts.map(([x, y]) => ({x: x - 11, y: y - 11, w: 22, h: 22})))];
    const reqs = series.flatMap((sr, si) => sr.values.map((v, i) => ({id: `${si}:${i}`, ax: X(i), ay: Y(v), w: textWidth(fmt(v), fs, 700) + 8, h: fs * 1.3, r: 10, prefer: [270, 90]})));
    const placed = placeLabels(reqs, {bounds: {x: x0, y: y0 - fs, w: pw + 20, h: ph + fs}, obstacles, gap: 4});
    const ends = series.map((sr, si) => ({pos: Y(sr.values[nC - 1]), size: nameBlocks[si].h}));
    const endY = spread1D(ends, y0 - fs * 0.5, y1 + fs * 0.5, 6);
    return {placed: new Map(placed.map((p) => [p.id, p])), endY};
  }, [key, width, height]);

  return (
    <g>
      <g opacity={axisIn}>
        {dom.ticks.map((v, i) => <g key={i}><line x1={x0} x2={x1} y1={Y(v)} y2={Y(v)} stroke={s.line} strokeOpacity={0.6} strokeWidth={1.5 * u} /><Txt x={x0 - 12} y={Y(v)} text={fmt(v)} fs={tfs} fill={s.inkSoft} halo={s.bg} anchor="end" /></g>)}
        <line x1={x0} x2={x1} y1={Y(Math.max(dom.min, Math.min(dom.max, 0)))} y2={Y(Math.max(dom.min, Math.min(dom.max, 0)))} stroke={s.ink} strokeWidth={2.6 * u} />
        {cats.map((c, i) => i % every === 0 && <Txt key={'c' + i} x={X(i)} y={y1 + 14 + fs * 0.7} text={c} fs={fs} fill={i === hlC && hp > 0.5 ? s.ink : s.inkSoft} weight={i === hlC && hp > 0.5 ? 700 : 500} />)}
        {params.axis?.label && <Txt x={x0 - tickW + 4} y={top - fs * 0.8} text={params.axis.label} fs={fs * 0.95} fill={s.inkSoft} anchor="start" weight={600} />}
        {params.categoryLabel && <Txt x={(x0 + x1) / 2} y={height - fs * 0.7} text={params.categoryLabel} fs={fs * 0.95} fill={s.inkSoft} weight={600} />}
      </g>
      {hlC >= 0 && hp > 0 && <line x1={X(hlC)} x2={X(hlC)} y1={y0} y2={y1} stroke={s.ink} strokeOpacity={0.35 * hp} strokeWidth={2 * u} strokeDasharray={`${8 * u} ${8 * u}`} />}
      {series.map((sr, si) => {
        const col = seriesColor(base, params, si);
        const p = time.progress(params.at, 1700, {easing: 'inOut', fallbackMs: 600 + si * 450});
        if (p <= 0.001) return null;
        const t = truncateByLength([screen[si]], p);
        const dim = hlC >= 0 && si !== hlS ? 1 - 0.5 * hp : 1;
        const eP = clamp01((p - 0.9) * 10);
        return (
          <g key={'s' + si} opacity={dim}>
            <g fill="none" stroke={col.solid} strokeWidth={5.5 * u} strokeLinecap="round" strokeLinejoin="round">{t.pieces.map((pc, k) => <path key={k} d={toPath(pc)} />)}</g>
            {sr.values.map((v, i) => {
              const reach = nC > 1 ? i / (nC - 1) : 0;
              const mp = clamp01((p - reach) * 7 + (reach === 0 ? 1 : 0));
              if (mp <= 0.01) return null;
              const isHl = hlC === i && hlS === si;
              const lab = plan.placed.get(`${si}:${i}`);
              const showLab = params.valueLabels !== false && (nC <= 8 || isHl) && mp >= 1 && lab && (nS <= 2 || isHl);
              return (
                <g key={i}>
                  <circle cx={X(i)} cy={Y(v)} r={(9 * u + 1) * (0.4 + 0.6 * mp) * (isHl ? 1 + 0.45 * hp : 1)} fill={col.solid} stroke={s.bg} strokeWidth={3 * u} opacity={clamp01(mp * 2)} />
                  {isHl && hp > 0 && <circle cx={X(i)} cy={Y(v)} r={(9 * u + 1) * 1.6 + 8 * u * (1 - hp)} fill="none" stroke={col.solid} strokeWidth={3 * u} opacity={0.8 * hp} />}
                  {showLab && <Txt x={lab!.cx} y={lab!.cy} text={fmt(v)} fs={fs} fill={readable(s, col.solid)} halo={s.bg} weight={700} opacity={clamp01((mp - 0.6) * 2.5)} />}
                </g>
              );
            })}
            {direct && <Txt x={X(nC - 1) + 22} y={plan.endY[si]} text={nameBlocks[si].lines} fs={fs} fill={readable(s, col.solid)} halo={s.bg} anchor="start" weight={700} opacity={eP} />}
          </g>
        );
      })}
      {showLegend && <Legend names={series.map((x) => x.name)} colors={series.map((_, i) => seriesColor(base, params, i).solid)} base={base} x={20} y={(params.title ? fs * 1.9 : 0) + fs * 0.3} maxW={width - 40} opacity={axisIn} />}
    </g>
  );
};

// ------------------------------------------------------------------------------------------------ pie and donut

const wedge = (cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string => {
  const pt = (r: number, a: number) => [cx + Math.sin((a * Math.PI) / 180) * r, cy - Math.cos((a * Math.PI) / 180) * r];
  const sweep = a1 - a0;
  if (sweep <= 0.01) return '';
  if (sweep >= 359.99) {
    const [ax, ay] = pt(r1, 0), [bx, by] = pt(r1, 180);
    const outer = `M${ax} ${ay}A${r1} ${r1} 0 1 1 ${bx} ${by}A${r1} ${r1} 0 1 1 ${ax} ${ay}Z`;
    if (r0 <= 0) return outer;
    const [cx0, cy0] = pt(r0, 0), [dx0, dy0] = pt(r0, 180);
    return outer + `M${cx0} ${cy0}A${r0} ${r0} 0 1 0 ${dx0} ${dy0}A${r0} ${r0} 0 1 0 ${cx0} ${cy0}Z`;
  }
  const large = sweep > 180 ? 1 : 0;
  const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1);
  if (r0 <= 0) return `M${cx} ${cy}L${x0.toFixed(2)} ${y0.toFixed(2)}A${r1} ${r1} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`;
  const [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r1} ${r1} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}A${r0} ${r0} 0 ${large} 0 ${x3.toFixed(2)} ${y3.toFixed(2)}Z`;
};

const Pie: React.FC<Ctx & {width: number; height: number; donut: boolean}> = ({params, time, base, fmt, hp, width, height, donut}) => {
  const {fs, u, s} = base;
  const cats = params.categories ?? [];
  const values = params.series?.[0]?.values ?? [];
  const slices = useMemo(() => pieSlices(values), [JSON.stringify(values)]);
  const total = values.reduce((a, v) => a + (v > 0 ? v : 0), 0);
  const hlC = params.highlight?.category ?? -1;
  const top = params.title ? fs * 1.9 : 0;
  const key = JSON.stringify(params);
  const lay = useMemo(() => {
    const wrapW = Math.max(120, Math.min(width * 0.27, 330));
    const labels = slices.map((sl, i) => {
      const val = params.showPercent ? `${Math.round(sl.fraction * 100)}%` : fmt(sl.value);
      const nameBlock = measureBlock(cats[i] ?? '', fs, wrapW, 600, 2);
      const lines = [...nameBlock.lines, val];
      return {lines, w: Math.max(nameBlock.w, textWidth(val, fs, 700)) + 8, h: lines.length * fs * 1.3};
    });
    const lw = Math.max(...labels.map((l) => l.w)), lh = Math.max(...labels.map((l) => l.h));
    const availH = height - top;
    const cx = width / 2, cy = top + availH / 2;
    const R = Math.max(40, pieRadius(width, availH, lw, lh, fs));
    const pt = (a: number, r: number) => ({x: cx + Math.sin((a * Math.PI) / 180) * r, y: cy - Math.cos((a * Math.PI) / 180) * r});
    const ring: [number, number][] = Array.from({length: 41}, (_, k) => [pt((k / 40) * 360, R + 4).x, pt((k / 40) * 360, R + 4).y]);
    const obstacles = polylineBoxes(ring, R * 0.3, 2);
    const order = slices.map((_, i) => i).filter((i) => slices[i].fraction > 0);
    const reqs = order.map((i) => {
      const a = slices[i].midDeg, anchor = pt(a, R * 1.02);
      const dirDeg = (a - 90 + 360) % 360;
      return {id: String(i), ax: anchor.x, ay: anchor.y, w: labels[i].w, h: labels[i].h, r: 6, prefer: [dirDeg, (dirDeg + 25) % 360, (dirDeg + 335) % 360]};
    });
    const placed = placeLabels(reqs, {bounds: {x: 6, y: top + 4, w: width - 12, h: availH - 8}, obstacles, gap: 14});
    return {labels, cx, cy, R, pt, placed: new Map(placed.map((p) => [p.id, p]))};
  }, [key, width, height]);
  const {cx, cy, R, pt} = lay;
  const hole = donut ? R * 0.58 : 0;
  const axisIn = clamp01(time.progress(params.at, 300, {fallbackMs: 0}) * 2);
  return (
    <g opacity={axisIn}>
      {slices.map((sl, i) => {
        if (sl.fraction <= 0) return null;
        const g = time.stagger(params.at, i, 420, 900, {easing: 'inOut', fallbackMs: 500});
        if (g <= 0.001) return null;
        const col = accentOf(s, i);
        const isHl = i === hlC;
        const dim = hlC >= 0 ? 1 - 0.6 * hp * (isHl ? 0 : 1) : 1;
        const a0 = sl.startDeg, a1 = a0 + (sl.endDeg - sl.startDeg) * g;
        const off = isHl ? R * 0.09 * hp : 0;
        const o = pt(sl.midDeg, off);
        const dx = o.x - cx, dy = o.y - cy;
        const lab = lay.placed.get(String(i));
        const lp = clamp01((g - 0.7) * 3.3);
        const edge = pt(sl.midDeg, R * 1.0);
        const labCol = lab ? {x: Math.min(lab.x + lab.w, Math.max(lab.x, edge.x)), y: Math.min(lab.y + lab.h, Math.max(lab.y, edge.y))} : null;
        return (
          <g key={i} opacity={dim}>
            <g transform={`translate(${dx} ${dy})`}>
              <path d={wedge(cx, cy, hole, R, a0, a1)} fill={col.solid} fillRule="evenodd" stroke={s.bg} strokeWidth={3.5 * u} strokeLinejoin="round" />
            </g>
            {lab && lp > 0 && (
              <g opacity={lp}>
                {Math.hypot(labCol!.x - (edge.x + dx), labCol!.y - (edge.y + dy)) > 12 && <line x1={edge.x + dx} y1={edge.y + dy} x2={labCol!.x} y2={labCol!.y} stroke={col.solid} strokeWidth={2.5 * u} />}
                <Txt x={lab.cx} y={lab.cy} text={lay.labels[i].lines} fs={fs} fill={isHl ? s.ink : s.ink} halo={s.bg} weight={isHl && hp > 0.5 ? 700 : 600} />
              </g>
            )}
          </g>
        );
      })}
      {donut && (
        <g opacity={clamp01((time.stagger(params.at, slices.length, 420, 600, {fallbackMs: 500}) - 0.2) * 1.25)}>
          <Txt x={cx} y={cy - (params.centerLabel ? fs * 0.45 : 0)} text={fmt(total)} fs={fs * 1.35} fill={s.ink} weight={800} />
          {params.centerLabel && <Txt x={cx} y={cy + fs * 0.85} text={params.centerLabel} fs={fs * 0.9} fill={s.inkSoft} />}
        </g>
      )}
    </g>
  );
};

// ------------------------------------------------------------------------------------------------ entry

export const Chart: React.FC<PanelRenderProps<ChartParams>> = ({params, time, width, height}) => {
  const base = useBase(width, height);
  const fmt = useFormat(params);
  const hp = params.highlight ? time.progress(params.highlight.at, 700, {easing: 'inOut', fallbackMs: 3500}) : 0;
  const ctx: Ctx = {params, time, base, fmt, hp};
  const titleH = 0;
  void titleH;
  return (
    <Canvas width={width} height={height}>
      <Title title={params.title} base={base} opacity={clamp01(time.progress(undefined, 500) * 2)} />
      {(params.kind === 'bar' || params.kind === 'hbar') && <Bars {...ctx} width={width} height={height} histogram={false} />}
      {params.kind === 'histogram' && <Bars {...ctx} width={width} height={height} histogram />}
      {params.kind === 'line' && <Lines {...ctx} width={width} height={height} />}
      {(params.kind === 'pie' || params.kind === 'donut') && <Pie {...ctx} width={width} height={height} donut={params.kind === 'donut'} />}
    </Canvas>
  );
};
