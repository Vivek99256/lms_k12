import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPdf, renderPagePng } from '../src/pdf.mjs';
import { createOcrWorker, recognize } from '../src/ocr.mjs';
import { similarity } from './helpers/similarity.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const expected = JSON.parse(fs.readFileSync(path.join(dir, 'fixtures', 'expected.json'), 'utf8'));
const metricsFile = path.join(dir, '..', 'out', 'ocr-metrics.json');
fs.mkdirSync(path.dirname(metricsFile), { recursive: true });
const metrics = fs.existsSync(metricsFile) ? JSON.parse(fs.readFileSync(metricsFile, 'utf8')) : {};

// One worker at a time, as agreed for Step 1.
for (const [n, lang, label, min] of [[3, 'eng', 'English', 0.95], [4, 'guj', 'Gujarati', 0.85], [5, 'hin', 'Hindi', 0.85]]) {
  test(`${n}. ${label} OCR on a scanned page (one worker)`, async () => {
    const pdf = await openPdf(fs.readFileSync(path.join(dir, 'fixtures', `scan-${lang}.pdf`)));
    const { png } = await renderPagePng(pdf, 1, 150 / 72); // 150 dpi, the density the scan was made at
    await pdf.destroy();
    const t0 = performance.now();
    const worker = await createOcrWorker([lang]);
    const tLoad = performance.now() - t0;
    const t1 = performance.now();
    const r = await recognize(worker, png);
    const tOcr = performance.now() - t1;
    await worker.terminate();
    const score = similarity(expected[lang].join(' '), r.text);
    metrics[lang] = { similarity: +score.toFixed(3), tesseractConfidence: r.confidence, workerStartMs: Math.round(tLoad), ocrMs: Math.round(tOcr), rssMB: Math.round(process.memoryUsage().rss / 1048576), text: r.text };
    fs.writeFileSync(metricsFile, JSON.stringify(metrics, null, 2));
    assert.ok(score >= min, `${label} similarity ${score.toFixed(3)} < ${min}\n${r.text}`);
    assert.ok(r.confidence > 50, `confidence ${r.confidence}`);
  });
}
