import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPdf, extractPageText, renderPagePng } from '../src/pdf.mjs';

const fx = (n) => fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', n));

test('1. text extraction returns the text layer with coordinates and font names', async () => {
  const pdf = await openPdf(fx('text-eng.pdf'));
  const p = await extractPageText(pdf, 1);
  await pdf.destroy();
  assert.match(p.text, /Chapter 1: Science/);
  assert.match(p.text, /Plants make food by photosynthesis in leaves\./);
  const heading = p.items.find((i) => i.text.startsWith('Chapter 1'));
  assert.ok(heading.y > 700 && heading.x === 72, 'coordinates preserved');
  assert.ok(heading.fontName && p.styles[heading.fontName], 'font info present');
});

test('2. page rendering produces a bitmap with ink on it', async () => {
  const pdf = await openPdf(fx('text-eng.pdf'));
  const r = await renderPagePng(pdf, 1, 1.5);
  await pdf.destroy();
  assert.equal(r.width, Math.ceil(595 * 1.5));
  assert.ok(r.darkPixels > 500, `expected visible text, got ${r.darkPixels} dark pixels`);
  assert.deepEqual([...r.png.subarray(1, 4)], [0x50, 0x4e, 0x47]); // PNG signature
});

test('a scanned fixture has no text layer (so it must go to OCR)', async () => {
  const pdf = await openPdf(fx('scan-eng.pdf'));
  assert.equal((await extractPageText(pdf, 1)).text, '');
  await pdf.destroy();
});
