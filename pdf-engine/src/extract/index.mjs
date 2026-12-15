// Public API of the text extraction engine (Step 2): extractPdf(bytes, options) -> versioned JSON document; toMarkdown(doc).
import crypto from 'node:crypto';
import fs from 'node:fs';
import { pdfjsResources } from '../resources.mjs';
import { SCHEMA, ENGINE, DEFAULT_LIMITS } from './constants.mjs';
import { ExtractionError, classifyOpenError } from './errors.mjs';
import { extractPage, SizeStats } from './page.mjs';
import { assemble } from './assemble.mjs';
import { createOcrContext, applyOcr, applyRegionOcr, routePage, closeOcr } from '../ocr/stage.mjs';
export { toMarkdown } from './markdown.mjs';
export { mergeBatchDocuments } from './merge.mjs';
export { SCHEMA, ENGINE, DEFAULT_LIMITS, ExtractionError };

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

const withTimeout = (p, ms, code) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new ExtractionError(code, `Operation exceeded ${ms} ms.`)), ms);
  p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

function failedDoc(base, error) {
  const warnings = [{ code: error.code, message: error.message }];
  return { ...base, status: 'failed', error: { code: error.code, message: error.message }, stats: { totalPages: 0, processedPages: 0, failedPages: [], notProcessedPages: [], ocrRequiredPages: [], emptyPages: [], characters: 0, words: 0, tables: 0, figures: 0 }, quality: { score: 0, level: 'none', scripts: {}, languageGuess: [], pagesNeedingOcrFraction: 0 }, warnings, pages: [] };
}

