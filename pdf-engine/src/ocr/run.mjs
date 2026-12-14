// OCR of ONE page: render -> measure -> preprocess -> (orientation ladder) -> recognise -> map boxes back to PDF points.
// Everything returned is in the page's own coordinate system (PDF points, top-left origin), exactly like the text-layer extraction.
import { renderGrey } from './render.mjs';
import { analyse, apply, unmapBox, unmapPoint, DEFAULT_THRESHOLDS } from './plan.mjs';
import { toPng, eraseRules } from './image.mjs';
import { findRules } from './rules.mjs';
import { mergeRules, rulesToPixels } from './vector.mjs';
import { ALL_LANGS, detectLanguages, withEnglish } from './language.mjs';

const r1 = (v) => Math.round(v * 10) / 10;
/** How much confidently recognised text a result holds. Used only to choose between orientations / language sets of the SAME page. */
export const evidence = (res) => res.words.reduce((a, w) => a + (w.confidence / 100) * [...w.text].length, 0);

/**
 * @param {object} page pdf.js page
 * @param {{pool:object, dpi?:number, languages?:string[]|null, hintLangs?:string[], preprocess?:'auto'|'none'|string[], timeoutMs?:number,
 *          signal?:AbortSignal, thresholds?:object, psm?:number, rules?:boolean}} o
 */
