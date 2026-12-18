#!/usr/bin/env node
// PDF engine command line. Laravel (or any caller on the same machine) runs:
//   node bin/pdf-engine.mjs extract --input in.pdf --output out.json [--markdown out.md] --job-id J1 ...
// stdout carries ONLY newline-delimited JSON events (one object per line; the last line is `result` or `error`). Diagnostics go to stderr.
// Passwords are never accepted as arguments: use --password-env, --password-file or --password-stdin. See docs/CLI.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';

// Keep the real stdout for events, and send everything else that tries to print on stdout (tesseract.js worker threads print progress lines)
// to the diagnostic channel, so a JSON parser on the other side never meets a stray line.
const realWrite = process.stdout.write.bind(process.stdout);
let diagLevel = 'info';
const diag = (level, msg, fields = {}) => {
  if (diagLevel === 'quiet' || (level === 'debug' && diagLevel !== 'debug')) return;
  try { process.stderr.write(JSON.stringify({ level, msg, ...fields }) + '\n'); } catch { /* stderr closed */ }
};
process.stdout.write = (chunk, enc, cb) => { if (diagLevel === 'debug') diag('debug', 'engine-output', { text: String(chunk).trim().slice(0, 300) }); if (typeof enc === 'function') enc(); else if (typeof cb === 'function') cb(); return true; };

const { runJob, JOB_DEFAULTS, JOB_VERSION } = await import('../src/job/run-job.mjs');
const { JobError, classify, ERROR_CODES, EXIT } = await import('../src/job/errors.mjs');
const { checkInput, checkOutput, commit } = await import('../src/job/paths.mjs');
const { ENGINE, SCHEMA } = await import('../src/extract/constants.mjs');

const USAGE = `pdf-engine ${ENGINE.version} (schema ${SCHEMA.version}, job interface ${JOB_VERSION})

  node bin/pdf-engine.mjs extract --input <file.pdf> --output <file.json> [options]
  node bin/pdf-engine.mjs merge --batch <a.json> --batch <b.json> ... --output <file.json> [--markdown <file.md>] [--overwrite]
                                          joins page-range outputs of one PDF into the document a whole-PDF run produces
  node bin/pdf-engine.mjs pages --input <file.pdf>          page count, read without loading the file whole
  node bin/pdf-engine.mjs describe          print the contract (exit codes, error codes, stages) as JSON

Required:   --input <path>   --output <path ending .json>
Optional:   --markdown <path ending .md>      --file-name <original name>      --job-id <id>
            --language auto|hi|gu|en|hi,en     (default auto: detected from the script on each page)
            --page-start N --page-end N   extract only these pages (1-based, inclusive); page numbers in the output stay those of the whole PDF.
                                          A range run skips document-level passes (headers, titles, continuations): merge the ranges to finish.
            --carry-in <file.json> --carry-out <file.json>   (page-range runs) read / write the small state handed from one range to the next
                                          (OCR language memory, font-size histograms) so ranges run one after another read exactly like one run
            --input-mode path|memory   path (default): pdf.js reads the file in ranges; memory: load it whole
            --max-bytes N  --max-pages N  --page-limit-mode reject|truncate   (default reject)
            --page-timeout-ms N  --doc-timeout-ms N
            --ocr-mode smart|auto|verify|force|off (default smart)   --latin-policy sample|suspicious|all|off   --ocr-concurrency 1-4
            --password-env NAME | --password-file <path> | --password-stdin      (never a password argument)
            --cancel-file <path>    cancel when this file appears        --partial-on-abort    write partial output when cancelled or timed out
            --allowed-root <dir>    (repeatable; also PDF_ENGINE_ALLOWED_ROOTS) input and output must be inside
            --overwrite             replace existing output files (default: refuse)
            --error-file <path.json>   also write the error object to a file
            --config <file.json>    defaults for the options above (no passwords)
            --progress ndjson|none  --heartbeat-ms N  --log-level quiet|info|debug
Exit codes: 0 completed, 10 partial, 2 usage, 3 invalid input, 4 cancelled, 5 timeout, 6 output error, 1 unexpected.`;

