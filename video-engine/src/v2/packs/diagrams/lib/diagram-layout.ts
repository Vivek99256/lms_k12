// Labelled diagram layout (pure): fits a drawing given in its own coordinates, and places part labels either as callouts in two columns with leader
// lines (wide panels) or as numbered badges with a legend underneath (narrow panels). Importable by plain Node.
import {measureBlock, lineHeight} from './text.ts';
import {layoutCallouts, type Box} from './labels.ts';
import {pathBBox, safePath} from './svg-path.ts';

export type ShapeKind = 'path' | 'rect' | 'circle' | 'ellipse' | 'line' | 'polygon';
export type DShape = {
  id?: string; kind: ShapeKind; d?: string; x?: number; y?: number; w?: number; h?: number; r?: number; rx?: number; ry?: number;
  x1?: number; y1?: number; x2?: number; y2?: number; points?: [number, number][];
};
export type DPart = {label: string; detail?: string; id?: string; x?: number; y?: number; side?: 'left' | 'right'};

/** Centre of a shape in drawing coordinates, or null when it cannot be worked out. */
export function shapeCenter(s: DShape): {x: number; y: number} | null {
  switch (s.kind) {
    case 'rect': return s.x !== undefined && s.y !== undefined && s.w !== undefined && s.h !== undefined ? {x: s.x + s.w / 2, y: s.y + s.h / 2} : null;
    case 'circle': case 'ellipse': return s.x !== undefined && s.y !== undefined ? {x: s.x, y: s.y} : null;
    case 'line': return s.x1 !== undefined && s.y1 !== undefined && s.x2 !== undefined && s.y2 !== undefined ? {x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2} : null;
    case 'polygon': return s.points && s.points.length ? {x: s.points.reduce((a, p) => a + p[0], 0) / s.points.length, y: s.points.reduce((a, p) => a + p[1], 0) / s.points.length} : null;
    case 'path': { const d = safePath(s.d); const b = d ? pathBBox(d) : null; return b ? {x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2} : null; }
  }
}

export type PlacedPart = {
  i: number; anchor: {x: number; y: number};
  /** callouts: the text box and the leader polyline from the anchor to it */
  box?: Box; align?: 'start' | 'end'; leader?: [number, number][];
  labelLines: string[]; detailLines: string[]; lh: number;
  /** legend: the badge on the drawing and the legend entry */
  legend?: {x: number; y: number; w: number};
};
export type DiagramLayout = {
  mode: 'callouts' | 'legend';
  art: {x: number; y: number; scale: number; w: number; h: number; vbW: number; vbH: number};
  parts: PlacedPart[]; fs: number; fits: boolean;
};

export type DiagramInput = {viewBox: [number, number]; shapes: DShape[]; parts: DPart[]; style?: 'auto' | 'callouts' | 'legend'};
export type DiagramOpts = {width: number; height: number; top: number; fs: number};

