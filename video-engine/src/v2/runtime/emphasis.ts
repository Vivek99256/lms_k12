// Pure emphasis moments for v2 panels (pulse, glow, underline, shake): functions of the scene frame, tied to narration through the resolved start frames.
// The runtime turns the result into a scale/offset on the panel box, a ring overlay and an underline bar. Frame-pure, no React.
import type {PanelSpec} from '../types.ts';

export type EmphasisKind = NonNullable<PanelSpec['emphasis']>[number]['kind'];
export type EmphasisItem = {kind: EmphasisKind; startFrame: number; ms?: number};
export type EmphasisState = {
  /** Multiplies the panel's scale (1 = rest). */
  scale: number;
  /** Horizontal offset in px. */
  dx: number;
  /** 0..1 opacity of an outline ring around the panel. */
  ring: number;
  /** 0..1 how much of the underline bar is drawn. */
  underline: number;
  /** 0..1 opacity of the underline bar. */
  underlineAlpha: number;
};

export const DEFAULT_EMPHASIS_MS = 900;
export const REST: EmphasisState = {scale: 1, dx: 0, ring: 0, underline: 0, underlineAlpha: 0};
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export function emphasisAt(items: EmphasisItem[] | undefined, sceneFrame: number, fps: number, speed = 1, width = 1000): EmphasisState {
  if (!items || items.length === 0) return REST;
  const sp = speed > 0 ? speed : 1;
  const out: EmphasisState = {...REST};
  for (const it of items) {
    const len = Math.max(1, ((it.ms ?? DEFAULT_EMPHASIS_MS) / 1000) * fps / sp);
    const p = (sceneFrame - it.startFrame) / len;
    if (p < 0 || p > 1) continue;
    switch (it.kind) {
      case 'pulse': out.scale *= 1 + 0.045 * Math.sin(Math.PI * p); break;
      case 'glow': out.ring = Math.max(out.ring, Math.sin(Math.PI * p)); break;
      case 'shake': out.dx += Math.min(14, width * 0.012) * (1 - p) * Math.sin(p * Math.PI * 6); break;
      case 'underline': {
        out.underline = Math.max(out.underline, easeOut(clamp01(p / 0.35)));
        out.underlineAlpha = Math.max(out.underlineAlpha, 1 - clamp01((p - 0.8) / 0.2));
        break;
      }
    }
  }
  return out;
}
