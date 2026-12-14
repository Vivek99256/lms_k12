// Timeline layout (pure): positions events on an axis, wraps their text, and keeps labels apart with lanes (horizontal) or 1D spreading (vertical).
import {measureBlock, textWidth, lineHeight} from './text.ts';
import {packLanes, spread1D, type Box} from './labels.ts';
import {formatNumber, niceTicks} from './ticks.ts';

export type TLEvent = {label: string; date?: string; detail?: string; pos?: number; to?: number};
export type TLItem = {
  i: number;
  /** the dot (or the start of a span) on the axis */
  dot: {x: number; y: number}; spanEnd?: {x: number; y: number};
  side: 0 | 1; level: number;
  /** text block: label (+ detail) box and, in vertical layouts, the separate date placement */
  box: Box; labelLines: string[]; detailLines: string[]; dateLines: string[]; lh: number;
  align: 'start' | 'middle'; textX: number;
  dateBox?: Box; dateAnchor?: 'end' | 'middle';
  /** polyline from the axis to the block */
  stem: [number, number][];
};
export type TLLayout = {
  orient: 'horizontal' | 'vertical';
  axis: {x1: number; y1: number; x2: number; y2: number};
  items: TLItem[]; ticks: {x: number; y: number; label: string | null; tx: number; ty: number; anchor: 'start' | 'middle' | 'end'}[];
  detailsDropped: boolean; fits: boolean; fs: number;
};

export type TLInput = {events: TLEvent[]; scale?: {min?: number; max?: number; ticks?: boolean}; orientation?: 'auto' | 'horizontal' | 'vertical'};
export type TLOpts = {width: number; height: number; top: number; fs: number};

/** Where each event sits along the axis as a 0..1 fraction, plus the end of a span when it has one. */
export function eventFractions(events: TLEvent[], scale?: {min?: number; max?: number}): {t: number; t2?: number}[] {
  const n = events.length;
  const all = events.every((e) => e.pos !== undefined);
  if (!all) return events.map((_, i) => ({t: n <= 1 ? 0.5 : i / (n - 1)}));
  let lo = scale?.min ?? Math.min(...events.map((e) => e.pos!)), hi = scale?.max ?? Math.max(...events.map((e) => e.to ?? e.pos!));
  if (!(hi > lo)) { lo -= 1; hi += 1; }
  const f = (v: number) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return events.map((e) => ({t: f(e.pos!), t2: e.to !== undefined ? f(e.to) : undefined}));
}

export const pickOrientation = (o: TLInput['orientation'], width: number, height: number): 'horizontal' | 'vertical' => (o === 'horizontal' || o === 'vertical' ? o : width / height >= 1.3 ? 'horizontal' : 'vertical');

type Measured = {labelLines: string[]; detailLines: string[]; dateLines: string[]; lh: number; w: number; h: number; labelW: number; dateW: number};
function measure(e: TLEvent, fs: number, wrapW: number, details: boolean, dateInside: boolean): Measured {
  const lab = measureBlock(e.label, fs, wrapW, 700, 3);
  const det = details && e.detail ? measureBlock(e.detail, fs, wrapW, 400, 2) : {lines: [] as string[], w: 0, h: 0, lh: lab.lh};
  const dateLines = e.date ? [e.date] : [];
  const lh = Math.max(lab.lh, det.lh, lineHeight(e.date ?? '', fs));
  const dateW = e.date ? textWidth(e.date, fs, 700) : 0;
  const lines = lab.lines.length + det.lines.length + (dateInside ? dateLines.length : 0);
  return {labelLines: lab.lines, detailLines: det.lines, dateLines, lh, w: Math.max(lab.w, det.w, dateInside ? dateW : 0), h: lines * lh, labelW: lab.w, dateW};
}

export function layoutTimeline(input: TLInput, o: TLOpts): TLLayout {
  const orient = pickOrientation(input.orientation, o.width, o.height);
  return orient === 'horizontal' ? horizontal(input, o) : vertical(input, o);
}

// ------------------------------------------------------------------------------------------------ horizontal

