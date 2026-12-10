// Keyframe tracks for the 2D motion stage: data in, a smooth state per frame out. Pure; importable by plain Node.
//   keys: [{at, x, y, rotate, scale, opacity, p, easing}]  (properties are optional; a property keeps its last value until a key sets it again)
// The easing named on a key shapes the move that ARRIVES at that key. Between keys with the same property the value is interpolated; frames before
// the first key hold the first key's value, frames after the last hold the last. Everything is a continuous function of the frame (no jumps).

export type TrackEasing = 'linear' | 'in' | 'out' | 'inOut' | 'back' | 'anticipate' | 'spring' | 'bounce' | 'elastic';
export const TRACK_EASINGS: TrackEasing[] = ['linear', 'in', 'out', 'inOut', 'back', 'anticipate', 'spring', 'bounce', 'elastic'];

const bounceOut = (t: number) => {
  const n1 = 7.5625, d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
  if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
  t -= 2.625 / d1; return n1 * t * t + 0.984375;
};

export const EASE_FN: Record<TrackEasing, (t: number) => number> = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },       // overshoot, then settle
  anticipate: (t) => { const c1 = 1.70158 * 1.525, c2 = c1 + 1; return t < 0.5 ? (Math.pow(2 * t, 2) * (c2 * 2 * t - c1)) / 2 : (Math.pow(2 * t - 2, 2) * (c2 * (2 * t - 2) + c1) + 2) / 2; }, // pull back, go, overshoot
  spring: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-6.5 * t) * Math.cos(11 * t)),
  bounce: bounceOut,
  elastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 9 - 0.75) * ((2 * Math.PI) / 3)) + 1),
};
export const easeBy = (name: string | undefined, t: number): number => (EASE_FN[(name as TrackEasing) ?? 'inOut'] ?? EASE_FN.inOut)(Math.min(1, Math.max(0, t)));

export const PROPS = ['x', 'y', 'rotate', 'scale', 'opacity', 'p'] as const;
export type Prop = typeof PROPS[number];
export type Key = {frame: number; easing?: string} & Partial<Record<Prop, number>>;
export type State = Record<Prop, number>;
export const DEFAULT_STATE: State = {x: 0, y: 0, rotate: 0, scale: 1, opacity: 1, p: 0};

/**
 * Resolve the keys' time references to frames. `resolve` returns a panel-local frame for a key's `at` or null when it cannot be resolved;
 * unresolved keys follow the previous key by `fallbackGapFrames`. The result is sorted, with non-decreasing frames.
 */
export function resolveKeys<K extends {at?: unknown; easing?: string} & Partial<Record<Prop, number>>>(keys: K[], resolve: (at: unknown) => number | null, fallbackGapFrames: number, startFrame = 0): Key[] {
  const out: Key[] = [];
  let prev = startFrame - fallbackGapFrames;
  keys.forEach((k, i) => {
    let f = k.at === undefined ? null : resolve(k.at);
    if (f === null) f = i === 0 ? startFrame : prev + fallbackGapFrames;
    if (f < prev && i > 0) f = prev; // never go back in time
    prev = f;
    const key: Key = {frame: f, easing: k.easing};
    for (const p of PROPS) if (typeof k[p] === 'number' && Number.isFinite(k[p] as number)) key[p] = k[p];
    out.push(key);
  });
  return out;
}

/** State of one track at `frame`. Each property interpolates between the two surrounding keys that define it. */
export function sampleTrack(keys: Key[], frame: number, base: Partial<State> = {}): State {
  const s: State = {...DEFAULT_STATE, ...base};
  if (!keys.length) return s;
  for (const prop of PROPS) {
    const defined = keys.filter((k) => typeof k[prop] === 'number');
    if (!defined.length) continue;
    if (frame <= defined[0].frame) { s[prop] = defined[0][prop] as number; continue; }
    const last = defined[defined.length - 1];
    if (frame >= last.frame) { s[prop] = last[prop] as number; continue; }
    for (let i = 1; i < defined.length; i++) {
      const a = defined[i - 1], b = defined[i];
      if (frame <= b.frame) {
        const t = b.frame === a.frame ? 1 : (frame - a.frame) / (b.frame - a.frame);
        const av = a[prop] as number, bv = b[prop] as number;
        s[prop] = av + (bv - av) * easeBy(b.easing ?? 'inOut', t);
        break;
      }
    }
  }
  return s;
}

