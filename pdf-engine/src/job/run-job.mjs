// The job interface around extractPdf(): validation, progress events, cancellation, timeouts, safe output. Used by the CLI (bin/pdf-engine.mjs) and
// reusable by a future internal HTTP worker, so the extraction behaviour is the same in both. It owns NO persistent state: no queue, no database, no retry
// scheduling. Laravel starts a job, reads its events and its output file, and decides what to do next.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { extractPdf, toMarkdown } from '../extract/index.mjs';
import { DEFAULT_LIMITS } from '../extract/constants.mjs';
import { JobError, classify, EXIT } from './errors.mjs';
import { checkInput, checkOutput, commit } from './paths.mjs';

export const JOB_VERSION = 1;
export const STAGES = ['validating_pdf', 'analyzing_pages', 'extracting_text', 'performing_ocr', 'verifying_text_layers', 'finalizing_output', 'completed', 'failed', 'cancelled'];
const JOB_ID = /^[A-Za-z0-9._:-]{1,128}$/;
const HARD_STOP_GRACE_MS = 10_000;

export const JOB_DEFAULTS = Object.freeze({
  limits: { maxBytes: DEFAULT_LIMITS.maxBytes, maxPages: DEFAULT_LIMITS.maxPages, pageTimeoutMs: DEFAULT_LIMITS.pageTimeoutMs, docTimeoutMs: DEFAULT_LIMITS.totalTimeoutMs },
  pageLimitMode: 'reject', // a document longer than maxPages is refused, not silently cut short ('truncate' makes it a visible partial result)
  heartbeatMs: 10_000,
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {object} req  { jobId, input, output, markdown?, fileName?, language?, limits?, pageLimitMode?, ocr?, password?, overwrite?, allowedRoots?, partialOnAbort?, heartbeatMs?, errorFile? }
 * @param {{ onEvent?:(e:object)=>void, signal?:AbortSignal, log?:(level:string,msg:string,f?:object)=>void }} hooks
 * @returns {Promise<{ outcome:string, exitCode:number, error?:object, summary?:object, outputs?:object }>}
 */
export async function runJob(req, hooks = {}) {
  const t0 = performance.now();
  const jobId = req.jobId ?? crypto.randomUUID();
  const log = hooks.log ?? (() => {});
  const cpu0 = process.cpuUsage(); let peakRss = process.memoryUsage().rss; let sampler = null;
  const resources = () => { const c = process.cpuUsage(cpu0); peakRss = Math.max(peakRss, process.memoryUsage().rss); return { peakRssMB: Math.round(peakRss / 1048576), cpuUserMs: Math.round(c.user / 1000), cpuSystemMs: Math.round(c.system / 1000), wallMs: Math.round(performance.now() - t0) }; };
  let tracker = null, stageDir = null, heartbeat = null, watchdog = null, softTimer = null;
  const controller = new AbortController();
  let abortReason = null;
  const abort = (reason) => { if (!abortReason) { abortReason = reason; controller.abort(reason); } };
  const onExternalAbort = () => abort('cancelled');
  if (hooks.signal) { if (hooks.signal.aborted) abort('cancelled'); else hooks.signal.addEventListener('abort', onExternalAbort, { once: true }); }

  const emit = (type, fields = {}) => { try { hooks.onEvent?.({ v: JOB_VERSION, type, jobId, ts: new Date().toISOString(), elapsedMs: Math.round(performance.now() - t0), ...fields }); } catch { /* a listener must not break the job */ } };

  const fail = async (e, extra = {}) => {
    const err = classify(e);
    const stage = err.category === 'cancelled' ? 'cancelled' : 'failed';
    emit('progress', { ...tracker?.snapshot(), stage, percent: tracker?.percent() ?? 0, error: { code: err.code, retryable: err.retryable } });
    emit('error', { outcome: err.category === 'cancelled' ? 'cancelled' : err.category === 'timeout' ? 'timeout' : 'failed', exitCode: err.exitCode, error: err, ...extra });
    return { outcome: err.category === 'cancelled' ? 'cancelled' : err.category === 'timeout' ? 'timeout' : 'failed', exitCode: err.exitCode, error: err };
  };

  try {
    emit('started', { fileName: req.fileName ?? path.basename(String(req.input ?? '')) });
    tracker = makeTracker(emit);
    tracker.stage('validating_pdf');

    // ---- 1. validate everything before any work -------------------------------------------------------------------------------------------------
    if (!JOB_ID.test(jobId)) throw new JobError('invalid_args', 'The job id may contain letters, digits and . _ : - (1 to 128 characters).');
    if (req.pageRange !== undefined && req.pageRange !== null) { const { start, end } = req.pageRange; if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < start) throw new JobError('invalid_args', 'The page range needs whole numbers with 1 <= start <= end.'); }
    const limits = { ...JOB_DEFAULTS.limits, ...(req.limits ?? {}) };
    for (const [k, v] of Object.entries(limits)) if (!Number.isFinite(v) || v <= 0) throw new JobError('invalid_args', `Limit ${k} must be a positive number.`);
    const pageLimitMode = req.pageLimitMode ?? JOB_DEFAULTS.pageLimitMode;
    if (!['reject', 'truncate'].includes(pageLimitMode)) throw new JobError('invalid_args', 'pageLimitMode must be "reject" or "truncate".');
    const roots = req.allowedRoots ?? [];
    const input = checkInput(req.input, { roots, maxBytes: limits.maxBytes });
    const outJson = checkOutput(req.output, { roots, overwrite: !!req.overwrite, ext: '.json', label: 'JSON' });
    const outMd = req.markdown ? checkOutput(req.markdown, { roots, overwrite: !!req.overwrite, ext: '.md', label: 'Markdown' }) : null;
    const same = [outJson.target, outMd?.target, input.real].filter(Boolean);
    if (new Set(same.map((p) => (process.platform === 'win32' ? p.toLowerCase() : p))).size !== same.length) throw new JobError('output_path_invalid', 'The input and output paths must all be different files.');

    // inputMode 'path' (default): the file is hashed as a stream and pdf.js reads it in ranges, so a large textbook is never held in memory whole.
    // 'memory' loads it whole (the earlier behaviour) and exists to compare and to fall back.
    const inputMode = req.inputMode ?? 'path';
    if (!['path', 'memory'].includes(inputMode)) throw new JobError('invalid_args', 'inputMode must be "path" or "memory".');
    let bytes;
    try {
      if (inputMode === 'memory') bytes = fs.readFileSync(input.real);
      else {
        const h = crypto.createHash('sha256'); let n = 0, head = Buffer.alloc(0);
        for await (const chunk of fs.createReadStream(input.real, { highWaterMark: 1 << 20 })) { h.update(chunk); if (head.length < 1024) head = Buffer.concat([head, chunk.subarray(0, 1024)]); n += chunk.length; }
        bytes = { path: input.real, bytes: n, sha256: h.digest('hex'), head: head.subarray(0, 1024) };
      }
    } catch { throw new JobError('input_unreadable', 'The input file cannot be read.'); }
    if (!(bytes.head ?? bytes.subarray(0, 1024)).includes('%PDF-')) throw new JobError('invalid_pdf', 'The file does not start with a PDF header.');
    if (abortReason) throw new JobError('cancelled', 'The job was cancelled before extraction started.');

    // ---- 2. isolated staging folder next to the output (same filesystem, so the final move is atomic) -----------------------------------------
    stageDir = fs.mkdtempSync(path.join(outJson.dir, `.pdf-engine-${jobId.replace(/[^A-Za-z0-9]/g, '').slice(0, 24)}-`));

    // ---- 3. timers: soft budget (engine stops gracefully) and a hard stop for a stuck engine ----------------------------------------------------
    let hardResolve; const hardStop = new Promise((r) => { hardResolve = r; });
    watchdog = setTimeout(() => { abort('timeout'); setTimeout(() => hardResolve({ hardStopped: true }), HARD_STOP_GRACE_MS).unref?.(); }, limits.docTimeoutMs + 5000);
    controller.signal.addEventListener('abort', () => { softTimer = setTimeout(() => hardResolve({ hardStopped: true }), HARD_STOP_GRACE_MS); softTimer.unref?.(); }, { once: true });
    sampler = setInterval(() => { peakRss = Math.max(peakRss, process.memoryUsage().rss); }, 250); sampler.unref?.();
    const hb = req.heartbeatMs ?? JOB_DEFAULTS.heartbeatMs;
    if (hb > 0) { heartbeat = setInterval(() => emit('heartbeat', { ...tracker.snapshot(), percent: tracker.percent() }), hb); heartbeat.unref?.(); }

    // ---- 4. extraction -------------------------------------------------------------------------------------------------------------------------
    let tooMany = null;
    const ocr = { mode: 'smart', ...(req.ocr ?? {}) };
    if (req.language && req.language !== 'auto') ocr.languages = req.language;
    ocr.pageTimeoutMs ??= limits.pageTimeoutMs; ocr.docTimeoutMs ??= limits.docTimeoutMs;
    tracker.stage('analyzing_pages');
    const run = extractPdf(bytes, {
      fileName: req.fileName ?? path.basename(input.real), password: req.password, signal: controller.signal,
      limits: { maxBytes: limits.maxBytes, maxPages: pageLimitMode === 'truncate' ? limits.maxPages : Number.MAX_SAFE_INTEGER, pageTimeoutMs: limits.pageTimeoutMs, totalTimeoutMs: limits.docTimeoutMs },
      ocr: { ...ocr, ...(req.carryIn?.languageMemory ? { languageMemory: req.carryIn.languageMemory } : {}) }, pageRange: req.pageRange, sizeHistogram: req.carryIn?.sizeHistogram,
      onProgress: (e) => {
        tracker.fromEngine(e);
        if (e.stage === 'opened' && pageLimitMode === 'reject' && e.total > limits.maxPages) { tooMany = e.total; abort('too_many_pages'); }
      },
    });
    const doc = await Promise.race([run, hardStop]);
    bytes = null;
    if (doc?.hardStopped) { run.catch(() => {}); throw new JobError(abortReason === 'timeout' ? 'timeout' : 'cancelled', abortReason === 'timeout' ? 'The document time limit was reached.' : 'The job was cancelled.'); }

    // ---- 5. outcome ----------------------------------------------------------------------------------------------------------------------------
    if (abortReason === 'too_many_pages') throw new JobError('too_many_pages', `The PDF has ${tooMany} pages; the limit is ${limits.maxPages}.`);
    const timedOut = abortReason === 'timeout' || (doc.pages ?? []).some((p) => p.reason === 'total_timeout');
    if (abortReason === 'cancelled' || timedOut) {
      const e = new JobError(timedOut && abortReason !== 'cancelled' ? 'timeout' : 'cancelled', timedOut && abortReason !== 'cancelled' ? 'The document time limit was reached.' : 'The job was cancelled.');
      let partial = null;
      if (req.partialOnAbort && doc.pages?.length) partial = await writeOutputs(doc, { e, jobId, outcome: classify(e).category === 'timeout' ? 'timeout' : 'cancelled', exitCode: classify(e).exitCode, partialAllowed: true });
      return await fail(e, partial ? { partialOutputs: partial.outputs } : {});
    }
    if (doc.status === 'failed') throw new JobError(doc.error?.code, doc.error?.message ?? 'The PDF could not be extracted.');

    tracker.stage('finalizing_output');
    const partial = doc.status === 'partial' || doc.status === 'completed_needs_ocr';
    const outcome = partial ? 'partial' : 'completed';
    const exitCode = partial ? EXIT.PARTIAL : EXIT.OK;
    // the carry file goes first: the JSON is the completion marker, so a JSON that exists always has its carry
    if (req.carryOut && doc.batch) writeCarry(req.carryOut, doc);
    const written = await writeOutputs(doc, { jobId, outcome, exitCode });
    tracker.stage('completed');
    emit('result', { outcome, exitCode, technicalStatus: doc.status, contentVerified: written.summary.contentVerified, verification: written.summary.verification, stats: doc.stats, schema: doc.schema, engine: doc.engine, outputs: written.outputs, resources: resources(), retryable: false });
    return { outcome, exitCode, summary: written.summary, outputs: written.outputs };

    // ---- helpers that need the validated paths ----------------------------------------------------------------------------------------------
    async function writeOutputs(d, { e, outcome: oc, exitCode: ec, partialAllowed }) {
      const integ = d.integrity;
      const summary = {
        technicalStatus: d.status, contentVerified: integ?.level === 'verified',
        verification: { level: integ?.level ?? 'not_assessed', fullyVerified: !!integ?.fullyVerified, reviewRequiredPages: integ?.pages?.review_required?.length ?? 0, reviewRegions: integ?.reviewRegions?.length ?? 0, unresolved: integ?.unresolved?.length ?? 0, notProcessedPages: d.stats?.notProcessedPages?.length ?? 0 },
      };
      d.job = { id: jobId, outcome: oc, exitCode: ec, complete: oc === 'completed' || oc === 'partial', technicalStatus: d.status, ...summary, retryable: e ? classify(e).retryable : false, finishedAt: new Date().toISOString(), resources: resources(), interface: { name: 'pdf-engine-job', version: JOB_VERSION } };
      const files = [];
      const stageFile = (name, content) => { const p = path.join(stageDir, name); fs.writeFileSync(p, content); return p; };
      const outputs = {};
      try {
        if (outMd) { const p = stageFile('out.md', toMarkdown(d)); files.push({ tmp: p, target: outMd.target, kind: 'markdown' }); }
        const jp = stageFile('out.json', JSON.stringify(d)); files.push({ tmp: jp, target: outJson.target, kind: 'json' });
        // the JSON is committed LAST: its presence means the Markdown (if requested) is already complete
        for (const f of files) { commit(f.tmp, f.target, !!req.overwrite); const st = fs.statSync(f.target); outputs[f.kind] = { path: f.target, bytes: st.size, sha256: crypto.createHash('sha256').update(fs.readFileSync(f.target)).digest('hex') }; }
      } catch (err) {
        if (outputs.markdown && !outputs.json) { try { fs.unlinkSync(outMd.target); } catch { /* best effort */ } }
        throw err instanceof JobError ? err : new JobError('output_write_failed', 'The output could not be written.', err);
      }
      void partialAllowed;
      return { summary, outputs };
    }
  } catch (e) {
    return await fail(e);
  } finally {
    clearTimeout(watchdog); clearTimeout(softTimer); clearInterval(heartbeat); clearInterval(sampler);
    hooks.signal?.removeEventListener?.('abort', onExternalAbort);
    if (stageDir) { try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { log('warn', 'staging folder could not be removed'); } }
  }
}

/** The small state a page-range run hands to the NEXT range: OCR language memory and the font-size histograms. Written atomically; the next run reads it with --carry-in. */
function writeCarry(target, doc) {
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify({ v: 1, afterPage: doc.batch.pageEnd, sourceSha256: doc.source?.sha256 ?? null, languageMemory: doc.batch.ocrContext?.languageMemory ?? [], sizeHistogram: doc.batch.sizeHistogram ?? { text: [], ocr: [] } }));
    commit(tmp, target, true);
  } catch (e) { try { fs.unlinkSync(tmp); } catch { /* ignore */ } throw new JobError('output_write_failed', 'The carry file could not be written.', e); }
}

