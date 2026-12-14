// Step 3: scanned extraction with the real offline OCR engine against fixtures whose text is known (tests/fixtures/step3/truth.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPdf, toMarkdown, SCHEMA } from '../src/extract/index.mjs';
import { truth, bytes, extractCached, pageCer } from './helpers/scan.mjs';
import { readingRows } from '../src/ocr/metrics.mjs';

const AUTO = { mode: 'auto' };
const VERIFY = { mode: 'verify' };

test('scanned detection: image-only pages are flagged and, with OCR off, left exactly as in Step 2', async () => {
  for (const f of ['scan-curriculum-en', 'scan-curriculum-hi', 'scan-curriculum-gu', 'scan-mixed', 'scan-a5-hi', 'scan-letter-en']) {
    const doc = await extractPdf(bytes(f));
    assert.equal(doc.status, 'completed_needs_ocr', f);
    assert.equal(doc.stats.ocrRequiredPages.length, doc.stats.totalPages, f);
    assert.ok(doc.pages.every((p) => p.ocr.reasons.includes('scanned_page_no_text_layer')), f);
    assert.equal(doc.ocr, undefined); assert.equal(doc.pages[0].extraction, undefined); assert.equal(doc.pages[0].ocrResult, undefined);
    assert.equal(doc.extractionMethod, 'pdfjs-text');
  }
});

test('OCR accuracy on clean scans against the known text (CER), English / Hindi / Gujarati, every page', async () => {
  const limits = { 'scan-curriculum-en': 0.02, 'scan-curriculum-hi': 0.06, 'scan-curriculum-gu': 0.10 };
  for (const [f, max] of Object.entries(limits)) {
    const doc = await extractCached(f, AUTO);
    assert.equal(doc.status, 'completed', `${f}: ${doc.status}`);
    assert.equal(doc.extractionMethod, 'pdfjs-text+tesseract-ocr');
    doc.pages.forEach((p, i) => { const c = pageCer(doc, f, i + 1); assert.ok(c <= max, `${f} page ${i + 1}: CER ${(c * 100).toFixed(1)}% > ${max * 100}%`); });
  }
});

test('automatic language detection, with and without an override', async () => {
  const lang = async (f, ocr = AUTO) => (await extractCached(f, ocr)).ocr.languages;
  assert.deepEqual((await lang('scan-curriculum-en')).sort(), ['en']);
  assert.ok((await lang('scan-curriculum-hi')).includes('hi') && !(await lang('scan-curriculum-hi')).includes('gu'));
  assert.ok((await lang('scan-curriculum-gu')).includes('gu') && !(await lang('scan-curriculum-gu')).includes('hi'));
  const mixed = await lang('scan-mixed'); for (const l of ['en', 'hi', 'gu']) assert.ok(mixed.includes(l), `mixed page lacks ${l}: ${mixed}`);
  // override: only what was asked for (plus English, which curriculum text always contains)
  const forced = await extractCached('scan-curriculum-hi', { mode: 'auto', languages: 'hi' });
  assert.deepEqual(forced.ocr.languages.sort(), ['en', 'hi']); assert.deepEqual(forced.ocr.requestedLanguages, ['hin']);
  assert.ok(pageCer(forced, 'scan-curriculum-hi', 1) <= 0.06);
  // a wrong override is the user's choice and is honoured: Gujarati model on Hindi text must NOT be silently "fixed"
  const wrong = await extractCached('scan-curriculum-hi', { mode: 'auto', languages: ['gu'] });
  assert.ok(!wrong.ocr.languages.includes('hi'));
  assert.ok(pageCer(wrong, 'scan-curriculum-hi', 1) > 0.3, 'the wrong language model was apparently ignored');
  // unknown language -> a clear failure, no crash
  const bad = await extractPdf(bytes('scan-curriculum-en'), { ocr: { mode: 'auto', languages: 'klingon' } });
  assert.equal(bad.status, 'failed'); assert.equal(bad.error.code, 'invalid_option');
  const badMode = await extractPdf(bytes('scan-curriculum-en'), { ocr: { mode: 'sometimes' } });
  assert.equal(badMode.error.code, 'invalid_option');
});

test('rotated pages (90 / 180 / 270): orientation found, text read, coordinates inside the page', async () => {
  for (const f of ['scan-en-rot90', 'scan-en-rot180', 'scan-en-rot270', 'scan-hi-rot90', 'scan-hi-rot180', 'scan-hi-rot270']) {
    const doc = await extractCached(f, AUTO);
    const p = doc.pages[0];
    assert.ok(p.ocrResult.orientation.quarterTurns !== 0, `${f}: no rotation found`);
    const c = pageCer(doc, f, 1);
    assert.ok(c <= 0.08, `${f}: CER ${(c * 100).toFixed(1)}%`);
    for (const w of p.ocrResult.words) { assert.ok(w.bbox[0] >= -2 && w.bbox[1] >= -2 && w.bbox[2] <= p.width + 2 && w.bbox[3] <= p.height + 2, `${f}: word box outside the page ${w.bbox}`); }
  }
});

