// Step 3 runtime behaviour: bounded queues, concurrency, timeouts, cancellation, partial failure, cleanup, offline, large documents.
// Most tests use a fake OCR worker so they are fast and deterministic; the last ones use the real engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { extractPdf } from '../src/extract/index.mjs';
import { OcrPool } from '../src/ocr/pool.mjs';
import { bytes, fakeWorkerFactory, truth } from './helpers/scan.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const run = (name, ocr, extra = {}) => extractPdf(bytes(name), { ocr: { mode: 'auto', ...ocr }, ...extra });

test('a worker crash on one page is a page-level problem: other pages keep their OCR, the document still finishes', async () => {
  const stats = {};
  const doc = await run('scan-curriculum-en', { languages: 'en', workerFactory: fakeWorkerFactory({ failOnCall: 2, stats }) });
  assert.deepEqual(doc.pages.map((p) => p.pageNumber), [1, 2, 3]);
  assert.equal(doc.pages[0].ocr.performed, true); assert.equal(doc.pages[2].ocr.performed, true);
  assert.equal(doc.pages[1].ocr.performed, false); assert.equal(doc.pages[1].ocr.error, 'ocr_failed');
  assert.ok(doc.pages[1].warnings.some((w) => w.code === 'ocr_failed'));
  assert.ok(doc.pages[1].warnings.some((w) => w.code === 'review_required'), 'a page that needed OCR and did not get it must be flagged');
  assert.deepEqual(doc.ocr.failedPages, [2]); assert.deepEqual(doc.stats.ocrRequiredPages, [2]); assert.equal(doc.status, 'completed_needs_ocr');
  assert.equal(doc.pages[1].error, undefined, 'the page itself was extracted; only OCR failed');
  assert.equal(stats.terminated, stats.created, 'every worker must be terminated, including the crashed one');
});

test('per-page timeout: the stuck worker is terminated and replaced, later pages still run', async () => {
  const stats = {}; let first = true;
  const base = fakeWorkerFactory({ stats, delayMs: 5 });
  const hung = fakeWorkerFactory({ hang: true, stats: {} });
  const doc = await run('scan-curriculum-en', { pageTimeoutMs: 150, workerFactory: async (l) => { const w = await (first ? hung : base)(l); first = false; return w; } });
  assert.equal(doc.pages[0].ocr.error, 'ocr_timeout'); assert.ok(doc.pages[0].warnings.some((w) => w.code === 'ocr_timeout'));
  assert.equal(doc.pages[1].ocr.performed, true); assert.equal(doc.pages[2].ocr.performed, true);
  assert.equal(stats.terminated, stats.created);
});

test('document OCR budget: pages after the budget are skipped with a warning, not silently dropped', async () => {
  const doc = await run('scan-curriculum-en', { docTimeoutMs: 1, workerFactory: fakeWorkerFactory({ delayMs: 30 }) });
  const skipped = doc.pages.filter((p) => p.ocr.error === 'ocr_document_timeout');
  assert.ok(skipped.length >= 1 && skipped.every((p) => p.warnings.some((w) => w.code === 'ocr_document_timeout')));
  assert.ok(doc.stats.ocrRequiredPages.length >= skipped.length);
});

test('cancellation: abort stops OCR and the loop, nothing hangs, workers are terminated', async () => {
  const stats = {}; const ac = new AbortController();
  const t0 = Date.now();
  const doc = await run('scan-large-en', { workerFactory: fakeWorkerFactory({ delayMs: 40, stats }) }, { signal: ac.signal, onProgress: (e) => { if (e.stage === 'ocr' && e.page >= 3) ac.abort(); } });
  assert.ok(doc.pages.length === 24);
  const notProcessed = doc.pages.filter((p) => p.status === 'not_processed'); assert.ok(notProcessed.length > 10, `only ${notProcessed.length} pages skipped`);
  assert.ok(doc.stats.notProcessedPages.length === notProcessed.length && doc.status === 'partial');
  assert.ok(Date.now() - t0 < 20000); assert.equal(stats.terminated, stats.created);
});

test('abort in the middle of a recognition is honoured promptly', async () => {
  const ac = new AbortController(); const stats = {};
  const pool = new OcrPool({ signal: ac.signal, workerFactory: fakeWorkerFactory({ hang: true, stats }) });
  const p = pool.recognize(Buffer.from('x'), { langs: ['eng'], timeoutMs: 60000 });
  setTimeout(() => ac.abort(), 50);
  await assert.rejects(p, (e) => e.code === 'aborted');
  await pool.terminate(); assert.equal(stats.terminated, stats.created);
});

