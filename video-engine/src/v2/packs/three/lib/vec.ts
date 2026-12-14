// Tiny 3-vector and rigid-transform helpers for the three pack. Pure, dependency-free (importable by plain Node).
export type V3 = [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const ZERO: V3 = [0, 0, 0];

/** Rotate point `p` about the axis through the origin with unit direction `axis` by `ang` radians (right-handed, Rodrigues). */
export function rotateAxis(p: V3, axis: V3, ang: number): V3 {
  const k = norm(axis), c = Math.cos(ang), s = Math.sin(ang);
  const kxp = cross(k, p), kdp = dot(k, p);
  return [p[0] * c + kxp[0] * s + k[0] * kdp * (1 - c), p[1] * c + kxp[1] * s + k[1] * kdp * (1 - c), p[2] * c + kxp[2] * s + k[2] * kdp * (1 - c)];
}
export const rotY = (p: V3, ang: number): V3 => rotateAxis(p, [0, 1, 0], ang);

/** A rigid transform: p -> R p + t, with R stored row-major (9 numbers). */
export type Tf = {r: number[]; t: V3};
export const IDENTITY: Tf = {r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0]};
export function applyTf(f: Tf, p: V3): V3 {
  const r = f.r;
  return [r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + f.t[0], r[3] * p[0] + r[4] * p[1] + r[5] * p[2] + f.t[1], r[6] * p[0] + r[7] * p[1] + r[8] * p[2] + f.t[2]];
}
/** a after b: (a o b)(p) = a(b(p)). */
export function composeTf(a: Tf, b: Tf): Tf {
  const A = a.r, B = b.r, r: number[] = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  const t = applyTf(a, b.t);
  return {r, t};
}
/** Rotation by `ang` about the line through `point` with direction `axis`. */
export function rotationAbout(point: V3, axis: V3, ang: number): Tf {
  const cols = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((e) => rotateAxis(e, axis, ang));
  const r = [cols[0][0], cols[1][0], cols[2][0], cols[0][1], cols[1][1], cols[2][1], cols[0][2], cols[1][2], cols[2][2]];
  const rp = [r[0] * point[0] + r[1] * point[1] + r[2] * point[2], r[3] * point[0] + r[4] * point[1] + r[5] * point[2], r[6] * point[0] + r[7] * point[1] + r[8] * point[2]];
  return {r, t: [point[0] - rp[0], point[1] - rp[1], point[2] - rp[2]]};
}
/** Column-major 4x4 (three.js Matrix4.elements order) of a rigid transform. */
export const tfToMatrix4 = (f: Tf): number[] => [f.r[0], f.r[3], f.r[6], 0, f.r[1], f.r[4], f.r[7], 0, f.r[2], f.r[5], f.r[8], 0, f.t[0], f.t[1], f.t[2], 1];

export const rad = (deg: number) => (deg * Math.PI) / 180;
