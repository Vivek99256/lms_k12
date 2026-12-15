// Net unfolding. A solid is cut along some edges and its faces hinge open until they lie flat on the ground; the same motion played backwards folds the net
// back into the solid. Polyhedra: a spanning tree of faces, each hinged on the edge it shares with its parent, rotating by the exact dihedral angle.
// Cylinder and cone: the curved side unrolls (constant-curvature strip / sector), and the flat end faces hinge on the tangent point where they touch it.
// Everything is a pure function of the fold fraction u (0 = solid, 1 = flat net). Pure TypeScript: importable by plain Node.
import {IDENTITY, add, applyTf, composeTf, cross, dot, len, mul, norm, rotateAxis, rotationAbout, sub, type Tf, type V3} from '../lib/vec.ts';
import {dimsOf, faceNormal, polyhedron, type Dims, type Poly, type PolyKind} from './solids.ts';

export type NetFace = {
  /** Index into `poly.faces`. */
  face: number;
  /** Folded 3D vertices of the face. */
  verts: V3[];
  parent: number; // index into the net (-1 = root, stays on the ground)
  hinge: [V3, V3] | null;
  /** Signed rotation (radians) about hinge a->b that flattens this face into its parent's plane. */
  phi: number;
};

/** Parent (face index) of every face, per solid. -1 marks the root, the face that stays on the ground. The trees give the classic nets (a cross for the cube). */
const TREES: Record<PolyKind, number[]> = {
  cube: [-1, 4, 0, 0, 0, 0],       // bottom; top hangs off the back face; front, right, back, left hang off the bottom
  cuboid: [-1, 4, 0, 0, 0, 0],
  triangular_prism: [-1, 0, 0, 0, 0],
  square_pyramid: [-1, 0, 0, 0, 0],
  triangular_pyramid: [-1, 0, 0, 0],
};

function sharedEdge(a: number[], b: number[]): [number, number] | null {
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) if (b[j] === q && b[(j + 1) % b.length] === p) return [p, q];
  }
  return null;
}

export function polyNet(poly: Poly): NetFace[] {
  const tree = TREES[poly.kind];
  const order: number[] = [];
  // parents before children
  const visit = (f: number) => { if (order.includes(f)) return; if (tree[f] >= 0) visit(tree[f]); order.push(f); };
  tree.forEach((_, f) => visit(f));
  return order.map((f) => {
    const verts = poly.faces[f].map((i) => poly.verts[i]);
    const par = tree[f];
    if (par < 0) return {face: f, verts, parent: -1, hinge: null, phi: 0};
    const e = sharedEdge(poly.faces[par], poly.faces[f]);
    if (!e) throw new Error(`faces ${par} and ${f} share no edge`);
    const a = poly.verts[e[0]], b = poly.verts[e[1]], axis = norm(sub(b, a));
    const np = faceNormal(poly.verts, poly.faces[par]), nc = faceNormal(poly.verts, poly.faces[f]);
    const theta = Math.acos(Math.max(-1, Math.min(1, dot(np, nc))));
    let phi = 0;
    if (theta > 1e-9) phi = dot(rotateAxis(nc, axis, theta), np) > dot(rotateAxis(nc, axis, -theta), np) ? theta : -theta;
    return {face: f, verts, parent: order.indexOf(par), hinge: [a, b] as [V3, V3], phi};
  });
}

/** Transform of every net face at fold fraction u (0 = solid, 1 = flat). Parent transform after the hinge rotation. */
export function netTransforms(net: NetFace[], u: number): Tf[] {
  const out: Tf[] = [];
  net.forEach((f, i) => {
    if (f.parent < 0 || !f.hinge) { out[i] = IDENTITY; return; }
    const hinge = rotationAbout(f.hinge[0], sub(f.hinge[1], f.hinge[0]), f.phi * u);
    out[i] = composeTf(out[f.parent], hinge);
  });
  return out;
}

/** Corners of every face at fold fraction u. */
export const netPolygons = (net: NetFace[], u: number): V3[][] => { const t = netTransforms(net, u); return net.map((f, i) => f.verts.map((v) => applyTf(t[i], v))); };

// ------------------------------------------------------------------------------------------------ overlap test for flat nets

/** Do two convex polygons (in one plane) overlap in area? Touching along an edge or at a point is not an overlap. */
export function convexOverlap(a: [number, number][], b: [number, number][], eps = 1e-6): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const ax: [number, number] = [-(q[1] - p[1]), q[0] - p[0]];
      const l = Math.hypot(ax[0], ax[1]) || 1;
      const proj = (pts: [number, number][]) => { const v = pts.map((t) => (t[0] * ax[0] + t[1] * ax[1]) / l); return [Math.min(...v), Math.max(...v)]; };
      const [a0, a1] = proj(a), [b0, b1] = proj(b);
      if (a1 <= b0 + eps || b1 <= a0 + eps) return false; // separated (or only touching) along this axis
    }
  }
  return true;
}