function horizontal(input: TLInput, o: TLOpts): TLLayout {
  const {width, height, top, fs} = o;
  const ev = input.events, n = ev.length;
  const pad = fs * 0.9, inset = fs * 0.7;
  const hasTicks = !!input.scale?.ticks && ev.every((e) => e.pos !== undefined);
  const baseOff = hasTicks ? fs * 1.9 : fs * 1.2, gapY = fs * 0.35;
  const availH = height - top - 16;
  const x0 = pad + inset, x1 = width - pad - inset;
  const fr = eventFractions(ev, input.scale);
  const xs = fr.map((f) => x0 + f.t * (x1 - x0));
  const xe = fr.map((f) => (f.t2 !== undefined ? x0 + f.t2 * (x1 - x0) : undefined));
  const anchorX = xs.map((x, i) => (xe[i] !== undefined ? (x + xe[i]!) / 2 : x));
  const slot = (width - 2 * pad) / n;

  const attempts: {details: boolean; mult: number}[] = [];
  for (const details of [true, false]) for (const mult of [1.9, 1.5, 1.2, 1.0]) attempts.push({details, mult});
  let best: {items: TLItem[]; A: number; B: number; fits: boolean; details: boolean} | null = null;
  for (const att of attempts) {
    if (att.details && !ev.some((e) => e.detail)) continue;
    const wrapW = Math.max(fs * 4.5, Math.min(fs * 12, slot * att.mult));
    const ms = ev.map((e) => measure(e, fs, wrapW, att.details, true));
    const cxs = ms.map((m, i) => Math.max(pad + m.w / 2, Math.min(width - pad - m.w / 2, anchorX[i])));
    const lanes = packLanes(ms.map((m, i) => ({pos: cxs[i], size: m.w + fs * 0.5})), {maxLevels: 3, gap: fs * 0.3, sides: 2});
    const levelH: number[][] = [[0, 0, 0], [0, 0, 0]];
    lanes.forEach((l, i) => { levelH[l.side][l.level] = Math.max(levelH[l.side][l.level], ms[i].h); });
    const offs: number[][] = [[0, 0, 0], [0, 0, 0]];
    const extent = [0, 0];
    for (const s of [0, 1]) {
      let acc = baseOff;
      for (let l = 0; l < 3; l++) { offs[s][l] = acc; if (levelH[s][l] > 0) acc += levelH[s][l] + gapY; }
      extent[s] = levelH[s].some((h) => h > 0) ? acc - gapY : baseOff;
    }
    const fits = extent[0] + extent[1] <= availH && !lanes.some((l) => l.overflow);
    const axisY = top + (availH - (extent[0] + extent[1])) / 2 + 8 + extent[0];
    const items: TLItem[] = ev.map((e, i) => {
      const m = ms[i], l = lanes[i];
      const bh = m.h, bw = m.w;
      const by = l.side === 0 ? axisY - offs[0][l.level] - bh : axisY + offs[1][l.level];
      const box = {x: cxs[i] - bw / 2, y: by, w: bw, h: bh};
      const edgeY = l.side === 0 ? by + bh : by;
      const sx = Math.max(box.x + fs * 0.2, Math.min(box.x + box.w - fs * 0.2, anchorX[i]));
      return {
        i, dot: {x: xs[i], y: axisY}, spanEnd: xe[i] !== undefined ? {x: xe[i]!, y: axisY} : undefined, side: l.side, level: l.level,
        box, labelLines: m.labelLines, detailLines: m.detailLines, dateLines: m.dateLines, lh: m.lh, align: 'middle', textX: cxs[i],
        stem: [[anchorX[i], axisY], [sx, edgeY]],
      };
    });
    if (!best || fits) best = {items, A: extent[0], B: extent[1], fits, details: att.details};
    if (fits) break;
  }
  const b = best!;
  const axisY = b.items[0].dot.y;
  const ticks: TLLayout['ticks'] = [];
  if (hasTicks) {
    const lo = input.scale?.min ?? Math.min(...ev.map((e) => e.pos!)), hi = input.scale?.max ?? Math.max(...ev.map((e) => e.to ?? e.pos!));
    const t = niceTicks(lo, hi, Math.max(3, Math.min(8, Math.floor((x1 - x0) / (fs * 4.5)))));
    for (const v of t.ticks) { const x = x0 + ((v - lo) / (hi - lo || 1)) * (x1 - x0); if (x >= x0 - 1 && x <= x1 + 1) ticks.push({x, y: axisY, label: formatNumber(v, t.decimals, {group: false}), tx: x, ty: axisY + fs * 0.95, anchor: 'middle'}); }
  }
  return {orient: 'horizontal', axis: {x1: pad, y1: axisY, x2: width - pad, y2: axisY}, items: b.items, ticks, detailsDropped: ev.some((e) => e.detail) && !b.details, fits: b.fits, fs};
}

