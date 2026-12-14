// The whiteboard writer. Text is ALWAYS drawn by the browser (so Gujarati and Devanagari are shaped exactly right and the finished frame is plain text);
// while it is being written, an SVG mask built from the pen strokes of each glyph cluster reveals it along the stroke path, in stroke order, with a
// pen tip at the writing position. Progress is a pure function of `progress` (0..1), so a frame depends only on the narration time.
import React, {useId, useMemo} from 'react';
import type {InkLayout} from '../ink-types.ts';
import {STACKS} from '../fonts.ts';
import {useSurface} from '../theme.tsx';
import {canvasInk, MASK_PAD_EM} from './glyph-ink.ts';
import {defaultMeasurer, FONT_ROLES, type FontSpec} from './measure.ts';
import {PenTip} from './pen.tsx';
import {useTextReady} from './ready.ts';
import {markStrokes, type MarkSpec} from './hand-shapes.ts';
import {naturalWriteMsText} from './pace.ts';
import {placeLine, strokesOf, countClusters, type PlacedLine} from './write-layout.ts';
import {buildPlan, partialPoints, pathData, stateAt, type Plan, type PlanStroke, type StrokeIn, type PlanPt} from './writing-plan.ts';

export type HandWriteProps = {
  layout: InkLayout;
  /** 0..1 over the whole layout. */
  progress: number;
  /** Ink colour; default the surface ink. */
  color?: string;
  /** Slight pen tremor; default true. */
  natural?: boolean;
  /** Draw a pen tip at the writing position. */
  pen?: boolean;
  /** 0..1: the pen lifts away after the last stroke (only used once progress is 1). */
  penOut?: number;
};

export type WriteItem =
  | {kind: 'text'; text: string; x: number; baseline: number; size: number; font: FontSpec; color?: string}
  | {kind: 'rule'; x1: number; y1: number; x2: number; y2: number; width: number; color?: string}
  | {kind: 'mark'; spec: MarkSpec; color?: string};

export type WriteBlockProps = {
  items: WriteItem[];
  width: number;
  height: number;
  /** 0..1 over the whole block. */
  progress: number;
  /** Default ink colour. */
  color?: string;
  pen?: boolean;
  natural?: boolean;
  penOut?: number;
  /** Debug: draw the extracted pen strokes over the text (colour = order). Never used in a real render. */
  debug?: boolean;
  wordPause?: number;
  linePause?: number;
  /** Keep the pen inside the block (default true). */
  clipPen?: boolean;
};

const dist = (a: PlanPt, b: PlanPt) => Math.hypot(a.x - b.x, a.y - b.y);
const ruleStroke = (it: Extract<WriteItem, {kind: 'rule'}>): StrokeIn => {
  const n = Math.max(2, Math.ceil(dist({x: it.x1, y: it.y1, r: 0}, {x: it.x2, y: it.y2, r: 0}) / 10));
  return {kind: 'rule', color: it.color, pts: Array.from({length: n + 1}, (_, i) => ({x: it.x1 + ((it.x2 - it.x1) * i) / n, y: it.y1 + ((it.y2 - it.y1) * i) / n, r: it.width / 2}))};
};

/** Everything that depends only on the items (not on progress): placed lines, strokes in order, the timeline. */
export type Built = {plan: Plan; lines: PlacedLine[]; chars: number; size: number; byItem: (PlacedLine | null)[]};
export function buildBlock(items: WriteItem[], opts: {wordPause?: number; linePause?: number}): Built {
  const measure = defaultMeasurer();
  const strokes: StrokeIn[] = [];
  const byItem: (PlacedLine | null)[] = [];
  const lines: PlacedLine[] = [];
  items.forEach((it, gi) => {
    if (it.kind === 'text') {
      const pl = placeLine({text: it.text, x: it.x, baseline: it.baseline, size: it.size, font: it.font, color: it.color}, measure, canvasInk);
      byItem.push(pl); lines.push(pl);
      for (const s of strokesOf([pl], opts)) strokes.push({...s, group: gi});
    } else if (it.kind === 'rule') { byItem.push(null); strokes.push({...ruleStroke(it), group: gi, pauseAfter: 0.3}); }
    else { byItem.push(null); for (const pts of markStrokes(it.spec)) strokes.push({kind: 'mark', pts, color: it.color, group: gi}); }
  });
  const sizes = items.filter((i): i is Extract<WriteItem, {kind: 'text'}> => i.kind === 'text').map((i) => i.size);
  const size = sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 40;
  return {plan: buildPlan(strokes, {size}), lines, chars: countClusters(lines), size, byItem};
}