const OPTS = {
  input: { type: 'string' }, output: { type: 'string' }, markdown: { type: 'string' }, 'file-name': { type: 'string' }, 'job-id': { type: 'string' },
  language: { type: 'string' }, config: { type: 'string' },
  'input-mode': { type: 'string' }, 'carry-in': { type: 'string' }, 'carry-out': { type: 'string' }, batch: { type: 'string', multiple: true }, 'page-start': { type: 'string' }, 'page-end': { type: 'string' }, 'max-bytes': { type: 'string' }, 'max-pages': { type: 'string' }, 'page-limit-mode': { type: 'string' }, 'page-timeout-ms': { type: 'string' }, 'doc-timeout-ms': { type: 'string' },
  'ocr-mode': { type: 'string' }, 'latin-policy': { type: 'string' }, 'ocr-concurrency': { type: 'string' },
  'password-env': { type: 'string' }, 'password-file': { type: 'string' }, 'password-stdin': { type: 'boolean' },
  'cancel-file': { type: 'string' }, 'partial-on-abort': { type: 'boolean' }, 'allowed-root': { type: 'string', multiple: true }, overwrite: { type: 'boolean' },
  'error-file': { type: 'string' }, progress: { type: 'string' }, 'heartbeat-ms': { type: 'string' }, 'log-level': { type: 'string' },
  help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
};

const num = (name, v) => { if (v === undefined) return undefined; const n = Number(v); if (!Number.isFinite(n) || n <= 0) throw new JobError('invalid_args', `--${name} must be a positive number.`); return n; };
const CONFIG_KEYS = new Set(['language', 'limits', 'ocr', 'pageLimitMode', 'heartbeatMs', 'partialOnAbort']);

function readConfig(file) {
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')); } catch { throw new JobError('invalid_args', 'The config file cannot be read as JSON.'); }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new JobError('invalid_args', 'The config file must hold a JSON object.');
  for (const k of Object.keys(cfg)) if (!CONFIG_KEYS.has(k)) throw new JobError('invalid_args', `The config file has an unsupported key "${k}" (passwords and paths are not allowed there).`);
  return cfg;
}

async function readPassword(v) {
  // The secret is read once, held in memory only, and removed from the environment so child code cannot see it.
  if (v['password-file']) { try { return fs.readFileSync(path.resolve(v['password-file']), 'utf8').replace(/\r?\n$/, ''); } catch { throw new JobError('invalid_args', 'The password file cannot be read.'); } }
  if (v['password-stdin']) { const chunks = []; for await (const c of process.stdin) chunks.push(c); return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, ''); }
  const name = v['password-env'] ?? (process.env.PDF_ENGINE_PASSWORD !== undefined ? 'PDF_ENGINE_PASSWORD' : null);
  if (name) { const p = process.env[name]; delete process.env[name]; return p === undefined ? undefined : p; }
  return undefined;
}

const emitLine = (obj) => new Promise((resolve) => { realWrite(JSON.stringify(obj) + '\n', () => resolve()); });
const finish = async (code) => { await new Promise((r) => setImmediate(r)); process.exit(code); };

/** Page count of a PDF, read in ranges (the file is not loaded whole). Prints {"pages":N}. */
async function pagesCommand(v) {
  try {
    if (!v.input) throw new JobError('invalid_args', 'pages needs --input.');
    const roots = [...(v['allowed-root'] ?? []), ...(process.env.PDF_ENGINE_ALLOWED_ROOTS ? process.env.PDF_ENGINE_ALLOWED_ROOTS.split(path.delimiter).filter(Boolean) : [])];
    const input = checkInput(v.input, { roots, maxBytes: 2 * 1024 ** 3 });
    const { pageCount } = await import('../src/extract/index.mjs');
    const n = await pageCount(input.real);
    await emitLine({ v: JOB_VERSION, type: 'result', outcome: 'completed', exitCode: 0, pages: n });
    return finish(0);
  } catch (e) { const err = classify(e); await emitLine({ v: JOB_VERSION, type: 'error', outcome: 'failed', exitCode: err.exitCode, error: err }); return finish(err.exitCode); }
}

