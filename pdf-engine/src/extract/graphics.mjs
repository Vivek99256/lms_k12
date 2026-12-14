// Reads the page's operator list for what text cannot tell us: ruling lines (table borders, fraction bars) and image placements.
// Everything is returned in top-left page coordinates (PDF points, y grows downward), already rotated by the viewport.
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const { OPS } = pdfjs;

const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

const PAINT_STROKE = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
const PAINT_FILL = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
const IMAGE_OPS = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObjectRepeat]);

export function parseGraphics(opList, viewport) {
  const rules = [];
  const images = [];
  let curves = 0;
  let boxes = [];
  const vt = viewport.transform; // user space -> top-left page space
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let path = []; // segments of the last constructPath
  let pathCurves = 0, pathBox = null;
  const marks = []; // small filled curves: bullets drawn as vector shapes
  const { fnArray, argsArray } = opList;

  const toPage = (x, y) => apply(vt, ...apply(ctm, x, y));
  const emitRect = (x, y, w, h, stroked, filled) => {
    const p = [toPage(x, y), toPage(x + w, y), toPage(x + w, y + h), toPage(x, y + h)];
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const W = x1 - x0, Hh = y1 - y0;
    if (Math.min(W, Hh) <= 2.5 && Math.max(W, Hh) >= 6) {
      rules.push(W >= Hh ? { orient: 'h', x0, x1, y0: (y0 + y1) / 2, y1: (y0 + y1) / 2, w: Hh } : { orient: 'v', x0: (x0 + x1) / 2, x1: (x0 + x1) / 2, y0, y1, w: W });
    } else if (stroked && W > 6 && Hh > 6) {
      // a stroked box is four rules (cell outlines, boxed tables)
      rules.push({ orient: 'h', x0, x1, y0, y1: y0, w: 1 }, { orient: 'h', x0, x1, y0: y1, y1, w: 1 }, { orient: 'v', x0, x1: x0, y0, y1, w: 1 }, { orient: 'v', x0: x1, x1, y0, y1, w: 1 });
    } else if (filled && W > 6 && Hh > 6) boxes.push({ x0, y0, x1, y1 }); // shading / background, kept only as a hint
  };

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i], args = argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (args?.[0]) ctm = mul(ctm, args[0]); }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === OPS.constructPath) {
      const [ops, coords] = args;
      path = []; pathCurves = 0; pathBox = null;
      {
        let xa = Infinity, ya = Infinity, xb = -Infinity, yb = -Infinity;
        for (let k = 0; k + 1 < coords.length; k += 2) { xa = Math.min(xa, coords[k]); xb = Math.max(xb, coords[k]); ya = Math.min(ya, coords[k + 1]); yb = Math.max(yb, coords[k + 1]); }
        pathBox = [xa, ya, xb, yb];
      }
      let ci = 0, cur = null, start = null;
      for (const op of ops) {
        if (op === OPS.moveTo) { cur = [coords[ci++], coords[ci++]]; start = cur; }
        else if (op === OPS.lineTo) { const n = [coords[ci++], coords[ci++]]; if (cur) path.push({ t: 'line', a: cur, b: n }); cur = n; }
        else if (op === OPS.rectangle) { path.push({ t: 'rect', x: coords[ci], y: coords[ci + 1], w: coords[ci + 2], h: coords[ci + 3] }); ci += 4; }
        else if (op === OPS.curveTo) { ci += 6; pathCurves++; }
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) { ci += 4; pathCurves++; }
        else if (op === OPS.closePath && cur && start) { path.push({ t: 'line', a: cur, b: start }); cur = start; }
      }
    } else if (PAINT_STROKE.has(fn) || PAINT_FILL.has(fn)) {
      const stroked = PAINT_STROKE.has(fn), filled = PAINT_FILL.has(fn);
      if (pathCurves) {
        const c = [toPage(pathBox[0], pathBox[1]), toPage(pathBox[2], pathBox[3])];
        const bx0 = Math.min(c[0][0], c[1][0]), bx1 = Math.max(c[0][0], c[1][0]), by0 = Math.min(c[0][1], c[1][1]), by1 = Math.max(c[0][1], c[1][1]);
        if (filled && pathCurves >= 2 && bx1 - bx0 <= 10 && by1 - by0 <= 10 && bx1 - bx0 >= 1.5) marks.push({ x0: bx0, y0: by0, x1: bx1, y1: by1 }); else curves += pathCurves;
        pathCurves = 0;
      }
      for (const s of path) {
        if (s.t === 'rect') emitRect(s.x, s.y, s.w, s.h, stroked, filled);
        else if (stroked) {
          const a = toPage(...s.a), b = toPage(...s.b);
          if (Math.abs(a[1] - b[1]) <= 1.5 && Math.abs(a[0] - b[0]) >= 6) rules.push({ orient: 'h', x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: (a[1] + b[1]) / 2, y1: (a[1] + b[1]) / 2, w: 1 });
          else if (Math.abs(a[0] - b[0]) <= 1.5 && Math.abs(a[1] - b[1]) >= 6) rules.push({ orient: 'v', x0: (a[0] + b[0]) / 2, x1: (a[0] + b[0]) / 2, y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]), w: 1 });
          else curves++;
        }
      }
      path = [];
    } else if (fn === OPS.endPath || fn === OPS.clip || fn === OPS.eoClip) {
      if (fn === OPS.endPath) path = [];
    } else if (IMAGE_OPS.has(fn)) {
      const c = [toPage(0, 0), toPage(1, 0), toPage(1, 1), toPage(0, 1)];
      const xs = c.map((q) => q[0]), ys = c.map((q) => q[1]);
      images.push({ x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
    }
  }
  // Keep only images big enough to be content (not 1px spacers / tiling slivers).
  const figs = images.filter((b) => b.x1 - b.x0 >= 12 && b.y1 - b.y0 >= 12);
  return { rules, images: figs, marks, shadedBoxes: boxes.length, fills: boxes, curveCount: curves };
}
