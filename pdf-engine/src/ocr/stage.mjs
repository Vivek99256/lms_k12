// OCR stage of the extraction pipeline: decides which pages get OCR, runs it with bounded concurrency, compares it with the text layer and
// attaches the result to the page record. The Step 2 record stays valid and unchanged when OCR is off.
import { OcrPool } from './pool.mjs';
import { pageGraphics } from './vector.mjs';
import { ocrPage, itemsFromOcr } from './run.mjs';
import { findImageRegions, ocrRegions, classifyLines, REGION_DEFAULTS } from './region.mjs';
import { verifyPage, decide, ocrStructure } from './verify.mjs';
import { parseLanguages, withEnglish, isoList, detectLanguages, ALL_LANGS, scriptCounts } from './language.mjs';
import { extractPage, SizeStats } from '../extract/page.mjs';
import { ExtractionError } from '../extract/errors.mjs';

export const OCR_DEFAULTS = {
  mode: 'off',            // 'off' | 'auto' (pages that need it + unverified Indic text) | 'verify' (every page with text) | 'force' (every page, text layer ignored for selection)
  languages: null,        // null = detect; or 'hi' | ['hi','en'] ...
  dpi: 200,
  concurrency: 1,
  pageTimeoutMs: 120_000,
  docTimeoutMs: 30 * 60_000,
  preprocess: 'auto',     // 'auto' | 'none' | ['stretch','median','deskew','adaptive']
  includeWords: true,
  psm: 3,
  regionOcr: true,        // recognise picture regions that contain text on pages whose text layer is otherwise used
  // Latin text cannot be checked structurally. 'sample' verifies a share of the pages plus every suspicious one; escalates to all pages when a
  // sampled page shows a mapping problem. 'all' verifies every page, 'suspicious' only suspicious ones, 'off' none.
  latinVerification: { policy: 'sample', sampleRate: 0.1, escalate: true },
};