/** Turns the engine's own progress events into job progress: what is really done, never an estimate of time. */
function makeTracker(emit) {
  const s = { stage: 'validating_pdf', total: null, limit: null, done: new Set(), current: null, method: null, warnings: new Map(), ocrPages: 0, tables: new Map() };
  const warningCount = () => [...s.warnings.values()].reduce((a, b) => a + b, 0);
  const snapshot = () => ({ stage: s.stage, totalPages: s.total, processedPages: s.done.size, currentPage: s.current, method: s.method, warningCount: warningCount(), tablesFound: [...s.tables.values()].reduce((a, b) => a + b, 0) });
  const percent = () => (s.stage === 'completed' ? 100 : s.limit ? Math.min(99, Math.floor((s.done.size / s.limit) * 100)) : 0);
  let last = '';
  const publish = () => { const body = { ...snapshot(), percent: percent() }, key = JSON.stringify(body); if (key === last) return; last = key; emit('progress', body); }; // identical consecutive states are not repeated
  return {
    snapshot, percent,
    stage(name) { s.stage = name; publish(); },
    fromEngine(e) {
      if (e.stage === 'opening') { s.stage = 'analyzing_pages'; publish(); }
      else if (e.stage === 'opened') { s.total = e.total; s.limit = e.limit; s.stage = 'analyzing_pages'; publish(); }
      else if (e.stage === 'page') {
        if (s.done.has(e.page)) return; // its OCR already finished (the page event can arrive after it)
        s.current = e.page; s.warnings.set(e.page, e.warnings ?? 0); s.tables.set(e.page, e.tables ?? 0);
        const needsOcr = !!(e.route && (e.route.full || e.route.regions)) && e.pageStatus === 'ok';
        s.method = e.notProcessed ? 'not_processed' : e.pageStatus === 'failed' ? 'failed' : needsOcr ? (e.route.full ? 'ocr_pending' : 'text_layer+ocr_regions_pending') : 'text_layer';
        if (!needsOcr && !e.notProcessed) s.done.add(e.page);
        s.stage = needsOcr ? 'performing_ocr' : 'extracting_text'; publish();
      } else if (e.stage === 'ocr') {
        s.current = e.page; s.done.add(e.page); if (!e.cancelled) { s.ocrPages++; s.method = e.method ?? 'ocr'; s.warnings.set(e.page, e.warnings ?? s.warnings.get(e.page) ?? 0); s.tables.set(e.page, e.tables ?? s.tables.get(e.page) ?? 0); }
        s.stage = e.method === 'text_layer+ocr' ? 'verifying_text_layers' : 'performing_ocr'; publish();
      } else if (e.stage === 'verifying') { s.stage = 'verifying_text_layers'; publish(); }
      else if (e.stage === 'finalizing') { s.stage = 'finalizing_output'; publish(); }
    },
  };
}
