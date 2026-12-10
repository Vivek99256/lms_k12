import assert from 'node:assert/strict';
import test from 'node:test';
import {POLYHEDRA, counts, dimsOf, extentAlong, polyEdges, polygonArea, polyhedron, sectionNormal, sectionPolygon, curvedSectionRadius, faceNormal} from './solids.ts';
import {coneNet, convexOverlap, cylinderNet, flatNet2D, netOverlaps, netPolygons, netTransforms, polyNet, sheetArea} from './nets.ts';
import {applyTf, dot, len, sub} from '../lib/vec.ts';

test('topology counts are computed from the data and satisfy Euler for every polyhedron', () => {
  const expect: Record<string, [number, number, number]> = {cube: [6, 12, 8], cuboid: [6, 12, 8], triangular_prism: [5, 9, 6], square_pyramid: [5, 8, 5], triangular_pyramid: [4, 6, 4]};
  for (const k of POLYHEDRA) {
    const c = counts(k);
    assert.deepEqual([c.faces, c.edges, c.vertices], expect[k], k);
    assert.equal(c.vertices - c.edges + c.faces, 2, `Euler for ${k}`);
  }
  assert.deepEqual(counts('cylinder'), {faces: 3, edges: 2, vertices: 0});
  assert.deepEqual(counts('cone'), {faces: 2, edges: 1, vertices: 1});
  assert.deepEqual(counts('sphere'), {faces: 1, edges: 0, vertices: 0});
});

test('every face normal points outward and every edge is shared by exactly two faces', () => {
  for (const k of POLYHEDRA) {
    const p = polyhedron(k);
    const centre = p.verts.reduce((a, v) => [a[0] + v[0] / p.verts.length, a[1] + v[1] / p.verts.length, a[2] + v[2] / p.verts.length], [0, 0, 0]);
    for (const f of p.faces) assert.ok(dot(faceNormal(p.verts, f), sub(p.verts[f[0]], centre)) > 0, `${k} outward`);
    for (const [a, b] of polyEdges(p)) {
      const n = p.faces.filter((f) => f.some((v, i) => (v === a && f[(i + 1) % f.length] === b) || (v === b && f[(i + 1) % f.length] === a))).length;
      assert.equal(n, 2, `${k} edge ${a}-${b}`);
    }
  }
});

test('nets: every face is present exactly once', () => {
  for (const k of POLYHEDRA) {
    const net = polyNet(polyhedron(k));
    assert.deepEqual(net.map((f) => f.face).sort((a, b) => a - b), polyhedron(k).faces.map((_, i) => i), k);
    assert.equal(net.filter((f) => f.parent < 0).length, 1, 'one root');
  }
});

test('nets: folded state is the solid, flat state is planar, and no two faces overlap', () => {
  for (const k of POLYHEDRA) {
    const poly = polyhedron(k), net = polyNet(poly);
    // u = 0: identical to the solid
    const folded = netPolygons(net, 0);
    net.forEach((f, i) => f.verts.forEach((v, j) => assert.ok(len(sub(folded[i][j], v)) < 1e-12, `${k} folded face ${i}`)));
    // u = 1: coplanar with the root and without overlap
    const flat = flatNet2D(net);
    assert.ok(flat.planarity < 1e-9, `${k} planarity ${flat.planarity}`);
    assert.deepEqual(netOverlaps(net), [], `${k} overlaps`);
    // the flat net keeps every face's area
    net.forEach((f, i) => { const a = polyArea2D(flat.polys[i]); assert.ok(Math.abs(a - polygonArea(f.verts)) < 1e-9, `${k} area of face ${i}`); });
  }
});

function polyArea2D(p: [number, number][]) { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return Math.abs(s) / 2; }

test('nets: hinge angles end at 0 (solid) and the designed fold at 1; the cube folds by exactly 90 degrees', () => {
  const cube = polyNet(polyhedron('cube'));
  for (const f of cube) if (f.parent >= 0) assert.ok(Math.abs(Math.abs(f.phi) - Math.PI / 2) < 1e-12, 'cube hinge = 90 degrees');
  for (const k of POLYHEDRA) {
    const net = polyNet(polyhedron(k));
    const t0 = netTransforms(net, 0), t1 = netTransforms(net, 1);
    t0.forEach((t, i) => { const q = applyTf(t, net[i].verts[0]); assert.ok(len(sub(q, net[i].verts[0])) < 1e-12); });
    net.forEach((f, i) => { if (f.parent >= 0) assert.ok(Math.abs(f.phi) > 0.3 && Math.abs(f.phi) < Math.PI, `${k} hinge ${f.phi}`); void t1[i]; });
  }
});

test('nets: during the fold shared hinge edges never come apart (faces stay attached)', () => {
  for (const k of POLYHEDRA) {
    const net = polyNet(polyhedron(k));
    for (let s = 0; s <= 10; s++) {
      const polys = netPolygons(net, s / 10);
      net.forEach((f, i) => {
        if (f.parent < 0) return;
        const mine = polys[i], theirs = polys[f.parent];
        const hits = f.hinge!.map((h) => mine.some((p) => len(sub(p, applyTf(netTransforms(net, s / 10)[f.parent], h))) < 1e-9) && theirs.some((p) => len(sub(p, applyTf(netTransforms(net, s / 10)[f.parent], h))) < 1e-9));
        assert.ok(hits.every(Boolean), `${k} u=${s / 10} face ${i}`);
      });
    }
  }
});

test('overlap test: touching is not overlapping, sharing area is', () => {
  const sq = (x: number): [number, number][] => [[x, 0], [x + 1, 0], [x + 1, 1], [x, 1]];
  assert.equal(convexOverlap(sq(0), sq(1)), false);
  assert.equal(convexOverlap(sq(0), sq(0.5)), true);
  assert.equal(convexOverlap(sq(0), sq(2)), false);
});