test('skewed, noisy, faint, uneven and blurry scans: preprocessing chosen from measurements and results stay usable', async () => {
  const skew = await extractCached('scan-en-skew3', AUTO), pre = skew.pages[0].ocrResult.preprocessing;
  assert.ok(pre.deskewApplied && Math.abs(pre.skewDegrees - 3) <= 0.6, JSON.stringify(pre));
  assert.ok(pageCer(skew, 'scan-en-skew3', 1) <= 0.08);
  assert.ok((await extractCached('scan-en-noisy', AUTO)).pages[0].ocrResult.preprocessing.steps.includes('median'));
  assert.ok((await extractCached('scan-en-lowcontrast', AUTO)).pages[0].ocrResult.preprocessing.steps.includes('stretch'));
  const clean = await extractCached('scan-curriculum-en', AUTO);
  assert.deepEqual(clean.pages[0].ocrResult.preprocessing.steps.filter((s) => s !== 'erase-rules'), [], 'a clean page must not be preprocessed');
  for (const f of ['scan-en-noisy', 'scan-en-lowcontrast', 'scan-en-blur', 'scan-en-100dpi']) assert.ok(pageCer(await extractCached(f, AUTO), f, 1) <= 0.1, f);
});

test('confidence is reported as the engine\'s score, never as accuracy', async () => {
  const doc = await extractCached('scan-curriculum-en', AUTO);
  for (const p of doc.pages) {
    assert.ok(p.ocrResult.confidence > 0 && p.ocrResult.confidence <= 100);
    assert.match(p.ocrResult.confidenceNote, /not an accuracy/i);
    for (const w of p.ocrResult.words) assert.ok(w.confidence >= 0 && w.confidence <= 100);
  }
  assert.match(doc.ocr.note, /not accuracy/);
});

test('bounding boxes: OCR lines sit on the drawn lines (PDF points, top-left origin)', async () => {
  const doc = await extractCached('scan-curriculum-en', AUTO), p = doc.pages[0], tp = truth['scan-curriculum-en'].pages[0];
  const iou = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); if (w <= 0 || h <= 0) return 0; const i = w * h; return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i); };
  let good = 0;
  for (const t of tp.lines) { const best = Math.max(0, ...p.ocrResult.lines.filter((l) => l.text.replace(/\s/g, '') === t.text.replace(/\s/g, '')).map((l) => iou(l.bbox, t.bbox))); if (best >= 0.5) good++; }
  assert.ok(good / tp.lines.length >= 0.9, `${good}/${tp.lines.length} lines matched with IoU >= 0.5`);
  // blocks produced by the shared layout code carry the same coordinate system
  for (const b of p.blocks) assert.ok(b.bbox[0] >= 0 && b.bbox[2] <= p.width && b.bbox[3] <= p.height);
});

test('page ordering and structure over several pages; both outputs are kept', async () => {
  const doc = await extractCached('scan-curriculum-en', AUTO);
  assert.deepEqual(doc.pages.map((p) => p.pageNumber), [1, 2, 3]);
  assert.match(doc.pages[0].text, /Science Curriculum/);
  const heading = doc.pages[0].blocks.find((b) => b.type === 'heading' || b.type === 'title');
  assert.ok(heading, 'no heading recognised on a scanned page');
  assert.ok(doc.pages[0].blocks.some((b) => b.type === 'list'), 'numbered learning outcomes were not recognised as a list');
  for (const p of doc.pages) {
    assert.equal(p.extraction.method, 'ocr'); assert.equal(p.selected.source, 'ocr'); assert.equal(p.textLayer.charCount, 0);
    assert.ok(p.ocrResult.words.length && p.ocrResult.lines.length);
    assert.ok(p.ocrResult.words.every((w, i) => w.readingOrder === i));
    assert.equal(p.text, p.selected.text);
  }
  assert.equal(doc.schema.version, SCHEMA.version); assert.equal(SCHEMA.version, '1.2.0');
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(doc)));
});

