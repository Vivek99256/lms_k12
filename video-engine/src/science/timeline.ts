// Turns narration anchors into seconds using the REAL word timings of the scene audio, and provides the easing used everywhere.
import type {Anchor, CamKey, V3} from './types.ts';

export type Word = {word: string; start: number; end: number};
export type Spoken = {text: string; start: number; end: number; words: Word[]};

const tok = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Seconds (scene time) of an anchor. Unknown sentence -> clamps; a word that is not spoken in the sentence -> the sentence start. */
export function timeOf(a: Anchor, sents: Spoken[]): number {
  if (!sents.length) return a.dt ?? 0;
  const i = Math.min(Math.max(1, a.s), sents.length) - 1;
  const s = sents[i];
  let t = s.start;
  if (a.w) {
    const want = tok(a.w);
    const hit = s.words.find((w) => tok(w.word).startsWith(want));
    if (hit) t = hit.start;
  }
  return t + (a.dt ?? 0);
}

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { const x = clamp(t); return x * x * (3 - 2 * x); };
export const easeInOut = (t: number) => { const x = clamp(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
export const lerpV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** 0 before t0, 1 after t0+dur, eased between. */
export const ramp = (t: number, t0: number, dur: number, f = easeInOut) => (dur <= 0 ? (t >= t0 ? 1 : 0) : f((t - t0) / dur));

/** Visible window helper: fade in at a, fade out at b (b = Infinity keeps it). */
export function windowAlpha(t: number, a: number, b: number, fin = 0.35, fout = 0.3): number {
  if (t < a || t > b) return 0;
  return Math.min(clamp((t - a) / fin), clamp((b - t) / fout));
}

export type CamState = {pos: V3; look: V3; fov: number};

/**
 * Camera at time t. A key's `at` is when its move STARTS (so the move lands on the spoken word that triggers it); the move lasts `dur`
 * seconds (default 1.8), eased, from wherever the camera was. `cut` jumps. The first key is the opening framing.
 * A slow drift (sub-degree orbit + breathing height) keeps holds alive; it is deterministic.
 */
export function cameraAt(keys: CamKey[], sents: Spoken[], t: number, shotStart: number): CamState {
  const ks = keys.map((k) => ({...k, time: timeOf(k.at, sents)})).sort((a, b) => a.time - b.time);
  if (!ks.length) return {pos: [0, 2, 8], look: [0, 1, 0], fov: 35};
  let cur: CamState = {pos: ks[0].pos, look: ks[0].look, fov: ks[0].fov ?? 35};
  for (let i = 1; i < ks.length; i++) {
    const k = ks[i];
    if (t < k.time) break;
    const to: CamState = {pos: k.pos, look: k.look, fov: k.fov ?? cur.fov};
    if (k.ease === 'cut') { cur = to; continue; }
    const u = easeInOut((t - k.time) / Math.max(0.3, k.dur ?? 1.8));
    cur = {pos: lerpV(cur.pos, to.pos, u), look: lerpV(cur.look, to.look, u), fov: lerp(cur.fov, to.fov, u)};
  }
  // drift: tiny and slow, never a "zoom effect"
  const d = t - shotStart;
  const [x, y, z] = cur.pos, [lx, ly, lz] = cur.look;
  const dx = x - lx, dz = z - lz, r = Math.hypot(dx, dz) || 1;
  const ang = Math.atan2(dz, dx) + 0.012 * Math.sin(d * 0.35);
  const rr = r * (1 - 0.006 * Math.sin(d * 0.22));
  return {pos: [lx + Math.cos(ang) * rr, y + 0.02 * Math.sin(d * 0.27), lz + Math.sin(ang) * rr], look: cur.look, fov: cur.fov};
}

/** Deterministic random in [0,1) per (seed, i). */
export function rand(seed: number, i: number): number {
  let x = (seed * 374761393 + i * 668265263) | 0;
  x = (x ^ (x >>> 13)) * 1274126177;
  x = x ^ (x >>> 16);
  return ((x >>> 0) % 1000003) / 1000003;
}