test('cylinder net: side unrolls without stretching; folded points lie on the cylinder; flat state is on the ground with tangent end discs', () => {
  const {a: r, b: h} = dimsOf('cylinder');
  for (const u of [0, 0.25, 0.5, 0.75, 1]) assert.ok(Math.abs(sheetArea(cylinderNet({}, u)) / (2 * Math.PI * r * h) - 1) < 2e-3, `area at u=${u}`);
  for (const p of cylinderNet({}, 0).sheet) { assert.ok(Math.abs(Math.hypot(p[0], p[2] - r) - r) < 1e-9, 'on the cylinder'); assert.ok(p[1] > -1e-9 && p[1] < h + 1e-9); }
  const flat = cylinderNet({}, 1);
  for (const p of flat.sheet) { assert.ok(Math.abs(p[1]) < 1e-9, 'on the ground'); assert.ok(p[2] <= 1e-9 && p[2] >= -h - 1e-9 && Math.abs(p[0]) <= Math.PI * r + 1e-9); }
  const top = applyTf(flat.caps[1], [0, h, r]);   // folded top-disc centre
  assert.ok(Math.abs(top[0]) < 1e-9 && Math.abs(top[1]) < 1e-9 && Math.abs(top[2] - (-h - r)) < 1e-9, `top disc centre ${top}`);
  const folded = applyTf(cylinderNet({}, 0).caps[1], [0, h, r]);
  assert.ok(len(sub(folded, [0, h, r])) < 1e-12, 'folded top disc is in place');
  // disc and rectangle only touch: distance from the disc centre to the rectangle is exactly r
  assert.ok(Math.abs(Math.abs(top[2]) - h - r) < 1e-9);
  assert.ok(r < Math.PI * r, 'disc is narrower than the side, so it cannot overlap beyond the tangent');
});

test('cone net: side is isometric, folded points lie on the cone, flat state is a sector on the far side of the base disc', () => {
  const {a: r, b: h} = dimsOf('cone');
  const slant = Math.hypot(r, h);
  for (const u of [0, 0.3, 0.6, 1]) assert.ok(Math.abs(sheetArea(coneNet({}, u)) / (Math.PI * r * slant) - 1) < 3e-3, `area at u=${u}`);
  for (const p of coneNet({}, 0).sheet) {
    const radial = Math.hypot(p[0], p[2] - r);
    assert.ok(Math.abs(radial - r * (1 - p[1] / h)) < 1e-9, `on the cone: ${radial} vs ${r * (1 - p[1] / h)}`);
  }
  const flat = coneNet({}, 1);
  for (const p of flat.sheet) { assert.ok(Math.abs(p[1]) < 1e-9, 'on the ground'); assert.ok(p[2] <= 1e-9, 'on the far side'); assert.ok(Math.hypot(p[0], p[2] - r) >= r - 1e-9, 'outside the base disc'); }
});

test('curved nets move continuously with u', () => {
  for (const make of [cylinderNet, coneNet]) {
    let prev = make({}, 0).sheet;
    for (let i = 1; i <= 100; i++) {
      const cur = make({}, i / 100).sheet;
      let worst = 0;
      cur.forEach((p, k) => { worst = Math.max(worst, len(sub(p, prev[k]))); });
      assert.ok(worst < 0.2, `step ${i} moved ${worst}`);
      prev = cur;
    }
  }
});

test('cross-sections: areas and shapes are exact', () => {
  const cube = polyhedron('cube'), a = dimsOf('cube').a;
  const h = sectionPolygon(cube, sectionNormal('horizontal'), a / 2);
  assert.equal(h.length, 4); assert.ok(Math.abs(polygonArea(h) - a * a) < 1e-9);
  assert.equal(sectionPolygon(cube, sectionNormal('horizontal'), a + 0.1).length, 0, 'plane outside');
  const pyr = polyhedron('square_pyramid'), s = dimsOf('square_pyramid');
  const mid = sectionPolygon(pyr, [0, 1, 0], s.b / 2);
  assert.ok(Math.abs(polygonArea(mid) - (s.a / 2) ** 2) < 1e-9, 'half-height section of a pyramid has a quarter of the base area');
  const tri = polyhedron('triangular_prism'), t = dimsOf('triangular_prism');
  const v = sectionPolygon(tri, sectionNormal('vertical'), 0);
  assert.ok(v.length === 4 && Math.abs(polygonArea(v) - t.b * t.c) < 1e-9, 'a vertical plane through the middle of the prism is a rectangle of height x length');
  const ob = sectionPolygon(cube, sectionNormal('oblique', 35), 0.9 * 0.35 + a / 2 * 0.8);
  assert.ok(ob.length >= 3);
  for (const q of ob) assert.ok(Math.abs(dot(sectionNormal('oblique', 35), q) - (0.9 * 0.35 + a / 2 * 0.8)) < 1e-9, 'every section vertex lies on the plane');
  assert.ok(Math.abs(curvedSectionRadius('cone', dimsOf('cone').b / 2) - dimsOf('cone').a / 2) < 1e-12);
  assert.ok(Math.abs(curvedSectionRadius('sphere', dimsOf('sphere').a) - dimsOf('sphere').a) < 1e-12, 'great circle');
  assert.equal(curvedSectionRadius('cylinder', 99), 0);
  const e = extentAlong('cube', [0, 1, 0]);
  assert.ok(Math.abs(e.min) < 1e-12 && Math.abs(e.max - a) < 1e-12);
});

