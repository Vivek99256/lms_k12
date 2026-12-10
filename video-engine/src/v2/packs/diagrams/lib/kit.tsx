// Small drawing kit shared by the diagram components: text with a halo, arrowheads, reveal timing and the colour-blind-safe accent order.
// Everything draws from `useSurface()` colours and the fonts in fonts.ts; nothing here knows a subject.
import React from 'react';
import {useSurface, type Surface} from '../../../theme.tsx';
import {STACKS} from '../../../fonts.ts';
import type {At} from '../../../types.ts';
import type {PanelTime} from '../../../panel-time.ts';
import {baseFont, lineHeight, unitOf} from './text.ts';

/** Accent order for series and categories: indigo, amber, teal, red, green (neighbours differ in hue AND lightness, so they stay apart for most colour-vision types). */
export const ACCENT_ORDER = [0, 2, 1, 4, 3];
export const accentOf = (s: Surface, i: number): {solid: string; soft: string} => s.accents[ACCENT_ORDER[((i % 5) + 5) % 5] % s.accents.length];

/** Resolve a free colour reference: a number picks an accent, `ink`/`soft`/`faint`/`line` pick surface colours. */
export function pickColor(s: Surface, ref: unknown, fallbackIndex = 0, soft = false): string {
  if (typeof ref === 'number') { const a = accentOf(s, ref); return soft ? a.soft : a.solid; }
  if (ref === 'ink') return s.ink;
  if (ref === 'soft' || ref === 'inkSoft') return s.inkSoft;
  if (ref === 'faint') return s.faint;
  if (ref === 'line') return s.line;
  const a = accentOf(s, fallbackIndex);
  return soft ? a.soft : a.solid;
}

export type Base = {fs: number; u: number; s: Surface; width: number; height: number};
/** Sizes and colours for a panel: `fs` is the body font size (>= 32 px), `u` a stroke/gap unit (1 at 1600x800). */
export function useBase(width: number, height: number): Base {
  const s = useSurface();
  return {fs: baseFont(width, height), u: unitOf(width, height), s, width, height};
}

/** Timing of the i-th item of a group: its own `at` when given and resolvable, else staggered after `baseMs`. */
export function reveal(time: PanelTime, at: At | undefined, i: number, o: {baseMs?: number; gapMs?: number; ms?: number; easing?: 'out' | 'inOut' | 'back' | 'spring' | 'linear'} = {}): number {
  const fallback = (o.baseMs ?? 500) + i * (o.gapMs ?? 450);
  return time.progress(at, o.ms ?? 500, {easing: o.easing ?? 'out', fallbackMs: fallback});
}

export type TxtProps = {
  x: number; y: number; text: string | string[]; fs: number; fill: string; halo?: string;
  anchor?: 'start' | 'middle' | 'end'; weight?: number; opacity?: number; /** vertical anchor of the block */ vAlign?: 'middle' | 'top' | 'bottom'; mono?: boolean; italic?: boolean;
};
/** Text block (one or several lines) positioned by its anchor point. A halo in the background colour keeps it legible over lines. */
export const Txt: React.FC<TxtProps> = ({x, y, text, fs, fill, halo, anchor = 'middle', weight = 500, opacity = 1, vAlign = 'middle', mono, italic}) => {
  const lines = Array.isArray(text) ? text : [text];
  if (!lines.length || opacity <= 0.001) return null;
  const lh = Math.max(...lines.map((l) => lineHeight(l, fs)));
  const total = lines.length * lh;
  const top = vAlign === 'middle' ? y - total / 2 : vAlign === 'top' ? y : y - total;
  return (
    <text
      textAnchor={anchor} fill={fill} fontSize={fs} fontWeight={weight} opacity={opacity}
      fontFamily={mono ? 'ui-monospace, "SF Mono", Consolas, monospace' : STACKS.ui} fontStyle={italic ? 'italic' : undefined}
      style={halo ? {paintOrder: 'stroke', stroke: halo, strokeWidth: fs * 0.3, strokeLinejoin: 'round'} : undefined}
    >
      {lines.map((l, i) => <tspan key={i} x={x} y={top + lh * i + lh * 0.5 + fs * 0.34}>{l}</tspan>)}
    </text>
  );
};

/** Filled arrowhead as a path: tip at (x, y), pointing along the unit direction (dx, dy). */
export function arrowHeadPath(x: number, y: number, dx: number, dy: number, size: number): string {
  const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  const bx = x - ux * size, by = y - uy * size, px = -uy * size * 0.5, py = ux * size * 0.5;
  return `M${x.toFixed(2)} ${y.toFixed(2)}L${(bx + px).toFixed(2)} ${(by + py).toFixed(2)}L${(bx - px).toFixed(2)} ${(by - py).toFixed(2)}Z`;
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Window of a progress value: 0 until `a`, 1 from `b`, linear in between. */
export const window01 = (t: number, a: number, b: number) => clamp01((t - a) / Math.max(1e-9, b - a));

/** An SVG root sized to the panel. */
export const Canvas: React.FC<{width: number; height: number; children: React.ReactNode}> = ({width, height, children}) => (
  <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{display: 'block', overflow: 'visible'}}>{children}</svg>
);

/** The title above a diagram (optional parameter), returns the height it takes. */
export function titleHeight(title: string | undefined, fs: number): number { return title ? fs * 1.9 : 0; }
export const Title: React.FC<{title?: string; base: Base; opacity?: number}> = ({title, base, opacity = 1}) =>
  title ? <Txt x={base.width / 2} y={base.fs * 1.05} text={title} fs={base.fs * 1.1} fill={base.s.ink} weight={700} opacity={opacity} /> : null;

const lum = (hex: string): number => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.5;
  const v = parseInt(m[1], 16);
  const ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
/** WCAG contrast ratio of two #RRGGBB colours. */
export const contrastRatio = (a: string, b: string): number => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
/** An accent colour used as TEXT: the accent itself when it reads well on the surface (contrast >= 3), otherwise the ink colour. Shapes keep the accent. */
export const readable = (s: Surface, color: string): string => (contrastRatio(color, s.bg) >= 3 ? color : s.ink);
