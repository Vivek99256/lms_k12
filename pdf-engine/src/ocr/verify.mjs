// Text layer vs OCR, region by region. The decision is made from evidence on the page, never from "OCR is usually right":
//   * agreement (character and word level) between what the PDF says and what is visible,
//   * how confident OCR was and whether its output is structurally possible,
//   * whether the differences follow ONE consistent substitution pattern (a mapping error) or are scattered (noise),
//   * whether the text layer itself is structurally impossible.
// Neither text is ever edited, merged or "corrected". Both are kept; `selected` says which one the document uses and why.
import { normText, editDistance, charAgreement, wordAgreement, readingRows } from './metrics.mjs';
import { BULLETS } from '../extract/constants.mjs';
import { validateIndicText } from '../extract/indic.mjs';
import { scriptOf } from '../extract/constants.mjs';

export const THRESHOLDS = {
  match: 0.9,            // region char agreement at or above: the text layer is confirmed by what is visible
  pageVerified: 0.92,    // page-level
  ocrUsableConfidence: 60,
  regionConfident: 70,   // OCR must be at least this sure of a region for a difference to count against the text layer
  patternMinCount: 3,    // a substitution must repeat this often...
  patternShare: 0.6,     // ...and the top patterns must explain this share of all substitutions
  orderAgreement: 0.9,
};

const centre = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
const inside = (b, p, padX = 2, padY = 2) => p[0] >= b[0] - padX && p[0] <= b[2] + padX && p[1] >= b[1] - padY && p[1] <= b[3] + padY;
const area = (b) => Math.max(1, (b[2] - b[0]) * (b[3] - b[1]));
const squash = (s) => normText(s).replace(/ /g, '');

// A symbol read as another symbol (a bullet glyph as * or e) is a bullet/ornament difference, not a letter mapping error.
// A list bullet is drawn as a picture-like glyph: OCR reads it as e, o, ® or { in a different way each time, which is not a text-layer mapping error.
const isMarkerChar = (c) => BULLETS.has(c) || /[\uf000-\uf8ff]/.test(c);

/** Character-level alignment: substitution pairs [textLayerChar, ocrChar] (insertions/deletions are counted but carry no pair). */
export function substitutions(ref, got, maxLen = 1500) {
  const a = [...squash(ref)], b = [...squash(got)];
  if (!a.length || !b.length || a.length > maxLen || b.length > maxLen) return { pairs: [], inserted: 0, deleted: 0, matched: 0 };
  const n = a.length, m = b.length, w = m + 1;
  const d = new Uint16Array((n + 1) * w);
  for (let j = 0; j <= m; j++) d[j] = j;
  for (let i = 1; i <= n; i++) {
    d[i * w] = i;
    for (let j = 1; j <= m; j++) d[i * w + j] = Math.min(d[(i - 1) * w + j] + 1, d[i * w + j - 1] + 1, d[(i - 1) * w + j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  const pairs = []; let i = n, j = m, inserted = 0, deleted = 0, matched = 0;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i * w + j] === d[(i - 1) * w + j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)) { if (a[i - 1] === b[j - 1]) matched++; else pairs.push([a[i - 1], b[j - 1]]); i--; j--; }
    else if (i > 0 && d[i * w + j] === d[(i - 1) * w + j] + 1) { deleted++; i--; }
    else { inserted++; j--; }
  }
  return { pairs, inserted, deleted, matched };
}

/** Longest increasing subsequence length (patience), for reading-order comparison. */
function lis(a) {
  const tails = [];
  for (const x of a) { let lo = 0, hi = tails.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (tails[mid] < x) lo = mid + 1; else hi = mid; } tails[lo] = x; }
  return tails.length;
}

const isIndicWord = (w) => [...w].some((c) => { const s = scriptOf(c.codePointAt(0)); return s === 'devanagari' || s === 'gujarati'; });

/**
 * @param {object} textRec  Step 2 page record from the PDF text layer (blocks, tables, quality)
 * @param {object} ocr      result of ocrPage (words/lines in PDF points)
 * @param {object} [t]      thresholds
 */
