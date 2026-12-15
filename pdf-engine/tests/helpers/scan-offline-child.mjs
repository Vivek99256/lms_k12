// Runs under block-network.cjs: a full scanned-document OCR pass with the network blocked.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { extractPdf } from '../../src/extract/index.mjs';
const fx = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'step3');
const out = {};
out.workerProbe = await new Promise((resolve) => {
  const w = new Worker('const p=require("worker_threads").parentPort;fetch("http://example.com").then(()=>p.postMessage("LEAKED"),()=>p.postMessage("blocked"))', { eval: true });
  w.once('message', (m) => { resolve(m); w.terminate(); });
});
out.mainProbe = await fetch('http://example.com').then(() => 'LEAKED', () => 'blocked');
const doc = await extractPdf(fs.readFileSync(path.join(fx, 'scan-curriculum-hi.pdf')), { ocr: { mode: 'auto' }, limits: { maxPages: 2 } });
out.status = doc.status; out.langs = doc.ocr.languages; out.text = doc.pages.map((p) => p.text).join('\n');
const v = await extractPdf(fs.readFileSync(path.join(fx, 'verify-hi-wrongmap.pdf')), { ocr: { mode: 'verify' } });
out.verifySource = v.pages[0].selected.source;
console.log('RESULT ' + JSON.stringify(out));
