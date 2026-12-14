// DOM overlays for 3D scenes. Text is drawn by the browser (so Devanagari and Gujarati shape correctly with the fonts in fonts.ts), positioned from
// projected 3D coordinates by the pure helpers in camera.ts / labels.ts.
import React from 'react';
import {STACKS} from '../../../fonts.ts';
import {useSurface} from '../../../theme.tsx';

/** Font size scaled to the panel: never below 32 px at 1080p. */
export const fontFor = (height: number, k = 0.062) => Math.max(32, Math.round(height * k));

/** A stacked fraction (numerator over a bar over denominator) with tabular figures. */
export const StackedFraction: React.FC<{n: number | string; d: number | string; size: number; color?: string; opacity?: number}> = ({n, d, size, color, opacity = 1}) => {
  const s = useSurface();
  const c = color ?? s.ink;
  return (
    <span style={{display: 'inline-flex', flexDirection: 'column', alignItems: 'center', fontFamily: STACKS.ui, fontWeight: 700, fontSize: size, lineHeight: 1.05, color: c, opacity, fontVariantNumeric: 'tabular-nums', minWidth: size * 0.9}}>
      <span style={{padding: `0 ${size * 0.12}px`}}>{n}</span>
      <span style={{alignSelf: 'stretch', height: Math.max(2, size * 0.07), background: c, borderRadius: 2}} />
      <span style={{padding: `0 ${size * 0.12}px`}}>{d}</span>
    </span>
  );
};

/** A flat label chip anchored by its centre at (x, y). */
export const Chip: React.FC<{x: number; y: number; w?: number; h?: number; size: number; text: string; fg?: string; bg?: string; border?: string; opacity?: number; mono?: boolean; weight?: number}> = ({x, y, w, h, size, text, fg, bg, border, opacity = 1, mono, weight = 600}) => {
  const s = useSurface();
  return (
    <div style={{
      position: 'absolute', left: x, top: y, transform: 'translate(-50%, -50%)', width: w, height: h, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center',
      whiteSpace: 'nowrap', fontFamily: mono ? 'ui-monospace, "Cascadia Mono", Consolas, monospace' : STACKS.ui, fontWeight: weight, fontSize: size, lineHeight: 1.2, color: fg ?? s.ink,
      background: bg ?? s.bg, border: `${Math.max(2, Math.round(size / 16))}px solid ${border ?? s.line}`, borderRadius: Math.round(size * 0.3), opacity, padding: `0 ${Math.round(size * 0.35)}px`,
    }}>{text}</div>
  );
};

/** Pick a string for the current language from a small table, falling back to English. Tables are marked pending native review. */
export function pick(table: Record<string, string>, lang: string): string {
  const base = lang.toLowerCase().split('-')[0];
  return table[base] ?? table.en;
}
