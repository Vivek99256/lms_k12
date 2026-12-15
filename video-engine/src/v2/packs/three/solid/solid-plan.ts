// Pure planning for three.solid: validation, the default timeline, counting progress, the section plane and the points the camera must keep in view.
import type {Issue} from '../../../types.ts';
import {CAMERA_PRESETS} from '../lib/camera.ts';
import {POLYHEDRA, SECTION_PLANES, SOLID_KINDS, counts, dimsOf, extentAlong, heightOf, isPoly, polyhedron, sectionNormal, sectionPolygon, footprint, axialSection, curvedSectionRadius, type CurvedKind, type Dims, type SectionPlane, type SolidKind} from './solids.ts';
import {coneNet, cylinderNet, netPolygons, polyNet} from './nets.ts';
import {applyTf, type Tf, type V3} from '../lib/vec.ts';

export type SolidParams = {
  shape: SolidKind;
  dims?: Dims;
  /** Present = count the faces, edges and vertices (each starts at its own cue). */
  counts?: {faces?: unknown; edges?: unknown; vertices?: unknown; ms?: number};
  section?: {plane?: SectionPlane; at?: unknown; ms?: number; tiltDeg?: number; from?: number; to?: number; label?: string};
  net?: {at?: unknown; ms?: number; foldAt?: unknown};
  camera?: {preset?: string; to?: string; at?: unknown; ms?: number; sweepDeg?: number};
  labels?: {faces?: string; edges?: string; vertices?: string};
  /** Colour every face differently from the start (default: only when counted or in a net). */
  faceColors?: boolean;
};

export type SolidPhase = 'enter' | 'faces' | 'edges' | 'vertices' | 'section' | 'net' | 'fold';
export type SolidPlan = {
  c: {faces: number; edges: number; vertices: number};
  defaults: Record<SolidPhase, {at: number; ms: number}>;
  total: number;
  hasCounts: boolean; hasSection: boolean; hasNet: boolean;
};

export function verifySolid(p: SolidParams): Issue[] {
  const out: Issue[] = [];
  const e = (path: string, message: string) => out.push({path, message, level: 'error'});
  if (!(SOLID_KINDS as readonly string[]).includes(p.shape)) { e('shape', `must be one of ${SOLID_KINDS.join(', ')}`); return out; }
  for (const [k, v] of Object.entries(p.dims ?? {})) if (typeof v !== 'number' || !(v > 0) || v > 6) e(`dims.${k}`, 'must be a number above 0 and at most 6');
  if (p.section) {
    const pl = p.section.plane ?? 'horizontal';
    if (!SECTION_PLANES.includes(pl)) e('section.plane', `must be one of ${SECTION_PLANES.join(', ')}`);
    else if (!isPoly(p.shape) && pl === 'oblique') e('section.plane', `an oblique cut of a ${p.shape} is not a polygon: use horizontal or vertical (through the axis)`);
    const from = p.section.from ?? 0.12, to = p.section.to ?? 0.88;
    if (from < 0 || from > 1 || to < 0 || to > 1) e('section.from', 'from and to are fractions between 0 and 1');
  }
  if (p.net) {
    if (p.shape === 'sphere') e('net', 'a sphere has no net');
  }
  return out;
}

export function planSolid(p: SolidParams): SolidPlan {
  const issues = verifySolid(p);
  if (issues.length) throw new Error(`Invalid solid parameters: ${issues.map((i) => `${i.path} ${i.message}`).join('; ')}`);
  const c = counts(p.shape, p.dims);
  const hasCounts = !!p.counts, hasSection = !!p.section, hasNet = !!p.net && p.shape !== 'sphere';
  let t = 0;
  const seq = (ms: number, gap: number, on = true) => { const at = t; if (on) t += ms + gap; return {at, ms}; };
  const per = (n: number) => p.counts?.ms ?? Math.max(900, n * 380);
  const defaults: SolidPlan['defaults'] = {
    enter: seq(900, 500),
    faces: seq(per(c.faces), 500, hasCounts && c.faces > 0),
    edges: seq(per(c.edges), 500, hasCounts && c.edges > 0),
    vertices: seq(per(c.vertices), 700, hasCounts && c.vertices > 0),
    section: seq(p.section?.ms ?? 3600, 900, hasSection),
    net: seq(p.net?.ms ?? 2600, 900, hasNet),
    fold: seq(p.net?.ms ?? 2600, 0, hasNet && p.net?.foldAt !== undefined),
  };
  return {c, defaults, total: t + 1500, hasCounts, hasSection, hasNet};
}

