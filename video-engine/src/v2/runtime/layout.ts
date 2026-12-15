// Pure layout for v2 scenes: a preset or percent regions -> named pixel rectangles inside the stage. No React, no Remotion (plain Node can import it).
// The content area is the legacy SAFE area (lib/theme.ts) scaled to the stage: the same side margins and bottom edge, so a v2 scene lines up with the
// older templates in one video. Without a scene header the top margin is smaller, and the caption band below is kept free when subtitles are on.
import type {LayoutSpec, Rect} from '../types.ts';
import {SAFE, H, W} from '../../lib/theme.ts';

export type Stage = {w: number; h: number};

/** Region names each preset produces. `main` is always present: the whole content area (a background or full-bleed panel can use it). */
export const LAYOUT_REGIONS: Record<string, string[]> = {
  full: ['main'],
  split: ['left', 'right', 'main'],
  'split-wide-left': ['left', 'right', 'main'],
  'split-wide-right': ['left', 'right', 'main'],
  stack: ['top', 'bottom', 'main'],
  'board-side': ['board', 'side', 'main'],
  triptych: ['left', 'center', 'right', 'main'],
  'stage-strip': ['stage', 'strip', 'main'],
};

const r = Math.round;
const FINITE = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * The area panels may use, in stage pixels. Sides and bottom follow the legacy SAFE area. `captions: true` keeps the band under the content free for
 * subtitles; `header: true` keeps the legacy heading band on top (SAFE.y), otherwise the top margin is smaller because v2 scenes draw no heading.
 */
export function contentArea(stage: Stage, opts: {captions?: boolean; header?: boolean} = {}): Rect {
  const sx = stage.w / W, sy = stage.h / H;
  const top = (opts.header ? SAFE.y : 72) * sy;
  const bottom = opts.captions === false ? (H - 64) * sy : (SAFE.y + SAFE.h) * sy; // 870 at 1080p: captions sit below it (legacy CAPTION_Y 905)
  return {x: r(SAFE.x * sx), y: r(top), w: r(SAFE.w * sx), h: r(bottom - top)};
}

const box = (x: number, y: number, w: number, h: number): Rect => ({x: r(x), y: r(y), w: Math.max(0, r(w)), h: Math.max(0, r(h))});

/** Split `total` into parts by `weights` with `gap` between parts. Parts are rounded so they tile exactly (the last takes the remainder). */
function splitAxis(start: number, total: number, weights: number[], gap: number): [number, number][] {
  const usable = Math.max(0, total - gap * (weights.length - 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  const out: [number, number][] = [];
  let pos = start, used = 0, acc = 0;
  weights.forEach((w, i) => {
    acc += w;
    const len = i === weights.length - 1 ? usable - used : r((usable * acc) / sum) - used;
    out.push([pos, len]);
    used += len;
    pos += len + gap;
  });
  return out;
}

export const DEFAULT_GAP = 24; // px at 1080p

/**
 * Resolve a layout to named rectangles in stage pixels. Deterministic; regions never overlap (except `main`, which is the whole content area) and all
 * lie inside the content area. `safe` overrides the content area (default `contentArea(stage)` with captions on).
 */
export function resolveLayout(layout: LayoutSpec, stage: Stage, safe?: Rect): Record<string, Rect> {
  const area = safe ?? contentArea(stage, {captions: true});
  const out: Record<string, Rect> = {};
  if ('regions' in layout) {
    for (const [name, g] of Object.entries(layout.regions)) {
      if (![g?.x, g?.y, g?.w, g?.h].every(FINITE)) continue; // scene-validate reports it; never crash a render
      const x = Math.min(100, Math.max(0, g.x)), y = Math.min(100, Math.max(0, g.y));
      out[name] = box(area.x + (area.w * x) / 100, area.y + (area.h * y) / 100, (area.w * Math.min(g.w, 100 - x)) / 100, (area.h * Math.min(g.h, 100 - y)) / 100);
    }
    if (!out.main) out.main = {...area};
    return out;
  }
  const gap = FINITE(layout.gap) && layout.gap >= 0 ? r(layout.gap * (stage.h / H)) : r(DEFAULT_GAP * (stage.h / H));
  const cols = (weights: number[]) => splitAxis(area.x, area.w, weights, gap);
  const rows = (weights: number[]) => splitAxis(area.y, area.h, weights, gap);
  switch (layout.preset) {
    case 'split': case 'split-wide-left': case 'split-wide-right': {
      const w = layout.preset === 'split' ? [1, 1] : layout.preset === 'split-wide-left' ? [62, 38] : [38, 62];
      const [a, b] = cols(w);
      out.left = box(a[0], area.y, a[1], area.h);
      out.right = box(b[0], area.y, b[1], area.h);
      break;
    }
    case 'stack': {
      const [a, b] = rows([1, 1]);
      out.top = box(area.x, a[0], area.w, a[1]);
      out.bottom = box(area.x, b[0], area.w, b[1]);
      break;
    }
    case 'board-side': {
      const [a, b] = cols([68, 32]);
      out.board = box(a[0], area.y, a[1], area.h);
      out.side = box(b[0], area.y, b[1], area.h);
      break;
    }
    case 'triptych': {
      const [a, b, c] = cols([1, 1, 1]);
      out.left = box(a[0], area.y, a[1], area.h);
      out.center = box(b[0], area.y, b[1], area.h);
      out.right = box(c[0], area.y, c[1], area.h);
      break;
    }
    case 'stage-strip': {
      const [a, b] = rows([72, 28]);
      out.stage = box(area.x, a[0], area.w, a[1]);
      out.strip = box(area.x, b[0], area.w, b[1]);
      break;
    }
    case 'full': default: break;
  }
  out.main = {...area};
  return out;
}

/** Region names a layout offers (for validation), without needing a stage. */
export function layoutRegionNames(layout: LayoutSpec): string[] {
  if ('regions' in layout) return Object.keys(layout.regions).includes('main') ? Object.keys(layout.regions) : [...Object.keys(layout.regions), 'main'];
  return LAYOUT_REGIONS[layout.preset] ?? ['main'];
}

/** True when two rectangles share area (touching edges do not count). */
export const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
