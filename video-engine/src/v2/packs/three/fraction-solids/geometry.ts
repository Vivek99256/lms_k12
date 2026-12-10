// Exact equal-part geometry for the fraction solids. A "whole" is cut into n congruent parts of equal volume:
//   bar / cube     -> n equal slabs along x (each W/n wide)
//   cylinder       -> n equal angular wedges (each 2*pi/n)
//   sphere         -> n equal "orange segments" (lunes between meridian planes 2*pi/n apart)
// Every part is returned in the coordinates of the WHOLE (so re-assembling is the identity). Pure TypeScript: importable by plain Node.
import {cross, dot, len, norm, rotY, sub, type V3} from '../lib/vec.ts';

export type Whole = 'bar' | 'cylinder' | 'sphere' | 'cube';
export const WHOLES: Whole[] = ['bar', 'cylinder', 'sphere', 'cube'];

/** Half-sizes of each whole (the whole is centred on the origin). */
export const DIMS = {
  bar: {w: 3.4, h: 0.5, d: 1.3},
  cube: {w: 1.6, h: 1.6, d: 1.6},
  cylinder: {r: 1.05, h: 0.62},
  sphere: {r: 1.05},
};

export type MeshData = {positions: number[]; normals: number[]};
const newMesh = (): MeshData => ({positions: [], normals: []});

function push(m: MeshData, a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3) {
  const fn = cross(sub(b, a), sub(c, a));
  if (len(fn) < 1e-12) return; // degenerate (pole) triangle
  const avg: V3 = [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]];
  if (dot(fn, avg) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
  m.positions.push(...a, ...b, ...c);
  m.normals.push(...na, ...nb, ...nc);
}
/** Flat triangle facing away from `inside`. */
function flat(m: MeshData, a: V3, b: V3, c: V3, inside: V3) {
  const n = norm(cross(sub(b, a), sub(c, a)));
  const centre: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
  const out: V3 = dot(n, sub(centre, inside)) >= 0 ? n : [-n[0], -n[1], -n[2]];
  push(m, a, b, c, out, out, out);
}
function flatQuad(m: MeshData, a: V3, b: V3, c: V3, d: V3, inside: V3) { flat(m, a, b, c, inside); flat(m, a, c, d, inside); }

function box(m: MeshData, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const c: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  flatQuad(m, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], c);
  flatQuad(m, [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], c);
  flatQuad(m, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], c);
  flatQuad(m, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c);
  flatQuad(m, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c);
  flatQuad(m, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], c);
}

// azimuth phi is measured clockwise seen from above, starting at -z ("12 o'clock" for a camera in +z)
const radial = (phi: number): V3 => [Math.sin(phi), 0, -Math.cos(phi)];

/** Segments around a full turn for the curved wholes; a part gets at least 2 so it never degenerates. */
export const SEGMENTS = {cylinder: 72, sphere: 56, sphereRings: 14};
const segsFor = (full: number, n: number) => Math.max(2, Math.ceil(full / n));

function cylinderWedge(m: MeshData, n: number, i: number) {
  const {r, h} = DIMS.cylinder;
  const a0 = (i * 2 * Math.PI) / n, a1 = ((i + 1) * 2 * Math.PI) / n, segs = segsFor(SEGMENTS.cylinder, n);
  const yT = h / 2, yB = -h / 2;
  const inside: V3 = [...radial((a0 + a1) / 2).map((v) => v * r * 0.4)] as V3;
  for (let s = 0; s < segs; s++) {
    const p0 = a0 + ((a1 - a0) * s) / segs, p1 = a0 + ((a1 - a0) * (s + 1)) / segs;
    const u0 = radial(p0), u1 = radial(p1);
    const T0: V3 = [u0[0] * r, yT, u0[2] * r], T1: V3 = [u1[0] * r, yT, u1[2] * r], B0: V3 = [u0[0] * r, yB, u0[2] * r], B1: V3 = [u1[0] * r, yB, u1[2] * r];
    flat(m, [0, yT, 0], T0, T1, inside);
    flat(m, [0, yB, 0], B0, B1, inside);
    push(m, B0, B1, T1, u0, u1, u1);
    push(m, B0, T1, T0, u0, u1, u0);
  }
  if (n > 1) { // the two cut faces
    for (const a of [a0, a1]) { const u = radial(a); flatQuad(m, [0, yB, 0], [u[0] * r, yB, u[2] * r], [u[0] * r, yT, u[2] * r], [0, yT, 0], inside); }
  }
}

