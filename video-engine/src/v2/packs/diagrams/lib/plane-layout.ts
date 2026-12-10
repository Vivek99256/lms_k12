// Layout of a coordinate plane inside a panel: margins from the real label sizes, nice ticks that never collide, data -> pixel maps. Pure.
import {niceTicks, formatNumber, type Ticks} from './ticks.ts';
import {textWidth} from './text.ts';

export type AxisIn = {min: number; max: number; step?: number; label?: string};
export type PlaneLayout = {
  x0: number; y0: number; x1: number; y1: number; pw: number; ph: number;
  X: (v: number) => number; Y: (v: number) => number;
  xt: Ticks; yt: Ticks; tfs: number;
  /** Axis lines in px: the y axis sits at x = yAxisX, the x axis at y = xAxisY (through the origin when it is in range, else on the nearer edge). */
  xAxisY: number; yAxisX: number; xAxisAtEdge: boolean; yAxisAtEdge: boolean;
  /** Draw every n-th tick label (1 = all). */
  xEvery: number; yEvery: number;
  xLabels: string[]; yLabels: string[];
  view: {xmin: number; xmax: number; ymin: number; ymax: number};
};

const fmt = (t: Ticks) => t.ticks.map((v) => formatNumber(v, t.decimals));

export function planeLayout(x: AxisIn, y: AxisIn, o: {width: number; height: number; fs: number; u: number; hasTitle: boolean; equal: boolean}): PlaneLayout {
  const {width, height, fs} = o;
  const tfs = fs * 0.88;
  const xmin = Math.min(x.min, x.max), xmax = Math.max(x.min, x.max), ymin = Math.min(y.min, y.max), ymax = Math.max(y.min, y.max);
  const xAtEdge = !(ymin < 0 && ymax > 0), yAtEdge = !(xmin < 0 && xmax > 0);
  const xAxisValue = Math.min(ymax, Math.max(ymin, 0)), yAxisValue = Math.min(xmax, Math.max(xmin, 0));
  const top = (o.hasTitle ? fs * 1.9 : 0) + fs * 0.9;
  const right = x.label ? Math.max(fs * 1.1, textWidth(x.label, fs) + 24) : 24;
  const bottom = xAtEdge ? tfs * 1.35 + 18 : 20;
  let left = yAtEdge ? tfs * 3.2 : 18;
  let yt = niceTicks(ymin, ymax, 5, {step: y.step});
  let xt = niceTicks(xmin, xmax, 6, {step: x.step});
  for (let pass = 0; pass < 2; pass++) {
    const ph = Math.max(60, height - top - bottom);
    yt = niceTicks(ymin, ymax, Math.max(2, Math.floor(ph / (tfs * 2.5))), {step: y.step});
    const yl = fmt(yt);
    if (yAtEdge) left = Math.max(...yl.map((s) => textWidth(s, tfs))) + 26;
    const pw = Math.max(60, width - left - right);
    xt = niceTicks(xmin, xmax, Math.max(2, Math.floor(pw / (Math.max(...fmt(xt).map((s) => textWidth(s, tfs))) * 2 + 20))), {step: x.step});
  }
  // end labels (the first and last x tick) are centred on the plot edge: keep half of them inside the panel
  const edgeHalf = Math.max(...[xt.ticks[0], xt.ticks[xt.ticks.length - 1]].map((v) => textWidth(formatNumber(v, xt.decimals), tfs) / 2)) + 8;
  left = Math.max(left, edgeHalf);
  const rightM = Math.max(right, edgeHalf);
  let x0 = left, x1 = width - rightM, y0 = top, y1 = height - bottom;
  if (o.equal) {
    const ppu = Math.min((x1 - x0) / (xmax - xmin), (y1 - y0) / (ymax - ymin));
    const w = ppu * (xmax - xmin), h = ppu * (ymax - ymin);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    x0 = cx - w / 2; x1 = cx + w / 2; y0 = cy - h / 2; y1 = cy + h / 2;
  }
  const pw = x1 - x0, ph = y1 - y0;
  const X = (v: number) => x0 + ((v - xmin) / (xmax - xmin)) * pw;
  const Y = (v: number) => y1 - ((v - ymin) / (ymax - ymin)) * ph;
  const xLabels = fmt(xt), yLabels = fmt(yt);
  // thin the labels if they would touch
  const every = (labels: string[], ticks: number[], toPx: (v: number) => number, size: (s: string) => number, minGap: number) => {
    for (let k = 1; k <= 8; k++) {
      let ok = true, prevEnd = -Infinity;
      for (let i = 0; i < ticks.length; i += k) {
        const c = toPx(ticks[i]), w = size(labels[i]);
        if (c - w / 2 < prevEnd + minGap) { ok = false; break; }
        prevEnd = c + w / 2;
      }
      if (ok) return k;
    }
    return 8;
  };
  const xEvery = every(xLabels, xt.ticks, X, (s) => textWidth(s, tfs), 12);
  const yEvery = every(yLabels, yt.ticks, (v) => -Y(v), () => tfs * 1.3, 4);
  return {x0, y0, x1, y1, pw, ph, X, Y, xt, yt, tfs, xAxisY: Y(xAxisValue), yAxisX: X(yAxisValue), xAxisAtEdge: xAtEdge, yAxisAtEdge: yAtEdge, xEvery, yEvery, xLabels, yLabels, view: {xmin, xmax, ymin, ymax}};
}
