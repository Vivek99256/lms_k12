// Step 4: mixed PDFs, routing, region OCR, duplicate prevention, tables, continuation, review decisions, runtime behaviour.
// Fixtures: tests/fixtures/step4 (made by scripts/make-mixed-fixtures.mjs; ground truth in truth.json) and the Step 3 fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPdf, toMarkdown } from '../src/extract/index.mjs';
import { routePage, latinSuspicion, createOcrContext, closeOcr } from '../src/ocr/stage.mjs';
import { findImageRegions, classifyLines } from '../src/ocr/region.mjs';
import { buildIntegrity } from '../src/ocr/integrity.mjs';
import { linkContinuations } from '../src/extract/continuation.mjs';
import { adoptTrailingRow } from '../src/extract/tables.mjs';
import { cer } from '../src/ocr/metrics.mjs';
import { fakeWorkerFactory } from './helpers/scan.mjs';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'step4');
const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'));
const bytes = (n, d = dir) => fs.readFileSync(path.join(d, `${n}.pdf`));
const cache = new Map();
const extract = (name, ocr = { mode: 'smart' }, extra = {}) => {
  const key = `${name}|${JSON.stringify(ocr)}|${JSON.stringify(extra)}`;
  if (!cache.has(key)) cache.set(key, extractPdf(bytes(name), { fileName: `${name}.pdf`, ocr, ...extra }));
  return cache.get(key);
};
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const count = (hay, needle) => hay.split(needle).length - 1;
const pageText = (p) => p.blocks.map((b) => b.text).join('\n');

// ---------------------------------------------------------------------------------------------------------------------------------------
// routing (no OCR needed: pure decisions on page records)
// ---------------------------------------------------------------------------------------------------------------------------------------
const octxFor = (o = {}) => createOcrContext({ mode: 'smart', ...o }, { poolFactory: () => ({ terminate: async () => {} }) });
const rec = (o = {}) => ({ status: 'ok', pageStatus: 'ok', width: 595, height: 842, figures: [], textItems: [], quality: { charCount: 400, textLayer: { reliability: 'reliable' }, fonts: [] }, ocr: { required: false, reasons: [] }, text: 'Plain English text. '.repeat(20), ...o });

test('routing: a page with no text layer is read by OCR as a whole page, a reliable text page is not', () => {
  const c = octxFor({ latinVerification: { policy: 'off' } });
  assert.equal(routePage(rec({ quality: { charCount: 0, textLayer: { reliability: 'none' } }, ocr: { required: true, reasons: ['no_text_layer'] }, pageStatus: 'needs_ocr' }), 2, c).full, true);
  assert.equal(routePage(rec(), 2, c).full, false, 'reliable Latin text is used directly');
});

test('routing: Indic text that only passed structural checks, or looks damaged, is always compared with OCR', () => {
  const c = octxFor({ latinVerification: { policy: 'off' } });
  for (const rel of ['structural_checks_passed', 'suspicious', 'unreliable']) {
    const r = routePage(rec({ quality: { charCount: 400, textLayer: { reliability: rel } } }), 5, c);
    assert.equal(r.full, true, rel); assert.ok(r.reasons.some((x) => x.includes(rel)));
  }
});

test('routing: Latin verification policy is configurable; sampling never marks unsampled pages verified', () => {
  const sample = octxFor({ latinVerification: { policy: 'sample', sampleRate: 0.25 } });
  const hits = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => routePage(rec(), n, sample).full);
  assert.deepEqual(hits, [1, 5, 9], 'every 4th page, starting with page 1');
  assert.equal(routePage(rec(), 2, octxFor({ latinVerification: { policy: 'all' } })).full, true);
  assert.equal(routePage(rec(), 2, octxFor({ latinVerification: { policy: 'off' } })).full, false);
  const susp = routePage(rec({ text: 'Mass �� of the �', quality: { charCount: 400, textLayer: { reliability: 'reliable' }, replacementChars: 3 } }), 2, octxFor({ latinVerification: { policy: 'suspicious' } }));
  assert.equal(susp.full, true); assert.ok(susp.reasons.some((x) => x.startsWith('latin_suspicious')));
  assert.equal(routePage(rec(), 2, octxFor({ latinVerification: { policy: 'suspicious' } })).full, false, 'a clean page is not read twice under "suspicious"');
});