/** How many of `n` items are fully counted at progress p (0..1) and the 0..1 pop of the item being counted now. */
export function countProgress(n: number, p: number): {done: number; pop: number} {
  if (n <= 0) return {done: 0, pop: 0};
  const x = Math.min(1, Math.max(0, p)) * n;
  const done = Math.min(n, Math.floor(x + 1e-9));
  return {done, pop: done >= n ? 1 : x - done};
}

export type SectionState = {
  plane: SectionPlane;
  /** Unit normal of the plane and the offset c in n.p = c (model space). */
  normal: V3; offset: number;
  /** Polygon of the cut (model space); empty when the plane misses the solid or for a curved horizontal cut (use `radius`). */
  polygon: V3[];
  /** Circle radius of a horizontal cut through a cylinder, cone or sphere. */
  radius: number;
};

export function sectionAt(p: SolidParams, progress: number): SectionState {
  const s = p.section ?? {};
  const plane = s.plane ?? 'horizontal';
  const from = s.from ?? 0.12, to = s.to ?? 0.88;
  if (isPoly(p.shape)) {
    const n = sectionNormal(plane, s.tiltDeg ?? 35);
    const ex = extentAlong(p.shape, n, p.dims);
    const offset = ex.min + (ex.max - ex.min) * (from + (to - from) * progress);
    return {plane, normal: n, offset, polygon: sectionPolygon(polyhedron(p.shape, p.dims), n, offset), radius: 0};
  }
  if (plane === 'horizontal') {
    const h = p.shape === 'sphere' ? 2 * dimsOf('sphere', p.dims).a : dimsOf(p.shape, p.dims).b;
    const offset = h * (from + (to - from) * progress);
    return {plane, normal: [0, 1, 0], offset, polygon: [], radius: curvedSectionRadius(p.shape as CurvedKind, offset, p.dims)};
  }
  return {plane: 'vertical', normal: [1, 0, 0], offset: 0, polygon: axialSection(p.shape as CurvedKind, p.dims), radius: 0};
}

/** Points that must stay in view at fold fraction `u` (so the camera dollies out as the net opens instead of always framing the flat net). */
export function solidPoints(p: SolidParams, u = 0): V3[] {
  const pts: V3[] = [];
  const fp = footprint(p.shape, p.dims), h = heightOf(p.shape, p.dims);
  const ring = (cx: number, y: number, cz: number, rad: number, tf?: Tf) => { for (let a = 0; a < 16; a++) { const q: V3 = [cx + rad * Math.cos((a * Math.PI) / 8), y, cz + rad * Math.sin((a * Math.PI) / 8)]; pts.push(tf ? applyTf(tf, q) : q); } };
  if (isPoly(p.shape)) {
    const poly = polyhedron(p.shape, p.dims);
    if (p.net && u > 0) for (const f of netPolygons(polyNet(poly), u)) pts.push(...f); else pts.push(...poly.verts);
  } else if (p.shape === 'sphere') {
    const r = dimsOf('sphere', p.dims).a;
    ring(0, r, 0, r); pts.push([0, 0, 0], [0, 2 * r, 0]);
  } else {
    const r = dimsOf(p.shape, p.dims).a, offz = -r; // the curved solids are drawn with the base centre moved to the origin
    ring(0, 0, 0, r);
    if (p.shape === 'cylinder') ring(0, h, 0, r); else pts.push([0, h, 0]);
    if (p.net && u > 0) {
      const n = p.shape === 'cylinder' ? cylinderNet(p.dims ?? {}, u) : coneNet(p.dims ?? {}, u);
      for (let i = 0; i < n.sheet.length; i += 6) pts.push([n.sheet[i][0], n.sheet[i][1], n.sheet[i][2] + offz]);
      if (p.shape === 'cylinder') for (let a = 0; a < 16; a++) { const q = applyTf(n.caps[1], [r * Math.cos((a * Math.PI) / 8), h, r + r * Math.sin((a * Math.PI) / 8)]); pts.push([q[0], q[1], q[2] + offz]); }
    }
  }
  pts.push([-fp.x, 0, -fp.z], [fp.x, 0, fp.z]);
  return pts;
}

export const SOLID_CAMERA_PRESETS = CAMERA_PRESETS;
export const polyKinds = POLYHEDRA;