/** Natural time to write the block, in ms, at `cps` characters per second (default 7). Drawings count as a few characters. */
export function naturalWriteMs(items: WriteItem[], cps = 7): number {
  const texts = items.map((it) => (it.kind === 'text' ? it.text : 'abc'));
  return naturalWriteMsText(texts, cps);
}

const idOf = (raw: string) => raw.replace(/[^a-zA-Z0-9_-]/g, '');

export const WriteBlock: React.FC<WriteBlockProps> = ({items, width, height, progress, color, pen, natural = true, penOut = 0, debug, wordPause, linePause, clipPen = true}) => {
  const surface = useSurface();
  const ready = useTextReady();
  const baseId = idOf(useId());
  const maskId = baseId + 'm', clipId = baseId + 'c';
  const key = useMemo(() => JSON.stringify(items), [items]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the serialised items on purpose (callers build a new array every render)
  const built = useMemo(() => (ready ? buildBlock(items, {wordPause, linePause}) : null), [ready, key, wordPause, linePause]);
  if (!ready || !built) return <div style={{width, height}} />;
  const {plan, byItem} = built;
  const u = Math.min(1, Math.max(0, progress));
  const done = u >= 1;
  const st = stateAt(plan, u);
  const ink = color ?? surface.ink;
  const padPx = (s: PlanStroke) => MASK_PAD_EM * built.size + 0.6 + (s.kind === 'headline' ? 0.4 : 0);

  // visible hand-drawn strokes (rules and marks) and the text mask
  const visible: React.ReactNode[] = [];
  const maskNodes: React.ReactNode[] = [];
  const dbg: React.ReactNode[] = [];
  plan.strokes.forEach((s, i) => {
    const q = st.local[i];
    if (q <= 0) return;
    if (s.kind === 'rule' || s.kind === 'mark') {
      const pts = q >= 1 ? s.pts : partialPoints(s, 0, s.pts.length - 1, q * s.len);
      if (pts.length >= 2) visible.push(...chunkPaths(s, q, `v${i}`, s.color ?? ink, 0));
      return;
    }
    if (done) return;
    if (s.pts.length === 1) { maskNodes.push(<circle key={`m${i}`} cx={s.pts[0].x} cy={s.pts[0].y} r={s.pts[0].r + padPx(s)} fill="#fff" />); return; }
    maskNodes.push(...chunkPaths(s, q, `m${i}`, '#fff', padPx(s)));
    if (debug) dbg.push(<path key={`d${i}`} d={pathData(s.pts)} fill="none" stroke={`hsl(${(i * 67) % 360} 90% 40%)`} strokeWidth={1.5} />);
  });

  const texts = items.map((it, gi) => {
    if (it.kind !== 'text') return null;
    const col = it.color ?? ink;
    return (
      <text key={gi} x={it.x} y={it.baseline} fill={col} fontFamily={it.font.family} fontWeight={it.font.weight ?? 400} fontStyle={it.font.italic ? 'italic' : 'normal'} fontSize={it.size}
        style={{whiteSpace: 'pre', textRendering: 'geometricPrecision'}}>{byItem[gi]?.text ?? it.text}</text>
    );
  });

  // pen tip
  let penNode: React.ReactNode = null;
  if (pen && u > 0 && st.pen) {
    const lastIdx = Math.max(0, st.local.filter((v) => v > 0).length - 1);
    const penColor = plan.strokes[st.pen.stroke >= 0 ? st.pen.stroke : lastIdx]?.color ?? ink;
    const t = u * 700;
    const trem = natural ? {x: 0.45 * Math.sin(t * 2.3) + 0.25 * Math.sin(t * 5.1), y: 0.45 * Math.sin(t * 1.9 + 1) + 0.25 * Math.sin(t * 4.3)} : {x: 0, y: 0};
    const out = done ? Math.min(1, Math.max(0, penOut)) : 0;
    const fadeIn = Math.min(1, u / 0.015);
    penNode = <PenTip x={st.pen.x + trem.x + out * built.size * 2.2} y={st.pen.y + trem.y - out * built.size * 1.6} color={penColor} cap={surface.inkSoft} size={built.size} opacity={fadeIn * (1 - out)} />;
    if (done && penOut <= 0) penNode = null;
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
      <defs>
        <clipPath id={clipId}><rect x={0} y={0} width={width} height={height} /></clipPath>
      </defs>
      {!done && (
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x={-width} y={-height} width={width * 3} height={height * 3}>{maskNodes}</mask>
        </defs>
      )}
      <g mask={done ? undefined : `url(#${maskId})`}>{texts}</g>
      {visible}
      {dbg}
      {penNode && (clipPen ? <g clipPath={`url(#${clipId})`}>{penNode}</g> : penNode)}
    </svg>
  );
};

/** SVG paths of a stroke up to progress q, one per width chunk. `pad` widens the pen (used for the mask). */
function chunkPaths(s: PlanStroke, q: number, key: string, stroke: string, pad: number): React.ReactNode[] {
  const upto = q >= 1 ? s.len : q * s.len;
  const out: React.ReactNode[] = [];
  s.chunks.forEach((c, ci) => {
    if (upto <= c.startLen + 0.01) return;
    const pts = partialPoints(s, c.from, c.to, Math.min(upto, c.endLen));
    if (pts.length < 2) return;
    out.push(<path key={`${key}.${ci}`} d={pathData(pts)} fill="none" stroke={stroke} strokeWidth={2 * (c.r + pad)} strokeLinecap="round" strokeLinejoin="round" />);
  });
  return out;
}

// --------------------------------------------------------------------------------------------- InkLayout adapter

const fontFor = (font: 'ui' | 'hand' | 'math' | undefined, weight?: number, italic?: boolean): FontSpec => ({family: font === 'ui' ? STACKS.ui : STACKS.hand, weight: weight ?? FONT_ROLES.hand.weight, italic});

/** Backwards-compatible entry used by the maths pack: animate an `InkLayout` (positioned text runs and rules) as handwriting. */
export const HandWrite: React.FC<HandWriteProps> = ({layout, progress, color, natural, pen, penOut}) => {
  const ready = useTextReady();
  const key = useMemo(() => JSON.stringify(layout), [layout]);
  const items = useMemo<WriteItem[]>(() => {
    if (!ready) return [];
    const measure = defaultMeasurer();
    return layout.items.map((it): WriteItem => {
      if (it.kind === 'rule') return {kind: 'rule', x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2, width: it.width, color: it.color};
      const font = fontFor(it.font, it.weight, it.italic);
      const x = it.anchor === 'middle' ? it.x - measure(it.text, font, it.size) / 2 : it.x;
      return {kind: 'text', text: it.text, x, baseline: it.y, size: it.size, font, color: it.color};
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the serialised layout
  }, [ready, key]);
  return (
    <div style={{position: 'relative', width: layout.width, height: layout.height}}>
      <WriteBlock items={items} width={layout.width} height={layout.height} progress={progress} color={color} pen={pen} natural={natural !== false} penOut={penOut} />
    </div>
  );
};