test('tables on scanned pages: borders found, cells recovered, grids not confused with text', async () => {
  for (const f of ['scan-curriculum-en', 'scan-curriculum-hi', 'scan-curriculum-gu']) {
    const doc = await extractCached(f, AUTO), p = doc.pages[1], tt = truth[f].pages[1].tables;
    assert.equal(p.tables.length, tt.length, `${f}: ${p.tables.length} tables, ${tt.length} expected`);
    let cells = 0, ok = 0;
    tt.forEach((t, k) => { const got = p.tables[k]; assert.equal(got.detection, 'ruled'); assert.equal(got.nRows, t.rows.length); assert.equal(got.nCols, t.rows[0].length);
      t.rows.forEach((r, i) => r.forEach((c, j) => { cells++; if ((got.rows[i]?.[j] ?? '').replace(/\s/g, '') === c.replace(/\s/g, '')) ok++; })); });
    assert.ok(ok / cells >= (f.endsWith('en') ? 0.95 : 0.7), `${f}: ${ok}/${cells} cells exact`);
  }
  // table borders must not leak into the text as | or stray letters
  const en = await extractCached('scan-curriculum-en', AUTO);
  assert.ok(!en.pages[1].blocks.some((b) => b.type !== 'table' && /^[|_\-]+$/.test(b.text)));
});

test('Markdown and JSON views of scanned output', async () => {
  const doc = await extractCached('scan-curriculum-en', AUTO), md = toMarkdown(doc);
  assert.match(md, /<!-- page 1 -->/); assert.match(md, /OCR text selected/); assert.match(md, /OCR engine confidence \d+ \(not an accuracy figure\)/);
  assert.match(md, /^#{1,3} .*Science Curriculum/m); assert.match(md, /\| Unit \| Chapter \| Periods \|/); assert.match(md, /^1\. Describe/m);
  const hi = toMarkdown(await extractCached('scan-curriculum-hi', AUTO)); assert.match(hi, /विज्ञान/);
});

test('text layer vs OCR: correct, wrongly mapped and misordered Hindi; correct and wrong English', async () => {
  const off = (f) => extractPdf(bytes(f));
  const cases = [
    ['verify-hi-correct', 'text_layer', 'verified'], ['verify-hi-wrongmap', 'ocr', 'ocr_selected'], ['verify-hi-misordered', 'ocr', 'ocr_selected'],
    ['verify-en-correct', 'text_layer', 'verified'], ['verify-en-wrong', 'ocr', 'ocr_selected'],
  ];
  for (const [f, source, status] of cases) {
    const doc = await extractCached(f, VERIFY), p = doc.pages[0], plain = (await off(f)).pages[0];
    assert.equal(p.selected.source, source, `${f}: ${p.extraction.status} ${p.extraction.reasons}`); assert.equal(p.extraction.status, status, f);
    // nothing is rewritten: the original text layer is preserved verbatim next to the OCR result
    assert.equal(p.textLayer.text, plain.text, `${f}: original text layer was altered`); assert.equal(p.textLayer.rawText, plain.rawText);
    assert.ok(p.ocrResult.text.length > 20); assert.ok(p.verification.metrics.charAgreement != null);
    assert.equal(p.selected.text, source === 'ocr' ? p.ocrResult.text : p.textLayer.text);
  }
  const wrong = (await extractCached('verify-hi-wrongmap', VERIFY)).pages[0];
  assert.ok(wrong.verification.pattern.recurring.some((r) => r.pair === 'ह→व'), JSON.stringify(wrong.verification.pattern));
  assert.match(wrong.warnings.map((w) => w.code).join(), /ocr_text_selected/);
  // the wrongly mapped text layer is structurally VALID: Step 2 alone passes it; only the comparison finds the problem
  assert.equal((await off('verify-hi-wrongmap')).pages[0].quality.textLayer.reliability, 'structural_checks_passed');
});

test('auto mode verifies Indic text that only passed the structural checks, and leaves reliable English alone', async () => {
  const hi = await extractCached('verify-hi-wrongmap', AUTO); assert.equal(hi.pages[0].selected.source, 'ocr');
  const en = await extractCached('verify-en-correct', AUTO); assert.equal(en.pages[0].extraction, undefined); assert.equal(en.ocr.pages.length, 0);
  assert.equal(en.pages[0].ocr.performed, undefined);
});

test('document summary reports OCR pages, selection and review status', async () => {
  const doc = await extractCached('verify-hi-wrongmap', VERIFY);
  assert.deepEqual(doc.stats.ocrPages, [1]); assert.deepEqual(doc.ocr.ocrSelectedPages, [1]); assert.equal(doc.ocr.mode, 'verify');
  assert.ok(doc.timing.durationMs > 0); assert.ok(doc.ocr.ocrMs > 0);
  assert.ok(!doc.warnings.some((w) => w.code === 'indic_text_mapping_unverified'), 'a verified page must not still be listed as unverified');
});

test('a mixed-language scanned page keeps every script, in reading order', async () => {
  const doc = await extractCached('scan-mixed', AUTO), t = doc.pages[0].text;
  assert.match(t, /[A-Za-z]{4,}/); assert.match(t, /[\u0900-\u097f]{3,}/); assert.match(t, /[\u0a80-\u0aff]{3,}/);
  const rows = readingRows(doc.pages[0].ocrResult.words.map((w) => ({ text: w.text, bbox: w.bbox }))); assert.ok(rows.length >= 3);
});
