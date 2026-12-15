// Real physics / maths, evaluated per frame as a pure function of time. Nothing here is random.
import type {Obj, V3} from './types.ts';
import {COLORS} from './types.ts';

export type SimOut = {
  bodies: {pos: V3; color: string; ghost?: boolean}[];
  trails: {pts: V3[]; color: string}[];
  lines: {a: V3; b: V3; color: string}[];
  rings: {center: V3; radius: number; color: string}[];
  marks: V3[];
};
const G = 9.81;
const cache = new Map<string, unknown>();
const memo = <T,>(key: string, f: () => T): T => { if (!cache.has(key)) cache.set(key, f()); return cache.get(key) as T; };
const P = (o: Obj, k: string, d: number) => o.params?.[k] ?? d;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

// ---- projectile: x, y integrated with quadratic drag ---------------------------------------------------------------------------------------
function projPath(speed: number, angle: number, drag: number) {
  return memo(`pr${speed}|${angle}|${drag}`, () => {
    const k = drag * 0.0045, dt = 1 / 120;
    let x = 0, y = 0.3, vx = speed * Math.cos((angle * Math.PI) / 180), vy = speed * Math.sin((angle * Math.PI) / 180);
    const pts: [number, number][] = [[x, y]];
    for (let i = 0; i < 2400 && (y > 0.0 || i < 5); i++) {
      const v = Math.hypot(vx, vy);
      vx += -k * v * vx * dt; vy += (-G - k * v * vy) * dt;
      x += vx * dt; y += vy * dt;
      if (i % 2 === 0) pts.push([x, Math.max(0, y)]);
    }
    return pts; // 60 samples per simulated second
  });
}
const PS = 0.2; // metres -> stage units for projectile motion

function projectile(o: Obj, tau: number): SimOut {
  const speed = P(o, 'speed', 28), angle = P(o, 'angle', 38), drag = P(o, 'drag', 0), drag2 = P(o, 'drag2', -1), slow = P(o, 'slow', 0.6);
  const ref = projPath(speed, angle, 0);
  const half = (ref[ref.length - 1][0] * PS) / 2;
  const origin = add(o.pos ?? [0, 0, 0], [-half, 0, 0]);
  const run = (d: number, color: string, ghost: boolean) => {
    const path = projPath(speed, angle, d);
    const idx = Math.min(path.length - 1, Math.floor((tau * slow) * 60));
    const pts: V3[] = [];
    for (let i = 0; i <= idx; i += 3) pts.push(add(origin, [path[i][0] * PS, path[i][1] * PS, 0]));
    const cur = path[idx];
    return {body: {pos: add(origin, [cur[0] * PS, cur[1] * PS, 0]) as V3, color, ghost}, trail: {pts, color}};
  };
  const a = run(drag, COLORS.amber, false);
  const out: SimOut = {bodies: [a.body], trails: [a.trail], lines: [], rings: [], marks: []};
  if (drag2 >= 0) { const b = run(drag2, COLORS.sky, true); out.bodies.push(b.body); out.trails.push(b.trail); }
  return out;
}

// ---- fall: strobe marks at equal time steps ------------------------------------------------------------------------------------------------
function fallPath(height: number, drag: number) {
  return memo(`fa${height}|${drag}`, () => {
    const k = drag * 0.35, dt = 1 / 240;
    let y = height, v = 0;
    const ys: number[] = [y];
    for (let i = 0; i < 4800 && y > 0; i++) { v += (G - k * v * Math.abs(v)) * dt; y -= v * dt; ys.push(Math.max(0, y)); }
    return ys; // 240 per second
  });
}
const FS = 0.7;
function fall(o: Obj, tau: number): SimOut {
  const h = P(o, 'height', 4.5), drag = P(o, 'drag', 0), slow = P(o, 'slow', 0.45);
  const ys = fallPath(h, drag), base = o.pos ?? [0, 0, 0];
  const st = tau * slow;
  const idx = Math.min(ys.length - 1, Math.floor(st * 240));
  const at = (y: number): V3 => [base[0], base[1] + 0.5 + y * FS, base[2]];
  const out: SimOut = {bodies: [{pos: at(ys[idx]), color: COLORS.white}], trails: [], lines: [{a: [base[0] + 1.1, base[1] + 0.5, base[2]], b: [base[0] + 1.1, base[1] + 0.5 + h * FS, base[2]], color: COLORS.sky}], rings: [], marks: []};
  for (let k = 1; k * 0.25 * 240 < ys.length; k++) {
    if (st >= k * 0.25 && k * 60 < ys.length) { const p = at(ys[k * 60]); out.bodies.push({pos: p, color: COLORS.white, ghost: true}); out.marks.push([base[0] + 1.1, p[1], base[2]]); }
  }
  return out;
}