/** Faces of the flat net as 2D polygons in the root face's plane, plus the largest distance of any vertex from that plane (0 when truly flat). */
export function flatNet2D(net: NetFace[]): {polys: [number, number][][]; planarity: number} {
  const polys3 = netPolygons(net, 1);
  const root = polys3[0];
  const n = norm(cross(sub(root[1], root[0]), sub(root[2], root[0])));
  const ux = norm(sub(root[1], root[0])), uy = cross(n, ux);
  let planarity = 0;
  const polys = polys3.map((poly) => poly.map((p) => { planarity = Math.max(planarity, Math.abs(dot(n, sub(p, root[0])))); const d = sub(p, root[0]); return [dot(d, ux), dot(d, uy)] as [number, number]; }));
  return {polys, planarity};
}

export function netOverlaps(net: NetFace[]): [number, number][] {
  const {polys} = flatNet2D(net);
  const bad: [number, number][] = [];
  for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) if (convexOverlap(polys[i], polys[j])) bad.push([i, j]);
  return bad;
}

// ------------------------------------------------------------------------------------------------ curved nets (cylinder, cone)

export const SHEET_COLS = 96;
export type CurvedNet = {
  /** Grid of the curved side: (rows + 1) x (cols + 1) points, row-major, rows run base -> rim. */
  sheet: V3[]; rows: number; cols: number;
  /** Transforms of the flat end faces relative to their folded poses (cylinder: bottom, top; cone: base). The base is the root: it never moves. */
  caps: Tf[];
};

/** Cylinder: the side is hinged to the bottom disc (root) at the tangent point (0,0,0); the top disc hinges on the side's top edge there. */
export function cylinderNet(d: Dims, u: number): CurvedNet {
  const {a: r, b: h} = dimsOf('cylinder', d);
  const W = 2 * Math.PI * r, kappa = (1 - u) / r;
  const tilt = rotationAbout([0, 0, 0], [1, 0, 0], (-u * Math.PI) / 2);
  const rows = 1, cols = SHEET_COLS, sheet: V3[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const s = (i / cols) * W - W / 2;
    const x = kappa > 1e-9 ? Math.sin(kappa * s) / kappa : s;
    const z = kappa > 1e-9 ? (1 - Math.cos(kappa * s)) / kappa : 0;
    sheet.push(applyTf(tilt, [x, (j / rows) * h, z]));
  }
  // top disc: folded centre (0, h, r); rotates about the x axis through (0, h, 0), then rides on the tilted side
  const topHinge = rotationAbout([0, h, 0], [1, 0, 0], (-u * Math.PI) / 2);
  return {sheet, rows, cols, caps: [IDENTITY, composeTf(tilt, topHinge)]};
}

/** Cone: the side is a sector of radius `slant` hinged to the base disc (root) at the tangent point (0,0,0); it opens up and lies flat on the far side. */
export function coneNet(d: Dims, u: number): CurvedNet {
  const {a: r, b: h} = dimsOf('cone', d);
  const slant = Math.hypot(r, h), theta = (2 * Math.PI * r) / slant;
  const beta0 = Math.asin(r / slant), beta = beta0 + (Math.PI / 2 - beta0) * u;
  const delta0 = Math.asin(r / slant), delta = delta0 + (-Math.PI / 2 - delta0) * u;
  const g: V3 = [0, Math.cos(delta), Math.sin(delta)];            // from the contact point towards the apex
  const q: V3 = [0, -Math.sin(delta), Math.cos(delta)];
  const apex = mul(g, slant);
  const axis = add(mul(mul(g, -1), Math.cos(beta)), mul(q, Math.sin(beta)));   // from the apex into the cone
  const e1 = mul(sub(mul(g, -1), mul(axis, Math.cos(beta))), 1 / Math.sin(beta));
  const e2: V3 = [1, 0, 0];
  const rows = 1, cols = SHEET_COLS, sheet: V3[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const rho = (j / rows) * slant, phi = (i / cols) * theta - theta / 2, alpha = phi / Math.sin(beta);
    const dir = add(mul(axis, Math.cos(beta)), add(mul(e1, Math.sin(beta) * Math.cos(alpha)), mul(e2, Math.sin(beta) * Math.sin(alpha))));
    sheet.push(add(apex, mul(dir, rho)));
  }
  return {sheet, rows, cols, caps: [IDENTITY]};
}

/** Area of the triangulated side: used by tests and to confirm that unrolling does not stretch the surface. */
export function sheetArea(n: CurvedNet): number {
  let a = 0;
  const at = (j: number, i: number) => n.sheet[j * (n.cols + 1) + i];
  for (let j = 0; j < n.rows; j++) for (let i = 0; i < n.cols; i++) {
    const p = at(j, i), q = at(j, i + 1), r = at(j + 1, i + 1), s = at(j + 1, i);
    a += len(cross(sub(q, p), sub(r, p))) / 2 + len(cross(sub(r, p), sub(s, p))) / 2;
  }
  return a;
}

export const netOfPoly = (kind: PolyKind, d?: Dims) => polyNet(polyhedron(kind, d));
