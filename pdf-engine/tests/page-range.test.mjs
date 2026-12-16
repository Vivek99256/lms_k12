// Page-range (batch) runs and their merge: a merged result must equal a whole-PDF run, page numbers must stay those of the whole PDF.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { extractPdf, mergeBatchDocuments } from '../src/extract/index.mjs';
import { runCli, readJson, root, BIN } from './helpers/mock-laravel-runner.mjs';

const MULTI = path.join(root, 'tests', 'fixtures', 'step4', 'mixed-multi.pdf'); // 4 pages: text, picture with text, mixed scripts
const bytes = fs.readFileSync(MULTI);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pdfrange-test-'));

// timings differ between any two runs; everything else must match
const clean = (x) => {
  if (Array.isArray(x)) return x.map(clean);
  if (x && typeof x === 'object') { const o = {}; for (const k of Object.keys(x)) { if (k === 'timing' || k === 'durationMs' || k === 'job' || /(^|[a-z])Ms$|^ms$/.test(k)) continue; o[k] = clean(x[k]); } return o; }
  return x;
};
const same = (a, b) => assert.deepEqual(clean({ ...a, batch: undefined }), clean({ ...b, batch: undefined }));

async function batches(size, ocr) {
  const out = []; let mem = [], sh = null;
  for (let s = 1; s <= 4; s += size) {
    const d = await extractPdf(bytes, { ocr: { ...ocr, languageMemory: mem }, sizeHistogram: sh, pageRange: { start: s, end: Math.min(4, s + size - 1) } });
    mem = d.batch.ocrContext.languageMemory; sh = d.batch.sizeHistogram; out.push(JSON.parse(JSON.stringify(d))); // files on disk are the real input of the merge
  }
  return out;
}

test('a page-range run keeps the page numbers of the whole PDF and defers document-level passes', async () => {
  const d = await extractPdf(bytes, { ocr: { mode: 'off' }, pageRange: { start: 2, end: 3 } });
  assert.deepEqual(d.pages.map((p) => p.pageNumber), [2, 3]);
  assert.deepEqual({ ...d.batch, ocrContext: null, sizeHistogram: null }, { pageStart: 2, pageEnd: 3, totalPages: 4, deferred: true, ocrContext: null, sizeHistogram: null });
  assert.equal(d.stats.totalPages, 4);
  assert.equal(d.pages[0].blocks.some((b) => b.type === 'title'), false, 'titles are decided over the whole document, at merge time');
  assert.equal(d.integrity, undefined);
});

test('merged batches equal a whole-PDF run (text layer only), for every batch size and any input order', async () => {
  const whole = await extractPdf(bytes, { ocr: { mode: 'off' } });
  for (const size of [1, 2, 3, 4]) {
    const docs = []; for (let s = 1; s <= 4; s += size) docs.push(await extractPdf(bytes, { ocr: { mode: 'off' }, pageRange: { start: s, end: s + size - 1 } }));
    same(mergeBatchDocuments(docs.reverse()), whole);
  }
});

test('merged batches equal a whole-PDF run with OCR when the language memory is carried from batch to batch', async () => {
  const ocr = { mode: 'smart' };
  const whole = await extractPdf(bytes, { ocr });
  same(mergeBatchDocuments(await batches(2, ocr)), whole);
});

test('a batch that starts later does not know the earlier pages\' languages unless it is told (why the memory is carried)', async () => {
  const d = await extractPdf(bytes, { ocr: { mode: 'smart', languageMemory: ['eng', 'hin'] }, pageRange: { start: 4, end: 4 } });
  assert.ok(d.batch.ocrContext.languageMemory.includes('hin'));
});

test('reading the file in ranges (path) gives the same document as holding it in memory', async () => {
  const { createHash } = await import('node:crypto');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const a = await extractPdf(bytes, { ocr: { mode: 'off' } });
  const b = await extractPdf({ path: MULTI, bytes: bytes.length, sha256 }, { ocr: { mode: 'off' } });
  same(a, b);
});

