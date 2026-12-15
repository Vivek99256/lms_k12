// Geometric solids as data: polyhedra as vertex and face lists (outward counter-clockwise faces), curved solids by their dimensions. Topology counts
// (faces, edges, vertices) are computed from the data, never typed in. Every solid stands on the ground (y = 0) and is centred on the vertical axis.
// Pure TypeScript: importable by plain Node.
import {cross, dot, len, norm, sub, add, mul, type V3} from '../lib/vec.ts';

export const POLYHEDRA = ['cube', 'cuboid', 'triangular_prism', 'square_pyramid', 'triangular_pyramid'] as const;
export const CURVED = ['cylinder', 'cone', 'sphere'] as const;
export const SOLID_KINDS = [...POLYHEDRA, ...CURVED] as const;
export type SolidKind = typeof SOLID_KINDS[number];
export type PolyKind = typeof POLYHEDRA[number];
export type CurvedKind = typeof CURVED[number];
export const isPoly = (k: string): k is PolyKind => (POLYHEDRA as readonly string[]).includes(k);

/** Optional sizes; every solid has defaults that read well in a wide panel. a, b, c meaning is listed per solid in the metadata. */
export type Dims = {a?: number; b?: number; c?: number};

export type Poly = {verts: V3[]; faces: number[][]; kind: PolyKind};

export function dimsOf(kind: SolidKind, d: Dims = {}): Required<Dims> {
  switch (kind) {
    case 'cube': return {a: d.a ?? 1.7, b: d.a ?? 1.7, c: d.a ?? 1.7};
    case 'cuboid': return {a: d.a ?? 2.6, b: d.b ?? 1.3, c: d.c ?? 1.7}; // length (x), height (y), width (z)
    case 'triangular_prism': return {a: d.a ?? 1.9, b: d.b ?? 1.7, c: d.c ?? 2.5}; // triangle base, triangle height, length
    case 'square_pyramid': return {a: d.a ?? 2, b: d.b ?? 1.9, c: 0}; // base side, height
    case 'triangular_pyramid': return {a: d.a ?? 2.2, b: d.b ?? 1.9, c: 0}; // base side (equilateral), height
    case 'cylinder': return {a: d.a ?? 0.95, b: d.b ?? 1.8, c: 0}; // radius, height
    case 'cone': return {a: d.a ?? 1, b: d.b ?? 1.9, c: 0}; // radius, height
    case 'sphere': return {a: d.a ?? 1.15, b: 0, c: 0}; // radius
  }
}

