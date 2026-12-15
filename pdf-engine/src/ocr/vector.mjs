// Vector graphics of a born-digital page (table borders, shaded header bands, image placements), reused when the TEXT of that page has to come
// from OCR: the page then still has exact ruling lines, which are far more reliable than lines inferred from a bitmap.
import { parseGraphics } from '../extract/graphics.mjs';

export async function pageGraphics(page) {
  const viewport = page.getViewport({ scale: 1 });
  const opList = await page.getOperatorList();
  return parseGraphics(opList, viewport);
}

const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(1, Math.min(a1 - a0, b1 - b0));

/** Vector rules win; a rule found in the bitmap is added only when no vector rule already lies on it. */
export function mergeRules(vector, found, tol = 3) {
  const out = [...vector];
  for (const r of found) {
    const dup = vector.some((v) => v.orient === r.orient && (r.orient === 'h' ? Math.abs(v.y0 - r.y0) <= tol && overlap(v.x0, v.x1, r.x0, r.x1) > 0.5 : Math.abs(v.x0 - r.x0) <= tol && overlap(v.y0, v.y1, r.y0, r.y1) > 0.5));
    if (!dup) out.push(r);
  }
  return out;
}

/** Page rules (points) -> bitmap rules (pixels) for an UNROTATED render, for erasing borders before OCR. */
export function rulesToPixels(rules, scale, minPx = 24) {
  return rules.map((r) => (r.orient === 'h' ? { orient: 'h', a0: r.x0 * scale, a1: r.x1 * scale, pos: r.y0 * scale, thickness: Math.max(2, Math.round((r.w || 1) * scale)) }
    : { orient: 'v', a0: r.y0 * scale, a1: r.y1 * scale, pos: r.x0 * scale, thickness: Math.max(2, Math.round((r.w || 1) * scale)) })).filter((r) => r.a1 - r.a0 >= minPx);
}
