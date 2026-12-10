// Typeset (not handwritten) text with word-level control: highlight any word range with a marker sweep, and reveal word by word. Words are the unit, so a
// grapheme cluster is never cut. Used by board.text and board.keypoints and reusable by any pack: `RichText` lays text out in a box; `TypeLines` draws
// lines that were already laid out (see layout.ts).
import React, {useMemo} from 'react';
import {useSurface} from '../theme.tsx';
import {defaultMeasurer, FONT_ROLES, type FontSpec} from './measure.ts';
import {useTextReady} from './ready.ts';
import {layoutWrite, type LaidLine, type LineSpec} from './layout.ts';

export type WordHighlight = {
  /** Which source line (paragraph) the word range belongs to. Default 0. */
  src?: number;
  from: number;
  /** Inclusive. Default `from`. */
  to?: number;
  /** 0..1: how far the highlighter has swept. */
  progress: number;
  /** Fill colour (a soft tint from the surface). */
  color: string;
};

export type TypeLinesProps = {
  lines: LaidLine[];
  width: number;
  height: number;
  /** Per source line: font and ink colour. */
  fonts: FontSpec[];
  colors: string[];
  highlights?: WordHighlight[];
  /** 0..1 reveal across all words in reading order (each word fades and rises in turn). Default: all shown. */
  reveal?: number;
  /** Overall opacity (for dimming). */
  opacity?: number;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const TypeLines: React.FC<TypeLinesProps> = ({lines, width, height, fonts, colors, highlights = [], reveal = 1, opacity = 1}) => {
  const total = lines.reduce((n, l) => n + l.words.length, 0) || 1;
  let k = 0;
  const hl: React.ReactNode[] = [];
  const words: React.ReactNode[] = [];
  lines.forEach((l, li) => {
    const font = fonts[l.src] ?? fonts[0];
    // one continuous sweep per line and highlight, from the first highlighted word to the last (revealed words only)
    const shown = new Set<number>();
    const revOf: number[] = [];
    l.words.forEach((w, wi) => { const r = reveal >= 1 ? 1 : clamp01(reveal * total - (k + wi)); revOf.push(r); if (r > 0) shown.add(w.index); });
    for (const [hi, h] of highlights.entries()) {
      if ((h.src ?? 0) !== l.src || h.progress <= 0) continue;
      const ws = l.words.filter((w) => w.index >= h.from && w.index <= (h.to ?? h.from) && shown.has(w.index));
      if (!ws.length) continue;
      const pad = 0.12 * l.size, x = Math.min(...ws.map((w) => w.x0)) - pad, ww = Math.max(...ws.map((w) => w.x1)) - Math.min(...ws.map((w) => w.x0)) + 2 * pad;
      hl.push(<rect key={`h${li}.${hi}`} x={x} y={l.baseline - 0.92 * l.size} width={ww * clamp01(h.progress)} height={1.2 * l.size} rx={0.2 * l.size} fill={h.color} />);
    }
    l.words.forEach((w, wi) => {
      const rev = revOf[wi];
      if (rev <= 0) return;
      words.push(
        <text key={`w${li}.${w.index}`} x={w.x0} y={l.baseline} fill={colors[l.src] ?? colors[0]} fontFamily={font.family} fontWeight={font.weight ?? 400} fontStyle={font.italic ? 'italic' : 'normal'} fontSize={l.size}
          opacity={rev} transform={rev < 1 ? `translate(0 ${(1 - rev) * 0.22 * l.size})` : undefined} style={{whiteSpace: 'pre', textRendering: 'geometricPrecision'}}>{w.text}</text>,
      );
    });
    k += l.words.length;
  });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}} opacity={opacity}>
      {hl}
      {words}
    </svg>
  );
};

export type RichTextProps = {
  /** Paragraphs; each may carry a relative `scale`, a `font` and a colour. */
  paragraphs: (LineSpec & {color?: string})[];
  width: number;
  height: number;
  maxSize?: number;
  minSize?: number;
  align?: 'start' | 'center';
  valign?: 'top' | 'middle';
  font?: FontSpec;
  highlights?: WordHighlight[];
  reveal?: number;
  opacity?: number;
};

/** Typeset text laid out to fit `width x height`, with word highlights. Draws nothing until the fonts are ready. */
export const RichText: React.FC<RichTextProps> = ({paragraphs, width, height, maxSize = 56, minSize = 32, align, valign, font = FONT_ROLES.ui, highlights, reveal, opacity}) => {
  const ready = useTextReady();
  const surface = useSurface();
  const key = JSON.stringify([paragraphs, width, height, maxSize, minSize, align, valign, font]);
  const laid = useMemo(() => (ready ? layoutWrite(paragraphs, {width, height, maxSize, minSize, font, measure: defaultMeasurer(), align, valign}) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by the serialised inputs
    [ready, key]);
  if (!laid) return null;
  return <TypeLines lines={laid.lines} width={width} height={height} fonts={paragraphs.map((p) => p.font ?? font)} colors={paragraphs.map((p) => p.color ?? surface.ink)} highlights={highlights} reveal={reveal} opacity={opacity} />;
};
