// Pure virtual camera for v2 scenes. A key says "from this moment frame this panel/rectangle at this zoom"; between keys the camera glides with an eased
// pan-and-zoom, and a key that arrives mid-move continues from where the camera is now (no jumps). The result is a transform for the panel layer:
//   screen = world * scale + (x, y)      (CSS: transform-origin 0 0; transform: translate(x px, y px) scale(scale))
// The viewport always stays inside the stage and the zoom is clamped to 1..2.5. No React; frame-pure.
import type {At, CameraKey, Rect} from '../types.ts';
import {EASINGS} from '../panel-time.ts';

export type CameraTransform = {x: number; y: number; scale: number};
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 2.5;
export const DEFAULT_MOVE_MS = 800;
/** When a key frames a panel without an explicit zoom, the panel fills this share of the stage. */
const FIT_SHARE = 0.9;

type State = {cx: number; cy: number; s: number}; // the world point at the centre of the view, and the zoom

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(z) ? z : 1));
const IDENTITY = (stage: {w: number; h: number}): State => ({cx: stage.w / 2, cy: stage.h / 2, s: 1});

/** Keep the viewport inside the stage: the centre may only move so that no part outside the stage becomes visible. */
function clampState(st: State, stage: {w: number; h: number}): State {
  const s = clampZoom(st.s);
  const halfW = stage.w / (2 * s), halfH = stage.h / (2 * s);
  return {s, cx: Math.min(stage.w - halfW, Math.max(halfW, st.cx)), cy: Math.min(stage.h - halfH, Math.max(halfH, st.cy))};
}

function targetOf(key: CameraKey, rects: Record<string, Rect>, stage: {w: number; h: number}): State {
  const base = IDENTITY(stage);
  const f = key.focus;
  const rect: Rect | undefined = typeof f === 'string' ? rects[f] : f && typeof f === 'object' ? f : undefined;
  if (!rect || !(rect.w > 0) || !(rect.h > 0)) return clampState({...base, s: key.zoom ?? 1}, stage); // no focus: back to the whole stage
  const fit = Math.min(stage.w / rect.w, stage.h / rect.h) * FIT_SHARE;
  const zoom = typeof key.zoom === 'number' ? key.zoom : fit;
  return clampState({cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2, s: zoom}, stage);
}

function mix(a: State, b: State, t: number): State {
  return {cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t, s: Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * t)}; // zoom in log space: even perceived speed
}

export type CameraOpts = {fps?: number; speed?: number};

/**
 * Camera transform at a scene frame. `resolveAt` turns a key's `At` into a scene frame (null = unresolved, the key is ignored). `rects` maps panel
 * ids to their rectangle in stage pixels. Keys are applied in time order (ties keep their written order).
 */
export function cameraAt(keys: CameraKey[] | undefined, resolveAt: (at: At) => number | null, frame: number, rects: Record<string, Rect>, stage: {w: number; h: number}, opts: CameraOpts = {}): CameraTransform {
  const fps = opts.fps && opts.fps > 0 ? opts.fps : 30;
  const speed = opts.speed && opts.speed > 0 ? opts.speed : 1;
  const resolved = (keys ?? [])
    .map((k, order) => ({k, order, f: resolveAt(k.at)}))
    .filter((e): e is {k: CameraKey; order: number; f: number} => e.f !== null && Number.isFinite(e.f))
    .sort((a, b) => a.f - b.f || a.order - b.order);
  let cur: State = IDENTITY(stage); // state when the last processed move started and the state it is heading to
  let from = cur, to = cur, start = -Infinity, len = 1, ease = EASINGS.inOut;
  const stateAt = (f: number): State => (f <= start ? from : f >= start + len ? to : mix(from, to, ease((f - start) / len)));
  for (const e of resolved) {
    if (e.f > frame) break;
    cur = stateAt(e.f); // where the camera is when this key fires: the next move starts from here
    from = cur;
    to = targetOf(e.k, rects, stage);
    start = e.f;
    len = Math.max(1, Math.round(((e.k.ms ?? DEFAULT_MOVE_MS) / 1000) * fps / speed));
    ease = EASINGS[e.k.easing ?? 'inOut'];
  }
  const st = clampState(stateAt(frame), stage);
  return {scale: st.s, x: stage.w / 2 - st.cx * st.s, y: stage.h / 2 - st.cy * st.s};
}

/** CSS transform string for the panel layer. */
export const cameraCss = (c: CameraTransform): string => (c.scale === 1 && c.x === 0 && c.y === 0 ? 'none' : `translate(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px) scale(${c.scale.toFixed(4)})`);
