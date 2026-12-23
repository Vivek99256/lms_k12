#!/usr/bin/env node
/**
 * Render each page of a PDF (including PDF 1.5+ compressed xref/object streams)
 * to JPEG files in a caller-supplied output directory.
 *
 * Used strictly as a local offline fallback by HomeworkAnnotatedPdfService when
 * free FPDI cannot parse a PDF's cross-reference compression.
 *
 * Usage: node scripts/render-pdf-pages.mjs <input.pdf> <output-dir> [scale]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

class NodeCanvasFactory {
  create(width, height) {
    const canvas = createCanvas(Math.max(1, Math.ceil(width)), Math.max(1, Math.ceil(height)));
    return { canvas, context: canvas.getContext('2d') };
  }
  reset(pair, width, height) {
    pair.canvas.width = Math.max(1, Math.ceil(width));
    pair.canvas.height = Math.max(1, Math.ceil(height));
  }
  destroy(pair) {
    pair.canvas.width = 0;
    pair.canvas.height = 0;
    pair.canvas = null;
    pair.context = null;
  }
}

const [, , inputPath, outputDir, scaleArg] = process.argv;
if (!inputPath || !outputDir) {
  process.stderr.write('Usage: node scripts/render-pdf-pages.mjs <input.pdf> <output-dir> [scale]\n');
  process.exit(2);
}

const scale = Math.min(2.5, Math.max(1.0, Number(scaleArg) || 1.5));
const maxPages = 100;

fs.mkdirSync(outputDir, { recursive: true });
const bytes = new Uint8Array(fs.readFileSync(inputPath));
const canvasFactory = new NodeCanvasFactory();

const doc = await pdfjs.getDocument({
  data: bytes,
  canvasFactory,
  useSystemFonts: true,
  disableFontFace: true,
  verbosity: 0,
}).promise;

try {
  const count = Math.min(doc.numPages, maxPages);
  const pages = [];

  for (let pageNo = 1; pageNo <= count; pageNo += 1) {
    const page = await doc.getPage(pageNo);
    const baseViewport = page.getViewport({ scale: 1.0 });
    const renderViewport = page.getViewport({ scale });
    const pair = canvasFactory.create(renderViewport.width, renderViewport.height);

    pair.context.fillStyle = '#ffffff';
    pair.context.fillRect(0, 0, pair.canvas.width, pair.canvas.height);

    await page.render({ canvasContext: pair.context, viewport: renderViewport, canvasFactory }).promise;

    const fileName = `page-${String(pageNo).padStart(4, '0')}.jpg`;
    const target = path.join(outputDir, fileName);
    const jpg = pair.canvas.toBuffer('image/jpeg', 85);
    fs.writeFileSync(target, jpg);

    pages.push({
      page: pageNo,
      file: target,
      width: Number(baseViewport.width.toFixed(2)),
      height: Number(baseViewport.height.toFixed(2)),
    });

    canvasFactory.destroy(pair);
    page.cleanup();
  }

  process.stdout.write(JSON.stringify({ pageCount: count, truncated: doc.numPages > maxPages, pages }));
} finally {
  await doc.destroy();
}
