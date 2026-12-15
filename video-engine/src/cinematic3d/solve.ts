// Pure scene solver: (spec, time) -> state of every object, the camera and the guide's placement. No React, no randomness, no clocks.
import type {Anchor, CamKey, Ev, GuideKey, Obj, SceneSpec2, V3} from './types.ts';
import {COLORS} from './types.ts';
import {radiusOf, timeOf} from './validate2.ts';
import {clamp, ease} from './anim.ts';
import {mixHex} from './anim.ts';

export type ObjState = {
  opacity: number; pos: V3; scale: number; spin: number; color: string; glow: number; hop: number; shake: number;
  simT: number; drawP: number; labelOpacity: number;
};
export type Solved = {t: number; objs: Map<string, ObjState>};
export type CamOut = {pos: V3; look: V3; fov: number; center: V3; radius: number; az: number; dist: number; guideW: number};
export type GuideOut = {pos: V3; yaw: number; scale: number; speed: number; key: GuideKey | null; keyT: number; prevKey: GuideKey | null; lookAtPos: V3 | null; targetPos: V3 | null; opacity: number};

const col = (n?: string) => (n ? COLORS[n as keyof typeof COLORS] ?? n : COLORS.amber);
const FADE_IN = 0.5, FADE_OUT = 0.4;

export function solveObjects(spec: SceneSpec2, t: number, starts: number[]): Solved {
  const T = (a: Anchor) => timeOf(a, starts);
  const evs = [...spec.events].sort((a, b) => T(a.at) - T(b.at));
  const out = new Map<string, ObjState>();
  for (const o of spec.objects) {
    const showT = o.show ? T(o.show) : -1;
    const hideT = o.hide ? T(o.hide) : Infinity;
    let opacity = clamp((t - showT) / FADE_IN) * clamp((hideT + FADE_OUT - t) / FADE_OUT);
    if (!o.show) opacity = clamp((hideT + FADE_OUT - t) / FADE_OUT);
    const appear = o.show ? ease.outBack(clamp((t - showT) / 0.6)) : 1;
    const baseOpacity = o.opacity ?? 1;
    const st: ObjState = {opacity: opacity * baseOpacity, pos: o.pos ? [...o.pos] as V3 : [0, 0, 0], scale: 0.6 + 0.4 * appear, spin: 0, color: col(o.color), glow: 0, hop: 0, shake: 0, simT: 0, drawP: 1, labelOpacity: opacity, };
    const mine = evs.filter((e) => e.target === o.id);
    let simStart = o.show ? showT : 0, drawStart = o.show ? showT + 0.4 : 0, scaleNow = 1;
    for (const e of mine) {
      const te = T(e.at), dur = e.dur ?? 1.2, u = clamp((t - te) / dur), act = t >= te;
      switch (e.do) {
        case 'move': {
          if (!act) break;
          const from = st.pos;
          st.pos = [from[0] + (e.to![0] - from[0]) * ease.inOutCubic(u), from[1] + (e.to![1] - from[1]) * ease.inOutCubic(u), from[2] + (e.to![2] - from[2]) * ease.inOutCubic(u)];
          break;
        }
        case 'spin': if (act) st.spin += (e.value ?? 1) * Math.PI * 2 * ease.inOutCubic(clamp((t - te) / (e.dur ?? 1.8))); break;
        case 'scale': if (act) scaleNow = scaleNow + ((e.value ?? 1.4) - scaleNow) * ease.inOutCubic(clamp((t - te) / (e.dur ?? 0.8))); break;
        case 'pulse': if (act && u < 1) st.scale *= 1 + 0.28 * Math.sin(u * Math.PI); break;
        case 'color': if (act) st.color = mixHex(st.color, col(e.color), ease.inOutCubic(clamp((t - te) / 0.5))); break;
        case 'highlight': if (act && u < 1) st.glow = Math.max(st.glow, Math.sin(u * Math.PI)); break;
        case 'bounce': if (act && u < 1) st.hop += Math.abs(Math.sin(u * Math.PI * 2)) * (e.value ?? 0.6) * (1 - u * 0.5); break;
        case 'shake': if (act && u < 1) st.shake += Math.sin(u * 38) * 0.12 * (1 - u); break;
        case 'start': simStart = te; drawStart = te; break;
        default: break;
      }
    }
    st.scale *= scaleNow;
    st.simT = Math.max(0, t - simStart);
    st.drawP = ease.inOutSine(clamp((t - drawStart) / 2.6));
    out.set(o.id, st);
  }
  return {t, objs: out};
}

