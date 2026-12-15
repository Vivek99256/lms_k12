// Step 1 proof-of-concept PDF helpers (text extraction + page rendering). Step 2 builds the real extractor on top.
import { createCanvas } from '@napi-rs/canvas';
import { pdfjsResources } from './resources.mjs';

// The legacy build is the one pdfjs supports on Node.
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

export class NapiCanvasFactory {
  create(width, height) {
    const canvas = createCanvas(Math.max(1, Math.ceil(width)), Math.max(1, Math.ceil(height)));
    return { canvas, context: canvas.getContext('2d') };
  }
  reset(pair, width, height) {
    pair.canvas.width = Math.ceil(width);
    pair.canvas.height = Math.ceil(height);
  }
  destroy(pair) {
    // Zero-size releases the native bitmap immediately instead of waiting for GC.
    pair.canvas.width = 0;
    pair.canvas.height = 0;
  }
}

export async function openPdf(data) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    ...pdfjsResources(),
    CanvasFactory: NapiCanvasFactory,
    useSystemFonts: false, // output must not depend on fonts installed on the host
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });
  return task.promise;
}

export async function extractPageText(pdf, pageNumber) {
  const page = await pdf.getPage(pageNumber);
  try {
    const content = await page.getTextContent();
    const items = content.items
      .filter((i) => typeof i.str === 'string')
      .map((i) => ({ text: i.str, x: i.transform[4], y: i.transform[5], width: i.width, height: i.height, fontName: i.fontName }));
    return { page: pageNumber, text: items.map((i) => i.text).join(' ').replace(/\s+/g, ' ').trim(), items, styles: content.styles };
  } finally {
    page.cleanup();
  }
}

/** Renders one page to a PNG buffer. Only one page bitmap is alive at a time. */
export async function renderPagePng(pdf, pageNumber, scale = 2) {
  const page = await pdf.getPage(pageNumber);
  try {
    const viewport = page.getViewport({ scale });
    const factory = new NapiCanvasFactory();
    const pair = factory.create(viewport.width, viewport.height);
    await page.render({ canvasContext: pair.context, viewport, canvas: pair.canvas, canvasFactory: factory }).promise;
    const png = await pair.canvas.encode('png');
    const size = { width: pair.canvas.width, height: pair.canvas.height };
    const ctx = pair.context;
    const px = ctx.getImageData(0, 0, size.width, size.height).data;
    let dark = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] < 128) dark++;
    factory.destroy(pair);
    return { png, ...size, darkPixels: dark };
  } finally {
    page.cleanup();
  }
}