// ------------------------------------------------------------------------------------------------ paths

export type PathSpec =
  | {kind: 'line'; points: [number, number][]}                                                                    // polyline through points (smoothed with Catmull-Rom when `smooth`)
  | {kind: 'orbit'; cx: number; cy: number; rx: number; ry?: number; startDeg?: number; clockwise?: boolean};     // p = 0..1 is one full turn

/** Position and heading (degrees, y up) of path progress `p` (0..1). */
export function pathPoint(path: PathSpec, p: number, smooth = true): {x: number; y: number; heading: number} {
  if (path.kind === 'orbit') {
    const dir = path.clockwise ? -1 : 1, ry = path.ry ?? path.rx;
    const a = ((path.startDeg ?? 0) * Math.PI) / 180 + dir * p * 2 * Math.PI;
    const x = path.cx + Math.cos(a) * path.rx, y = path.cy + Math.sin(a) * ry;
    const dx = -Math.sin(a) * path.rx * dir, dy = Math.cos(a) * ry * dir;
    return {x, y, heading: (Math.atan2(dy, dx) * 180) / Math.PI};
  }
  const pts = path.points;
  if (pts.length === 0) return {x: 0, y: 0, heading: 0};
  if (pts.length === 1) return {x: pts[0][0], y: pts[0][1], heading: 0};
  const lens: number[] = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = lens[lens.length - 1] || 1;
  const d = Math.min(1, Math.max(0, p)) * total;
  let i = 1;
  while (i < pts.length - 1 && lens[i] < d) i++;
  const seg = lens[i] - lens[i - 1] || 1, t = (d - lens[i - 1]) / seg;
  const p0 = pts[Math.max(0, i - 2)], p1 = pts[i - 1], p2 = pts[i], p3 = pts[Math.min(pts.length - 1, i + 1)];
  if (!smooth) {
    return {x: p1[0] + (p2[0] - p1[0]) * t, y: p1[1] + (p2[1] - p1[1]) * t, heading: (Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * 180) / Math.PI};
  }
  const cr = (a: number, b: number, c: number, e: number, u: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - e) * u * u + (-a + 3 * b - 3 * c + e) * u * u * u);
  const dcr = (a: number, b: number, c: number, e: number, u: number) => 0.5 * ((-a + c) + 2 * (2 * a - 5 * b + 4 * c - e) * u + 3 * (-a + 3 * b - 3 * c + e) * u * u);
  return {x: cr(p0[0], p1[0], p2[0], p3[0], t), y: cr(p0[1], p1[1], p2[1], p3[1], t), heading: (Math.atan2(dcr(p0[1], p1[1], p2[1], p3[1], t), dcr(p0[0], p1[0], p2[0], p3[0], t)) * 180) / Math.PI};
}

/** Squash and stretch from velocity: stretch along the direction of travel, squash across it, volume (area) preserved, bounded. */
export function squashFromVelocity(speedPerFrame: number, ref: number, amount: number): {sx: number; sy: number} {
  const v = Math.min(1, speedPerFrame / Math.max(1e-9, ref));
  const k = 1 + amount * v;
  return {sx: k, sy: 1 / k};
}

/** Maximum change of each property between consecutive frames over a range: used to prove the animation has no jumps. */
export function maxStep(keys: Key[], from: number, to: number): Record<Prop, number> {
  const worst: Record<Prop, number> = {x: 0, y: 0, rotate: 0, scale: 0, opacity: 0, p: 0};
  let prev = sampleTrack(keys, from);
  for (let f = from + 1; f <= to; f++) {
    const cur = sampleTrack(keys, f);
    for (const p of PROPS) worst[p] = Math.max(worst[p], Math.abs(cur[p] - prev[p]));
    prev = cur;
  }
  return worst;
}