export function verifyPage(textRec, ocr, t = THRESHOLDS, { ignoreBoxes = [] } = {}) {
  const regions = [];
  for (const b of textRec.blocks) if (b.type !== 'figure' && b.type !== 'table' && b.text) regions.push({ kind: 'block', ref: b.id, type: b.type, bbox: b.bbox, text: b.text });
  for (const tb of textRec.tables) for (const [k, c] of tb.cells.entries()) if (c.text && c.bbox) regions.push({ kind: 'cell', ref: `${tb.id}-c${k + 1}`, type: 'cell', bbox: c.bbox, text: c.text });

  // every OCR word belongs to the smallest text-layer region that contains its centre
  const owner = new Map();
  ocr.words.forEach((w, i) => {
    const p = centre(w.bbox); let best = -1;
    regions.forEach((r, k) => { if (inside(r.bbox, p) && (best < 0 || area(r.bbox) < area(regions[best].bbox))) best = k; });
    if (best >= 0) owner.set(i, best);
  });
  // Text layers made by other tools often have boxes that are too narrow or shifted sideways. A word that sits on the same line as exactly one
  // region (or clearly next to one) still belongs to it; with several regions side by side only a near neighbour is accepted.
  ocr.words.forEach((w, i) => {
    if (owner.has(i)) return;
    const p = centre(w.bbox);
    const band = regions.map((r, k) => ({ r, k })).filter(({ r }) => p[1] >= r.bbox[1] - 1.5 && p[1] <= r.bbox[3] + 1.5);
    if (band.length === 1) { owner.set(i, band[0].k); return; }
    const near = band.map(({ r, k }) => ({ k, d: p[0] < r.bbox[0] ? r.bbox[0] - p[0] : p[0] - r.bbox[2], wd: r.bbox[2] - r.bbox[0] })).filter((c) => c.d <= 0.5 * c.wd).sort((a, b) => a.d - b.d);
    if (near.length) owner.set(i, near[0].k);
  });
  const perRegion = regions.map(() => []);
  for (const [i, k] of owner) perRegion[k].push(ocr.words[i]);
  // words inside a region OCR already took responsibility for (a picture with text) are accounted for, not "missing from the text layer"
  const ignored = (w) => ignoreBoxes.some((b) => { const c = centre(w.bbox); return c[0] >= b[0] && c[0] <= b[2] && c[1] >= b[1] && c[1] <= b[3]; });
  const orphanWords = ocr.words.filter((w, i) => !owner.has(i) && !ignored(w));

  let refChars = 0, editChars = 0, refWords = 0, editWords = 0, covered = 0, ocrOnly = 0;
  const out = [], allPairs = [], mismatches = [];
  regions.forEach((r, k) => {
    const words = perRegion[k];
    const rec = { kind: r.kind, ref: r.ref, bbox: r.bbox, textLayer: r.text, ocr: '', charAgreement: null, wordAgreement: null, ocrConfidence: null, status: 'no_ocr_text' };
    const n = [...squash(r.text)].length;
    if (words.length) {
      rec.ocr = readingRows(words).join(' ');
      const len = words.reduce((a, w) => a + [...w.text].length, 0);
      rec.ocrConfidence = +(words.reduce((a, w) => a + w.confidence * [...w.text].length, 0) / Math.max(1, len)).toFixed(1);
      rec.charAgreement = +charAgreement(r.text, rec.ocr).toFixed(3);
      rec.wordAgreement = +wordAgreement(r.text, rec.ocr).toFixed(3);
      const a = [...squash(r.text)], b = [...squash(rec.ocr)];
      refChars += a.length; editChars += editDistance(a, b);
      const aw = normText(r.text).split(' ').filter(Boolean), bw = normText(rec.ocr).split(' ').filter(Boolean);
      refWords += aw.length; editWords += editDistance(aw, bw);
      covered += n;
      if (rec.charAgreement >= t.match) rec.status = 'match';
      else if (rec.ocrConfidence >= t.regionConfident) { rec.status = 'mismatch'; mismatches.push(rec); }
      else rec.status = 'mismatch_low_ocr_confidence';
      // Substitutions are collected from EVERY region OCR read confidently: a mapping error that changes 3 letters leaves each line 90%+ equal
      // to what OCR sees, so it would never show up if only badly different lines were examined.
      if (rec.ocrConfidence >= t.regionConfident && rec.charAgreement >= 0.5) allPairs.push(...substitutions(r.text, rec.ocr).pairs.filter(([x, y]) => !isMarkerChar(x) && !(/[^\p{L}\p{N}]/u.test(x) && /[^\p{L}\p{N}]/u.test(y))));
    }
    out.push(rec);
  });
  for (const w of orphanWords) ocrOnly += [...w.text].length;

  // ---- consistent substitution pattern ----
  const tally = new Map();
  for (const [x, y] of allPairs) { const key = `${x}→${y}`; tally.set(key, (tally.get(key) || 0) + 1); }
  const ranked = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  const recurring = ranked.filter(([, c]) => c >= t.patternMinCount);
  const recurringTotal = recurring.reduce((a, [, c]) => a + c, 0);
  // A broken character mapping replaces EVERY occurrence: what OCR sees as Y shows up in the text layer as X, and Y itself is (nearly) absent
  // from the text layer. An OCR confusion does not have that property, because the text layer still holds the true Y elsewhere.
  const tlText = squash(regions.map((r) => r.text).join(' '));
  const count = (ch) => { let n = 0; for (const c of tlText) if (c === ch) n++; return n; };
  const absent = recurring.filter(([pair, c]) => { const [, y] = [...pair.split('→')]; return count(y) <= 0.15 * c; });
  const absentTotal = absent.reduce((a, [, c]) => a + c, 0);
  const pattern = {
    substitutions: allPairs.length, recurring: recurring.slice(0, 8).map(([pair, count]) => ({ pair, count })),
    explainedShare: allPairs.length ? +(recurringTotal / allPairs.length).toFixed(3) : 0,
    consistent: allPairs.length >= t.patternMinCount && recurringTotal / allPairs.length >= t.patternShare,
    // the strongest evidence: the recurring substitutions explain most differences AND their OCR-side character is missing from the text layer
    strong: allPairs.length >= t.patternMinCount && absentTotal / allPairs.length >= 0.5,
    absentFromTextLayer: absent.slice(0, 8).map(([pair]) => pair),
  };

  // ---- reading order: rank of each region by the position of its words in OCR's own reading order ----
  const ordered = ocr.words.map((w, i) => ({ i, y: centre(w.bbox)[1], x: centre(w.bbox)[0] }));
  const rank = new Map(); { const rows = []; for (const o of ordered.sort((a, b) => a.y - b.y)) { const r = rows.find((q) => Math.abs(q.y - o.y) < 6); if (r) r.items.push(o); else rows.push({ y: o.y, items: [o] }); } rows.forEach((r, ri) => r.items.forEach((o) => rank.set(o.i, ri))); }
  const seq = []; regions.forEach((_, k) => { const rs = ocr.words.map((w, i) => ({ w, i })).filter(({ i }) => owner.get(i) === k).map(({ i }) => rank.get(i)); if (rs.length) seq.push(Math.min(...rs)); });
  const orderAgreement = seq.length > 1 ? +(lis(seq) / seq.length).toFixed(3) : 1;

  const ocrLen = ocr.words.reduce((a, w) => a + [...w.text].length, 0);
  const metrics = {
    charAgreement: refChars ? +Math.max(0, 1 - editChars / refChars).toFixed(3) : null,
    wordAgreement: refWords ? +Math.max(0, 1 - editWords / refWords).toFixed(3) : null,
    ocrConfidence: ocr.confidence,
    textLayerCoverage: regions.length ? +(out.filter((r) => r.status !== 'no_ocr_text').length / regions.length).toFixed(3) : null, // text-layer regions that OCR also sees
    ocrOnlyShare: ocrLen ? +(ocrOnly / ocrLen).toFixed(3) : 0,                                                                         // visible text the text layer does not have
    orderAgreement, regions: out.length, matched: out.filter((r) => r.status === 'match').length, mismatched: mismatches.length,
  };
  return { regions: out, orphans: orphanWords.length ? readingRows(orphanWords).join(' ') : '', pattern, metrics };
}

