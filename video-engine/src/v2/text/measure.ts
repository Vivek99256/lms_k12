// Text measurement for fitting and line breaking. The browser's canvas is the only reliable ruler for Gujarati/Devanagari (it shapes like the DOM), so
// the default measurer uses it and caches by font + text. Outside a browser (tests, tools) a deterministic estimate is used instead. Widths are measured
// once at a reference size and scaled: with `geometricPrecision` text scales linearly, so one measurement serves every size.
import {STACKS} from '../fonts.ts';
import {scriptOfCodePoint} from './script.ts';
import type {TextScript} from './script.ts';

export type FontSpec = {family: string; weight?: number | string; italic?: boolean};
export type Measurer = (text: string, font: FontSpec, size: number) => number;

export const REF_SIZE = 100;

let ctx: CanvasRenderingContext2D | null | undefined;
function getCtx(): CanvasRenderingContext2D | null {
  if (ctx !== undefined) return ctx;
  try {
    if (typeof document === 'undefined') { ctx = null; return ctx; }
    const c = document.createElement('canvas').getContext('2d');
    if (c) (c as CanvasRenderingContext2D & {textRendering?: string}).textRendering = 'geometricPrecision';
    ctx = c;
  } catch { ctx = null; }
  return ctx;
}

export const fontShorthand = (f: FontSpec, size: number) => `${f.italic ? 'italic ' : ''}${f.weight ?? 400} ${size}px ${f.family}`;
export const hasCanvas = () => getCtx() !== null;

const cache = new Map<string, number>();
/** Width in px of `text` at `size`, measured by the browser at a reference size and scaled. Null when there is no canvas. */
export const canvasMeasurer: Measurer = (text, font, size) => {
  const c = getCtx();
  if (!c) return estimateMeasurer(text, font, size);
  const key = `${font.family}|${font.weight ?? 400}|${font.italic ? 1 : 0}|${text}`;
  let w = cache.get(key);
  if (w === undefined) {
    c.font = fontShorthand(font, REF_SIZE);
    w = c.measureText(text).width;
    cache.set(key, w);
  }
  return (w * size) / REF_SIZE;
};

/** Average advance per script in em, from typical Kalam / Noto metrics. Only used where no canvas exists (unit tests, node tools). */
const EM: Record<TextScript | 'any', number> = {latin: 0.5, devanagari: 0.58, gujarati: 0.62, any: 0.5};
export const estimateMeasurer: Measurer = (text, _font, size) => {
  let w = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x20) { w += 0.28; continue; }
    if (/\p{M}/u.test(ch) || cp === 0x200c || cp === 0x200d || cp === 0x094d || cp === 0x0acd) continue; // marks add no advance
    w += EM[scriptOfCodePoint(cp) ?? 'any'];
  }
  return w * size;
};

/** The measurer to use: the browser's when a canvas exists, otherwise the estimate. */
export const defaultMeasurer = (): Measurer => (getCtx() ? canvasMeasurer : estimateMeasurer);

/** CSS font stacks used by the board pack, by role. Everything resolves to families that `fonts.ts` loads. */
export const FONT_ROLES = {
  hand: {family: STACKS.hand, weight: 400},
  ui: {family: STACKS.ui, weight: 400},
  uiBold: {family: STACKS.ui, weight: 700},
  heading: {family: STACKS.ui, weight: 700},
} satisfies Record<string, FontSpec>;
export type FontRole = keyof typeof FONT_ROLES;
