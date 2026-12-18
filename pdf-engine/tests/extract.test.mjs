// Step 2: text-based extraction. Uses the fixture PDFs and their expected JSON (written from the fixtures' source, not from engine output).
// Tests named "KNOWN LIMITATION" pin down something the engine does NOT do yet; they assert the honest behaviour (flagged, not claimed correct).
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { extractPdf, toMarkdown, SCHEMA } from '../src/extract/index.mjs';
import { buildRows, composeText } from '../src/extract/layout.mjs';
import { load, expectedOf, compareToExpected, flattenPerPage, allBlocks, norm, FIXTURES } from './helpers/expected.mjs';
import { similarity } from './helpers/similarity.mjs';

const read = (n) => fs.readFileSync(path.join(FIXTURES, `${n}.pdf`));

describe('English text, headings, paragraphs, lists, captions', () => {
  test('en-textbook: every expected block is recovered, in order, with the right type', async () => {
    const doc = await load('en-textbook');
    const r = compareToExpected(doc, expectedOf('en-textbook'), { minSimilarity: 0.98 });
    assert.deepEqual(r.problems, []);
    assert.equal(r.matched, r.total);
    assert.equal(doc.status, 'completed');
    assert.equal(doc.stats.ocrRequiredPages.length, 0);
  });
  test('headings carry levels: one title, then level 2 and 3', async () => {
    const b = allBlocks(await load('en-textbook'));
    assert.equal(b.filter((x) => x.type === 'title').length, 1);
    assert.ok(b.some((x) => x.type === 'heading' && x.level === 2));
    assert.ok(b.some((x) => x.type === 'heading' && x.level === 3));
  });
  test('bullet and numbered lists are separate lists with their items split', async () => {
    const lists = allBlocks(await load('en-textbook')).filter((b) => b.type === 'list');
    assert.equal(lists.length, 2);
    assert.equal(lists[0].ordered, false); assert.equal(lists[0].items.length, 3);
    assert.equal(lists[1].ordered, true); assert.equal(lists[1].items.length, 3);
  });
});

describe('Gujarati, Hindi and mixed-language text', () => {
  test('indic-unicode (valid Gujarati + Hindi, 3 pages): recovered exactly and NOT flagged', async () => {
    const doc = await load('indic-unicode');
    const exp = expectedOf('indic-unicode');
    const r = compareToExpected(doc, flattenPerPage(exp), { minSimilarity: 0.995, relaxHeadingLevels: true });
    assert.deepEqual(r.problems, []);
    assert.equal(doc.stats.ocrRequiredPages.length, 0, 'valid conjuncts and combining marks were flagged as broken');
    for (const p of doc.pages) assert.equal(p.quality.textLayer.indic.invalidWords, 0);
    assert.ok(doc.quality.languageGuess.includes('gu') && doc.quality.languageGuess.includes('hi'));
  });
  test('indic-unicode: valid text is reported as structural-checks-passed, never as "verified"', async () => {
    const doc = await load('indic-unicode');
    assert.equal(doc.pages[0].quality.textLayer.reliability, 'structural_checks_passed');
    assert.ok(doc.warnings.some((w) => w.code === 'indic_text_mapping_unverified'));
  });
  for (const name of ['gu-text', 'hi-text', 'mixed-lang']) {
    // The browser that printed these fixtures wrote vowel signs in visual order and left some glyphs unmapped (NUL). The text layer is damaged.
    test(`KNOWN LIMITATION ${name}: damaged Indic text layer is detected, flagged for OCR, and kept unchanged`, async () => {
      const doc = await load(name);
      const page = doc.pages[0];
      assert.equal(doc.status, 'completed_needs_ocr');
      assert.deepEqual(doc.stats.ocrRequiredPages, [1]);
      assert.equal(page.quality.textLayer.reliability, 'unreliable');
      assert.ok(page.ocr.reasons.some((r) => ['misordered_or_unmapped_indic', 'unmapped_glyphs'].includes(r)), page.ocr.reasons.join());
      assert.ok(page.ocr.regions.length > 0, 'regions to re-read are reported');
      // "Preserve the original text": the engine did not silently repair it, so it still differs from what is printed.
      const printed = expectedOf(name).map((e) => e.text).filter(Boolean).join(' ');
      assert.ok(similarity(printed, page.text) < 0.995, 'text matches the printed text: the fixture is no longer damaged, update this test');
    });
  }
  test('mixed-lang: Latin, Gujarati and Devanagari are all identified', async () => {
    const lang = (await load('mixed-lang')).pages[0].language;
    assert.equal(lang.mixed, true);
    for (const l of ['en', 'gu', 'hi']) assert.ok(lang.languageGuess.includes(l), `${l} missing`);
  });
});