test('concurrency is bounded and page order never changes', async () => {
  for (const c of [1, 2, 3]) {
    const stats = {};
    const doc = await run('scan-large-en', { concurrency: c, languages: 'en', workerFactory: fakeWorkerFactory({ stats, delayMs: (n) => 250 + ((n * 137) % 200) }) }, { limits: { maxPages: 12 } });
    assert.ok(stats.maxActive <= c, `concurrency ${c}: ${stats.maxActive} recognitions ran at once`);
    if (c > 1) assert.ok(stats.maxActive > 1, 'parallelism was never used');
    assert.ok(stats.created <= c, `${stats.created} workers for concurrency ${c}`);
    assert.deepEqual(doc.pages.slice(0, 12).map((p) => p.pageNumber), Array.from({ length: 12 }, (_, i) => i + 1));
    assert.ok(doc.pages.slice(0, 12).every((p) => p.ocr.performed)); assert.equal(stats.terminated, stats.created);
  }
});

test('progress is reported for every OCR page, in a consistent form', async () => {
  const events = []; await run('scan-curriculum-en', { workerFactory: fakeWorkerFactory() }, { onProgress: (e) => events.push(e) });
  const ocr = events.filter((e) => e.stage === 'ocr'); assert.equal(ocr.length, 3);
  assert.deepEqual(ocr.map((e) => e.page).sort(), [1, 2, 3]); assert.ok(ocr.every((e) => e.total === 3 && typeof e.elapsedMs === 'number'));
  assert.equal(events.at(-1).stage, 'done');
});

test('a bad progress listener cannot break extraction', async () => {
  const doc = await run('scan-curriculum-en', { workerFactory: fakeWorkerFactory() }, { onProgress: () => { throw new Error('listener bug'); } });
  assert.equal(doc.pages.length, 3);
});

test('worker reuse: one worker serves every page of a single-language document', async () => {
  const stats = {}; await run('scan-large-en', { workerFactory: fakeWorkerFactory({ stats }), languages: 'en' }, { limits: { maxPages: 8 } });
  assert.equal(stats.created, 1); assert.ok(stats.calls >= 8);
});

test('no OCR worker thread outlives the extraction (process exits on its own)', () => {
  const r = spawnSync(process.execPath, [path.join(dir, 'helpers', 'scan-cleanup-child.mjs')], { encoding: 'utf8', timeout: 120000 });
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /DONE \d+/);
});

test('fully offline: scanned extraction and verification work with all network access blocked', () => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pdfeng-net3-')), 'attempts.log');
  const r = spawnSync(process.execPath, ['--require', path.join(dir, 'helpers', 'block-network.cjs'), path.join(dir, 'helpers', 'scan-offline-child.mjs')], { encoding: 'utf8', timeout: 240000, env: { ...process.env, BLOCK_LOG: log } });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.split('\n').find((l) => l.startsWith('RESULT ')).slice(7));
  assert.equal(out.mainProbe, 'blocked'); assert.equal(out.workerProbe, 'blocked');
  assert.equal(out.status, 'completed'); assert.ok(out.langs.includes('hi')); assert.match(out.text, /विज्ञान/); assert.equal(out.verifySource, 'ocr');
  const attempts = (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '').split('\n').filter(Boolean).filter((a) => !a.includes('example.com'));
  assert.deepEqual(attempts, [], 'the engine tried to use the network');
});

test('large scanned document (24 pages): all pages in order, memory stays bounded', async () => {
  let peak = 0; const tick = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 200);
  const t0 = Date.now();
  try {
    const doc = await run('scan-large-en', {});
    assert.equal(doc.status, 'completed'); assert.equal(doc.pages.length, 24);
    assert.deepEqual(doc.pages.map((p) => p.pageNumber), Array.from({ length: 24 }, (_, i) => i + 1));
    assert.ok(doc.pages.every((p) => p.ocr.performed && p.ocrResult.words.length > 20));
    const first = truth['scan-large-en'].pages[0].lines[0].text; assert.ok(doc.pages[0].text.replace(/\s/g, '').includes(first.replace(/\s/g, '').slice(0, 12)));
  } finally { clearInterval(tick); }
  assert.ok(peak < 1.5 * 1024 ** 3, `peak RSS ${(peak / 1048576).toFixed(0)} MB`);
  console.log(`# large scan: ${(Date.now() - t0) / 1000} s, peak RSS ${(peak / 1048576).toFixed(0)} MB`);
});