// ---------------- camera ------------------------------------------------------------------------------------------------------------------------
const ANG: Record<string, [number, number]> = {front: [0, 9], three_quarter: [34, 15], left: [-68, 9], right: [68, 9], top: [8, 78], low: [14, 3], high: [18, 38]};
const DST: Record<string, number> = {close: 0.7, medium: 1.0, wide: 1.4};
const ASPECT = 16 / 9;
const DEG = Math.PI / 180;

type Frame = {center: V3; radius: number; az: number; el: number; dist: number; fov: number; guideW: number; side: number};

/** Where the guide stands for the objects in `focus`; shared by camera framing and the guide track. */
export function guideAnchor(c: V3, r: number): V3 { return [c[0] - Math.max(2.2, r * 1.15 + 1), 0, c[2] + 1.2]; }

// Framing radius: closer to the real visual extent than radiusOf (which is tuned for overlap checks), so tall props are not cropped.
const FR: Record<string, number> = {leaf: 1.0, flask: 0.9, car: 1.3, person: 1.0, thermometer: 1.0, magnifier: 0.8, compass: 0.8, cricket_ball: 0.5, football: 0.5, drop: 0.5, book: 0.8, clock: 0.8, sack: 0.8, phone: 0.7};
const frameRadius = (o: Obj) => (o.type === 'prop' && FR[o.prop ?? ''] !== undefined ? FR[o.prop!] * (o.size ?? 1) : radiusOf(o));

function bounds(spec: SceneSpec2, focus: string[], times: number[], starts: number[]): {center: V3; radius: number} {
  const pts: {p: V3; r: number}[] = [];
  const ids = focus.includes('all') ? spec.objects.map((o) => o.id) : focus.filter((f) => f !== 'guide');
  for (const tt of times) {
    const s = solveObjects(spec, tt, starts);
    for (const o of spec.objects) {
      if (!ids.includes(o.id) && !ids.some((i) => o.id.startsWith(`${i}.`))) continue;
      const st = s.objs.get(o.id)!;
      if (focus.includes('all') && st.opacity < 0.2) continue;
      if (o.type === 'arrow') { pts.push({p: o.from!, r: 0.2}, {p: o.to!, r: 0.2}); continue; }
      const sp = o.type === 'sim' && o.sim === 'projectile' ? 1 : 1;
      const r = frameRadius(o) * st.scale * sp;
      // props and shapes stand on their origin: their visual centre is above it
      pts.push({p: o.type === 'prop' || o.type === 'shape' ? [st.pos[0], st.pos[1] + r * 0.8, st.pos[2]] : st.pos, r});
    }
  }
  if (!pts.length) return {center: [0, 1.2, 0], radius: 3};
  let lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  for (const {p, r} of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k] - r * (k === 1 ? 0.7 : 1)); hi[k] = Math.max(hi[k], p[k] + r); }
  const center: V3 = [(lo[0] + hi[0]) / 2, Math.max(0.6, (lo[1] + hi[1]) / 2), (lo[2] + hi[2]) / 2];
  const radius = Math.max(1.3, Math.hypot(hi[0] - lo[0], Math.max(hi[1] - lo[1], 0.4) * 1.0, (hi[2] - lo[2]) * 0.5) / 2);
  return {center, radius};
}

function guideSlotAt(spec: SceneSpec2, t: number, starts: number[]): string | null {
  let slot: string | null = null;
  const ks = [...spec.guide].sort((a, b) => timeOf(a.at, starts) - timeOf(b.at, starts));
  for (const k of ks) if (timeOf(k.at, starts) <= t + 1e-6) slot = k.slot ?? 'left';
  return slot;
}

function frameFor(spec: SceneSpec2, key: CamKey, t0: number, t1: number, starts: number[]): Frame {
  const times = [0.5, 1.5, 2.5].map((d) => Math.min(t1 - 0.05, t0 + d)).concat([(t0 + t1) / 2, t1 - 0.2]).filter((x) => x >= t0);
  const onlyGuide = key.focus.every((f) => f === 'guide');
  const b = bounds(spec, onlyGuide ? ['all'] : key.focus, times.length ? times : [t0], starts);
  let center = b.center, radius = b.radius;
  const [az, el] = ANG[key.angle] ?? ANG.front;
  const slot = guideSlotAt(spec, t0 + 0.8, starts);
  const wantGuide = (slot !== null && slot !== 'off' && key.dist !== 'close') || key.focus.includes('guide');
  let side = 0;
  if (wantGuide) {
    // frame objects and guide together: the guide stands at the edge of the framed circle, on the requested side of the picture
    const gs = clamp(radius * 0.3, 0.85, 2.4), L = radius + 0.9 * gs;
    const sgn = slot === 'right' ? 1 : slot === 'center' ? 0 : -1;
    const half = (L + 1.1 * gs + radius) / 2;
    const a = az * DEG, rx = Math.cos(a), rz = -Math.sin(a);
    const shift = sgn * (L + 1.1 * gs - radius) / 2;
    center = [center[0] + rx * shift, center[1], center[2] + rz * shift];
    radius = sgn === 0 ? radius * 1.1 : half;
    side = sgn;
  }
  const fov = key.fov ?? 40;
  const vh = (fov * DEG) / 2, hh = Math.atan(Math.tan(vh) * ASPECT);
  const fit = (radius * 1.05) / Math.sin(Math.min(vh, hh));
  return {center, radius, az, el, dist: fit * (DST[key.dist] ?? 1), fov, guideW: wantGuide ? 1 : 0, side};
}