export async function ocrPage(page, o) {
  const t0 = performance.now();
  const dpi = o.dpi ?? 200;
  const render = await renderGrey(page, dpi);
  const tRender = performance.now() - t0;
  const plan = o.preprocess === 'none' ? { metrics: null, skew: { angle: 0, confidence: 0 }, correction: 0, direction: 'unknown', steps: [] }
    : analyse(render.image, { ...DEFAULT_THRESHOLDS, ...(o.thresholds || {}) });
  const wanted = Array.isArray(o.preprocess) ? o.preprocess : plan.steps;
  const skewDeg = wanted.includes('deskew') ? plan.correction : 0;

  const pass = async (quarters, langs) => {
    const pre = apply(render.image, wanted, { skewDegrees: skewDeg, quarters });
    let rulesPx = o.rules === false ? [] : findRules(pre.image);
    // exact vector borders (when the page has them) are hidden too, including ones too faint for the bitmap search
    if (o.vectorRules?.length && o.vectorEraseOk !== false && !quarters && !skewDeg) rulesPx = rulesPx.concat(rulesToPixels(o.vectorRules, render.scale));
    // Table borders make OCR invent characters (| _ and stray letters). With a real grid on the page, hide the borders for recognition only.
    const erase = o.eraseRules !== false && rulesPx.length >= 4 && !wanted.includes('adaptive');
    const input = erase ? eraseRules(pre.image, rulesPx) : pre.image;
    if (erase) pre.steps.push('erase-rules');
    const png = await toPng(input);
    const res = await o.pool.recognize(png, { langs, timeoutMs: o.timeoutMs, psm: o.psm ?? 3 });
    return { res, pre, quarters, langs, rulesPx };
  };

  // ---- languages ----
  let langs = o.languages ? withEnglish(o.languages) : null;
  const detecting = !langs;
  if (!langs) langs = o.hintLangs?.length ? withEnglish(o.hintLangs) : ALL_LANGS;
  const firstQ = plan.direction === 'sideways-text' ? 1 : 0;
  let best = await pass(firstQ, langs);
  const attempts = [{ quarters: firstQ, langs: langs.join('+'), evidence: +evidence(best.res).toFixed(1), confidence: +best.res.confidence.toFixed(1) }];

  // ---- orientation ladder: only when the first reading is poor ----
  const poor = (r) => r.res.words.length < 3 || r.res.confidence < 60;
  if (poor(best)) {
    const order = firstQ === 1 ? [3, 0, 2] : [2, 1, 3];
    for (const q of order) {
      if (o.signal?.aborted) break;
      const alt = await pass(q, langs);
      attempts.push({ quarters: q, langs: langs.join('+'), evidence: +evidence(alt.res).toFixed(1), confidence: +alt.res.confidence.toFixed(1) });
      if (evidence(alt.res) > evidence(best.res) * 1.15) best = alt;
      if (!poor(best)) break;
    }
  }

  // ---- language fallback: a narrowed set that reads poorly is retried with every supported language ----
  if (!detecting && !o.languages && langs.length < ALL_LANGS.length && poor(best)) {
    const alt = await pass(best.quarters, ALL_LANGS);
    attempts.push({ quarters: best.quarters, langs: ALL_LANGS.join('+'), evidence: +evidence(alt.res).toFixed(1), confidence: +alt.res.confidence.toFixed(1) });
    if (evidence(alt.res) > evidence(best.res)) { best = alt; langs = ALL_LANGS; }
  }
  let detected = detectLanguages(best.res.text);
  // First sight of the document: the all-language set was only for detection. Re-read with just the languages found (fewer look-alike
  // glyphs to confuse), and keep the narrower reading unless it is clearly worse.
  if (detecting && !o.hintLangs?.length && detected.langs.length) {
    const narrow = withEnglish(detected.langs);
    if (narrow.length < ALL_LANGS.length) {
      // the narrower reading is an improvement attempt: if it fails, the first reading stands
      const alt = await pass(best.quarters, narrow).catch((e) => { if (e?.code === 'aborted' || e?.code === 'ocr_closed') throw e; return null; });
      if (alt) {
        attempts.push({ quarters: best.quarters, langs: narrow.join('+'), evidence: +evidence(alt.res).toFixed(1), confidence: +alt.res.confidence.toFixed(1) });
        if (alt.res.confidence >= best.res.confidence - 8) { best = alt; langs = narrow; detected = detectLanguages(best.res.text); }
      }
    }
  }

  // Devanagari and Gujarati share many look-alike glyphs: on a short page the first reading can name the wrong one. When an Indic reading is poor,
  // read it once as the sibling script and keep whichever engine confidence is clearly higher (the engine never sees the other script's letters as errors).
  if (!o.languages && best.res.confidence < 60 && (langs.includes('hin') || langs.includes('guj')) && !(langs.includes('hin') && langs.includes('guj'))) {
    const sib = langs.includes('hin') ? ['guj', 'eng'] : ['hin', 'eng'];
    const alt = await pass(best.quarters, sib).catch((e) => { if (e?.code === 'aborted' || e?.code === 'ocr_closed') throw e; return null; });
    if (alt) {
      attempts.push({ quarters: best.quarters, langs: sib.join('+'), evidence: +evidence(alt.res).toFixed(1), confidence: +alt.res.confidence.toFixed(1) });
      if (alt.res.confidence >= best.res.confidence + 8) { best = alt; langs = sib; detected = detectLanguages(best.res.text); }
    }
  }

  // ---- map everything from the preprocessed bitmap back to PDF points ----
  const tr = best.pre.transform;
  const toPt = (b) => { const m = unmapBox(tr, { x0: b[0], y0: b[1], x1: b[2], y1: b[3] }); return [r1(m.x0 / render.scale), r1(m.y0 / render.scale), r1(m.x1 / render.scale), r1(m.y1 / render.scale)]; };
  const words = best.res.words.map((w) => ({ text: w.text, bbox: toPt(w.bbox), confidence: +w.confidence.toFixed(1), line: w.line, paragraph: w.paragraph }));
  const baselineY = (b) => { if (!b) return null; const [ax, ay] = unmapPoint(tr, b[0], b[1]), [bx, by] = unmapPoint(tr, b[2], b[3]); return r1(((ay + by) / 2) / render.scale); };
  const lines = best.res.lines.map((l, i) => ({ text: l.text, bbox: toPt(l.bbox), baselineY: baselineY(l.baseline), confidence: +l.confidence.toFixed(1), paragraph: l.paragraph, words: [...words.keys()].filter((k) => words[k].line === i) }));

  let rules = [];
  if (o.rules !== false) {
    rules = best.rulesPx.map((r) => {
      const [ax, ay] = r.orient === 'h' ? unmapPoint(tr, r.a0, r.pos) : unmapPoint(tr, r.pos, r.a0);
      const [bx, by] = r.orient === 'h' ? unmapPoint(tr, r.a1, r.pos) : unmapPoint(tr, r.pos, r.a1);
      const s = render.scale;
      return r.orient === 'h' ? { orient: 'h', x0: Math.min(ax, bx) / s, x1: Math.max(ax, bx) / s, y0: (ay + by) / 2 / s, y1: (ay + by) / 2 / s, w: Math.max(1, r.thickness / s) }
        : { orient: 'v', x0: (ax + bx) / 2 / s, x1: (ax + bx) / 2 / s, y0: Math.min(ay, by) / s, y1: Math.max(ay, by) / s, w: Math.max(1, r.thickness / s) };
    });
  }

  if (o.vectorRules?.length && !tr.quarters && !tr.skew) rules = mergeRules(o.vectorRules, rules);
  return {
    text: best.res.text, confidence: +best.res.confidence.toFixed(1), words, lines, rules,
    languages: { used: best.langs, detected: detected.langs, counts: detected.counts, requested: o.languages ?? null },
    render: { dpi: render.dpi, requestedDpi: render.requestedDpi, scale: render.scale, widthPx: render.width, heightPx: render.height },
    orientation: { quarterTurns: best.quarters, direction: plan.direction, attempts },
    preprocessing: { steps: best.pre.steps, metrics: plan.metrics, skewDegrees: plan.skew.angle, skewConfidence: plan.skew.confidence, deskewApplied: !!skewDeg },
    timing: { renderMs: Math.round(tRender), ocrMs: Math.round(performance.now() - t0 - tRender), totalMs: Math.round(performance.now() - t0) },
  };
}

