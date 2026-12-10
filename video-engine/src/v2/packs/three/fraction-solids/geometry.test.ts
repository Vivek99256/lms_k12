import assert from 'node:assert/strict';
import test from 'node:test';
import {WHOLES, buildPart, explodeOffset, explodedExtents, meshVolume, moveVertex, triangleCount, wholeVolume, type Whole} from './geometry.ts';

const rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
// tolerance per whole: bars/cubes are exact; cylinder and sphere are inscribed polygons (chord error)
const TOL: Record<Whole, number> = {bar: 1e-12, cube: 1e-12, cylinder: 2e-3, sphere: 2e-2};

test('n equal parts have equal volume and sum to the whole', () => {
  for (const w of WHOLES) for (const n of [1, 2, 3, 4, 5, 6, 8, 10, 12]) {
    const vols = Array.from({length: n}, (_, i) => meshVolume(buildPart(w, n, i)));
    for (const v of vols) assert.ok(rel(v, vols[0]) < 1e-9, `${w} n=${n}: parts differ ${vols}`);
    const sum = vols.reduce((a, b) => a + b, 0);
    assert.ok(rel(sum, wholeVolume(w)) < TOL[w], `${w} n=${n}: sum ${sum} vs ${wholeVolume(w)}`);
    for (const v of vols) assert.ok(v > 0, 'outward winding gives positive volume');
  }
});

test('parts are congruent: every part maps exactly onto part 0 by a shift (slabs) or a turn about the axis (wedges, segments)', () => {
  for (const w of WHOLES) for (const n of [2, 3, 5, 7]) {
    const base = buildPart(w, n, 0).positions;
    for (let i = 1; i < n; i++) {
      const p = buildPart(w, n, i).positions;
      assert.equal(p.length, base.length);
      // map part i onto slot 0 (inverse of moving 0 -> i); every moved vertex must coincide with a vertex of part 0
      const ref: [number, number, number][] = [];
      for (let k = 0; k < base.length; k += 3) ref.push([base[k], base[k + 1], base[k + 2]]);
      for (let k = 0; k < p.length; k += 3) {
        const q = moveVertex(w, n, i, 0, [p[k], p[k + 1], p[k + 2]]);
        assert.ok(ref.some((r) => Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]) < 1e-9), `${w} n=${n} part ${i} vertex ${k / 3}`);
      }
    }
  }
});

test('part meshes stay modest (render cost)', () => {
  for (const w of WHOLES) {
    const total = Array.from({length: 24}, (_, i) => triangleCount(buildPart(w, 24, i))).reduce((a, b) => a + b, 0);
    assert.ok(total < 5000, `${w} 24 parts = ${total} triangles`);
  }
});

test('out-of-range parts are rejected', () => {
  assert.throws(() => buildPart('bar', 4, 4));
  assert.throws(() => buildPart('bar', 0, 0));
});

test('exploding spreads parts symmetrically and never moves a single part', () => {
  assert.deepEqual(explodeOffset('bar', 1, 0, 1), [0, 0, 0]);
  for (const w of WHOLES) {
    const sum = [0, 0, 0];
    for (let i = 0; i < 6; i++) { const o = explodeOffset(w, 6, i, 1); sum[0] += o[0]; sum[1] += o[1]; sum[2] += o[2]; }
    assert.ok(Math.hypot(...sum) < 1e-9, `${w} offsets balance`);
  }
  const e = explodedExtents('cylinder', 8, 1);
  assert.ok(e[0] > 1.05 && e[2] > 1.05);
});
