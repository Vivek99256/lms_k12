// Text comparison metrics (character / word error rate and agreement). Code-point based, NFC, whitespace-insensitive so Indic combining
// marks are not split and a different line break never counts as an error.
export const normText = (s) => String(s ?? '').normalize('NFC').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();

/** Levenshtein distance over arrays/strings of symbols. Two rolling rows; O(n*m) time, O(m) memory. */
export function editDistance(a, b) {
  const A = Array.isArray(a) ? a : [...a], B = Array.isArray(b) ? b : [...b];
  if (!A.length) return B.length;
  if (!B.length) return A.length;
  let prev = new Uint32Array(B.length + 1), cur = new Uint32Array(B.length + 1);
  for (let j = 0; j <= B.length; j++) prev[j] = j;
  for (let i = 1; i <= A.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    [prev, cur] = [cur, prev];
  }
  return prev[B.length];
}

/** Character error rate of `got` against `ref` (0 = identical; can exceed 1). Spaces are ignored. */
export function cer(ref, got) {
  const r = [...normText(ref).replace(/ /g, '')], g = [...normText(got).replace(/ /g, '')];
  return r.length ? editDistance(r, g) / r.length : (g.length ? 1 : 0);
}
/** Word error rate. */
export function wer(ref, got) {
  const r = normText(ref).split(' ').filter(Boolean), g = normText(got).split(' ').filter(Boolean);
  return r.length ? editDistance(r, g) / r.length : (g.length ? 1 : 0);
}
/** 1 - min(1, CER): "how much of the reference is reproduced". */
export const charAgreement = (a, b) => Math.max(0, 1 - cer(a, b));
export const wordAgreement = (a, b) => Math.max(0, 1 - wer(a, b));

/** Groups boxed text pieces into visual rows (same baseline band), left to right, rows top to bottom. Items: { text, bbox:[x0,y0,x1,y1] }. */
export function readingRows(items) {
  const ws = [...items].sort((a, b) => (a.bbox[1] + a.bbox[3]) - (b.bbox[1] + b.bbox[3]));
  const rows = [];
  for (const w of ws) {
    const cy = (w.bbox[1] + w.bbox[3]) / 2, h = w.bbox[3] - w.bbox[1];
    const r = rows.find((q) => Math.abs(q.cy - cy) < 0.45 * Math.max(6, q.h));
    if (r) { r.items.push(w); r.cy = (r.cy * (r.items.length - 1) + cy) / r.items.length; r.h = Math.max(r.h, h); } else rows.push({ cy, h, items: [w] });
  }
  return rows.sort((a, b) => a.cy - b.cy).map((r) => r.items.sort((a, b) => a.bbox[0] - b.bbox[0]).map((w) => w.text).join(' '));
}
/** Known text of a fixture page (its lines already include table cells), in reading order as one string. */
export const truthRows = (page) => readingRows(page.lines).join(' ');
/** Same, in the order the lines were drawn (top to bottom) -- for pages whose OCR boxes are skewed and cannot be regrouped by y. */
export const truthLines = (page) => [...page.lines].sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]).map((l) => l.text).join(' ');
/** OCR words in reading order as one string. */
export const ocrRows = (words) => readingRows(words).join(' ');
