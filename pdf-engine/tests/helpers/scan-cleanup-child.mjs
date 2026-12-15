// Runs a real OCR extraction and then simply ends. It never calls process.exit: a leaked tesseract worker thread would keep it alive.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPdf } from '../../src/extract/index.mjs';
const f = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'step3', 'scan-curriculum-en.pdf');
const doc = await extractPdf(fs.readFileSync(f), { ocr: { mode: 'auto' }, limits: { maxPages: 1 } });
console.log('DONE ' + doc.pages[0].ocrResult.words.length);