const ARTIFACT = /^[|¦!_\-–—=~·.:;'"`]{1,4}$/;
const sub = (a, b) => (b.length ? (a.length / b.length) : 0);
void sub;

export function normalizeOcrOptions(o) {
  const opts = { ...OCR_DEFAULTS, ...(o || {}) };
  if (!['off', 'auto', 'smart', 'verify', 'force'].includes(opts.mode)) throw new ExtractionError('invalid_option', `ocr.mode must be off, auto, smart, verify or force (got "${opts.mode}").`);
  // 'smart' is the production routing: pictures with text are read by region and Latin pages are checked by policy. 'auto' keeps the Step 3 behaviour.
  const smart = opts.mode === 'smart';
  if (o?.regionOcr === undefined) opts.regionOcr = smart;
  if (!o?.latinVerification) opts.latinVerification = { ...OCR_DEFAULTS.latinVerification, policy: smart ? 'sample' : 'off' };
  opts.languages = parseLanguages(opts.languages);
  opts.concurrency = Math.max(1, Math.min(8, opts.concurrency | 0 || 1));
  opts.latinVerification = { ...OCR_DEFAULTS.latinVerification, ...opts.latinVerification };
  if (!['sample', 'all', 'suspicious', 'off'].includes(opts.latinVerification.policy)) throw new ExtractionError('invalid_option', `ocr.latinVerification.policy must be sample, all, suspicious or off (got "${opts.latinVerification.policy}").`);
  return opts;
}

export function createOcrContext(options, { signal, poolFactory } = {}) {
  const opts = normalizeOcrOptions(options);
  if (opts.mode === 'off') return { opts, active: false };
  return {
    opts, active: true, signal,
    pool: poolFactory ? poolFactory(opts) : new OcrPool({ concurrency: opts.concurrency, signal, workerFactory: opts.workerFactory || null }),
    layoutCtx: null, regionPages: 0, escalated: null, memory: new Set((opts.languageMemory || []).filter((l) => ['eng', 'hin', 'guj'].includes(l))), started: performance.now(), pagesDone: 0, ms: 0, failures: 0,
  };
}

/** (Step 3 name, kept) Which pages get whole-page OCR in this mode. */
export function wantsOcr(rec, octx) {
  if (!octx.active || rec.status !== 'ok') return false;
  const rel = rec.quality?.textLayer?.reliability;
  switch (octx.opts.mode) {
    case 'force': return true;
    case 'verify': return rec.pageStatus !== 'empty' || rec.ocr?.required;
    default: return !!rec.ocr?.required || rel === 'structural_checks_passed' || rel === 'suspicious' || rel === 'unreliable';
  }
}

// A garbled text layer says nothing reliable about the language: its characters are exactly what cannot be trusted.
const hintFromText = (rec) => {
  if (rec.quality?.textLayer?.reliability === 'unreliable' || rec.quality?.textLayer?.reliability === 'suspicious') return [];
  const s = rec.language?.scripts || {};
  const langs = [];
  if (s.devanagari > 2) langs.push('hin');
  if (s.gujarati > 2) langs.push('guj');
  if (s.latin > 2) langs.push('eng');
  return langs;
};

function plain(layout) {
  return { blocks: layout.blocks, tables: layout.tables, figures: layout.figures, text: layout.text, quality: layout.quality, language: layout.language, direction: layout.direction, margin: layout.margin, warnings: layout.warnings };
}

/** Runs OCR for one page and returns the augmented record. Never throws for a page-level problem: it records a warning and keeps the text layer. */
export async function applyOcr(pdf, n, rec, octx, ctx) {
  const o = octx.opts;
  octx.layoutCtx ??= { limits: ctx.limits, sizes: new SizeStats(octx.opts.sizeHistogramOcr) };
  const warnings = [];
  const warn = (code, message, extra = {}) => warnings.push({ code, message, page: n, ...extra });
  const page = await pdf.getPage(n);
  try {
    const hint = o.languages ? null : ([...octx.memory].some((l) => l !== 'eng') ? [...octx.memory] : hintFromText(rec)); // English-only memory never blocks detecting an Indic page
    const gfx = await pageGraphics(page).catch(() => null);
    // table borders of a born-digital page are known exactly; a bitmap-only scan has none and relies on the bitmap search
    const shadedPage = !!gfx && gfx.fills.some((f) => (f.x1 - f.x0) * (f.y1 - f.y0) > 1500);
    // Erasing vector borders next to shaded bands hurts OCR (the white-on-dark header stops being read), so only fill-free pages get it.
    const vectorRules = gfx ? gfx.rules.filter((r) => Math.min(r.x1 - r.x0, r.y1 - r.y0) <= 3 && Math.max(r.x1 - r.x0, r.y1 - r.y0) >= 20) : [];
    const ocr = await ocrPage(page, { vectorRules, vectorEraseOk: !shadedPage, pool: octx.pool, dpi: o.dpi, languages: o.languages, hintLangs: hint, preprocess: o.preprocess, timeoutMs: o.pageTimeoutMs, signal: octx.signal, psm: o.psm });
    // Document language memory: a language is remembered when ONE page really reads in it (>= 25 letters and >= 15% of that page's letters).
    // A logo or stamp read as another Indic script on a cover page must not make every later page read with Gujarati too (stray Gujarati
    // glyphs inside Hindi words); a real Hindi page after English pages must still add Hindi.
    {
      const c = scriptCounts(ocr.text ?? ''), total = c.latin + c.devanagari + c.gujarati;
      for (const [l, n] of [['eng', c.latin], ['hin', c.devanagari], ['guj', c.gujarati]]) if (n >= 25 && n / Math.max(1, total) >= 0.15) octx.memory.add(l);
      if (octx.memory.size) octx.memory.add('eng');
    }

    // OCR layout through the SAME code as the text layer (reading order, headings, lists, tables)
    // Pictures (cartoons, photos) make OCR invent text. A line the engine itself is unsure about stays in ocrResult but does not enter the layout.
    // a line inside ruled cells is kept: borders and tinted cells lower the engine score without making the words wrong
    const inRuled = (l) => { const cy = (l.bbox[1] + l.bbox[3]) / 2, ov = (r) => Math.min(r.x1, l.bbox[2]) - Math.max(r.x0, l.bbox[0]) > 0.5 * (l.bbox[2] - l.bbox[0]); const h = (ocr.rules || []).filter((r) => r.orient === 'h' && ov(r)); return h.some((r) => r.y0 <= cy && cy - r.y0 < 90) && h.some((r) => r.y0 >= cy && r.y0 - cy < 90) && (ocr.rules || []).some((r) => r.orient === 'v' && r.y0 <= cy && r.y1 >= cy && r.x0 >= l.bbox[0] - 5 && r.x0 <= l.bbox[2] + 40); };
    const lowLines = new Set(); /* only for pages with nothing to compare against: a text layer under verification needs every line */ if (!(rec.text && rec.text.trim().length > 20) && !rec.textLayer) ocr.lines.forEach((l, i) => { if (l.confidence < (o.minLineConfidence ?? 45) && !inRuled(l)) lowLines.add(i); });
    const artifacts = new Set();
    ocr.words.forEach((w, i) => { if (ARTIFACT.test(w.text) && ocr.rules.some((r) => (r.orient === 'v' ? Math.abs((w.bbox[0] + w.bbox[2]) / 2 - r.x0) < 4 : Math.abs((w.bbox[1] + w.bbox[3]) / 2 - r.y0) < 4))) artifacts.add(i); });
    ocr.words.forEach((w, i) => { if (lowLines.has(w.line)) artifacts.add(i); });
    const keep = { ...ocr, words: ocr.words.filter((_, i) => !artifacts.has(i)) };
    const idx = new Map(); ocr.words.forEach((w, i) => { if (!artifacts.has(i)) idx.set(i, idx.size); });
    keep.lines = ocr.lines.map((l) => ({ ...l, words: l.words.filter((k) => idx.has(k)).map((k) => idx.get(k)) })).filter((l) => l.words.length);
    const layout = await extractPage(pdf, n, octx.layoutCtx, { items: itemsFromOcr(keep), rules: ocr.rules, fills: gfx?.fills || [], rawText: ocr.text });
    if (artifacts.size) warn('ocr_low_confidence_or_border_text_ignored', `${artifacts.size} OCR word(s) (border marks, or lines the engine was unsure of such as text read from pictures) were left out of the layout; they remain in ocrResult.words with artifact=true.`);

    const textLayerPresent = (rec.quality?.charCount ?? 0) > 0;
    // a page that already had picture regions merged is compared on its ORIGINAL text-layer blocks only
    const base = rec.textLayer ? { ...rec, blocks: rec.textLayer.blocks, tables: rec.textLayer.tables, text: rec.textLayer.text } : rec;
    const regionBoxes = (rec.regions || []).filter((r) => r.kind === 'ocr_region').map((r) => r.bbox);
    const ver = textLayerPresent ? verifyPage(base, keep, undefined, { ignoreBoxes: regionBoxes }) : { regions: [], orphans: '', pattern: { substitutions: 0, recurring: [], explainedShare: 0, consistent: false }, metrics: { charAgreement: null, wordAgreement: null, ocrConfidence: ocr.confidence, textLayerCoverage: null, ocrOnlyShare: 1, orderAgreement: 1, regions: 0, matched: 0, mismatched: 0 } };
    const dec = decide(base, keep, ver);
    const struct = ocrStructure(keep);

    const ocrResult = {
      text: layout.text, rawText: ocr.text, confidence: ocr.confidence,
      confidenceNote: 'Mean engine confidence of the recognised words. It is not an accuracy figure and can be high for a wrong reading.',
      languages: { used: isoList(ocr.languages.used), detected: isoList(ocr.languages.detected), requested: o.languages ? isoList(o.languages) : null },
      render: ocr.render, orientation: ocr.orientation, preprocessing: ocr.preprocessing, timing: ocr.timing, structure: struct,
      blocks: layout.blocks, tables: layout.tables, figures: layout.figures,
      lines: ocr.lines.map((l, i) => ({ readingOrder: i, text: l.text, bbox: l.bbox, confidence: l.confidence, paragraph: l.paragraph })),
      ...(o.includeWords ? { words: ocr.words.map((w, i) => ({ readingOrder: i, text: w.text, bbox: w.bbox, confidence: w.confidence, line: w.line, ...(artifacts.has(i) ? { artifact: true } : {}) })) } : {}),
      rules: ocr.rules.map((r) => ({ orient: r.orient, x0: +r.x0.toFixed(1), y0: +r.y0.toFixed(1), x1: +r.x1.toFixed(1), y1: +r.y1.toFixed(1) })),
    };
    const original = rec.textLayer ?? { reliability: rec.quality?.textLayer?.reliability ?? 'none', text: rec.text, rawText: rec.rawText, charCount: rec.quality?.charCount ?? 0, blocks: rec.blocks, tables: rec.tables, quality: rec.quality, language: rec.language };

    const out = { ...rec, textLayer: original, ocrResult, verification: { ...ver, decision: dec } };
    out.extraction = { method: textLayerPresent ? 'text_layer+ocr' : 'ocr', verified: true, regionsMerged: !!rec.regions?.length, source: dec.source, status: dec.status, reviewRequired: dec.reviewRequired, reasons: dec.reasons, confidence: dec.confidence };
    out.selected = { source: dec.source, text: dec.source === 'ocr' ? layout.text : (rec.selected?.text ?? rec.text) };
    out.ocr = { ...rec.ocr, performed: true, languages: ocrResult.languages.used, confidence: ocr.confidence };
    if (dec.source === 'ocr') {
      Object.assign(out, plain(layout), { warnings: [...rec.warnings.filter((w) => w.code !== 'ocr_required' && w.code !== 'suspicious_text_layer'), ...layout.warnings.filter((w) => w.code !== 'blank_page'), ...warnings] });
      out.pageStatus = layout.blocks.length || layout.tables.length ? 'ok' : rec.pageStatus;
      out.rawText = rec.rawText;
      out.margin = layout.margin;
    } else { out.warnings = [...rec.warnings, ...warnings]; }
    if (dec.reviewRequired) out.warnings.push({ code: 'review_required', message: `Page needs human review: ${dec.reasons.join('; ')}.`, page: n });
    if (dec.source === 'ocr' && textLayerPresent) out.warnings.push({ code: 'ocr_text_selected', message: `OCR text was selected over the PDF text layer (${dec.reasons.join('; ')}). The original text layer is kept in textLayer.`, page: n });
    if (!out.margin) out.margin = rec.margin;
    out.durationMs = rec.durationMs + ocr.timing.totalMs;
    octx.pagesDone++; octx.ms += ocr.timing.totalMs;
    return out;
  } catch (e) {
    octx.failures++;
    if (e instanceof ExtractionError && e.code === 'aborted') throw e;
    const code = e instanceof ExtractionError ? e.code : 'ocr_failed';
    const needed = !!rec.ocr?.required;
    const w = [...rec.warnings, { code, message: code === 'ocr_timeout' ? e.message : `OCR failed for page ${n}; the text layer result is kept.`, page: n }];
    if (needed) w.push({ code: 'review_required', message: 'This page needs OCR and OCR failed; its text is not reliable.', page: n });
    return { ...rec, ocr: { ...rec.ocr, performed: false, error: code }, extraction: { method: 'text_layer', source: 'text_layer', status: 'ocr_failed', reviewRequired: needed || rec.quality?.textLayer?.reliability !== 'reliable', reasons: [code], confidence: 'low' }, warnings: w };
  } finally {
    page.cleanup();
  }
}

export async function closeOcr(octx) { if (octx?.pool) await octx.pool.terminate(); }
export { ALL_LANGS, detectLanguages, withEnglish };

// ---------------------------------------------------------------------------------------------------------------------------------
// Step 4: routing and region OCR
// ---------------------------------------------------------------------------------------------------------------------------------

// A page that is mostly one picture with a little real text (a cover): its text layer is usable, only the picture needs reading.
const imageDominantOnly = (rec) => rec.ocr?.required && (rec.ocr.reasons || []).length > 0 && rec.ocr.reasons.every((r) => r === 'image_dominant_page_sparse_text') && (rec.quality?.textLayer?.reliability === 'reliable');

/** Signals that a Latin text layer may not say what the page shows. All are measured from the text itself. */
export function latinSuspicion(rec) {
  const reasons = [];
  const q = rec.quality || {};
  if (q.replacementChars > 0 || q.controlChars > 0) reasons.push('replacement_or_control_characters');
  if (q.symbolRatio > 0.05) reasons.push('high_symbol_density');
  if (q.legacyFonts?.length) reasons.push('legacy_font_names');
  const words = (rec.text || '').match(/[A-Za-z]{5,}/g) || [];
  if (words.length >= 20) {
    const vowelless = words.filter((w) => !/[aeiouyAEIOUY]/.test(w)).length / words.length;
    if (vowelless > 0.08) reasons.push('many_words_without_vowels');
    const caseNoise = words.filter((w) => /[a-z][A-Z][a-z]/.test(w)).length / words.length;
    if (caseNoise > 0.05) reasons.push('irregular_letter_case');
  }
  return reasons;
}

/**
 * Chooses what to do with a page: { full, regions, reasons }.
 *  full    = whole-page OCR (needed, Indic verification, or Latin verification by policy)
 *  regions = recognise picture regions only (the text layer stays the source for everything else)
 */
export function routePage(rec, n, octx) {
  const reasons = [];
  if (!octx.active || rec.status !== 'ok') return { full: false, regions: false, reasons };
  const o = octx.opts;
  const rel = rec.quality?.textLayer?.reliability;
  const hasText = (rec.quality?.charCount ?? 0) > 0;
  let full = false;
  if (o.mode === 'force') { full = true; reasons.push('forced'); }
  else if (rec.ocr?.required && !imageDominantOnly(rec)) { full = true; reasons.push(...(rec.ocr.reasons || ['text_layer_not_usable'])); }
  else if (rel === 'structural_checks_passed' || rel === 'suspicious' || rel === 'unreliable') { full = true; reasons.push(`indic_text_${rel}`); }
  else if (o.mode === 'verify' && (rec.pageStatus !== 'empty')) { full = true; reasons.push('verify_mode'); }
  else if (hasText && rel === 'reliable') {
    const lv = o.latinVerification, susp = latinSuspicion(rec);
    if (lv.policy === 'all') { full = true; reasons.push('latin_policy_all'); }
    else if (lv.policy !== 'off' && susp.length) { full = true; reasons.push(...susp.map((s) => `latin_suspicious:${s}`)); }
    else if (lv.policy === 'sample' && ((n - 1) % Math.max(1, Math.round(1 / Math.max(0.001, lv.sampleRate))) === 0)) { full = true; reasons.push('latin_sample'); }
    else if (octx.escalated && lv.policy !== 'off') { full = true; reasons.push('latin_escalated'); }
  }
  const figs = (rec.figures || []).filter((f) => f.bbox[2] - f.bbox[0] >= REGION_DEFAULTS.minWidth && f.bbox[3] - f.bbox[1] >= REGION_DEFAULTS.minHeight);
  const regions = o.regionOcr && (!rec.ocr?.required || imageDominantOnly(rec)) && figs.length > 0 && rec.pageStatus !== 'empty';
  return { full, regions, reasons };
}

/** Recognises picture regions of a page whose text layer is otherwise used, and merges what is new into reading order. */
export async function applyRegionOcr(pdf, n, rec, octx, ctx) {
  const o = octx.opts;
  octx.layoutCtx ??= { limits: ctx.limits, sizes: new SizeStats(octx.opts.sizeHistogramOcr) };
  const page = await pdf.getPage(n);
  try {
    const gfx = await pageGraphics(page);
    const textItems = rec.textItems || [];
    const found = findImageRegions(gfx.images, textItems, rec.width, rec.height);
    if (!found.length) return { ...rec, regions: [{ id: `p${n}-r0`, kind: 'text_layer', method: 'text_layer', bbox: [0, 0, rec.width, rec.height], status: 'text_layer' }] };
    const hint = o.languages ? null : ([...octx.memory].some((l) => l !== 'eng') ? [...octx.memory] : hintFromText(rec)); // English-only memory never blocks detecting an Indic page
    const res = await ocrRegions(page, found, { pool: octx.pool, dpi: o.dpi, languages: o.languages, hintLangs: hint || [], timeoutMs: o.pageTimeoutMs, signal: octx.signal });
    classifyLines(res.regions, textItems);
    octx.regionPages++; octx.ms += res.ms;

    const words = [], lines = [];
    for (const r of res.regions) for (const l of r.kept) { lines.push({ words: l.words.map((w) => words.push(w) - 1), baselineY: l.baselineY }); }
    const warnings = [];
    const regions = [{ id: `p${n}-r0`, kind: 'text_layer', method: 'text_layer', bbox: [0, 0, rec.width, rec.height], status: 'text_layer', reliability: rec.quality?.textLayer?.reliability }];
    let review = false;
    for (const r of res.regions) {
      const text = r.kept.map((l) => l.text).join('\n');
      const status = r.conflicts.length ? 'conflict' : r.uncertainLines.length ? 'uncertain' : r.kept.length ? 'ocr_added' : r.duplicates.length ? 'duplicate_of_text_layer' : 'no_readable_text';
      if (status === 'conflict' || status === 'uncertain') review = true;
      regions.push({
        id: `p${n}-r${r.id}`, kind: 'ocr_region', method: 'ocr', bbox: r.bbox, status, reviewRequired: status === 'conflict' || status === 'uncertain',
        language: isoList(withEnglish(r.languagesDetected.length ? r.languagesDetected : [])), ocrConfidence: r.ocrConfidence, ocr: text, textLayer: '', selected: status === 'conflict' ? '' : text,
        duplicatesDropped: r.duplicates.length, conflicts: r.conflicts.map((l) => ({ bbox: l.bbox, ocr: l.text, textLayer: l.textLayer, agreement: l.agreement })),
        uncertain: r.uncertainLines.map((l) => ({ bbox: l.bbox, ocr: l.text, confidence: l.confidence })), ignoredLines: r.ignored.length, timing: { ms: r.ms }, steps: r.steps,
      });
      if (r.conflicts.length) warnings.push({ code: 'region_conflict', message: `Picture region ${r.id} holds text that differs from the text layer at the same place (${r.conflicts.length} line(s)); neither was changed.`, page: n, bbox: r.bbox });
      if (r.uncertainLines.length) warnings.push({ code: 'region_uncertain_text', message: `Picture region ${r.id}: ${r.uncertainLines.length} line(s) were read with low confidence and left out; see regions[].uncertain.`, page: n, bbox: r.bbox });
    }
    if (!lines.length) return { ...rec, regions, warnings: [...rec.warnings, ...warnings], extraction: { ...(rec.extraction || {}), method: 'text_layer+ocr_regions', source: 'text_layer', verified: false, regionScan: { regions: found.length, added: 0 },
      ...(review ? { status: 'review_required', reviewRequired: true, reasons: ['picture_region_text_needs_review'], confidence: 'low' } : { status: 'regions_checked_nothing_added', reviewRequired: false, reasons: [], confidence: 'unknown' }) } };

    const extra = itemsFromOcr({ words, lines });
    const layout = await extractPage(pdf, n, octx.layoutCtx, { extraItems: extra });
    const inRegion = (b) => regions.find((r) => r.kind === 'ocr_region' && r.ocr && (b.bbox[0] + b.bbox[2]) / 2 >= r.bbox[0] && (b.bbox[0] + b.bbox[2]) / 2 <= r.bbox[2] && (b.bbox[1] + b.bbox[3]) / 2 >= r.bbox[1] && (b.bbox[1] + b.bbox[3]) / 2 <= r.bbox[3]);
    for (const b of layout.blocks) { const r = b.type === 'figure' || b.type === 'table' ? null : inRegion(b); b.method = r ? 'ocr_region' : 'text_layer'; if (r) { if (b.type === 'heading') { b.type = 'paragraph'; delete b.level; } /* text inside a picture is sized for the picture, not for the page */ b.inFigure = true; b.regionId = r.id; b.reviewRequired = !!r.reviewRequired; (r.blockIds ??= []).push(b.id); } }
    const original = { reliability: rec.quality?.textLayer?.reliability ?? 'none', text: rec.text, rawText: rec.rawText, charCount: rec.quality?.charCount ?? 0, blocks: rec.blocks, tables: rec.tables, quality: rec.quality, language: rec.language };
    const out = { ...rec, ...plain(layout), rawText: rec.rawText, textLayer: original, regions, margin: layout.margin };
    out.warnings = [...rec.warnings.filter((w) => w.code !== 'image_region_without_text'), ...layout.warnings.filter((w) => !rec.warnings.some((x) => x.code === w.code && x.message === w.message)), ...warnings];
    out.ocrResult = { scope: 'regions', text: regions.filter((r) => r.kind === 'ocr_region').map((r) => r.ocr).filter(Boolean).join('\n'), confidence: +(res.regions.reduce((a, r) => a + r.ocrConfidence, 0) / res.regions.length).toFixed(1), render: res.render, timing: { ms: res.ms }, confidenceNote: 'Engine confidence, not accuracy.' };
    out.extraction = { method: 'text_layer+ocr_regions', source: 'mixed', status: review ? 'review_required' : 'regions_added', reviewRequired: review, reasons: review ? ['picture_region_text_needs_review'] : [], confidence: review ? 'medium' : 'high', regionScan: { regions: found.length, added: regions.filter((r) => r.status === 'ocr_added').length } };
    out.selected = { source: 'mixed', text: layout.text };
    out.ocr = { ...rec.ocr, performed: true, scope: 'regions', regionsPerformed: true };
    out.durationMs = rec.durationMs + res.ms;
    return out;
  } finally { page.cleanup(); }
}