const frameCache = new WeakMap<SceneSpec2, Map<string, Frame[]>>();
function frames(spec: SceneSpec2, starts: number[], duration: number): Frame[] {
  let m = frameCache.get(spec);
  if (!m) { m = new Map(); frameCache.set(spec, m); }
  const k = starts.join(',') + '|' + duration;
  let f = m.get(k);
  if (!f) {
    const keys = spec.camera;
    f = keys.map((key, i) => frameFor(spec, key, timeOf(key.at, starts), i + 1 < keys.length ? timeOf(keys[i + 1].at, starts) : duration, starts));
    m.set(k, f);
  }
  return f;
}

const lerp = (a: number, b: number, w: number) => a + (b - a) * w;
const lerpAngle = (a: number, b: number, w: number) => { let d = ((b - a + 540) % 360) - 180; return a + d * w; };

export function solveCamera(spec: SceneSpec2, t: number, starts: number[], duration: number): CamOut {
  const keys = spec.camera, fr = frames(spec, starts, duration);
  const times = keys.map((k) => timeOf(k.at, starts));
  let i = 0;
  for (let j = 0; j < keys.length; j++) if (times[j] <= t + 1e-6) i = j;
  const cur = fr[i], prev = i > 0 ? fr[i - 1] : cur;
  const gap = i > 0 ? times[i] - times[i - 1] : 99;
  const glide = keys[i].move === 'cut' ? 0.0001 : Math.min(1.5, Math.max(0.5, gap * 0.8));
  const w = i === 0 ? 1 : ease.inOutCubic(clamp((t - times[i]) / glide));
  const nextT = i + 1 < keys.length ? times[i + 1] : duration;
  const hold = clamp((t - times[i]) / Math.max(1, nextT - times[i]));
  let az = lerpAngle(prev.az, cur.az, w), el = lerp(prev.el, cur.el, w);
  // slow drift so a held shot is never a still photograph; orbit sweeps further
  const sweep = keys[i].move === 'orbit' ? 46 : 7;
  az += (hold - 0.5) * sweep * (i % 2 ? -1 : 1);
  const center: V3 = [lerp(prev.center[0], cur.center[0], w), lerp(prev.center[1], cur.center[1], w), lerp(prev.center[2], cur.center[2], w)];
  const radius = lerp(prev.radius, cur.radius, w);
  const dist = Math.exp(lerp(Math.log(prev.dist), Math.log(cur.dist), w)) * (1 - 0.06 * hold);
  const fov = lerp(prev.fov, cur.fov, w);
  const ce = Math.cos(el * DEG);
  const pos: V3 = [center[0] + Math.sin(az * DEG) * ce * dist, Math.max(0.35, center[1] + Math.sin(el * DEG) * dist), center[2] + Math.cos(az * DEG) * ce * dist];
  const guideW = lerp(prev.guideW, cur.guideW, w);
  return {pos, look: center, fov, center, radius, az, dist, guideW};
}

// ---------------- guide placement ---------------------------------------------------------------------------------------------------------------
function slotPos(cam: CamOut, slot: string): V3 {
  const a = cam.az * DEG;
  const right: V3 = [Math.cos(a), 0, -Math.sin(a)], toward: V3 = [Math.sin(a), 0, Math.cos(a)];
  const gs = clamp(cam.radius * 0.3, 0.85, 2.4);
  const inFrame = Math.max(0.5, cam.radius - 1.1 * gs); // at the edge of the framed circle
  const out = cam.radius * 1.9 + 3; // beyond the picture
  const s = slot === 'right' ? 1 : slot === 'left' ? -1 : slot === 'center' ? 0 : -1;
  const lateral = slot === 'off' ? -out : s * lerp(out, inFrame, cam.guideW);
  const fwd = slot === 'center' ? cam.radius * 0.55 + 1.0 : 0.6;
  return [cam.center[0] + right[0] * lateral + toward[0] * fwd, 0, cam.center[2] + right[2] * lateral + toward[2] * fwd];
}