/** Structural plausibility of OCR output in Indic scripts (OCR can invent impossible sequences too). */
export function ocrStructure(ocr) {
  const tokens = ocr.words.map((w) => w.text).filter(isIndicWord);
  if (!tokens.length) return { indicWords: 0, invalidRate: 0, ok: true };
  const v = validateIndicText(tokens);
  return { indicWords: tokens.length, invalidWords: v.invalidWords, invalidRate: +v.rate.toFixed(3), ok: v.rate <= 0.1 };
}

/**
 * Chooses the source for a page from the evidence in verifyPage(). Never rewrites text.
 * @returns {{source:'text_layer'|'ocr', status:string, reviewRequired:boolean, reasons:string[], confidence:string}}
 */
export function decide(textRec, ocr, ver, t = THRESHOLDS) {
  const reasons = [];
  const rel = textRec.quality?.textLayer?.reliability ?? 'none';
  const hasText = (textRec.quality?.charCount ?? 0) > 0 && ver.regions.length > 0;
  const struct = ocrStructure(ocr);
  const ocrUsable = ocr.words.length > 0 && ocr.confidence >= t.ocrUsableConfidence && struct.ok;
  const m = ver.metrics;

  if (!hasText) return { source: 'ocr', status: ocr.words.length ? 'ocr_only' : 'no_text_found', reviewRequired: !ocrUsable && ocr.words.length > 0, reasons: [ocr.words.length ? (ocrUsable ? 'no_text_layer' : 'no_text_layer_ocr_low_confidence') : 'no_text_layer_and_no_ocr_text'], confidence: ocrUsable ? 'medium' : 'low' };

  // 1. Structurally impossible text layer: it must agree almost perfectly before it is trusted over what OCR sees.
  if (rel === 'unreliable') {
    if (m.charAgreement != null && m.charAgreement >= 0.99 && m.ocrOnlyShare < 0.15) return { source: 'text_layer', status: 'verified', reviewRequired: false, reasons: ['ocr_agrees_with_text_layer_despite_structural_flags'], confidence: 'medium' };
    reasons.push('text_layer_structurally_impossible');
    if (ocrUsable) return { source: 'ocr', status: 'ocr_selected', reviewRequired: false, reasons, confidence: 'medium' };
    reasons.push('ocr_not_usable');
    return { source: 'text_layer', status: 'review_required', reviewRequired: true, reasons, confidence: 'low' };
  }
  // 2. One consistent character substitution across the page = a mapping error in the text layer, however small the page-level difference.
  if (ver.pattern.consistent && ocrUsable) {
    const list = ver.pattern.recurring.slice(0, 3).map((p) => p.pair).join(', ');
    if (ver.pattern.strong) return { source: 'ocr', status: 'ocr_selected', reviewRequired: false, reasons: [`text_layer_differs_by_consistent_character_substitution (${list}); the characters OCR sees there are (nearly) absent from the text layer`], confidence: 'medium' };
    return { source: 'text_layer', status: 'review_required', reviewRequired: true, reasons: [`recurring_character_difference (${list}) but the OCR-side characters also occur in the text layer, so a reading error of OCR cannot be excluded`], confidence: 'low' };
  }
  // 3a. What the text layer has agrees with the page, but the page shows much more text (text inside pictures, scanned inserts).
  if (m.charAgreement != null && m.charAgreement >= t.pageVerified && m.ocrOnlyShare >= 0.15) {
    return { source: 'text_layer', status: 'verified_partial', reviewRequired: true, reasons: [`${Math.round(m.ocrOnlyShare * 100)}% of the text visible on the page is not in the text layer (text inside images?); it is kept in ocrResult and verification.orphans, not merged`], confidence: 'medium' };
  }
  // 3. Agreement.
  if (m.charAgreement != null && m.charAgreement >= t.pageVerified && m.ocrOnlyShare < 0.15) {
    const diff = ver.regions.filter((r) => r.status === 'mismatch');
    if (diff.length) reasons.push(`${diff.length} region(s) differ from OCR although OCR was confident; both texts are kept in verification.regions`);
    return { source: 'text_layer', status: diff.length ? 'verified_with_differences' : 'verified', reviewRequired: diff.length > 0, reasons, confidence: diff.length ? 'medium' : 'high' };
  }
  if (!ocrUsable) {
    reasons.push(ocr.confidence < t.ocrUsableConfidence ? 'ocr_confidence_too_low_to_verify' : 'ocr_output_structurally_invalid');
    const risky = rel === 'structural_checks_passed' || rel === 'suspicious';
    return { source: 'text_layer', status: 'unverified', reviewRequired: risky, reasons, confidence: 'low' };
  }
  reasons.push('text_layer_and_ocr_disagree_without_a_consistent_pattern');
  return { source: 'text_layer', status: 'review_required', reviewRequired: true, reasons, confidence: 'low' };
}