function sphereLune(m: MeshData, n: number, i: number) {
  const {r} = DIMS.sphere;
  const a0 = (i * 2 * Math.PI) / n, a1 = ((i + 1) * 2 * Math.PI) / n, segs = segsFor(SEGMENTS.sphere, n), rings = SEGMENTS.sphereRings;
  const inside: V3 = [...radial((a0 + a1) / 2).map((v) => v * r * 0.3)] as V3;
  const P = (th: number, ph: number): V3 => { const u = radial(ph); return [u[0] * Math.sin(th) * r, Math.cos(th) * r, u[2] * Math.sin(th) * r]; };
  const N = (th: number, ph: number): V3 => { const p = P(th, ph); return [p[0] / r, p[1] / r, p[2] / r]; };
  for (let s = 0; s < segs; s++) {
    const p0 = a0 + ((a1 - a0) * s) / segs, p1 = a0 + ((a1 - a0) * (s + 1)) / segs;
    for (let k = 0; k < rings; k++) {
      const t0 = (Math.PI * k) / rings, t1 = (Math.PI * (k + 1)) / rings;
      push(m, P(t0, p0), P(t1, p0), P(t1, p1), N(t0, p0), N(t1, p0), N(t1, p1));
      push(m, P(t0, p0), P(t1, p1), P(t0, p1), N(t0, p0), N(t1, p1), N(t0, p1));
    }
  }
  if (n > 1) {
    for (const a of [a0, a1]) for (let k = 0; k < rings; k++) {
      const t0 = (Math.PI * k) / rings, t1 = (Math.PI * (k + 1)) / rings;
      flatQuad(m, [0, Math.cos(t0) * r, 0], P(t0, a), P(t1, a), [0, Math.cos(t1) * r, 0], inside);
    }
  }
}

/** Mesh of part `i` (0-based) of `n` equal parts of `whole`, as a triangle soup with normals, in the whole's coordinates. */
export function buildPart(whole: Whole, n: number, i: number): MeshData {
  const m = newMesh();
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(i) || i < 0 || i >= n) throw new Error(`part ${i} of ${n} is out of range`);
  if (whole === 'bar' || whole === 'cube') {
    const d = whole === 'bar' ? DIMS.bar : DIMS.cube;
    const x0 = -d.w / 2 + (d.w * i) / n, x1 = -d.w / 2 + (d.w * (i + 1)) / n;
    box(m, x0, x1, -d.h / 2, d.h / 2, -d.d / 2, d.d / 2);
  } else if (whole === 'cylinder') cylinderWedge(m, n, i);
  else sphereLune(m, n, i);
  return m;
}

/** Signed volume of a closed outward-wound triangle soup (sum of signed tetrahedra about the origin). */
export function meshVolume(m: MeshData): number {
  let v = 0;
  for (let t = 0; t < m.positions.length; t += 9) {
    const a: V3 = [m.positions[t], m.positions[t + 1], m.positions[t + 2]], b: V3 = [m.positions[t + 3], m.positions[t + 4], m.positions[t + 5]], c: V3 = [m.positions[t + 6], m.positions[t + 7], m.positions[t + 8]];
    v += dot(a, cross(b, c)) / 6;
  }
  return v;
}
export const triangleCount = (m: MeshData) => m.positions.length / 9;