export function solveGuide(spec: SceneSpec2, t: number, starts: number[], duration: number, solved: Solved): GuideOut {
  const keys = [...spec.guide].sort((a, b) => timeOf(a.at, starts) - timeOf(b.at, starts));
  let i = -1;
  for (let j = 0; j < keys.length; j++) if (timeOf(keys[j].at, starts) <= t + 1e-6) i = j;
  const key = i >= 0 ? keys[i] : null, prevKey = i > 0 ? keys[i - 1] : null;
  const walkT = 1.15;
  const posAt = (tt: number) => {
    const cam = solveCamera(spec, tt, starts, duration);
    let k = -1;
    for (let j = 0; j < keys.length; j++) if (timeOf(keys[j].at, starts) <= tt + 1e-6) k = j;
    const slot = k >= 0 ? keys[k].slot ?? 'left' : 'left';
    const pslot = k > 0 ? keys[k - 1].slot ?? 'left' : slot;
    const tk = k >= 0 ? timeOf(keys[k].at, starts) : 0;
    const a = slotPos(cam, slot), b = slotPos(cam, pslot);
    const w = k > 0 && slot !== pslot ? ease.inOutCubic(clamp((tt - tk) / walkT)) : 1;
    return {p: [lerp(b[0], a[0], w), 0, lerp(b[2], a[2], w)] as V3, cam, w, slot, pslot};
  };
  const now = posAt(t), before = posAt(Math.max(0, t - 1 / 30));
  const speed = Math.hypot(now.p[0] - before.p[0], now.p[2] - before.p[2]) * 30;
  const cam = now.cam;
  const sd = (id?: string): V3 | null => {
    if (!id) return null;
    const st = solved.objs.get(id);
    const o = spec.objects.find((x) => x.id === id);
    return st && o ? [st.pos[0], st.pos[1] + (o.type === 'prop' ? 0.6 : 0.4), st.pos[2]] : null;
  };
  const lookAtPos = sd(key?.lookAt) ?? sd(key?.target);
  const targetPos = sd(key?.target);
  const gs = clamp(cam.radius * 0.3, 0.85, 2.4);
  // face between the thing being discussed and the camera
  const toC = [cam.center[0] - now.p[0], cam.center[2] - now.p[2]];
  const toCam = [cam.pos[0] - now.p[0], cam.pos[2] - now.p[2]];
  const nrm = (v: number[]) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const a = nrm(toC), b = nrm(toCam);
  const walking = speed > 0.35;
  const fx = walking ? nrm([now.p[0] - before.p[0], now.p[2] - before.p[2]]) : [a[0] * 0.5 + b[0] * 0.5, a[1] * 0.5 + b[1] * 0.5];
  const yaw = Math.atan2(fx[0], fx[1]);
  const off = now.slot === 'off' && now.w >= 1;
  return {pos: now.p, yaw, scale: gs, speed, key, keyT: key ? timeOf(key.at, starts) : 0, prevKey, lookAtPos, targetPos, opacity: off ? 0 : 1};
}

export type Label2D = {text: string; world: V3; opacity: number; color: string; kind: 'label' | 'axis'};
export function collectLabels(spec: SceneSpec2, solved: Solved): Label2D[] {
  const out: Label2D[] = [];
  for (const o of spec.objects) {
    const st = solved.objs.get(o.id)!;
    if (st.labelOpacity < 0.05) continue;
    if (o.label) {
      const top: V3 = o.type === 'arrow' ? [(o.from![0] + o.to![0]) / 2, (o.from![1] + o.to![1]) / 2 + 0.25, (o.from![2] + o.to![2]) / 2] : [st.pos[0], st.pos[1] + radiusOf(o) * 1.55 * st.scale + 0.35, st.pos[2]];
      out.push({text: o.label, world: top, opacity: st.labelOpacity, color: o.type === 'arrow' ? col(o.color) : COLORS.gold, kind: 'label'});
    }
    if (o.type === 'chart') {
      const s = o.size ?? 1, p = st.pos;
      if (o.xLabel) out.push({text: o.xLabel, world: [p[0], p[1] - 0.35 * s, p[2]], opacity: st.labelOpacity, color: COLORS.grey, kind: 'axis'});
      if (o.yLabel) out.push({text: o.yLabel, world: [p[0] - 2.45 * s, p[1] + 1.2 * s, p[2]], opacity: st.labelOpacity, color: COLORS.grey, kind: 'axis'});
    }
  }
  return out;
}

export type {Obj, Ev};
