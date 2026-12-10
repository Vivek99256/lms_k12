// Pure panel transitions for v2 scenes: how a panel arrives and leaves, as opacity + transform + a 0..1 `entered` progress. A function of the panel's own
// frame count only (0 = the frame it enters), so it is frame-pure and follows `speed` exactly like PanelTime.dur does. No React.
import type {Easing, Transition} from '../types.ts';
import {EASINGS} from '../panel-time.ts';

export const DEFAULT_TRANSITION_MS = 450;
export const DEFAULT_TRANSITION: Transition = {type: 'fade', ms: DEFAULT_TRANSITION_MS, easing: 'out'};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ms2f = (ms: number, fps: number, speed: number) => Math.max(1, ((ms / 1000) * fps) / (speed > 0 ? speed : 1));

/** Frames the entrance takes (the panel counts as "entered" after this; `{after: id}` references resolve to it). */
export function enterFrames(t: Transition | undefined, fps: number, speed = 1): number {
  const tr = t ?? DEFAULT_TRANSITION;
  if (tr.type === 'none') return 1;
  return Math.max(1, Math.round(ms2f(tr.ms ?? (tr.type === 'draw' ? 600 : DEFAULT_TRANSITION_MS), fps, speed)));
}

export type Envelope = {
  /** Panel is on stage (entered and not yet fully gone). */
  visible: boolean;
  opacity: number;
  /** CSS transform of the panel box (`none` when at rest). */
  transform: string;
  /** 0..1 eased progress of the entrance (1 once entered). */
  entered: number;
};

/**
 * Envelope at a panel-local frame. `exitFrame` is the panel-local frame at which it starts leaving (null = stays). A leaving panel plays its entrance
 * backwards. `draw` and `none` panels animate themselves: they appear at once and leave at once (the component draws the entrance).
 */
export function envelopeAt(args: {transition?: Transition; frame: number; exitFrame?: number | null; width: number; height: number; fps: number; speed?: number}): Envelope {
  const {frame, width, height, fps} = args;
  const speed = args.speed ?? 1;
  const tr = args.transition ?? DEFAULT_TRANSITION;
  const exit = args.exitFrame ?? null;
  if (frame < 0) return {visible: false, opacity: 0, transform: 'none', entered: 0};
  const ease = EASINGS[(tr.easing as Easing | undefined) ?? 'out'];
  const len = enterFrames(tr, fps, speed);
  const entered = tr.type === 'none' ? 1 : ease(clamp01(frame / len));
  if (tr.type === 'none' || tr.type === 'draw') {
    const gone = exit !== null && frame >= exit;
    return {visible: !gone, opacity: gone ? 0 : 1, transform: 'none', entered: tr.type === 'none' ? 1 : clamp01(frame / len)};
  }
  const out = exit === null ? 0 : EASINGS.inOut(clamp01((frame - exit) / len));
  if (exit !== null && frame >= exit + len) return {visible: false, opacity: 0, transform: 'none', entered};
  const v = entered * (1 - out); // 0 = away, 1 = at rest
  const away = 1 - v;
  const dx = width * 0.07, dy = height * 0.09;
  let transform = 'none';
  switch (tr.type) {
    case 'slide-left': transform = `translate(${(-dx * away).toFixed(2)}px, 0)`; break; // enters from the left edge
    case 'slide-right': transform = `translate(${(dx * away).toFixed(2)}px, 0)`; break;
    case 'slide-up': transform = `translate(0, ${(-dy * away).toFixed(2)}px)`; break; // enters from above
    case 'slide-down': transform = `translate(0, ${(dy * away).toFixed(2)}px)`; break;
    case 'scale': transform = `scale(${(0.9 + 0.1 * v).toFixed(4)})`; break;
    default: break; // fade
  }
  return {visible: true, opacity: clamp01(v * 1.0), transform, entered};
}