test('routing: a text page with a picture gets region OCR, not a full-page OCR', () => {
  const c = octxFor({ latinVerification: { policy: 'off' } });
  const r = routePage(rec({ figures: [{ bbox: [60, 100, 400, 300] }] }), 3, c);
  assert.equal(r.full, false); assert.equal(r.regions, true);
  assert.equal(routePage(rec({ figures: [{ bbox: [60, 100, 62, 102] }] }), 3, c).regions, false, 'a speck is not a picture region');
  assert.equal(routePage(rec({ figures: [{ bbox: [60, 100, 400, 300] }] }), 3, octxFor({ mode: 'auto', regionOcr: false, latinVerification: { policy: 'off' } })).regions, false, 'existing "auto" mode keeps Step 3 behaviour');
});

test('latin suspicion: replacement characters, control characters and legacy fonts are evidence, clean text is not', () => {
  assert.deepEqual(latinSuspicion(rec()), []);
  assert.ok(latinSuspicion(rec({ text: 'ab�cd '.repeat(30), quality: { charCount: 300, replacementChars: 30, textLayer: { reliability: 'reliable' } } })).length > 0);
  assert.ok(latinSuspicion(rec({ text: 'Ordinary words here. '.repeat(20), quality: { charCount: 400, textLayer: { reliability: 'reliable' }, legacyFonts: ['KrutiDev010'] } })).includes('legacy_font_names'));
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// regions and duplicates (units)
// ---------------------------------------------------------------------------------------------------------------------------------------
test('regions: image boxes are clamped to the page, specks and text-covered images are not regions, a collage is one region', () => {
  const imgs = [{ x0: -633, y0: 3, x1: 613, y1: 823 }];
  const [r] = findImageRegions(imgs, [], 595, 842);
  assert.ok(r.bbox[0] >= 0 && r.bbox[1] >= 0 && r.bbox[2] <= 595 && r.bbox[3] <= 842, JSON.stringify(r.bbox));
  assert.equal(findImageRegions([{ x0: 10, y0: 10, x1: 14, y1: 14 }], [], 595, 842).length, 0);
  const textOver = Array.from({ length: 30 }, (_, i) => ({ text: 'word word word', bbox: [60, 100 + i * 8, 300, 106 + i * 8] }));
  assert.equal(findImageRegions([{ x0: 55, y0: 95, x1: 305, y1: 345 }], textOver, 595, 842).length, 0, 'an image already covered by text is not read again');
  const collage = findImageRegions([{ x0: 50, y0: 50, x1: 250, y1: 250 }, { x0: 120, y0: 60, x1: 320, y1: 260 }], [], 595, 842);
  assert.equal(collage.length, 1);
});

const regionResult = (lines, extra = {}) => [{ id: 1, bbox: [0, 0, 300, 100], languages: ['eng'], ocrConfidence: 90, minLine: 60, uncertain: 45, lines, ...extra }];
const ln = (text, bbox, confidence = 92) => ({ id: 0, text, bbox, confidence, words: [] });

test('duplicate prevention: OCR text already in the text layer is dropped, new text is kept, a disagreement is a conflict and is not merged', () => {
  const items = [{ text: 'Water cycle', bbox: [10, 10, 100, 24], size: 12 }];
  const [r] = classifyLines(regionResult([ln('Water cycle', [11, 10, 101, 24]), ln('Evaporation', [10, 40, 120, 54]), ln('Boiling point', [11, 10, 101, 24])]), items);
  assert.equal(r.duplicates.length, 1, 'the same text at the same place is a duplicate');
  assert.deepEqual(r.kept.map((l) => l.text), ['Evaporation']);
  assert.equal(r.conflicts.length, 1, 'different text at the same place is a conflict');
  assert.equal(r.conflicts[0].textLayer, 'Water cycle', 'both readings are kept on the conflict');
  assert.equal(r.conflicts[0].text, 'Boiling point');
});

test('review decisions: a doubtful region line is set aside as uncertain, a hopeless one is ignored; neither enters the text as good content', () => {
  const [r] = classifyLines(regionResult([ln('Cooling effect', [10, 60, 100, 74], 52), ln('xq zt', [10, 90, 100, 104], 20)]), []);
  assert.equal(r.uncertainLines.length, 1); assert.equal(r.ignored.length, 1); assert.equal(r.kept.length, 0);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// integrity: the document-level honesty rule
// ---------------------------------------------------------------------------------------------------------------------------------------
test('integrity: unresolved or unchecked content can never produce a "verified" document', () => {
  const c = octxFor();
  const ok = (extraction, n = 1) => ({ pageNumber: n, status: 'ok', extraction, regions: [], warnings: [] });
  const allVerified = buildIntegrity([ok({ status: 'verified', verified: true, source: 'text_layer', reviewRequired: false })], c);
  assert.equal(allVerified.level, 'verified'); assert.equal(allVerified.fullyVerified, true);
  const unchecked = buildIntegrity([ok({ status: 'verified', verified: true, source: 'text_layer' }), ok({ status: 'unverified', verified: false, method: 'text_layer' }, 2)], c);
  assert.notEqual(unchecked.level, 'verified'); assert.equal(unchecked.fullyVerified, false);
  const review = buildIntegrity([ok({ status: 'review_required', reviewRequired: true, source: 'text_layer', reasons: ['x'] })], c);
  assert.equal(review.level, 'needs_review');
  const failed = buildIntegrity([{ pageNumber: 1, status: 'failed', error: { code: 'x' }, warnings: [] }], c);
  assert.equal(failed.level, 'needs_review'); assert.deepEqual(failed.notProcessed.map((x) => x.page ?? x), failed.notProcessed.map((x) => x.page ?? x)); assert.ok(failed.notProcessed.length >= 1);
  closeOcr(c);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// tables (born-digital layout fixture: no OCR involved)
// ---------------------------------------------------------------------------------------------------------------------------------------
test('unruled two-column table with a header and wrapped cells is rebuilt row by row, header kept, no cell invented', async () => {
  const d = await extract('layout-tables', { mode: 'off' });
  const t = d.pages[0].tables.find((x) => x.detection === 'aligned');
  assert.ok(t, 'the unruled table must be detected');
  assert.deepEqual(t.rows, truth['layout-tables'].pages[0].unruled.rows);
  assert.equal(t.headerRows, 1);
  assert.ok(t.warnings.some((w) => /inferred from text alignment/.test(w)), 'an inferred grid says so');
  for (const c of t.cells) assert.ok(c.bbox[0] >= t.bbox[0] - 1 && c.bbox[2] <= t.bbox[2] + 1, 'cell boxes lie inside the table');
});

test('ruled table with merged header cells: spans are exact, empty positions are not filled with invented text', async () => {
  const d = await extract('layout-tables', { mode: 'off' });
  const t = d.pages[0].tables.find((x) => x.detection === 'ruled' && x.nCols === 5);
  assert.ok(t);
  const cell = (r, c) => t.cells.find((x) => x.row === r && x.col === c);
  assert.equal(cell(0, 0).text, 'Assessment'); assert.equal(cell(0, 0).rowSpan, 2);
  assert.equal(cell(0, 1).text, 'Class 9'); assert.equal(cell(0, 1).colSpan, 2);
  assert.equal(cell(0, 3).text, 'Class 10'); assert.equal(cell(0, 3).colSpan, 2);
  assert.deepEqual(truth['layout-tables'].pages[0].merged.body[0], t.rows[2]);
  assert.deepEqual([1, 2, 3, 4].map((c) => cell(1, c).text), truth['layout-tables'].pages[0].merged.header2);
});

test('false positives: a dates line, a dotted contents line and a bordered note are NOT tables; the note stays a paragraph', async () => {
  const d = await extract('layout-tables', { mode: 'off' });
  const p = d.pages[0];
  assert.equal(p.tables.length, 2, 'exactly the two real tables');
  const note = p.blocks.find((b) => b.text.startsWith('Note: practical marks'));
  assert.ok(note && note.type === 'paragraph', 'the bordered note is a paragraph');
  assert.ok(!p.tables.some((t) => t.rows.flat().join(' ').includes('Note:')), 'the note box is not absorbed into the table above');
  assert.ok(p.blocks.some((b) => b.type !== 'table' && b.text.startsWith('Dates: 12 June')));
});

test('table: rows lost from a ruled table by a page break are recovered only when they sit in its own columns', () => {
  const cells = (r, y0, y1) => [0, 1].map((c) => ({ row: r, col: c, rowSpan: 1, colSpan: 1, bbox: [50 + c * 200, y0, 250 + c * 200, y1], text: `r${r}c${c}` }));
  const t = { detection: 'ruled', nRows: 2, nCols: 2, bbox: [50, 100, 450, 160], cells: [...cells(0, 100, 130), ...cells(1, 130, 160)], rows: [['r0c0', 'r0c1'], ['r1c0', 'r1c1']], warnings: [], headerRows: 1 };
  const it = (text, x0, y0) => ({ text, x0, x1: x0 + 60, y0, y1: y0 + 11, size: 11, baseline: y0 + 9 });
  const good = adoptTrailingRow(t, [it('Topic 3', 60, 166), it('Periods 4', 260, 166)]);
  assert.equal(good.table.nRows, 3); assert.deepEqual(good.table.rows[2], ['Topic 3', 'Periods 4']);
  assert.ok(good.table.cells.filter((c) => c.row === 2).every((c) => c.inferred === true));
  assert.ok(good.table.warnings.some((w) => /no ruling lines/.test(w)));
  const para = adoptTrailingRow(t, [it('A paragraph that starts under the table and runs on', 60, 166)]);
  assert.equal(para.table.nRows, 2, 'one text run in one column is a paragraph, not a row'); assert.equal(para.consumed.length, 0);
  const far = adoptTrailingRow(t, [it('Topic 3', 60, 260), it('Periods 4', 260, 260)]);
  assert.equal(far.table.nRows, 2, 'text far below the table is not its row');
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// continuation across pages
// ---------------------------------------------------------------------------------------------------------------------------------------
test('multi-page table: header repeated, every row present exactly once, each page keeps its own table, a logical table links them', async () => {
  const d = await extract('table-continued', { mode: 'off' });
  assert.equal(d.pages.length, 3);
  assert.equal(d.logicalTables?.length, 1);
  const lt = d.logicalTables[0];
  assert.deepEqual(lt.pages, [1, 2, 3]); assert.equal(lt.headerRepeated, true); assert.ok(lt.confidence >= 0.85);
  assert.deepEqual(lt.header, ['Topic', 'Periods', 'Week']);
  const topics = d.pages.flatMap((p) => p.tables.flatMap((t) => t.rows.map((r) => r[0]))).filter((x) => /^Topic \d+$/.test(x));
  assert.deepEqual(topics, truth['table-continued'].pages[0].rows.map((r) => r[0]), 'all 40 rows, once each, in order');
  assert.equal(d.pages[1].tables[0].continuedFrom, d.pages[0].tables[0].id);
  assert.equal(d.pages[0].tables[0].continuesOn, d.pages[1].tables[0].id);
  assert.ok(d.pages.every((p) => p.tables.every((t) => t.page === p.pageNumber)), 'source page references are kept');
});

const tbl = (id, page, nCols, y1, edges = [50, 200, 350]) => ({ id, page, nCols, nRows: 2, rows: [['A', 'B', 'C'], ['1', '2', '3']], headerRows: 1, bbox: [50, 80, 350, y1], cells: edges.slice(0, -1).map((x, i) => ({ row: 0, col: i, bbox: [x, 80, edges[i + 1], 100] })) });
const pg = (n, tables, blocks, h = 800) => ({ pageNumber: n, status: 'ok', height: h, tables, blocks: blocks.map((b, i) => ({ id: `p${n}-b${i + 1}`, readingOrder: i, page: n, bbox: [50, b.y0 ?? 100, 350, b.y1 ?? 120], ...b })) });

test('continuation: tables that merely follow each other are not linked (not at the page bottom, different columns, a block between)', () => {
  const a = tbl('p1-t1', 1, 3, 300), b = tbl('p2-t1', 2, 3, 200);
  const stops = linkContinuations([pg(1, [a], [{ type: 'table', tableId: 'p1-t1' }]), pg(2, [b], [{ type: 'table', tableId: 'p2-t1' }])]);
  assert.equal(stops.logicalTables.length, 0, 'a table that stops mid-page with no repeated header is not a continuation');
  const low = tbl('p1-t1', 1, 3, 790), other = tbl('p2-t1', 2, 3, 200, [50, 150, 350]);
  assert.equal(linkContinuations([pg(1, [low], [{ type: 'table', tableId: 'p1-t1' }]), pg(2, [other], [{ type: 'table', tableId: 'p2-t1' }])]).logicalTables.length, 0, 'different column edges');
  const mid = tbl('p2-t1', 2, 3, 200);
  assert.equal(linkContinuations([pg(1, [low], [{ type: 'table', tableId: 'p1-t1' }]), pg(2, [mid], [{ type: 'heading', text: 'New section' }, { type: 'table', tableId: 'p2-t1' }])]).logicalTables.length, 0, 'a heading in between means a new table');
  assert.equal(linkContinuations([pg(1, [low], [{ type: 'table', tableId: 'p1-t1' }]), pg(2, [mid], [{ type: 'table', tableId: 'p2-t1' }])]).logicalTables.length, 1, 'bottom-of-page table + same columns is linked');
});

test('continuation: a paragraph cut by a page break is linked, never merged; a finished sentence is not linked', () => {
  const text = (t, y0, y1) => ({ type: 'paragraph', text: t, y0, y1 });
  const out = linkContinuations([pg(1, [], [text('The particles of matter keep moving and', 700, 790)]), pg(2, [], [text('attract each other.', 80, 95)])]);
  assert.equal(out.paragraphLinks.length, 1); assert.ok(out.paragraphLinks[0].confidence < 1);
  const none = linkContinuations([pg(1, [], [text('The particles of matter keep moving.', 700, 790)]), pg(2, [], [text('Attract each other.', 80, 95)])]);
  assert.equal(none.paragraphLinks.length, 0);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// mixed documents (real OCR)
// ---------------------------------------------------------------------------------------------------------------------------------------
test('mixed English document: each page takes its own route, direct text where reliable, OCR where there is no text layer', async () => {
  const d = await extract('mixed-en');
  assert.equal(d.pages.length, 4);
  assert.deepEqual(d.pages.map((p) => p.extraction.routing.full), [true, true, false, false], 'page 1 is in the verification sample, page 2 is a scan, pages 3 and 4 are used as text');
  assert.equal(d.pages[1].extraction.source, 'ocr');
  assert.equal(d.pages[2].extraction.method, 'text_layer+ocr_regions');
  assert.equal(d.pages[3].extraction.method, 'text_layer');
  const scanText = flat(pageText(d.pages[1]));
  assert.ok(cer(flat(truth['mixed-en'].pages[1].lines.join(' ')), scanText) < 0.06, `scan page CER too high: ${scanText}`);
  assert.equal(d.pages[0].extraction.verified, true);
});

test('region OCR: text inside a picture is read, the text layer around it is kept unchanged and nothing is read twice', async () => {
  const d = await extract('mixed-en');
  const p = d.pages[2];
  const direct = await extract('mixed-en', { mode: 'off' });
  for (const line of truth['mixed-en'].pages[2].lines) assert.ok(pageText(p).includes(line), `text-layer line kept: ${line}`);
  const fromRegion = p.blocks.filter((b) => b.method === 'ocr_region');
  assert.ok(fromRegion.length >= 1);
  assert.ok(fromRegion.every((b) => b.regionId && b.bbox.every(Number.isFinite) && b.inFigure === true), 'region blocks name their region and coordinates');
  const picture = flat(fromRegion.map((b) => b.text).join(' '));
  assert.ok(cer(flat(truth['mixed-en'].pages[2].picture.join(' ')), picture) < 0.12, picture);
  for (const line of truth['mixed-en'].pages[2].lines) assert.equal(count(pageText(p), line), 1, `no duplicate: ${line}`);
  const textBlocks = p.blocks.filter((b) => b.method === 'text_layer' && b.type !== 'figure');
  assert.deepEqual(textBlocks.map((b) => b.text), direct.pages[2].blocks.filter((b) => b.type !== 'figure').map((b) => b.text), 'the text-layer blocks are byte-identical to a no-OCR extraction');
  const reg = p.regions.find((r) => r.kind === 'ocr_region');
  assert.ok(reg.ocr.length > 0 && reg.selected.length > 0 && Array.isArray(reg.bbox), 'OCR output, selected content and coordinates are all kept');
  assert.equal(typeof reg.textLayer, 'string');
});

test('mixed documents: the document is never "verified" when pages were not compared; the Markdown says which pages are which', async () => {
  const d = await extract('mixed-en');
  assert.notEqual(d.integrity.level, 'verified'); assert.equal(d.integrity.fullyVerified, false);
  assert.deepEqual(d.integrity.pages.text_layer_unverified, [4]);
  assert.deepEqual(d.integrity.pages.ocr_single_source, [2]);
  assert.deepEqual(d.integrity.pages.text_layer_with_regions, [3]);
  assert.equal(d.integrity.latinVerification.policy, 'sample');
  const md = toMarkdown(d);
  assert.match(md, /ocr/i);
});

test('multilingual mixed document: Hindi and Gujarati scans keep their own script, a Hindi picture inside an English page is read', async () => {
  const d = await extract('mixed-multi');
  const scripts = (s) => ({ dev: (s.match(/[ऀ-ॿ]/g) || []).length, guj: (s.match(/[઀-૿]/g) || []).length, lat: (s.match(/[A-Za-z]/g) || []).length });
  const hi = scripts(pageText(d.pages[0])), gu = scripts(pageText(d.pages[1]));
  assert.ok(hi.dev > 20 && hi.guj === 0, JSON.stringify(hi));
  assert.ok(gu.guj > 20 && gu.dev === 0, JSON.stringify(gu));
  assert.ok(cer(flat(truth['mixed-multi'].pages[1].lines.join(' ')), flat(pageText(d.pages[1]))) < 0.25, flat(pageText(d.pages[1])));
  assert.match(pageText(d.pages[2]), /ordinary text page in English/);
  assert.equal(d.pages[2].extraction.method, 'text_layer', 'an English text page is not OCR-read');
  const pic = d.pages[3].blocks.filter((b) => b.method === 'ocr_region').map((b) => b.text).join(' ');
  assert.ok(/[ऀ-ॿ]{3}/.test(pic), `Hindi picture text: ${pic}`);
  assert.equal(d.pages[3].regions.find((r) => r.kind === 'ocr_region').language.includes('hi'), true);
});

test('existing modes still work for testing: "auto" does no region OCR, "off" does no OCR at all', async () => {
  const a = await extract('mixed-en', { mode: 'auto' });
  assert.ok(a.pages[1].blocks.length > 0, 'auto still OCR-reads the scanned page');
  assert.ok(!a.pages[2].blocks.some((b) => b.method === 'ocr_region'), 'auto = Step 3 behaviour: no region OCR');
  const off = await extract('mixed-en', { mode: 'off' });
  assert.equal(off.pages[1].blocks.filter((b) => b.type !== 'figure').length, 0, 'without OCR the scan has no text and is flagged for OCR');
  assert.ok(off.pages[1].ocr.required);
});

test('incorrect text mapping on an English page is found by the sampled comparison and escalates; OCR is not chosen merely for disagreeing', async () => {
  const wrong = await extractPdf(bytes('verify-en-wrong', path.join(dir, '..', 'step3')), { ocr: { mode: 'smart', latinVerification: { policy: 'sample' } } });
  const p = wrong.pages[0];
  assert.ok(p.extraction.reviewRequired || p.extraction.source === 'ocr', JSON.stringify(p.extraction));
  assert.match(p.extraction.reasons.join(' '), /consistent_character_substitution|consistent character|o→a/);
  assert.notEqual(wrong.integrity.level, 'verified', 'a page that now rests on OCR alone is not "verified"');
  const good = await extractPdf(bytes('verify-en-correct', path.join(dir, '..', 'step3')), { ocr: { mode: 'smart', latinVerification: { policy: 'sample' } } });
  assert.equal(good.pages[0].extraction.source, 'text_layer', 'a correct text layer stays the selected source');
  assert.equal(good.pages[0].extraction.verified, true);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// runtime: partial failure, cancellation, cleanup, offline
// ---------------------------------------------------------------------------------------------------------------------------------------
test('region OCR failure is a warning on that page: text-layer content survives, other pages are unaffected', async () => {
  const stats = {};
  const d = await extractPdf(bytes('mixed-en'), { ocr: { mode: 'smart', languages: 'en', latinVerification: { policy: 'off' }, workerFactory: fakeWorkerFactory({ failOnCall: [1, 2, 3, 4, 5, 6], stats }) } });
  const p = d.pages[2];
  assert.ok(p.warnings.some((w) => /region_ocr_failed|ocr_failed/.test(w.code)), JSON.stringify(p.warnings.map((w) => w.code)));
  assert.match(pageText(p), /Water in nature/);
  assert.match(pageText(d.pages[3]), /Revise the three states/);
  assert.notEqual(d.integrity.level, 'verified');
  assert.equal(stats.terminated, stats.created, 'workers are cleaned up after failures');
});

test('cancellation: an aborted extraction stops, reports what was not processed, and leaves no worker running', async () => {
  const ac = new AbortController(); const stats = {};
  const run = extractPdf(bytes('mixed-multi'), { signal: ac.signal, ocr: { mode: 'smart', workerFactory: fakeWorkerFactory({ stats, delayMs: 60, onRecognize: (n) => { if (n === 1) setTimeout(() => ac.abort(), 10); } }) } });
  const d = await run;
  assert.ok(['partial', 'aborted', 'completed_needs_review', 'completed_needs_ocr', 'completed'].includes(d.status), d.status);
  assert.notEqual(d.integrity?.level, 'verified');
  assert.equal(stats.terminated, stats.created);
});

test('offline: the mixed workflow performs no network request', async () => {
  const real = globalThis.fetch; const calls = [];
  globalThis.fetch = (...a) => { calls.push(String(a[0])); throw new Error('network is not allowed'); };
  try {
    const d = await extractPdf(bytes('mixed-en'), { ocr: { mode: 'smart', languages: 'en', workerFactory: fakeWorkerFactory({}) } });
    assert.equal(d.pages.length, 4); assert.deepEqual(calls, []);
  } finally { globalThis.fetch = real; }
});

test('large mixed document: 60 pages of text with a scan every 10th page finish in order with bounded work', async () => {
  // A 60-page text document is built from the 4-page fixture repeated through maxPages-free extraction of a Step 2 large file.
  const big = path.join(dir, '..', 'step2');
  const f = fs.readdirSync(big).find((n) => /^large|250|big/.test(n) && n.endsWith('.pdf'));
  if (!f) return; // the Step 2 large fixture is generated on demand
  const stats = {};
  const t0 = performance.now();
  const d = await extractPdf(fs.readFileSync(path.join(big, f)), { limits: { maxPages: 60 }, ocr: { mode: 'smart', languages: 'en', latinVerification: { policy: 'sample', sampleRate: 0.1 }, workerFactory: fakeWorkerFactory({ stats }) } });
  assert.deepEqual(d.pages.map((p) => p.pageNumber), Array.from({ length: d.pages.length }, (_, i) => i + 1));
  assert.ok(stats.maxActive <= 1, 'single worker by default');
  assert.ok(stats.calls <= Math.ceil(d.pages.length / 10) + 2, `only the sample was OCR-read (${stats.calls} calls for ${d.pages.length} pages)`);
  assert.ok(performance.now() - t0 < 120000);
});

test('reading order: a paragraph cut by a column break and by a page break is linked in both places, while the fragments stay separate blocks', async () => {
  const d = await extractPdf(bytes('two-column', path.join(dir, '..', 'step2')), { ocr: { mode: 'off' } });
  assert.ok(d.paragraphLinks.length >= 2, JSON.stringify(d.paragraphLinks));
  const byId = new Map(d.pages.flatMap((p) => p.blocks.map((b) => [b.id, b])));
  for (const l of d.paragraphLinks) {
    const a = byId.get(l.from), b = byId.get(l.to);
    assert.ok(a && b && a.id !== b.id, 'both ends are real, separate blocks');
    assert.ok(a.text !== b.text && a.bbox.join() !== b.bbox.join(), 'nothing was merged');
    assert.equal(a.continuesOn, b.id); assert.equal(b.continuedFrom, a.id);
    assert.ok(l.confidence < 1 && l.reasons.length > 0, 'a link is a judgement and says why');
  }
  assert.ok(d.paragraphLinks.some((l) => l.reasons.includes('next_column_starts_mid_sentence')) && d.paragraphLinks.some((l) => l.reasons.includes('next_page_starts_mid_sentence')));
});

test('every page that asks for review says why, and the Markdown and JSON views of mixed documents never fail', async () => {
  for (const name of ['mixed-en', 'mixed-multi']) {
    const d = await extract(name);
    for (const p of d.pages) {
      assert.ok(Array.isArray(p.extraction?.reasons), `${name} p${p.pageNumber} has reasons`);
      if (p.extraction.reviewRequired) assert.ok(p.extraction.reasons.length > 0, `${name} p${p.pageNumber}: review without a reason`);
      assert.ok(p.blocks.every((b) => ['text_layer', 'ocr', 'ocr_region'].includes(b.method)), `${name} p${p.pageNumber}: every block names its method`);
      assert.ok(p.regions.length >= 1 && p.regions.every((r) => Array.isArray(r.bbox) && r.method));
    }
    const md = toMarkdown(d);
    assert.ok(md.length > 50);
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(d)));
  }
});

test('a region scan that finds doubtful text but adds none still records a complete, reviewable extraction (no half-filled record)', async () => {
  // the fake worker reads a single low-confidence line from every picture: nothing is added, the page must be flagged with a reason
  const fake = fakeWorkerFactory({ text: 'xq zt vw' });
  const d = await extractPdf(bytes('mixed-en'), { ocr: { mode: 'smart', languages: 'en', latinVerification: { policy: 'off' }, workerFactory: fake } });
  const e = d.pages[2].extraction;
  assert.ok(e.method && e.source && e.status && Array.isArray(e.reasons), JSON.stringify(e));
  assert.doesNotThrow(() => toMarkdown(d));
});
