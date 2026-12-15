// Turns lines of text into a placed set of clusters and then into pen strokes in writing order. Pure: the ruler (`measure`) and the ink source (`inkOf`,
// which returns the pen strokes of one cluster in em units) are injected, so this runs under Node with fakes and in the browser with the canvas.
import {graphemeOffsets, splitGraphemes} from './graphemes.ts';
import type {FontSpec, Measurer} from './measure.ts';
import {scriptOf} from './script.ts';
import type {TextScript} from './script.ts';
import type {StrokeIn} from './writing-plan.ts';
import type {OrderedStroke} from './stroke-order.ts';

export type EmPt = {x: number; y: number; r: number};
export type EmStroke = {pts: EmPt[]; kind: OrderedStroke['kind']};
/** The strokes of one cluster, in em units relative to its baseline-left origin (y down). */
export type ClusterInk = {body: EmStroke[]; headline: EmStroke[]; above: EmStroke[]};
export type InkSource = (cluster: string, font: FontSpec) => ClusterInk | null;

export type LineIn = {text: string; /** left of the line, px */ x: number; /** baseline y, px */ baseline: number; size: number; font: FontSpec; color?: string};
export type PlacedCluster = {text: string; /** offset of the cluster origin from the line's x, px */ dx: number; word: number; ink: ClusterInk | null; script: TextScript | 'any'};
export type PlacedLine = LineIn & {width: number; clusters: PlacedCluster[]; script: ReturnType<typeof scriptOf>};

export function placeLine(line: LineIn, measure: Measurer, inkOf: InkSource): PlacedLine {
  const offs = graphemeOffsets(line.text);
  const gs = splitGraphemes(line.text);
  const clusters: PlacedCluster[] = [];
  let word = -1, inSpace = true;
  gs.forEach((g, k) => {
    const space = /^\s+$/.test(g);
    if (!space && inSpace) word++;
    inSpace = space;
    const dx = measure(line.text.slice(0, offs[k]), line.font, line.size);
    clusters.push({text: g, dx, word: space ? -1 : word, ink: space ? null : inkOf(g, line.font), script: scriptOf(g)});
  });
  return {...line, width: measure(line.text, line.font, line.size), clusters, script: scriptOf(line.text)};
}

const toPx = (st: EmStroke, line: PlacedLine, c: PlacedCluster): StrokeIn => ({
  kind: st.kind,
  color: line.color,
  pts: st.pts.map((p) => ({x: line.x + c.dx + p.x * line.size, y: line.baseline + p.y * line.size, r: p.r * line.size})),
});

/** Join headline pieces that touch or nearly touch into one stroke (a word's headline is written in one sweep). */
export function joinHeadlines(pieces: StrokeIn[], gap: number): StrokeIn[] {
  const sorted = [...pieces].sort((a, b) => a.pts[0].x - b.pts[0].x);
  const out: StrokeIn[] = [];
  for (const p of sorted) {
    const last = out[out.length - 1];
    if (last) {
      const end = last.pts[last.pts.length - 1];
      if (p.pts[0].x - end.x <= gap && Math.abs(p.pts[0].y - end.y) <= gap) { last.pts = [...last.pts, ...p.pts]; continue; }
    }
    out.push({...p, pts: [...p.pts]});
  }
  return out;
}

/** The strokes of the lines in writing order. `wordPause` / `linePause` are put on the last stroke of a word / line. */
export function strokesOf(lines: PlacedLine[], opts: {wordPause?: number; linePause?: number} = {}): StrokeIn[] {
  const wp = opts.wordPause ?? 0.4, lp = opts.linePause ?? 0.9;
  const out: StrokeIn[] = [];
  lines.forEach((line, li) => {
    const words = new Map<number, PlacedCluster[]>();
    for (const c of line.clusters) if (c.word >= 0) words.set(c.word, [...(words.get(c.word) ?? []), c]);
    const ordered = [...words.keys()].sort((a, b) => a - b);
    ordered.forEach((w, wi) => {
      const cs = words.get(w)!;
      const run: StrokeIn[] = [];
      const heads: StrokeIn[] = [];
      const aboves: StrokeIn[] = [];
      for (const c of cs) {
        if (!c.ink) continue;
        for (const s of c.ink.body) run.push(toPx(s, line, c));
        for (const s of c.ink.headline) heads.push(toPx(s, line, c));
        for (const s of c.ink.above) aboves.push(toPx(s, line, c));
      }
      run.push(...joinHeadlines(heads, 0.12 * line.size), ...aboves);
      run.forEach((s) => { s.group = li; });
      if (run.length) run[run.length - 1].pauseAfter = wi === ordered.length - 1 ? lp : wp;
      out.push(...run);
    });
  });
  return out;
}

/** Number of written characters (clusters that are not spaces): the length a viewer counts, used for the natural pace. */
export const countClusters = (lines: {text: string}[]) => lines.reduce((n, l) => n + splitGraphemes(l.text).filter((g) => !/^\s+$/.test(g)).length, 0);