describe('Reading order and layout', () => {
  test('two-column: left column is read completely before the right column, title first', async () => {
    const doc = await load('two-column');
    const expected = expectedOf('two-column');
    assert.equal(allBlocks(doc)[0].text, expected[0].text, 'title is the first block');
    // A paragraph that runs over a column or page break is delivered as several fragments (see the KNOWN LIMITATION test below), so the
    // body is compared as one stream: all fragments in reading order must reproduce the source paragraphs in order.
    const stream = allBlocks(doc).filter((b) => b.type === 'paragraph').map((b) => b.text).join(' ');
    const source = expected.filter((e) => e.type === 'paragraph').map((e) => e.text).join(' ');
    assert.ok(similarity(source, stream) > 0.995, 'similarity ' + similarity(source, stream));
    const text = doc.pages.map((p) => p.text).join(' ');
    const at = ['Alpha.', 'Beta.', 'Gamma.', 'Delta.'].map((w) => text.indexOf(w));
    assert.ok(at.every((i) => i >= 0) && at.every((v, i) => i === 0 || v > at[i - 1]), `order ${at}`);
  });
  test('KNOWN LIMITATION two-column: a paragraph split by a column or page break stays as separate fragments', async () => {
    const doc = await load('two-column');
    const paragraphs = allBlocks(doc).filter((b) => b.type === 'paragraph');
    assert.ok(paragraphs.length > 4, 'the 4 source paragraphs are now delivered as ' + paragraphs.length + ' blocks; if this is 4 the engine stitches them, update this test');
    assert.ok(paragraphs.some((b) => /^describes how particles/.test(b.text)), 'a continuation fragment starts mid-sentence');
  });
  test('multipage-hf: repeated headers, footers and page numbers are removed; sections stay in order', async () => {
    const doc = await load('multipage-hf');
    const text = doc.pages.map((p) => p.text).join('\n');
    // Running headers/footers/page numbers are kept in page.text for provenance but LABELLED, so downstream steps and the Markdown skip them.
    const labelled = allBlocks(doc).filter((b) => ['header', 'footer', 'page_number'].includes(b.type));
    assert.equal(labelled.length, 12, 'header + footer + page number on each of 4 pages');
    assert.doesNotMatch(toMarkdown(doc), /Scholar Suite Test Textbook|Class 9 Science|^Page \d/m);
    const sections = [...text.matchAll(/Section (\d+): Particle model/g)].map((m) => +m[1]);
    assert.deepEqual(sections, [1, 2, 3, 4]);
    const body = expectedOf('multipage-hf').filter((e) => !/^(Scholar Suite|Class 9|Page \d)/.test(e.text || ''));
    const r = compareToExpected(doc, body, { minSimilarity: 0.98, relaxHeadingLevels: true });
    assert.deepEqual(r.problems, []);
  });
});

describe('Tables', () => {
  test('curriculum-tables: 3 ruled tables, every cell exact, headings between them in order', async () => {
    const doc = await load('curriculum-tables');
    const expected = expectedOf('curriculum-tables');
    const r = compareToExpected(doc, expected);
    assert.deepEqual(r.problems, []);
    const tables = doc.pages.flatMap((p) => p.tables);
    assert.equal(tables.length, expected.filter((e) => e.type === 'table').length);
    for (const t of tables) assert.ok(t.nRows >= 2 && t.nCols >= 2);
    for (const t of tables.filter((x) => x.detection === 'ruled')) assert.ok(t.headerRows >= 1, 'ruled table header row');
  });
  test('table cells have bounding boxes inside the table and the page', async () => {
    const doc = await load('curriculum-tables');
    for (const p of doc.pages) for (const t of p.tables) for (const c of t.cells) {
      assert.ok(c.bbox[0] >= t.bbox[0] - 1 && c.bbox[2] <= t.bbox[2] + 1 && c.bbox[1] >= t.bbox[1] - 1 && c.bbox[3] <= t.bbox[3] + 1, `cell ${c.row},${c.col}`);
      assert.ok(c.bbox[2] <= p.width + 1 && c.bbox[3] <= p.height + 1);
    }
  });
  test('table text in the block list matches the cells (rows joined with " | ")', async () => {
    const doc = await load('curriculum-tables');
    const b = allBlocks(doc).find((x) => x.type === 'table');
    const t = doc.pages[0].tables.find((x) => x.id === b.tableId);
    assert.equal(b.text, t.rows.map((r) => r.join(' | ')).join('\n'));
  });
});

