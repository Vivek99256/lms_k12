// Camera maths for the three pack: presets, smooth timeline-driven sweeps, exact fitting of a bounding box into the panel, and the perspective
// projection used to place DOM labels over 3D points. Pure functions of their inputs (no three.js), identical to a THREE.PerspectiveCamera.
import {add, cross, dot, mul, norm, rad, sub, type V3} from './vec.ts';

export type CameraPreset = 'front' | 'iso' | 'top' | 'orbit';
export const CAMERA_PRESETS: CameraPreset[] = ['front', 'iso', 'top', 'orbit'];
export type CameraSpec = {
  preset?: CameraPreset;
  /** Preset to move to (smoothly) at `at` over `ms`. */
  to?: CameraPreset;
  /** Extra sweep of the azimuth over the whole timeline, in degrees (default: 70 for `orbit`, 10 for the others). */
  sweepDeg?: number;
};
export type Angles = {az: number; el: number};
export type CameraPose = {pos: V3; look: V3; fov: number};
export type Box = {min: V3; max: V3};

const BASE: Record<CameraPreset, Angles & {sweep: number}> = {
  front: {az: 0, el: rad(9), sweep: rad(8)},
  iso: {az: rad(30), el: rad(30), sweep: rad(10)},
  top: {az: rad(0), el: rad(84), sweep: rad(0)},
  orbit: {az: rad(-35), el: rad(22), sweep: rad(70)},
};
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** Azimuth/elevation of a preset `progress` (0..1) of the way through the timeline. The sweep is eased so the camera starts and ends gently. */
export function presetAngles(preset: CameraPreset, progress: number, sweepDeg?: number): Angles {
  const b = BASE[preset];
  const sweep = sweepDeg === undefined ? b.sweep : rad(sweepDeg);
  return {az: b.az + sweep * smooth(progress), el: b.el};
}

/** Angles for a spec at timeline progress `progress` with transition amount `blend` (0 = `preset`, 1 = `to`). Shortest-path free: both are plain angles, so the move is monotone. */
export function specAngles(spec: CameraSpec | undefined, progress: number, blend = 0): Angles {
  const from = presetAngles(spec?.preset ?? 'iso', progress, spec?.sweepDeg);
  if (!spec?.to || blend <= 0) return from;
  const to = presetAngles(spec.to, progress, spec.sweepDeg);
  const b = smooth(blend);
  return {az: from.az + (to.az - from.az) * b, el: from.el + (to.el - from.el) * b};
}

/** Camera position on a sphere of radius `dist` around `target`. y is up. */
export function poseFromAngles(a: Angles, target: V3, dist: number, fov: number): CameraPose {
  const d: V3 = [Math.sin(a.az) * Math.cos(a.el), Math.sin(a.el), Math.cos(a.az) * Math.cos(a.el)];
  return {pos: add(target, mul(d, dist)), look: target, fov};
}

function basis(pose: CameraPose) {
  const f = norm(sub(pose.look, pose.pos));
  const right = norm(cross(f, [0, 1, 0]));
  const up = cross(right, f);
  return {f, right, up};
}

/** Perspective projection of a world point to panel pixels (y down). `visible` = in front of the camera. */
export function project(pose: CameraPose, w: number, h: number, p: V3): {x: number; y: number; depth: number; visible: boolean} {
  const {f, right, up} = basis(pose);
  const v = sub(p, pose.pos);
  const zc = dot(v, f);
  const th = Math.tan(rad(pose.fov) / 2);
  const aspect = w / h;
  const nx = dot(v, right) / (zc * th * aspect), ny = dot(v, up) / (zc * th);
  return {x: (nx * 0.5 + 0.5) * w, y: (-ny * 0.5 + 0.5) * h, depth: zc, visible: zc > 0.01};
}

export const boxCorners = (b: Box): V3[] => {
  const out: V3[] = [];
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push([x, y, z]);
  return out;
};
/** Axis-aligned bounds of a point set. */
export function boundsOf(pts: V3[]): Box {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]); }
  return {min, max};
}
export const boxCentre = (b: Box): V3 => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
export const unionBox = (a: Box, b: Box): Box => ({min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])], max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])]});

export type Insets = {left: number; right: number; top: number; bottom: number};
export const ZERO_INSETS: Insets = {left: 0, right: 0, top: 0, bottom: 0};

function projectedRect(pose: CameraPose, corners: V3[], w: number, h: number) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, visible = true;
  for (const c of corners) { const q = project(pose, w, h, c); visible = visible && q.visible; x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  return {x0, x1, y0, y1, visible};
}

/** Smallest distance at which the projected box is no bigger than the panel minus `insets`, for one viewing direction (bisection; exact for any angle). */
function distanceFor(a: Angles, pts: V3[], fov: number, w: number, h: number, ins: Insets): number {
  const box = boundsOf(pts), target = boxCentre(box), corners = pts;
  const r = Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2 || 1;
  const aw = Math.max(8, w - ins.left - ins.right) * 0.97, ah = Math.max(8, h - ins.top - ins.bottom) * 0.97; // 3% slack: the recentring below is iterative
  const fits = (d: number) => { const q = projectedRect(poseFromAngles(a, target, d, fov), corners, w, h); return q.visible && q.x1 - q.x0 <= aw && q.y1 - q.y0 <= ah; };
  let lo = r * 0.6, hi = r * 60;
  if (fits(lo)) return lo;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  return hi;
}

/**
 * Camera for a frame: `pts` are the points that must stay in view (corners of a box, or a tighter outline of the object). The distance is the largest needed
 * over every viewing direction of the spec (so the camera never "breathes" while it orbits), and the picture is shifted so the points sit centred inside the area left by `insets` (room for labels).
 */
export function cameraFor(spec: CameraSpec | undefined, progress: number, blend: number, pts: V3[], fov: number, w: number, h: number, insets: Insets = ZERO_INSETS): CameraPose {
  const samples: Angles[] = [specAngles(spec, 0, 0), specAngles(spec, 1, 0), specAngles(spec, 0.5, 0)];
  if (spec?.to) samples.push(specAngles(spec, 0, 1), specAngles(spec, 1, 1), specAngles(spec, 0.5, 1));
  const dist = Math.max(...samples.map((s) => distanceFor(s, pts, fov, w, h, insets)));
  const target = boxCentre(boundsOf(pts)), corners = pts;
  let pose = poseFromAngles(specAngles(spec, progress, blend), target, dist, fov);
  const aw = Math.max(8, w - insets.left - insets.right), ah = Math.max(8, h - insets.top - insets.bottom);
  const wantX = insets.left + aw / 2, wantY = insets.top + ah / 2;
  const worldPerPx = (2 * dist * Math.tan(rad(fov) / 2)) / h;
  for (let pass = 0; pass < 3; pass++) {
    const q = projectedRect(pose, corners, w, h);
    const dx = wantX - (q.x0 + q.x1) / 2, dy = wantY - (q.y0 + q.y1) / 2; // pixels the picture must move right / down
    const {right, up} = basis(pose);
    const shift = add(mul(right, -dx * worldPerPx), mul(up, dy * worldPerPx));
    pose = {pos: add(pose.pos, shift), look: add(pose.look, shift), fov};
  }
  return pose;
}
