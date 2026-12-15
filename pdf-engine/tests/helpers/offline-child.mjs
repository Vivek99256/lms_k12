// Runs under block-network.cjs. Does a full text + render + OCR pass and prints a JSON result.
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { openPdf, extractPageText, renderPagePng } from '../../src/pdf.mjs';
import { createOcrWorker, recognize } from '../../src/ocr.mjs';

const fx = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const out = {};

// Probe: the block must also be active inside a worker thread (that is where tesseract.js runs).
out.workerProbe = await new Promise((resolve) => {
  const w = new Worker('const p=require("worker_threads").parentPort;fetch("http://example.com").then(()=>p.postMessage("LEAKED"),()=>p.postMessage("blocked"))', { eval: true });
  w.once('message', (m) => { resolve(m); w.terminate(); });
});
out.mainProbe = await fetch('http://example.com').then(() => 'LEAKED', () => 'blocked');

const text = await openPdf(fs.readFileSync(path.join(fx, 'text-eng.pdf')));
out.text = (await extractPageText(text, 1)).text;
out.render = (await renderPagePng(text, 1)).darkPixels > 0;
await text.destroy();

const scan = await openPdf(fs.readFileSync(path.join(fx, 'scan-hin.pdf')));
const png = (await renderPagePng(scan, 1, 1)).png;
await scan.destroy();
const worker = await createOcrWorker(['hin']);
out.ocr = await recognize(worker, png);
await worker.terminate();
console.log('RESULT ' + JSON.stringify(out));