describe('Mathematical and scientific notation', () => {
  test('math-science: sub/superscripts, symbols and codes are recovered', async () => {
    const doc = await load('math-science');
    const expected = expectedOf('math-science');
    const text = norm(doc.pages[0].text);
    for (const piece of ['H₂O', 'CO₂', 'Ca²⁺', 'SO₄²⁻', '10²³', 'πr²', '10⁸', '∑ ∫ √ ± ≠ ≈ ° Δ μ Ω → ⇌', 'SC9.1.1, LO-9.2.3 and MA10.4.2']) {
      assert.ok(text.includes(piece), `missing "${piece}" in: ${text.slice(0, 200)}`);
    }
    // The fraction line and the U+00B5 line have their own tests below.
    const r = compareToExpected(doc, expected.filter((e) => !/formula is x|^Symbols:/.test(e.text || '')), { minSimilarity: 0.97 });
    assert.deepEqual(r.problems, []);
  });
  test('KNOWN LIMITATION math-science: the micro sign (U+00B5) comes back as Greek mu (U+03BC)', async () => {
    // The PDF's own text layer carries U+03BC for that glyph (checked with raw pdf.js), so it is not an engine edit; the two cannot be told apart.
    const text = (await load('math-science')).pages[0].text;
    assert.ok(text.includes('μ') && !text.includes('µ'));
  });
  test('math-science: a stacked fraction is linearised and the page says so', async () => {
    const doc = await load('math-science');
    assert.ok(doc.warnings.some((w) => w.code === 'stacked_fraction_linearised'));
    assert.match(norm(doc.pages[0].text), /\(a \+ b\) ?\/ ?\(?c\)?|a \+ b ?\/ ?c/);
  });
  test('raised superscripts up to 0.8em above baseline re-attach in reading order (e.g. 2^2^n + 1, a^2 + b^2 = c^2)', () => {
    const rows = buildRows([
      // Simulate PDF.js coordinates where superscripts are raised ~5.8pt–8.0pt above an 11pt baseline
      { text: '2', x0: 100, y0: 200, x1: 106, y1: 211, baseline: 211, size: 11, font: 'F1', bold: false, italic: false },
      { text: '2', x0: 106, y0: 194.2, x1: 110, y1: 205.2, baseline: 205.2, size: 7.7, font: 'F1', bold: false, italic: false },
      { text: 'n', x0: 110, y0: 192.0, x1: 114, y1: 203.0, baseline: 203.0, size: 6.0, font: 'F1', bold: false, italic: false },
      { text: ' + 1 and a', x0: 115, y0: 200, x1: 168, y1: 211, baseline: 211, size: 11, font: 'F1', bold: false, italic: false },
      { text: '2', x0: 168, y0: 194.2, x1: 172, y1: 205.2, baseline: 205.2, size: 7.7, font: 'F1', bold: false, italic: false },
      { text: ' + b', x0: 173, y0: 200, x1: 195, y1: 211, baseline: 211, size: 11, font: 'F1', bold: false, italic: false },
      { text: '2', x0: 195, y0: 194.2, x1: 199, y1: 205.2, baseline: 205.2, size: 7.7, font: 'F1', bold: false, italic: false },
      { text: ' = c', x0: 200, y0: 200, x1: 222, y1: 211, baseline: 211, size: 11, font: 'F1', bold: false, italic: false },
      { text: '2', x0: 222, y0: 194.2, x1: 226, y1: 205.2, baseline: 205.2, size: 7.7, font: 'F1', bold: false, italic: false },
    ]);
    assert.equal(rows.length, 1);
    const { text } = composeText(rows[0].items, rows[0].size);
    assert.equal(text, '2²ⁿ + 1 and a² + b² = c²');
  });
});

