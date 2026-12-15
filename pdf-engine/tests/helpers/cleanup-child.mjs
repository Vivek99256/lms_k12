// Deliberately never calls process.exit: if any worker thread / handle leaks, this process hangs and the test fails on timeout.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPdf, renderPagePng } from '../../src/pdf.mjs';
import { createOcrWorker, recognize } from '../../src/ocr.mjs';

const fx = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const pdf = await openPdf(fs.readFileSync(path.join(fx, 'scan-eng.pdf')));
const png = (await renderPagePng(pdf, 1, 1)).png;
await pdf.destroy();
const worker = await createOcrWorker(['eng']);
const r = await recognize(worker, png);
await worker.terminate();
console.log('DONE ' + r.text.length);