export function layoutDiagram(inp: DiagramInput, o: DiagramOpts): DiagramLayout {
  const {width, height, top, fs} = o;
  const [vbW, vbH] = inp.viewBox;
  const pad = fs * 0.7;
  const style = inp.style && inp.style !== 'auto' ? inp.style : width / height >= 1.3 ? 'callouts' : 'legend';
  const anchors = inp.parts.map((pt) => {
    if (pt.x !== undefined && pt.y !== undefined) return {x: pt.x, y: pt.y};
    const s = inp.shapes.find((q) => q.id === pt.id);
    return (s && shapeCenter(s)) ?? {x: vbW / 2, y: vbH / 2};
  });
  const fit = (box: Box) => {
    const scale = Math.min(box.w / vbW, box.h / vbH);
    return {scale, w: vbW * scale, h: vbH * scale, x: box.x + (box.w - vbW * scale) / 2, y: box.y + (box.h - vbH * scale) / 2};
  };
  const toScreen = (a: {x: number; y: number}, art: {x: number; y: number; scale: number}) => ({x: art.x + a.x * art.scale, y: art.y + a.y * art.scale});

  if (style === 'callouts') {
    const wrapW = Math.max(fs * 5, Math.min(fs * 11, width * 0.27));
    const ms = inp.parts.map((pt) => { const lab = measureBlock(pt.label, fs, wrapW, 700, 3), det = pt.detail ? measureBlock(pt.detail, fs, wrapW, 400, 3) : null; return {lab, det, w: Math.max(lab.w, det?.w ?? 0), h: lab.h + (det?.h ?? 0), lh: Math.max(lab.lh, det?.lh ?? 0)}; });
    const colW = Math.max(...ms.map((m) => m.w)) + fs * 0.3;
    const leaderGap = fs * 1.5;
    const artBox: Box = {x: pad + colW + leaderGap, y: top + pad, w: width - 2 * (pad + colW + leaderGap), h: height - top - 2 * pad};
    if (artBox.w >= width * 0.3) {
      const art = fit(artBox);
      const scr = anchors.map((a) => toScreen(a, art));
      const left: Box = {x: pad, y: top + pad, w: colW, h: height - top - 2 * pad}, right: Box = {x: width - pad - colW, y: top + pad, w: colW, h: height - top - 2 * pad};
      const placed = layoutCallouts(inp.parts.map((pt, i) => ({id: String(i), ax: scr[i].x, ay: scr[i].y, w: ms[i].w, h: ms[i].h, side: pt.side})), {left, right, centerX: width / 2, gap: fs * 0.45});
      const parts: PlacedPart[] = inp.parts.map((_, i) => {
        const q = placed[i], m = ms[i];
        const edge: [number, number] = [q.side === 'left' ? q.x + q.w + fs * 0.25 : q.x - fs * 0.25, q.ly];
        return {i, anchor: scr[i], box: {x: q.x, y: q.y, w: q.w, h: q.h}, align: q.side === 'left' ? 'end' : 'start', leader: [[scr[i].x, scr[i].y], edge], labelLines: m.lab.lines, detailLines: m.det?.lines ?? [], lh: m.lh};
      });
      return {mode: 'callouts', art: {...art, vbW, vbH}, parts, fs, fits: placed.every((q) => q.y >= top && q.y + q.h <= height)};
    }
  }
  // legend: badges on the drawing, a numbered list underneath
  const lh = lineHeight(inp.parts.map((q) => q.label).join(''), fs);
  const badge = fs * 1.25;
  const labW = inp.parts.map((pt) => measureBlock(pt.label, fs, width - 2 * pad - badge - fs * 0.4, 700, 2));
  const maxLab = Math.max(...labW.map((m) => m.w));
  const n = inp.parts.length;
  const cols = n > 4 && maxLab + badge + fs * 0.6 <= (width - 2 * pad) / 2 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const rowH = (m: {h: number}) => Math.max(badge, m.h) + fs * 0.25;
  let legendH = 0;
  for (let r = 0; r < rows; r++) legendH += Math.max(...labW.slice(r * cols, r * cols + cols).map(rowH));
  const artBox: Box = {x: pad, y: top + pad, w: width - 2 * pad, h: Math.max(60, height - top - 2 * pad - legendH - fs * 0.5)};
  const art = fit(artBox);
  const scr = anchors.map((a) => toScreen(a, art));
  const colW = Math.min((width - 2 * pad) / cols, maxLab + badge + fs * 2.4);
  const x0 = (width - cols * colW) / 2;
  let y = height - pad - legendH;
  const parts: PlacedPart[] = [];
  for (let r = 0; r < rows; r++) {
    const h = Math.max(...labW.slice(r * cols, r * cols + cols).map(rowH));
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (i >= n) break;
      const m = labW[i];
      parts[i] = {i, anchor: scr[i], labelLines: m.lines, detailLines: [], lh: m.lh, legend: {x: x0 + c * colW, y: y + h / 2, w: colW}, box: {x: x0 + c * colW + badge + fs * 0.4, y: y + (h - m.h) / 2, w: m.w, h: m.h}, align: 'start'};
    }
    y += h;
  }
  return {mode: 'legend', art: {...art, vbW, vbH}, parts, fs, fits: art.h >= (height - top) * 0.3 && lh > 0};
}
