// Document-level assembly shared by a single whole-document run and by the merge of page-range (batch) runs, so both paths produce the same output.
import { finalizeDocument, summarize } from './document.mjs';
import { linkContinuations } from './continuation.mjs';
import { buildIntegrity } from '../ocr/integrity.mjs';

export function ocrSummary(pages, octx) {
  const done = pages.filter((p) => p.status === 'ok' && p.ocr?.performed);
  const conf = done.map((p) => p.ocr.confidence).filter((c) => c != null);
  const langs = new Set(done.flatMap((p) => p.ocr.languages || []));
  return {
    mode: octx.opts.mode, dpi: octx.opts.dpi, concurrency: octx.opts.concurrency, pages: done.map((p) => p.pageNumber), languages: [...langs],
    requestedLanguages: octx.opts.languages ? octx.opts.languages : null, meanConfidence: conf.length ? +(conf.reduce((a, b) => a + b, 0) / conf.length).toFixed(1) : null,
    failedPages: pages.filter((p) => p.status === 'ok' && p.ocr?.error).map((p) => p.pageNumber), ocrMs: octx.ms,
    textLayerSelectedPages: done.filter((p) => p.selected?.source === 'text_layer').map((p) => p.pageNumber), ocrSelectedPages: done.filter((p) => p.selected?.source === 'ocr').map((p) => p.pageNumber),
    note: 'confidence is the OCR engine\'s own score, not accuracy.',
  };
}

/** Every block and every page says where its content came from, whatever the route (text layer, OCR page, OCR picture region). */
export function annotateSources(pages) {
  for (const p of pages) {
    if (!p.extraction || p.status !== 'ok') continue;
    const m = p.extraction.source === 'ocr' ? 'ocr' : 'text_layer';
    for (const b of p.blocks || []) b.method ??= m;
    if (!p.regions) p.regions = [{ id: `p${p.pageNumber}-r0`, kind: 'page', method: m, bbox: [0, 0, p.width, p.height], status: p.extraction.status, reviewRequired: !!p.extraction.reviewRequired }];
  }
}

/**
 * @param {object} base   document header (schema, engine, source, timing, error)
 * @param {object[]} pages  page records in page order
 * @param {number} total  page count of the whole PDF
 * @param {{active:boolean, opts:object, ms:number, escalated:any}} octx  the OCR context (or a stand-in rebuilt from batch metadata)
 * @param {{ deferred?: boolean }} [mode]  deferred = a page-range run: document-level passes (headers, titles, continuations) wait for the merge
 */
export function assemble(base, pages, total, octx, mode = {}) {
  annotateSources(pages);
  if (mode.deferred) {
    const doc = { ...base, ...summarize(pages, total, []), pages };
    if (octx.active) doc.ocr = ocrSummary(pages, octx);
    return doc;
  }
  finalizeDocument(pages);
  const doc = { ...base, ...summarize(pages, total, []), pages };
  { const links = linkContinuations(pages); if (links.logicalTables.length) doc.logicalTables = links.logicalTables; if (links.paragraphLinks.length) doc.paragraphLinks = links.paragraphLinks; }
  if (octx.active) { doc.ocr = ocrSummary(pages, octx); doc.integrity = buildIntegrity(pages, octx); if (doc.integrity.level === 'needs_review' && doc.status === 'completed') doc.status = 'completed_needs_review'; }
  return doc;
}