function boxFaces(): number[][] {
  // vertices: 0..3 bottom (counter-clockwise from above), 4..7 top
  return [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
}

export function polyhedron(kind: PolyKind, d: Dims = {}): Poly {
  const s = dimsOf(kind, d);
  if (kind === 'cube' || kind === 'cuboid') {
    const [l, h, w] = [s.a, s.b, s.c];
    const verts: V3[] = [[-l / 2, 0, w / 2], [l / 2, 0, w / 2], [l / 2, 0, -w / 2], [-l / 2, 0, -w / 2], [-l / 2, h, w / 2], [l / 2, h, w / 2], [l / 2, h, -w / 2], [-l / 2, h, -w / 2]];
    return {kind, verts, faces: boxFaces()};
  }
  if (kind === 'triangular_prism') {
    const [b, ht, L] = [s.a, s.b, s.c];
    // cross-section in the xy plane, extruded along z; faces: bottom, two slanted rectangles, front and back triangles
    const verts: V3[] = [[-b / 2, 0, L / 2], [b / 2, 0, L / 2], [0, ht, L / 2], [-b / 2, 0, -L / 2], [b / 2, 0, -L / 2], [0, ht, -L / 2]];
    return {kind, verts, faces: [[0, 3, 4, 1], [1, 4, 5, 2], [0, 2, 5, 3], [0, 1, 2], [3, 5, 4]]};
  }
  if (kind === 'square_pyramid') {
    const [a, h] = [s.a, s.b];
    const verts: V3[] = [[-a / 2, 0, a / 2], [a / 2, 0, a / 2], [a / 2, 0, -a / 2], [-a / 2, 0, -a / 2], [0, h, 0]];
    return {kind, verts, faces: [[3, 2, 1, 0], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]};
  }
  const a = s.a, h = s.b, R = a / Math.sqrt(3); // equilateral base of side a, circumradius R
  const verts: V3[] = [[0, 0, R], [(a / 2), 0, -R / 2], [-(a / 2), 0, -R / 2], [0, h, 0]];
  return {kind, verts, faces: [[0, 2, 1], [0, 1, 3], [1, 2, 3], [2, 0, 3]]};
}

export const faceNormal = (verts: V3[], f: number[]): V3 => norm(cross(sub(verts[f[1]], verts[f[0]]), sub(verts[f[2]], verts[f[0]])));
export const faceCentroid = (verts: V3[], f: number[]): V3 => { let c: V3 = [0, 0, 0]; for (const i of f) c = add(c, verts[i]); return mul(c, 1 / f.length); };

/** Unique undirected edges as vertex-index pairs, in a stable order (by first appearance). */
export function polyEdges(p: Poly): [number, number][] {
  const seen = new Set<string>(), out: [number, number][] = [];
  for (const f of p.faces) for (let i = 0; i < f.length; i++) {
    const a = f[i], b = f[(i + 1) % f.length], key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (!seen.has(key)) { seen.add(key); out.push(a < b ? [a, b] : [b, a]); }
  }
  return out;
}

/** Faces, edges and vertices of any solid. Curved solids use the usual school counts (a cone has 2 faces, 1 edge, 1 vertex). */
export function counts(kind: SolidKind, d: Dims = {}): {faces: number; edges: number; vertices: number} {
  if (isPoly(kind)) { const p = polyhedron(kind, d); return {faces: p.faces.length, edges: polyEdges(p).length, vertices: p.verts.length}; }
  if (kind === 'cylinder') return {faces: 3, edges: 2, vertices: 0};
  if (kind === 'cone') return {faces: 2, edges: 1, vertices: 1};
  return {faces: 1, edges: 0, vertices: 0};
}

/** Total height of the solid (y extent). */
export const heightOf = (kind: SolidKind, d: Dims = {}): number => {
  const s = dimsOf(kind, d);
  if (kind === 'sphere') return s.a * 2;
  return kind === 'cube' ? s.a : s.b;
};
/** For the sphere the model is centred at y = r so it rests on the ground. */
export const sphereCentre = (d: Dims = {}): V3 => [0, dimsOf('sphere', d).a, 0];

/** Half-extents of the solid's bounding box (x, z) for camera fitting and the section plane's size. */
export function footprint(kind: SolidKind, d: Dims = {}): {x: number; z: number} {
  const s = dimsOf(kind, d);
  switch (kind) {
    case 'cube': return {x: s.a / 2, z: s.a / 2};
    case 'cuboid': return {x: s.a / 2, z: s.c / 2};
    case 'triangular_prism': return {x: s.a / 2, z: s.c / 2};
    case 'square_pyramid': return {x: s.a / 2, z: s.a / 2};
    case 'triangular_pyramid': return {x: s.a / 2, z: (s.a / Math.sqrt(3))};
    default: return {x: s.a, z: s.a};
  }
}

// ------------------------------------------------------------------------------------------------ cross-sections

export type SectionPlane = 'horizontal' | 'vertical' | 'oblique';
export const SECTION_PLANES: SectionPlane[] = ['horizontal', 'vertical', 'oblique'];

/** Unit normal of a section plane. `tiltDeg` tilts the oblique plane away from horizontal about the z axis. */
export function sectionNormal(plane: SectionPlane, tiltDeg = 35): V3 {
  if (plane === 'horizontal') return [0, 1, 0];
  if (plane === 'vertical') return [1, 0, 0];
  const t = (tiltDeg * Math.PI) / 180;
  return [Math.sin(t), Math.cos(t), 0];
}

/** Range of n.p over the solid's vertices (so a sweep fraction maps to a plane position inside the solid). */
export function extentAlong(kind: SolidKind, n: V3, d: Dims = {}): {min: number; max: number} {
  if (isPoly(kind)) {
    const vs = polyhedron(kind, d).verts.map((v) => dot(n, v));
    return {min: Math.min(...vs), max: Math.max(...vs)};
  }
  const s = dimsOf(kind, d);
  if (kind === 'sphere') { const c = s.a, r = s.a; return {min: n[1] * c - r, max: n[1] * c + r}; }
  const h = s.b, r = s.a; // cylinder and cone stand on the ground; the extent of the footprint along n
  const lo = Math.min(0, n[1] * h) - r * Math.hypot(n[0], n[2]), hi = Math.max(0, n[1] * h) + r * Math.hypot(n[0], n[2]);
  return {min: Math.min(lo, 0), max: hi};
}

/** The cross-section of a convex polyhedron with the plane n.p = c: its vertices in order around the polygon (empty if the plane misses the solid). */
export function sectionPolygon(p: Poly, n: V3, c: number): V3[] {
  const pts: V3[] = [];
  const eps = 1e-9;
  const push = (q: V3) => { if (!pts.some((x) => len(sub(x, q)) < 1e-7)) pts.push(q); };
  for (const [a, b] of polyEdges(p)) {
    const da = dot(n, p.verts[a]) - c, db = dot(n, p.verts[b]) - c;
    if (Math.abs(da) < eps) push(p.verts[a]);
    if (Math.abs(db) < eps) push(p.verts[b]);
    if ((da < -eps && db > eps) || (da > eps && db < -eps)) { const t = da / (da - db); push(add(p.verts[a], mul(sub(p.verts[b], p.verts[a]), t))); }
  }
  if (pts.length < 3) return [];
  let ctr: V3 = [0, 0, 0];
  for (const q of pts) ctr = add(ctr, q);
  ctr = mul(ctr, 1 / pts.length);
  // order around the centroid in the plane
  const u = norm(Math.abs(n[1]) < 0.9 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0])), v = cross(n, u);
  return pts.map((q) => ({q, a: Math.atan2(dot(sub(q, ctr), v), dot(sub(q, ctr), u))})).sort((x, y) => x.a - y.a).map((x) => x.q);
}

