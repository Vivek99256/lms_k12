// Renders one PDF page to a grey bitmap at a chosen resolution. The caller owns the pdf.js page object; only one bitmap is alive at a time.
import { NapiCanvasFactory } from '../pdf.mjs';
import { toGrey } from './image.mjs';

export const PDF_DPI = 72;
export const MAX_PIXELS = 36_000_000; // a page above this is rendered at a lower dpi instead of exhausting memory (A0 at 300 dpi would be ~ 1 GB)

/** Returns { image (grey), dpi (actually used), scale, width, height, requestedDpi }. pt = px / scale. */
export async function renderGrey(page, dpi = 200, { maxPixels = MAX_PIXELS } = {}) {
  const base = page.getViewport({ scale: 1 });
  let scale = dpi / PDF_DPI;
  const px = base.width * scale * base.height * scale;
  if (px > maxPixels) scale = Math.sqrt(maxPixels / (base.width * base.height));
  const viewport = page.getViewport({ scale });
  const factory = new NapiCanvasFactory();
  const pair = factory.create(viewport.width, viewport.height);
  try {
    pair.context.fillStyle = '#ffffff';
    pair.context.fillRect(0, 0, pair.canvas.width, pair.canvas.height);
    await page.render({ canvasContext: pair.context, viewport, canvas: pair.canvas, canvasFactory: factory }).promise;
    const { width, height } = pair.canvas;
    const rgba = pair.context.getImageData(0, 0, width, height).data;
    return { image: toGrey(rgba, width, height), width, height, scale, dpi: +(scale * PDF_DPI).toFixed(1), requestedDpi: dpi, pageWidthPt: base.width, pageHeightPt: base.height };
  } finally {
    factory.destroy(pair);
  }
}