// ------------------------------------------------------------------------------------------------ vertical

function vertical(input: TLInput, o: TLOpts): TLLayout {
  const {width, height, top, fs} = o;
  const ev = input.events, n = ev.length;
  const pad = fs * 0.7;
  const hasDates = ev.some((e) => e.date);
  const dateW = hasDates ? Math.min(fs * 7, Math.max(...ev.map((e) => (e.date ? textWidth(e.date, fs, 700) : 0)))) : 0;
  const ax = pad + (hasDates ? dateW + fs * 0.9 : fs * 0.6);
  const textX = ax + fs * 1.15;
  const wrapW = Math.max(fs * 5, width - textX - pad);
  const lo = top + pad + fs * 0.4, hi = height - pad - fs * 0.4;
  const fr = eventFractions(ev, input.scale);
  const ys = fr.map((f) => lo + f.t * (hi - lo));
  const ye = fr.map((f) => (f.t2 !== undefined ? lo + f.t2 * (hi - lo) : undefined));
  const anchorY = ys.map((y, i) => (ye[i] !== undefined ? (y + ye[i]!) / 2 : y));
  const gap = fs * 0.3;

  let chosen: {ms: Measured[]; cys: number[]; fits: boolean; details: boolean} | null = null;
  for (const details of [true, false]) {
    if (details && !ev.some((e) => e.detail)) continue;
    const ms = ev.map((e) => measure(e, fs, wrapW, details, false));
    // an event's label block must hold the date too when it has no column (no dates -> nothing to hold)
    const sizes = ms.map((m, k) => ({pos: anchorY[k], size: Math.max(m.h, lineHeight("x", fs))}));
    const total = sizes.reduce((a, s) => a + s.size, 0) + gap * (n - 1);
    const cys = spread1D(sizes, lo, hi, gap);
    const fits = total <= hi - lo;
    chosen = {ms, cys, fits, details};
    if (fits) break;
  }
  const c = chosen!;
  const items: TLItem[] = ev.map((e, i) => {
    const m = c.ms[i], h = Math.max(m.h, lineHeight('x', fs)), cy = c.cys[i];
    const box = {x: textX, y: cy - h / 2, w: m.w, h};
    const elbow = Math.abs(cy - anchorY[i]) > 2;
    const stem: [number, number][] = elbow ? [[ax, anchorY[i]], [ax + fs * 0.5, anchorY[i]], [ax + fs * 0.85, cy], [textX - fs * 0.15, cy]] : [[ax, anchorY[i]], [textX - fs * 0.15, cy]];
    return {
      i, dot: {x: ax, y: ys[i]}, spanEnd: ye[i] !== undefined ? {x: ax, y: ye[i]!} : undefined, side: 1, level: 0,
      box, labelLines: m.labelLines, detailLines: m.detailLines, dateLines: m.dateLines, lh: m.lh, align: 'start', textX,
      dateBox: e.date ? {x: pad, y: cy - m.lh / 2, w: dateW, h: m.lh} : undefined, dateAnchor: 'end' as const, stem,
    };
  });
  const ticks: TLLayout['ticks'] = [];
  if (input.scale?.ticks && ev.every((e) => e.pos !== undefined)) {
    const tlo = input.scale?.min ?? Math.min(...ev.map((e) => e.pos!)), thi = input.scale?.max ?? Math.max(...ev.map((e) => e.to ?? e.pos!));
    const t = niceTicks(tlo, thi, Math.max(3, Math.min(8, Math.floor((hi - lo) / (fs * 2.6)))));
    for (const v of t.ticks) { const y = lo + ((v - tlo) / (thi - tlo || 1)) * (hi - lo); if (y >= lo - 1 && y <= hi + 1) ticks.push({x: ax, y, label: hasDates ? null : formatNumber(v, t.decimals, {group: false}), tx: ax - fs * 0.5, ty: y, anchor: 'end'}); }
  }
  return {orient: 'vertical', axis: {x1: ax, y1: lo - fs * 0.3, x2: ax, y2: hi + fs * 0.3}, items, ticks, detailsDropped: ev.some((e) => e.detail) && !c.details, fits: c.fits, fs};
}