/** Page count of a PDF file; pdf.js reads it in ranges. */
export async function pageCount(filePath, password) {
  const pdf = await pdfjs.getDocument({ url: filePath, password, ...pdfjsResources(), useSystemFonts: false, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  try { return pdf.numPages; } finally { try { await pdf.destroy(); } catch { /* gone */ } }
}

/**
 * @param {Uint8Array|Buffer|{path:string, bytes:number, sha256:string}} data  the bytes, or a file descriptor: pdf.js then reads the file in ranges instead of holding it in memory
 * @param {{fileName?:string, password?:string, limits?:Partial<typeof DEFAULT_LIMITS>, onProgress?:(e:object)=>void, signal?:AbortSignal}} [options]
 * Always resolves with a document; check `status` ('completed' | 'completed_needs_ocr' | 'partial' | 'failed').
 */
export async function extractPdf(data, options = {}) {
  const fromPath = !!data && !(data instanceof Uint8Array) && typeof data.path === 'string';
  const size = fromPath ? data.bytes : data?.length;
  const limits = { ...DEFAULT_LIMITS, ...(options.limits || {}) };
  const started = Date.now(); const t0 = performance.now();
  const emit = (e) => { try { options.onProgress?.({ elapsedMs: Math.round(performance.now() - t0), ...e }); } catch { /* a listener must not break extraction */ } };
  const base = {
    schema: SCHEMA, engine: { name: ENGINE.name, version: ENGINE.version, pdfjs: pdfjs.version }, extractionMethod: ENGINE.method,
    source: { fileName: options.fileName ?? null, bytes: size ?? 0, sha256: null, pdfVersion: null, metadata: {} },
    timing: { startedAt: new Date(started).toISOString(), durationMs: 0 }, error: null,
  };
  const finish = (doc) => { doc.timing.durationMs = Math.round(performance.now() - t0); emit({ stage: 'done', status: doc.status }); return doc; };

  let range = null;
  if (options.pageRange) {
    const { start, end } = options.pageRange;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) return finish(failedDoc(base, new ExtractionError('invalid_option', 'pageRange needs whole numbers with 1 <= start <= end.')));
    range = { start, end };
  }
  if (!data || !size) return finish(failedDoc(base, new ExtractionError('empty_file', 'The file is empty.')));
  if (size > limits.maxBytes) return finish(failedDoc(base, new ExtractionError('file_too_large', `The file is larger than the ${limits.maxBytes} byte limit.`)));
  base.source.sha256 = fromPath ? data.sha256 : crypto.createHash('sha256').update(data).digest('hex');
  let head;
  try { if (fromPath) { const fd = fs.openSync(data.path, 'r'); try { head = Buffer.alloc(1024); head = head.subarray(0, fs.readSync(fd, head, 0, 1024, 0)); } finally { fs.closeSync(fd); } } else head = Buffer.from(data.subarray(0, 1024)); } catch { return finish(failedDoc(base, new ExtractionError('invalid_pdf', 'The file cannot be read.'))); }
  if (!head.includes('%PDF-')) return finish(failedDoc(base, new ExtractionError('invalid_pdf', 'The file does not start with a PDF header.')));

  let octx;
  try { octx = createOcrContext(options.ocr && options.sizeHistogram?.ocr ? { ...options.ocr, sizeHistogramOcr: options.sizeHistogram.ocr } : (options.sizeHistogram?.ocr ? { sizeHistogramOcr: options.sizeHistogram.ocr } : options.ocr), { signal: options.signal }); } catch (e) { return finish(failedDoc(base, e instanceof ExtractionError ? e : new ExtractionError('invalid_option', String(e.message)))); }
  if (octx.active) base.extractionMethod = 'pdfjs-text+tesseract-ocr';

  emit({ stage: 'opening' });
  let pdf;
  try {
    pdf = await withTimeout(pdfjs.getDocument({
      ...(fromPath ? { url: data.path, rangeChunkSize: 262144 } : { data: new Uint8Array(data) }), password: options.password, ...pdfjsResources(), useSystemFonts: false, isEvalSupported: false, disableFontFace: true, verbosity: 0,
    }).promise, limits.pageTimeoutMs, 'open_timeout');
  } catch (e) { await closeOcr(octx); return finish(failedDoc(base, classifyOpenError(e, true))); }

  try {
    const total = pdf.numPages;
    if (!total) return finish(failedDoc(base, new ExtractionError('empty_pdf', 'The PDF has no pages.')));
    if (range && range.start > total) return finish(failedDoc(base, new ExtractionError('invalid_option', `pageRange starts at page ${range.start} but the PDF has ${total} pages.`)));
    if (range) range.end = Math.min(range.end, total);
    emit({ stage: 'opened', total, limit: range ? range.end - range.start + 1 : Math.min(total, limits.maxPages) });
    try {
      const md = await pdf.getMetadata();
      const i = md?.info || {};
      base.source.pdfVersion = i.PDFFormatVersion ?? null;
      base.source.metadata = Object.fromEntries(['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate', 'Language'].filter((k) => i[k]).map((k) => [k[0].toLowerCase() + k.slice(1), String(i[k])]));
      base.source.encrypted = !!pdf._pdfInfo?.encrypted;
    } catch { /* metadata is optional */ }

    const pages = []; const ctx = { limits, sizes: new SizeStats(options.sizeHistogram?.text) };
    const inflight = new Set(); // OCR tasks: at most ocr.concurrency pages are rendered / recognised at any moment
    const limit = Math.min(total, limits.maxPages);
    let stop = null;
    for (let n = range ? range.start : 1; n <= (range ? range.end : total); n++) {
      if (!stop && n > limit) stop = 'page_limit';
      if (!stop && options.signal?.aborted) stop = 'aborted';
      if (!stop && performance.now() - t0 > limits.totalTimeoutMs) stop = 'total_timeout';
      if (stop) { pages.push({ pageNumber: n, status: 'not_processed', reason: stop, warnings: [{ code: 'page_not_processed', message: `Page not processed: ${stop}.`, page: n }] }); continue; }
      try {
        const rec = await withTimeout(extractPage(pdf, n, ctx), limits.pageTimeoutMs, 'page_timeout');
        const slot = pages.push(rec) - 1;
        const route = routePage(rec, n, octx);
        if (octx.opts?.mode === 'smart' && !route.full && !route.regions && rec.status === 'ok' && rec.pageStatus !== 'empty') {
          pages[slot] = { ...rec, extraction: { method: 'text_layer', source: 'text_layer', status: (rec.quality?.charCount ?? 0) > 0 ? 'unverified' : 'no_text', verified: false, reviewRequired: false, reasons: [octx.opts.latinVerification.policy === 'off' ? 'not_selected_for_verification' : 'not_in_verification_sample'], routing: { full: false, regions: false, reasons: route.reasons }, confidence: 'unknown' } };
        }
        if (route.full || route.regions) {
          if (performance.now() - octx.started > octx.opts.docTimeoutMs || options.signal?.aborted) {
            pages[slot] = { ...rec, ocr: { ...rec.ocr, performed: false, error: options.signal?.aborted ? 'aborted' : 'ocr_document_timeout' }, warnings: [...rec.warnings, { code: options.signal?.aborted ? 'ocr_cancelled' : 'ocr_document_timeout', message: 'OCR was not run for this page because the OCR time budget was used up or the extraction was cancelled.', page: n }] };
          } else {
            const work = async () => {
              let r = rec;
              if (route.regions) {
                try { r = await applyRegionOcr(pdf, n, r, octx, ctx); } catch (e) {
                  if (e instanceof ExtractionError && e.code === 'aborted') throw e;
                  r = { ...r, warnings: [...r.warnings, { code: 'region_ocr_failed', message: `OCR of picture regions failed (${e instanceof ExtractionError ? e.code : 'error'}); the text layer is unchanged.`, page: n }] };
                }
              }
              if (route.full) r = await applyOcr(pdf, n, r, octx, ctx);
              r.extraction = { ...(r.extraction || {}), routing: { full: route.full, regions: route.regions, reasons: route.reasons } };
              if (route.full && octx.opts.latinVerification.escalate && route.reasons.some((x) => x.startsWith('latin_')) && !octx.escalated) {
                // Escalate only on SYSTEMATIC evidence (one consistent substitution pattern = a mapping problem). A plain disagreement on one sampled page is
                // reviewed on that page; it does not turn a 100-page document into 100 OCR runs.
                const e = r.extraction, bad = !!(r.verification?.pattern?.consistent && r.verification?.pattern?.strong);
                if (bad) octx.escalated = { page: n, reason: e.reasons?.[0] || e.status };
              }
              return r;
            };
            const task = work().then((r) => { pages[slot] = r; emit({ stage: 'ocr', page: n, total, ocrPages: octx.pagesDone, method: r.extraction?.method, verified: r.extraction?.verified, reviewRequired: !!r.extraction?.reviewRequired, tables: r.tables?.length ?? 0, warnings: r.warnings?.length ?? 0 }); }, (e) => {
              if (!(e instanceof ExtractionError && e.code === 'aborted')) throw e;
              pages[slot] = { ...rec, ocr: { ...rec.ocr, performed: false, error: 'aborted' }, warnings: [...rec.warnings, { code: 'ocr_cancelled', message: 'OCR was cancelled for this page.', page: n }] };
              emit({ stage: 'ocr', page: n, total, cancelled: true });
            });
            const tracked = task.finally(() => inflight.delete(tracked));
            inflight.add(tracked); tracked.catch(() => {});
            if (inflight.size >= octx.opts.concurrency) await Promise.race(inflight).catch(() => {});
          }
        }
      } catch (e) {
        const code = e instanceof ExtractionError ? e.code : 'page_failed';
        pages.push({ pageNumber: n, status: 'failed', error: { code, message: code === 'page_timeout' ? e.message : 'The page could not be extracted.' }, warnings: [{ code, message: `Page ${n} failed (${code}).`, page: n }] });
      }
      await new Promise((r) => setImmediate(r)); // let timers, abort signals and progress listeners run between pages
      { const last = pages[pages.length - 1]; emit({ stage: 'page', page: n, total, processed: pages.filter((p) => p.status === 'ok').length, failed: pages.filter((p) => p.status === 'failed').length, pageStatus: last?.status, route: last?.extraction?.routing ?? (stop ? null : undefined), pendingOcr: inflight.size, tables: last?.tables?.length ?? 0, warnings: last?.warnings?.length ?? 0, notProcessed: !!stop }); }
    }
    await Promise.allSettled([...inflight]);
    if (octx.active && octx.escalated) emit({ stage: 'verifying', total, reason: 'latin_escalation' });
    // A mapping problem found on a sampled Latin page puts every earlier, unchecked Latin page in question: verify them now.
    if (octx.active && octx.escalated && !(options.signal?.aborted)) {
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i];
        if (p.status !== 'ok' || p.extraction?.verified !== false || p.quality?.textLayer?.reliability !== 'reliable') continue;
        if (performance.now() - octx.started > octx.opts.docTimeoutMs) break;
        try { const r = await applyOcr(pdf, p.pageNumber, p, octx, ctx); r.extraction = { ...(r.extraction || {}), routing: { full: true, regions: false, reasons: ['latin_escalated_after_page_' + octx.escalated.page] } }; pages[i] = r; emit({ stage: 'ocr', page: p.pageNumber, total, ocrPages: octx.pagesDone }); } catch (e) { if (e?.code === 'aborted') break; }
      }
    }
    emit({ stage: 'finalizing', total });
    const doc = assemble(base, pages, total, octx, { deferred: !!range });
    if (range) doc.batch = { pageStart: range.start, pageEnd: range.end, totalPages: total, deferred: true, ocrContext: { active: octx.active, opts: octx.active ? { mode: octx.opts.mode, dpi: octx.opts.dpi, concurrency: octx.opts.concurrency, languages: octx.opts.languages ?? null, latinVerification: octx.opts.latinVerification } : {}, ms: octx.ms, escalated: octx.escalated || null, languageMemory: octx.active ? [...octx.memory] : [] }, sizeHistogram: { text: ctx.sizes.export(), ocr: octx.layoutCtx?.sizes ? octx.layoutCtx.sizes.export() : (options.sizeHistogram?.ocr ?? []) } };
    return finish(doc);
  } finally {
    await closeOcr(octx);
    try { await pdf.destroy(); } catch { /* already gone */ }
  }
}