/**
 * OCR words -> items for the shared layout code. The baseline is the engine's own baseline of the line; the size follows from the distance
 * between it and the top of the line. Sizes within 25% of the page's typical size are set to it, so ordinary lines never look like
 * super/subscripts of each other when two columns sit on the same row.
 */
export function itemsFromOcr(ocr) {
  const lines = [];
  for (const line of ocr.lines) {
    const ws = line.words.map((k) => ocr.words[k]);
    if (!ws.length) continue;
    const top = Math.min(...ws.map((w) => w.bbox[1])), bottom = Math.max(...ws.map((w) => w.bbox[3]));
    const base = line.baselineY != null && line.baselineY > top && line.baselineY <= bottom + 1 ? line.baselineY : top + 0.8 * Math.max(4, (bottom - top) / 1.02);
    lines.push({ ws, base, size: Math.max(4, (base - top) / 0.78) });
  }
  const sizes = lines.filter((l) => l.ws.length >= 3).map((l) => l.size).sort((a, b) => a - b);
  const typical = sizes.length ? sizes[sizes.length >> 1] : 0;
  const items = [];
  for (const l of lines) {
    const size = typical && l.size >= 0.75 * typical && l.size <= 1.25 * typical ? typical : l.size, baseline = l.base;
    let prev = null;
    for (const w of l.ws) {
      // OCR already separated the words: say so explicitly instead of letting the layout guess a space from a gap measured against an em that OCR can only estimate
      if (prev) items.push({ text: ' ', x0: prev.bbox[2], x1: w.bbox[0], baseline, size, space: true, y0: baseline - 0.8 * size, y1: baseline + 0.22 * size, dir: 'ltr', font: 'ocr', bold: false, italic: false, rotated: false, eol: false });
      prev = w;
      items.push({ text: w.text, x0: w.bbox[0], x1: w.bbox[2], baseline, size, space: false, y0: baseline - 0.8 * size, y1: baseline + 0.22 * size, dir: 'ltr', font: 'ocr', bold: false, italic: false, rotated: false, eol: false });
    }
    items[items.length - 1].eol = true;
  }
  return items;
}