/** Exact (analytic) volume of the whole. */
export function wholeVolume(whole: Whole): number {
  if (whole === 'bar') return DIMS.bar.w * DIMS.bar.h * DIMS.bar.d;
  if (whole === 'cube') return DIMS.cube.w ** 3;
  if (whole === 'cylinder') return Math.PI * DIMS.cylinder.r ** 2 * DIMS.cylinder.h;
  return (4 / 3) * Math.PI * DIMS.sphere.r ** 3;
}

/** Axis-aligned half-extents of the whole (x, y, z). */
export function halfExtents(whole: Whole): V3 {
  if (whole === 'bar') return [DIMS.bar.w / 2, DIMS.bar.h / 2, DIMS.bar.d / 2];
  if (whole === 'cube') return [DIMS.cube.w / 2, DIMS.cube.h / 2, DIMS.cube.d / 2];
  if (whole === 'cylinder') return [DIMS.cylinder.r, DIMS.cylinder.h / 2, DIMS.cylinder.r];
  return [DIMS.sphere.r, DIMS.sphere.r, DIMS.sphere.r];
}

/** How far apart (world units) parts of an exploded whole sit at full separation, per whole. */
export function explodeSize(whole: Whole): number {
  if (whole === 'bar') return DIMS.bar.w * 0.12;
  if (whole === 'cube') return DIMS.cube.w * 0.14;
  if (whole === 'cylinder') return DIMS.cylinder.r * 0.28;
  return DIMS.sphere.r * 0.3;
}

/** Offset of part `i` of `n` from its assembled place when the whole is fully exploded (amount 1). Slabs spread along x, wedges and segments move radially. */
export function explodeOffset(whole: Whole, n: number, i: number, amount: number): V3 {
  if (n < 2 || amount === 0) return [0, 0, 0];
  const e = explodeSize(whole);
  if (whole === 'bar' || whole === 'cube') return [(i - (n - 1) / 2) * e * amount * (n > 12 ? 0.6 : 1), 0, 0];
  const mid = ((i + 0.5) * 2 * Math.PI) / n, u = radial(mid);
  const d = e * amount * (n === 2 ? 1.1 : 1);
  return [u[0] * d, 0, u[2] * d];
}

/** The rigid motion that carries part `from` onto the assembled place of part `to` at fraction `t` (0..1): a rotation about the vertical axis for wedges and segments, a shift along x for slabs. */
export function slotMove(whole: Whole, n: number, from: number, to: number, t: number): {rotY: number; shift: V3} {
  if (whole === 'bar' || whole === 'cube') {
    const w = whole === 'bar' ? DIMS.bar.w : DIMS.cube.w;
    return {rotY: 0, shift: [((to - from) * w * t) / n, 0, 0]};
  }
  // azimuth runs clockwise from above while a +y rotation is anticlockwise, hence the minus
  return {rotY: (-(to - from) * 2 * Math.PI * t) / n, shift: [0, 0, 0]};
}

/** Where a vertex of part `from` ends up when it is moved onto slot `to` (used to prove parts are congruent). */
export function moveVertex(whole: Whole, n: number, from: number, to: number, p: V3): V3 {
  const mv = slotMove(whole, n, from, to, 1);
  const r = rotY(p, mv.rotY);
  return [r[0] + mv.shift[0], r[1] + mv.shift[1], r[2] + mv.shift[2]];
}

/** World bounding box of the whole when exploded by `amount`, for camera fitting. */
export function explodedExtents(whole: Whole, n: number, amount: number): V3 {
  const [hx, hy, hz] = halfExtents(whole);
  let mx = hx, mz = hz;
  for (let i = 0; i < n; i++) { const o = explodeOffset(whole, n, i, amount); mx = Math.max(mx, hx + Math.abs(o[0])); mz = Math.max(mz, hz + Math.abs(o[2])); }
  return [mx, hy, mz];
}
