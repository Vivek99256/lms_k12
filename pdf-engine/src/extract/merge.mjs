// Joins page-range runs (batches) of ONE pdf into the document a single whole-PDF run would have produced. Page numbers, coordinates and block ids are
// untouched; only the document-level passes (headers and footers, title and heading levels, table and paragraph continuations, quality, OCR integrity) run
// here, over all pages, so a table or heading that crosses a batch boundary is handled exactly as in a single run.
import { assemble } from './assemble.mjs';
import { ExtractionError } from './errors.mjs';

/** @param {object[]} docs  outputs of extractPdf(..., {pageRange}) in any order */
export function mergeBatchDocuments(docs) {
  if (!Array.isArray(docs) || !docs.length) throw new ExtractionError('invalid_option', 'There is nothing to merge.');
  const parts = [...docs].sort((a, b) => (a.batch?.pageStart ?? 0) - (b.batch?.pageStart ?? 0));
  const first = parts[0];
  for (const d of parts) if (!d.batch?.deferred) throw new ExtractionError('invalid_option', 'Only page-range outputs can be merged.');
  const total = first.batch.totalPages;
  let expect = 1;
  for (const d of parts) {
    if (d.source?.sha256 !== first.source?.sha256 || d.batch.totalPages !== total) throw new ExtractionError('invalid_option', 'The batches belong to different PDFs.');
    if (d.batch.pageStart !== expect) throw new ExtractionError('invalid_option', `The batches leave a gap or overlap at page ${expect}.`);
    expect = d.batch.pageEnd + 1;
  }
  if (expect !== total + 1) throw new ExtractionError('invalid_option', `The batches end at page ${expect - 1}; the PDF has ${total} pages.`);

  const pages = parts.flatMap((d) => d.pages);
  // In a single run a page's textLayer.blocks ARE the page's blocks (the same objects), so the document-level passes that set heading levels and
  // header/footer types reach both. A JSON round trip split them into two copies; blocks that are still identical (so were one object) are joined again before those passes run.
  // Blocks that already differ (a text layer kept beside OCR-added regions) were separate objects and stay separate.
  for (const p of pages) {
    if (!Array.isArray(p.blocks)) continue;
    const byId = new Map(p.blocks.map((b) => [b.id, b]));
    for (const holder of Object.values(p)) {
      if (!holder || typeof holder !== 'object' || Array.isArray(holder) || !Array.isArray(holder.blocks) || holder.blocks === p.blocks) continue; // textLayer, ocrResult, ...
      holder.blocks = holder.blocks.map((b) => { const own = byId.get(b.id); return own && JSON.stringify(own) === JSON.stringify(b) ? own : b; });
    }
  }
  const ctx = first.batch.ocrContext;
  const octx = { active: !!ctx?.active, opts: ctx?.opts ?? {}, ms: parts.reduce((a, d) => a + (d.batch.ocrContext?.ms ?? 0), 0), escalated: parts.map((d) => d.batch.ocrContext?.escalated).find(Boolean) ?? null };
  const { pages: _p, batch: _b, ocr: _o, status: _s, stats: _st, quality: _q, warnings: _w, job: _j, ...base } = first;
  base.timing = { ...first.timing, durationMs: parts.reduce((a, d) => a + (d.timing?.durationMs ?? 0), 0) };
  return assemble(base, pages, total, octx);
}
