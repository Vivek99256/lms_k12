// Frame-driven animation helpers. Every visual in this project must be a pure function of the frame number:
// no Date.now, no Math.random (use mulberry32), no CSS transitions/animations, no requestAnimationFrame.
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0..1 progress of `frame` through [start, start+dur]. */
export const prog = (frame: number, start: number, dur: number) => clamp((frame - start) / Math.max(1, dur));

export const ease = {
  linear: (t: number) => t,
  inQuad: (t: number) => t * t,
  outQuad: (t: number) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBack: (t: number) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t: number) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin(((t * 10 - 0.75) * (2 * Math.PI)) / 3) + 1;
  },
};

/** Eased tween between two values over a frame window. */
export const tween = (frame: number, start: number, dur: number, from: number, to: number, fn: (t: number) => number = ease.inOutCubic) =>
  lerp(from, to, fn(prog(frame, start, dur)));

/** Opacity that fades in over [inStart, inStart+inDur] and (optionally) out over [outStart, outStart+outDur]. */
export const fadeWindow = (frame: number, inStart: number, inDur: number, outStart = Infinity, outDur = 1) =>
  Math.min(prog(frame, inStart, inDur), 1 - prog(frame, outStart, outDur));

/** Deterministic PRNG so "random" scenery is identical on every render. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Same result as THREE.Color(a).lerp(THREE.Color(b), t).getHexString() with colour management on (mix in linear light), without importing three:
// the compiler and the solvers run in Node (Blender track export) as well as in the browser.
const toLin = (c: number) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
const toSrgb = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);
const rgbOf = (h: string) => { const s = h.replace('#', ''); const n = parseInt(s.length === 3 ? s.split('').map((x) => x + x).join('') : s, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => toLin(v / 255)); };
export const mixHex = (a: string, b: string, t: number) => {
  const A = rgbOf(a), B = rgbOf(b), k = Math.min(1, Math.max(0, t));
  return '#' + A.map((v, i) => Math.round(Math.min(1, Math.max(0, toSrgb(v + (B[i] - v) * k))) * 255).toString(16).padStart(2, '0')).join('');
};