describe('Source references, coordinates and structured JSON', () => {
  test('every block names its page and has a bounding box inside that page', async () => {
    for (const name of ['en-textbook', 'curriculum-tables', 'multipage-hf', 'two-column']) {
      const doc = await load(name);
      doc.pages.forEach((p, i) => {
        assert.equal(p.pageNumber, i + 1);
        for (const b of p.blocks) {
          assert.equal(b.page, p.pageNumber, `${name} block ${b.id}`);
          const [x0, y0, x1, y1] = b.bbox;
          assert.ok(x0 >= -1 && y0 >= -1 && x1 <= p.width + 1 && y1 <= p.height + 1 && x1 > x0 && y1 > y0, `${name} ${b.id} bbox ${b.bbox}`);
        }
      });
    }
  });
  test('reading order values are 0..n-1 per page and ids are unique across the document', async () => {
    const doc = await load('en-textbook');
    for (const p of doc.pages) assert.deepEqual(p.blocks.map((b) => b.readingOrder), p.blocks.map((_, i) => i));
    const ids = allBlocks(doc).map((b) => b.id);
    assert.equal(new Set(ids).size, ids.length);
  });
  test('JSON document: schema, engine, source hash, stats and per-page fields; survives a JSON round trip', async () => {
    const doc = await load('en-textbook');
    assert.deepEqual(doc.schema, SCHEMA);
    assert.equal(doc.engine.name, 'scholar-pdf-engine');
    assert.match(doc.source.sha256, /^[0-9a-f]{64}$/);
    assert.equal(doc.source.fileName, 'en-textbook.pdf');
    for (const k of ['totalPages', 'processedPages', 'failedPages', 'notProcessedPages', 'ocrRequiredPages', 'emptyPages', 'characters', 'words', 'tables', 'figures']) assert.ok(k in doc.stats, k);
    for (const p of doc.pages) for (const k of ['pageNumber', 'status', 'width', 'height', 'rotation', 'text', 'blocks', 'tables', 'fonts', 'quality', 'ocr', 'language', 'pageStatus', 'warnings']) assert.ok(k in p, `${k} missing on page ${p.pageNumber}`);
    assert.deepEqual(JSON.parse(JSON.stringify(doc)), doc);
    assert.ok(doc.pages[0].textItems.length > 0 && doc.pages[0].textItems[0].bbox.length === 4, 'text items with coordinates are available');
  });
  test('page text is kept per page (pages are not merged into one string)', async () => {
    const doc = await load('multipage-hf');
    assert.equal(doc.pages.length, 4);
    doc.pages.forEach((p, i) => assert.match(p.text, new RegExp(`Section ${i + 1}:`)));
    for (let i = 0; i < 3; i++) assert.doesNotMatch(doc.pages[i].text, new RegExp(`Section ${i + 2}:`));
  });
});