export const polygonArea = (poly: V3[]): number => {
  let s: V3 = [0, 0, 0];
  for (let i = 0; i < poly.length; i++) s = add(s, cross(poly[i], poly[(i + 1) % poly.length]));
  return len(s) / 2;
};

/** Analytic cross-sections of the curved solids by a horizontal plane y = c: the circle radius (0 if the plane misses). */
export function curvedSectionRadius(kind: CurvedKind, c: number, d: Dims = {}): number {
  const s = dimsOf(kind, d);
  if (kind === 'cylinder') return c >= 0 && c <= s.b ? s.a : 0;
  if (kind === 'cone') return c >= 0 && c <= s.b ? s.a * (1 - c / s.b) : 0;
  const y = c - s.a; // sphere centre at height r
  return Math.abs(y) <= s.a ? Math.sqrt(s.a * s.a - y * y) : 0;
}

/** The section of a curved solid by the vertical plane through its axis (x = 0), as a polygon / outline in (x=0, y, z): rectangle, triangle or circle. */
export function axialSection(kind: CurvedKind, d: Dims = {}): V3[] {
  const s = dimsOf(kind, d);
  if (kind === 'cylinder') return [[0, 0, -s.a], [0, 0, s.a], [0, s.b, s.a], [0, s.b, -s.a]];
  if (kind === 'cone') return [[0, 0, -s.a], [0, 0, s.a], [0, s.b, 0]];
  return Array.from({length: 48}, (_, i) => { const t = (i * 2 * Math.PI) / 48; return [0, s.a + Math.sin(t) * s.a, Math.cos(t) * s.a] as V3; });
}