async function mergeCommand(v) {
  const fail = async (e) => { const err = classify(e); await emitLine({ v: JOB_VERSION, type: 'error', outcome: 'failed', exitCode: err.exitCode, error: err }); return finish(err.exitCode); };
  try {
    const files = v.batch ?? [];
    if (!files.length || !v.output) throw new JobError('invalid_args', 'merge needs at least one --batch and an --output.');
    const roots = [...(v['allowed-root'] ?? []), ...(process.env.PDF_ENGINE_ALLOWED_ROOTS ? process.env.PDF_ENGINE_ALLOWED_ROOTS.split(path.delimiter).filter(Boolean) : [])];
    const outJson = checkOutput(v.output, { roots, overwrite: !!v.overwrite, ext: '.json', label: 'JSON' });
    const outMd = v.markdown ? checkOutput(v.markdown, { roots, overwrite: !!v.overwrite, ext: '.md', label: 'Markdown' }) : null;
    const { mergeBatchDocuments, toMarkdown } = await import('../src/extract/index.mjs');
    let docs;
    try { docs = files.map((p) => JSON.parse(fs.readFileSync(checkInput(p, { roots, maxBytes: 2 * 1024 ** 3 }).real, 'utf8'))); } catch { throw new JobError('input_unreadable', 'A batch file cannot be read as JSON.'); }
    let merged;
    try { merged = mergeBatchDocuments(docs); } catch (e) { throw new JobError('invalid_args', String(e?.message ?? 'The batches cannot be merged.')); }
    docs = null;
    const jobId = v['job-id'] ?? crypto.randomUUID();
    const partialStatus = merged.status === 'partial' || merged.status === 'completed_needs_ocr';
    const integ = merged.integrity;
    merged.job = { id: jobId, outcome: partialStatus ? 'partial' : 'completed', exitCode: partialStatus ? EXIT.PARTIAL : EXIT.OK, complete: true, technicalStatus: merged.status, contentVerified: integ?.level === 'verified', verification: { level: integ?.level ?? 'not_assessed', fullyVerified: !!integ?.fullyVerified, reviewRequiredPages: integ?.pages?.review_required?.length ?? 0, reviewRegions: integ?.reviewRegions?.length ?? 0, unresolved: integ?.unresolved?.length ?? 0, notProcessedPages: merged.stats?.notProcessedPages?.length ?? 0 }, retryable: false, finishedAt: new Date().toISOString(), resources: { merged: true }, interface: { name: 'pdf-engine-job', version: JOB_VERSION } };
    const tmps = [];
    try {
      if (outMd) { const p = path.join(outMd.dir, `.merge-${process.pid}.md.tmp`); fs.writeFileSync(p, toMarkdown(merged)); tmps.push(p); commit(p, outMd.target, !!v.overwrite); }
      const p = path.join(outJson.dir, `.merge-${process.pid}.json.tmp`); fs.writeFileSync(p, JSON.stringify(merged)); tmps.push(p); commit(p, outJson.target, !!v.overwrite);
    } catch (e) { for (const t of tmps) { try { fs.unlinkSync(t); } catch { /* already moved */ } } throw e instanceof JobError ? e : new JobError('output_write_failed', 'The merged output could not be written.', e); }
    const fileInfo = (p) => { const b = fs.readFileSync(p); return { path: p, bytes: b.length, sha256: crypto.createHash('sha256').update(b).digest('hex') }; };
    await emitLine({ v: JOB_VERSION, type: 'result', jobId, outcome: merged.job.outcome, exitCode: merged.job.exitCode, technicalStatus: merged.status, contentVerified: merged.job.contentVerified, verification: merged.job.verification, stats: merged.stats, outputs: { json: fileInfo(outJson.target), ...(outMd ? { markdown: fileInfo(outMd.target) } : {}) }, retryable: false });
    return finish(merged.job.exitCode);
  } catch (e) { return fail(e); }
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0] && !argv[0].startsWith('-') ? argv.shift() : 'extract';
  if (command === 'describe') {
    await emitLine({ interface: { name: 'pdf-engine-job', version: JOB_VERSION }, engine: ENGINE, schema: SCHEMA, exitCodes: EXIT, errorCodes: ERROR_CODES, stages: ['validating_pdf', 'analyzing_pages', 'extracting_text', 'performing_ocr', 'verifying_text_layers', 'finalizing_output', 'completed', 'failed', 'cancelled'], defaults: JOB_DEFAULTS });
    return finish(0);
  }
  let v;
  try { v = parseArgs({ args: argv, options: OPTS, allowPositionals: false, strict: true }).values; }
  catch (e) { // never echo the offending argument: it could be a password someone typed by mistake
    diag('error', 'invalid command line', { reason: String(e.code ?? 'ERR_PARSE_ARGS') });
    process.stderr.write(USAGE + '\n');
    await emitLine({ v: JOB_VERSION, type: 'error', outcome: 'failed', exitCode: EXIT.USAGE, error: { ...classify(new JobError('invalid_args', 'Invalid command line. See usage on stderr.')) } });
    return finish(EXIT.USAGE);
  }
  if (v.help) { process.stderr.write(USAGE + '\n'); return finish(0); }
  if (v.version) { await emitLine({ engine: ENGINE, schema: SCHEMA, interface: { name: 'pdf-engine-job', version: JOB_VERSION } }); return finish(0); }
  if (command === 'merge') return mergeCommand(v);
  if (command === 'pages') return pagesCommand(v);
  if (command !== 'extract') { await emitLine({ v: JOB_VERSION, type: 'error', outcome: 'failed', exitCode: EXIT.USAGE, error: classify(new JobError('invalid_args', 'Unknown command.')) }); return finish(EXIT.USAGE); }
  if (v['log-level']) { if (!['quiet', 'info', 'debug'].includes(v['log-level'])) { await emitLine({ v: JOB_VERSION, type: 'error', outcome: 'failed', exitCode: EXIT.USAGE, error: classify(new JobError('invalid_args', '--log-level must be quiet, info or debug.')) }); return finish(EXIT.USAGE); } diagLevel = v['log-level']; }

  const jobId = v['job-id'];
  let req;
  try {
    const cfg = v.config ? readConfig(v.config) : {};
    const limits = { ...(cfg.limits ?? {}) };
    const set = (k, val) => { if (val !== undefined) limits[k] = val; };
    set('maxBytes', num('max-bytes', v['max-bytes'])); set('maxPages', num('max-pages', v['max-pages'])); set('pageTimeoutMs', num('page-timeout-ms', v['page-timeout-ms'])); set('docTimeoutMs', num('doc-timeout-ms', v['doc-timeout-ms']));
    const ocr = { ...(cfg.ocr ?? {}) };
    if (v['ocr-mode']) { if (!['smart', 'auto', 'verify', 'force', 'off'].includes(v['ocr-mode'])) throw new JobError('invalid_args', '--ocr-mode must be smart, auto, verify, force or off.'); ocr.mode = v['ocr-mode']; }
    if (v['latin-policy']) { if (!['sample', 'suspicious', 'all', 'off'].includes(v['latin-policy'])) throw new JobError('invalid_args', '--latin-policy must be sample, suspicious, all or off.'); ocr.latinVerification = { ...(ocr.latinVerification ?? {}), policy: v['latin-policy'] }; }
    if (v['ocr-concurrency']) { const c = num('ocr-concurrency', v['ocr-concurrency']); if (!Number.isInteger(c) || c > 4) throw new JobError('invalid_args', '--ocr-concurrency must be a whole number from 1 to 4.'); ocr.concurrency = c; }
    let pageRange;
    if (v['page-start'] !== undefined || v['page-end'] !== undefined) {
      if (v['page-start'] === undefined || v['page-end'] === undefined) throw new JobError('invalid_args', '--page-start and --page-end go together.');
      const s0 = num('page-start', v['page-start']), e0 = num('page-end', v['page-end']);
      if (!Number.isInteger(s0) || !Number.isInteger(e0) || e0 < s0) throw new JobError('invalid_args', '--page-start and --page-end must be whole numbers with start <= end.');
      pageRange = { start: s0, end: e0 };
    }
    let carryIn;
    if (v['carry-in']) {
      try { carryIn = JSON.parse(fs.readFileSync(checkInput(v['carry-in'], { roots: [...(v['allowed-root'] ?? [])], maxBytes: 16 * 1024 * 1024 }).real, 'utf8')); } catch (e) { throw e instanceof JobError ? e : new JobError('invalid_args', 'The carry-in file cannot be read as JSON.'); }
      if (!carryIn || typeof carryIn !== 'object' || Array.isArray(carryIn)) throw new JobError('invalid_args', 'The carry-in file must hold a JSON object.');
    }
    if (v.input === undefined || v.output === undefined) throw new JobError('invalid_args', '--input and --output are required.');
    const roots = [...(v['allowed-root'] ?? []), ...(process.env.PDF_ENGINE_ALLOWED_ROOTS ? process.env.PDF_ENGINE_ALLOWED_ROOTS.split(path.delimiter).filter(Boolean) : [])];
    const errorOut = v['error-file'] ? checkOutput(v['error-file'], { roots, overwrite: !!v.overwrite, ext: '.json', label: 'error' }) : null;
    req = {
      jobId, input: v.input, output: v.output, markdown: v.markdown, fileName: v['file-name'], language: v.language ?? cfg.language, limits, ocr, pageRange, inputMode: v['input-mode'], carryIn, carryOut: v['carry-out'] ? path.resolve(v['carry-out']) : undefined,
      pageLimitMode: v['page-limit-mode'] ?? cfg.pageLimitMode, overwrite: !!v.overwrite, allowedRoots: roots, partialOnAbort: !!(v['partial-on-abort'] ?? cfg.partialOnAbort),
      heartbeatMs: num('heartbeat-ms', v['heartbeat-ms']) ?? cfg.heartbeatMs, errorFile: errorOut?.target,
    };
    req.password = await readPassword(v);
  } catch (e) {
    const err = classify(e);
    await emitLine({ v: JOB_VERSION, type: 'error', jobId, outcome: 'failed', exitCode: err.exitCode, error: err });
    return finish(err.exitCode);
  }

  // cancellation: SIGINT/SIGTERM (a second signal exits at once) and an optional cancel file for callers that cannot send signals (Windows)
  const ac = new AbortController();
  let signals = 0;
  const onSignal = (name) => () => { signals++; diag('info', 'signal received', { signal: name }); if (signals === 1) ac.abort(); else process.exit(EXIT.CANCELLED); };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK']) { try { process.on(s, onSignal(s)); } catch { /* not available on this platform */ } }
  let cancelTimer = null;
  if (v['cancel-file']) { const cf = path.resolve(v['cancel-file']); cancelTimer = setInterval(() => { if (fs.existsSync(cf)) ac.abort(); }, 300); }

  const quietProgress = v.progress === 'none';
  const result = await runJob(req, {
    signal: ac.signal,
    log: diag,
    onEvent: (e) => { if (quietProgress && (e.type === 'progress' || e.type === 'heartbeat')) return; realWrite(JSON.stringify(e) + '\n'); },
  });
  clearInterval(cancelTimer);
  if (req.errorFile && result.error) {
    const tmp = `${req.errorFile}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmp, JSON.stringify({ v: JOB_VERSION, jobId, outcome: result.outcome, exitCode: result.exitCode, error: result.error }));
      commit(tmp, req.errorFile, !!v.overwrite);
    } catch {
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
      diag('warn', 'error file could not be written');
    }
  }
  await new Promise((r) => setImmediate(r));
  return finish(result.exitCode);
}

main().catch(async (e) => {
  diag('error', 'unexpected failure', { name: e?.name });
  await emitLine({ v: JOB_VERSION, type: 'error', outcome: 'failed', exitCode: EXIT.UNEXPECTED, error: classify(e) });
  await finish(EXIT.UNEXPECTED);
});