describe('Markdown output', () => {
  test('headings, paragraphs, lists, tables and page markers', async () => {
    const md = toMarkdown(await load('curriculum-tables'));
    assert.match(md, /^<!-- page 1 -->/m);
    assert.match(md, /^# Science Curriculum: Class 9/m);
    assert.match(md, /^## Chapter-wise periods/m);
    assert.match(md, /\| Unit \| Chapter \| Periods \|/);
    assert.match(md, /\| --- \| --- \| --- \|/);
    const mdText = toMarkdown(await load('en-textbook'));
    assert.match(mdText, /^- Particles of matter have space between them/m);
    assert.match(mdText, /^1\. /m);
  });
  test('a page that needs OCR is marked in the Markdown, not silently included as good text', async () => {
    assert.match(toMarkdown(await load('hi-text')), /needs OCR/i);
  });
  test('one marker per page for a multi-page document', async () => {
    const md = toMarkdown(await load('multipage-hf'));
    assert.deepEqual([...md.matchAll(/<!-- page (\d+) -->/g)].map((m) => +m[1]), [1, 2, 3, 4]);
  });
});

describe('OCR-required, blank, corrupted and protected PDFs', () => {
  test('legacy-font (KrutiDev) page is flagged for OCR with a legacy-encoding reason', async () => {
    const doc = await load('legacy-font');
    assert.equal(doc.status, 'completed_needs_ocr');
    assert.ok(doc.pages[0].ocr.reasons.some((r) => /legacy/.test(r)), doc.pages[0].ocr.reasons.join());
    assert.equal(doc.pages[0].quality.textLayer.reliability, 'unreliable');
  });
  test('blank-middle: the blank page is "empty" and the document still completes', async () => {
    const doc = await load('blank-middle');
    assert.equal(doc.status, 'completed');
    assert.deepEqual(doc.stats.emptyPages, [2]);
    assert.ok(doc.warnings.some((w) => w.code === 'blank_page' && w.page === 2));
    assert.equal(doc.pages[1].pageStatus, 'empty');
    assert.ok(doc.pages[0].text.length > 0 && doc.pages[2].text.length > 0);
  });
  for (const [name, code] of [['corrupted', 'corrupted_pdf'], ['not-a-pdf', 'invalid_pdf'], ['zero-pages', 'empty_pdf'], ['password', 'password_protected']]) {
    test(`${name}: reported as failed with error code ${code}, never as a success`, async () => {
      const doc = await load(name);
      assert.equal(doc.status, 'failed');
      assert.equal(doc.error.code, code);
      assert.equal(doc.pages.length, 0);
      assert.equal(doc.stats.processedPages, 0);
    });
  }
  test('password-protected PDF opens with the right password and fails with a wrong one', async () => {
    const ok = await extractPdf(read('password'), { password: 'secret' });
    assert.notEqual(ok.status, 'failed', JSON.stringify(ok.error));
    assert.ok(ok.pages[0].text.length > 0);
    const bad = await extractPdf(read('password'), { password: 'wrong' });
    assert.equal(bad.status, 'failed');
  });
  test('an empty buffer and an over-limit file are rejected with clear codes', async () => {
    assert.equal((await extractPdf(Buffer.alloc(0))).error.code, 'empty_file');
    assert.equal((await extractPdf(read('en-textbook'), { limits: { maxBytes: 100 } })).error.code, 'file_too_large');
  });
});

describe('Large multi-page PDF', () => {
  test('250 pages: every page processed in order, none skipped, bounded time and memory', async () => {
    const t0 = performance.now();
    const rssBefore = process.memoryUsage().rss;
    const doc = await extractPdf(read('large'), { fileName: 'large.pdf', limits: { includeTextItems: false } });
    const ms = performance.now() - t0;
    assert.equal(doc.status, 'completed');
    assert.equal(doc.stats.totalPages, 250);
    assert.equal(doc.stats.processedPages, 250);
    assert.deepEqual(doc.stats.failedPages, []); assert.deepEqual(doc.stats.notProcessedPages, []);
    assert.deepEqual(doc.pages.map((p) => p.pageNumber), Array.from({ length: 250 }, (_, i) => i + 1));
    const sections = doc.pages.flatMap((p) => [...p.text.matchAll(/Section (\d+):/g)].map((m) => +m[1]));
    assert.deepEqual(sections, Array.from({ length: sections.length }, (_, i) => i + 1), 'sections must appear once each, in order');
    assert.ok(sections.length >= 200);
    assert.ok(ms < 60_000, `took ${Math.round(ms)} ms`);
    assert.ok((process.memoryUsage().rss - rssBefore) / 1048576 < 400, 'memory growth');
  });
  test('maxPages truncates visibly: the rest are reported as not processed and the document is partial', async () => {
    const doc = await extractPdf(read('large'), { limits: { maxPages: 10, includeTextItems: false } });
    assert.equal(doc.status, 'partial');
    assert.equal(doc.stats.processedPages, 10);
    assert.equal(doc.stats.notProcessedPages.length, 240);
  });
  test('progress events are emitted per page and the run can be aborted', async () => {
    const events = [];
    await extractPdf(read('multipage-hf'), { onProgress: (e) => events.push(e) });
    assert.ok(events.filter((e) => e.stage === 'page').length >= 4);
    const ac = new AbortController(); ac.abort();
    const doc = await extractPdf(read('large'), { signal: ac.signal, limits: { includeTextItems: false } });
    assert.notEqual(doc.status, 'completed', 'an aborted run must not report success');
  });
});