test('merge refuses gaps, overlaps, a different PDF and unfinished coverage', async () => {
  const a = await extractPdf(bytes, { ocr: { mode: 'off' }, pageRange: { start: 1, end: 2 } });
  const b = await extractPdf(bytes, { ocr: { mode: 'off' }, pageRange: { start: 3, end: 4 } });
  const c = await extractPdf(bytes, { ocr: { mode: 'off' }, pageRange: { start: 2, end: 4 } });
  assert.throws(() => mergeBatchDocuments([a]), /end at page 2/);
  assert.throws(() => mergeBatchDocuments([b]), /gap or overlap at page 1/);
  assert.throws(() => mergeBatchDocuments([a, c]), /gap or overlap at page 3/);
  assert.throws(() => mergeBatchDocuments([a, { ...b, source: { ...b.source, sha256: 'x' } }]), /different PDFs/);
  const whole = await extractPdf(bytes, { ocr: { mode: 'off' } });
  assert.throws(() => mergeBatchDocuments([whole]), /page-range outputs/);
  assert.equal(mergeBatchDocuments([a, b]).stats.totalPages, 4);
});

test('an invalid or out-of-bounds range is refused with a clear error', async () => {
  for (const r of [{ start: 0, end: 1 }, { start: 3, end: 2 }, { start: 1.5, end: 2 }]) assert.equal((await extractPdf(bytes, { pageRange: r })).error.code, 'invalid_option');
  assert.equal((await extractPdf(bytes, { ocr: { mode: 'off' }, pageRange: { start: 9, end: 10 } })).error.code, 'invalid_option');
  const clamped = await extractPdf(bytes, { ocr: { mode: 'off' }, pageRange: { start: 3, end: 99 } });
  assert.deepEqual(clamped.pages.map((p) => p.pageNumber), [3, 4]);
});

test('CLI: --page-start/--page-end batches merged by the merge command equal a whole run; progress counts only the range', async () => {
  const dir = tmp();
  try {
    const full = path.join(dir, 'full.json');
    assert.equal((await runCli(['--input', MULTI, '--output', full, '--ocr-mode', 'off', '--progress', 'none'])).exitCode, 10);
    const parts = [];
    for (const [s, e] of [[1, 2], [3, 4]]) {
      const out = path.join(dir, `b${s}.json`); parts.push(out);
      const r = await runCli(['--input', MULTI, '--output', out, '--ocr-mode', 'off', '--page-start', String(s), '--page-end', String(e)]);
      assert.ok([0, 10].includes(r.exitCode), r.stderr);
      const prog = r.events.filter((x) => x.type === 'progress');
      assert.ok(prog.filter((x) => x.stage !== 'completed').every((x) => x.percent <= 99) && prog.some((x) => x.processedPages === 2), 'two pages in the range');
    }
    const merged = path.join(dir, 'merged.json'), md = path.join(dir, 'merged.md');
    const m = spawnSync(process.execPath, [BIN, 'merge', ...parts.flatMap((p) => ['--batch', p]), '--output', merged, '--markdown', md], { encoding: 'utf8' });
    assert.equal(m.status, 10, m.stderr + m.stdout);
    same(readJson(merged), readJson(full));
    assert.ok(fs.readFileSync(md, 'utf8').length > 100);
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('.')), [], 'no temporary files left');
    const half = spawnSync(process.execPath, [BIN, 'merge', '--batch', parts[0], '--output', path.join(dir, 'x.json')], { encoding: 'utf8' });
    assert.notEqual(half.status, 0); assert.equal(fs.existsSync(path.join(dir, 'x.json')), false, 'a partial merge writes nothing');
    const lone = await runCli(['--input', MULTI, '--output', path.join(dir, 'y.json'), '--page-start', '2']);
    assert.equal(lone.last.error.code, 'invalid_args');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