function pendulum(o: Obj, tau: number): SimOut {
  const L = P(o, 'length', 3), amp = (P(o, 'amp', 35) * Math.PI) / 180, l = L * 0.6;
  const th = amp * Math.cos(Math.sqrt(G / L) * tau);
  const pivot = o.pos ?? [0, 0, 0];
  const bob = add(pivot, [Math.sin(th) * l, -Math.cos(th) * l, 0]);
  return {bodies: [{pos: bob, color: COLORS.amber}], trails: [], lines: [{a: pivot, b: bob, color: COLORS.grey}], rings: [], marks: []};
}

function orbit(o: Obj, tau: number): SimOut {
  const R = P(o, 'radius', 5) * 0.55, T = P(o, 'period', 8), c = o.pos ?? [0, 0, 0];
  const a = (tau / T) * Math.PI * 2;
  return {bodies: [{pos: add(c, [Math.cos(a) * R, 0, Math.sin(a) * R]), color: COLORS.sky}], trails: [], lines: [], rings: [{center: c, radius: R, color: COLORS.grey}], marks: []};
}

// ---- ensemble: Lorenz system from nearly identical starts ----------------------------------------------------------------------------------
function lorenz(n: number, spread: number) {
  return memo(`lo${n}|${spread}`, () => {
    const out: V3[][] = [];
    const f = (s: V3): V3 => [10 * (s[1] - s[0]), s[0] * (28 - s[2]) - s[1], s[0] * s[1] - (8 / 3) * s[2]];
    for (let m = 0; m < n; m++) {
      let s: V3 = [1 + m * spread, 1, 1];
      const dt = 0.01, path: V3[] = [];
      for (let i = 0; i < 2600; i++) {
        const k1 = f(s), k2 = f([s[0] + (dt / 2) * k1[0], s[1] + (dt / 2) * k1[1], s[2] + (dt / 2) * k1[2]]);
        const k3 = f([s[0] + (dt / 2) * k2[0], s[1] + (dt / 2) * k2[1], s[2] + (dt / 2) * k2[2]]), k4 = f([s[0] + dt * k3[0], s[1] + dt * k3[1], s[2] + dt * k3[2]]);
        s = [s[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), s[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]), s[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2])];
        if (i % 4 === 0) path.push(s);
      }
      out.push(path);
    }
    return out;
  });
}
const PAL = [COLORS.amber, COLORS.sky, COLORS.pink, COLORS.green, COLORS.purple, COLORS.red, COLORS.teal, COLORS.gold, COLORS.white, COLORS.indigo];
function ensemble(o: Obj, tau: number): SimOut {
  const n = Math.round(P(o, 'n', 7)), spread = P(o, 'spread', 0.01), speed = P(o, 'speed', 1.2);
  const paths = lorenz(n, spread), c = o.pos ?? [0, 0, 0];
  const idx = Math.min(paths[0].length - 1, Math.floor(tau * speed * 50));
  const map = (s: V3): V3 => [c[0] + s[0] * 0.14, c[1] + (s[2] - 25) * 0.1, c[2] + s[1] * 0.05];
  const out: SimOut = {bodies: [], trails: [], lines: [], rings: [], marks: []};
  paths.forEach((p, m) => {
    out.bodies.push({pos: map(p[idx]), color: PAL[m % PAL.length]});
    out.trails.push({pts: p.slice(Math.max(0, idx - 220), idx + 1).filter((_, i) => i % 2 === 0).map(map), color: PAL[m % PAL.length]});
  });
  return out;
}

export function simAt(o: Obj, tau: number): SimOut {
  const t = Math.max(0, tau);
  switch (o.sim) {
    case 'projectile': return projectile(o, t);
    case 'fall': return fall(o, t);
    case 'pendulum': return pendulum(o, t);
    case 'orbit': return orbit(o, t);
    default: return ensemble(o, t);
  }
}
