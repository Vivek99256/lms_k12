// Finds table borders and underlines in a (preprocessed) page bitmap, so a scanned page can go through the SAME ruled-table detection as a
// born-digital one. Long dark runs only: text strokes are far shorter than a table edge.
import { otsu } from './image.mjs';

/**
 * @returns {{orient:'h'|'v', a0:number, a1:number, pos:number, thickness:number}[]}  pixel coordinates: for 'h' the rule spans x a0..a1 at y=pos.
 */
export function findRules(img, { minLenPx, maxThickness = 12, bridge = 3 } = {}) {
  const { width: w, height: h, data: d } = img;
  const t = Math.min(otsu(img), 170);
  const minLen = Math.max(24, minLenPx ?? Math.round(Math.min(w, h) * 0.06));
  const out = [];

  // runs along one axis: scan(lineIndex) yields [start, end] of dark runs, bridging gaps up to `bridge` pixels
  const scanAxis = (count, length, at) => {
    const runs = [];
    for (let i = 0; i < count; i++) {
      let start = -1, last = -1, gap = 0;
      for (let j = 0; j < length; j++) {
        if (at(i, j) < t) { if (start < 0) start = j; last = j; gap = 0; }
        else if (start >= 0 && ++gap > bridge) { if (last - start + 1 >= minLen) runs.push({ i, s: start, e: last }); start = -1; gap = 0; }
      }
      if (start >= 0 && last - start + 1 >= minLen) runs.push({ i, s: start, e: last });
    }
    return runs;
  };
  // merge runs on adjacent lines that overlap along the axis: that is one rule of some thickness
  const merge = (runs, orient) => {
    const groups = [];
    for (const r of runs) {
      const g = groups.find((q) => r.i - q.i1 <= 1 && Math.min(r.e, q.e) - Math.max(r.s, q.s) > 0.6 * Math.min(r.e - r.s, q.e - q.s));
      if (g) { g.i1 = r.i; g.s = Math.min(g.s, r.s); g.e = Math.max(g.e, r.e); g.n++; } else groups.push({ i0: r.i, i1: r.i, s: r.s, e: r.e, n: 1 });
    }
    for (const g of groups) {
      const thickness = g.i1 - g.i0 + 1;
      if (thickness > maxThickness) continue;
      const rule = { orient, a0: g.s, a1: g.e, pos: (g.i0 + g.i1) / 2, thickness };
      // A Devanagari headline (shirorekha) is a long dark line too, but letters hang straight from it, and text sits on an underline. A table
      // border has clear paper right next to it on both sides.
      if (hugsInk(rule, g.i0, g.i1)) continue;
      out.push(rule);
    }
  };
  const hugsInk = (r, i0, i1) => {
    const len = r.a1 - r.a0 + 1; if (len <= 0) return false;
    const band = (offsetFrom, dir) => {
      let hit = 0;
      for (let a = r.a0; a <= r.a1; a++) {
        let ink = false;
        for (let k = 2; k <= 4 && !ink; k++) {
          const p = Math.round(offsetFrom + dir * k);
          const x = r.orient === 'h' ? a : p, y = r.orient === 'h' ? p : a;
          if (x >= 0 && y >= 0 && x < w && y < h && d[y * w + x] < t) ink = true;
        }
        if (ink) hit++;
      }
      return hit / len;
    };
    return Math.max(band(i1, 1), band(i0, -1)) > 0.3;
  };
  merge(scanAxis(h, w, (y, x) => d[y * w + x]), 'h');
  merge(scanAxis(w, h, (x, y) => d[y * w + x]), 'v');
  // A short stroke is only a table edge when it joins another rule (cell borders meet at corners). A short isolated line is a word's
  // headline or an underline.
  const longLen = Math.round(Math.min(w, h) * 0.14), tol = Math.max(4, bridge + 2);
  const joins = (r) => out.some((q) => q.orient !== r.orient && [r.a0, r.a1].some((e) => {
    const [x, y] = r.orient === 'h' ? [e, r.pos] : [r.pos, e];
    const [qx0, qx1, qy0, qy1] = q.orient === 'h' ? [q.a0, q.a1, q.pos, q.pos] : [q.pos, q.pos, q.a0, q.a1];
    return x >= qx0 - tol && x <= qx1 + tol && y >= qy0 - tol && y <= qy1 + tol;
  }));
  return out.filter((r) => r.a1 - r.a0 + 1 >= longLen || joins(r));
}
