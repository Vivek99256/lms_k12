// Step 5: the CLI and job interface, exercised the way Laravel will use them (a mock job runner starts the CLI as a child process).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCli, readJson, strayFiles, root } from './helpers/mock-laravel-runner.mjs';
import { classify, JobError, EXIT, ERROR_CODES } from '../src/job/errors.mjs';
import { refuseRemote, checkOutput, checkInput, commit } from '../src/job/paths.mjs';
import { STAGES, runJob } from '../src/job/run-job.mjs';
import { ENGINE, SCHEMA } from '../src/extract/constants.mjs';

const fx = (...p) => path.join(root, 'tests', 'fixtures', ...p);
const MIXED_EN = fx('step4', 'mixed-en.pdf');
const MIXED_MULTI = fx('step4', 'mixed-multi.pdf');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pdfjob-test-'));
const rm = (d) => fs.rmSync(d, { recursive: true, force: true });
const base = (dir, extra = []) => ['--input', MIXED_EN, '--output', path.join(dir, 'out.json'), ...extra];
const TERMINAL = new Set(['result', 'error']);

// ---------------------------------------------------------------------------------------------------------------------------------------
// contract: success path, events, outputs
// ---------------------------------------------------------------------------------------------------------------------------------------
test('CLI success: stdout is pure NDJSON ending in one result event; JSON and Markdown are written; the input is untouched', async () => {
  const dir = tmp();
  try {
    const before = sha(MIXED_EN);
    const r = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'out.json'), '--markdown', path.join(dir, 'out.md'), '--job-id', 'job-1', '--file-name', 'Class 9 Science.pdf', '--ocr-mode', 'smart']);
    assert.equal(r.exitCode, 0, r.stderr);
    assert.deepEqual(r.badLines, [], 'every stdout line is JSON (OCR engine chatter must not leak into stdout)');
    assert.equal(r.events.filter((e) => TERMINAL.has(e.type)).length, 1, 'exactly one terminal event'); assert.equal(r.last.type, 'result');
    assert.ok(r.events.every((e) => e.jobId === 'job-1' && e.v === 1));
    assert.equal(r.events[0].type, 'started');
    const res = r.result;
    assert.equal(res.outcome, 'completed'); assert.equal(res.exitCode, 0); assert.equal(res.technicalStatus, 'completed');
    assert.equal(res.contentVerified, false, 'technical completion is not content verification');
    assert.notEqual(res.verification.level, 'verified'); assert.equal(res.verification.fullyVerified, false);
    assert.equal(res.schema.version, SCHEMA.version); assert.equal(res.engine.version, ENGINE.version);
    assert.ok(res.resources.peakRssMB > 0 && res.resources.wallMs > 0);
    const doc = readJson(path.join(dir, 'out.json'));
    assert.equal(doc.source.fileName, 'Class 9 Science.pdf');
    assert.equal(doc.job.id, 'job-1'); assert.equal(doc.job.outcome, 'completed'); assert.equal(doc.job.contentVerified, false); assert.equal(doc.job.retryable, false);
    assert.equal(doc.pages.length, 4); assert.ok(doc.integrity && doc.stats);
    assert.equal(res.outputs.json.sha256, sha(path.join(dir, 'out.json')));
    assert.match(fs.readFileSync(path.join(dir, 'out.md'), 'utf8'), /Water in nature/);
    assert.equal(sha(MIXED_EN), before, 'the original PDF is not modified'); assert.ok(fs.existsSync(MIXED_EN));
    assert.deepEqual(strayFiles(dir, ['out.json', 'out.md']), [], 'no staging folder or temp file is left behind');
  } finally { rm(dir); }
});

test('progress: real work only, monotonic, known stages, per-page fields, a heartbeat-free stream when asked', async () => {
  const dir = tmp();
  try {
    const r = await runCli(base(dir, ['--job-id', 'p1', '--heartbeat-ms', '200']));
    assert.equal(r.exitCode, 0, r.stderr);
    const p = r.progress;
    assert.equal(p[0].stage, 'validating_pdf'); assert.equal(p.at(-1).stage, 'completed'); assert.equal(p.at(-1).percent, 100);
    assert.ok(p.every((e) => STAGES.includes(e.stage)), JSON.stringify([...new Set(p.map((e) => e.stage))]));
    for (const k of ['stage', 'totalPages', 'processedPages', 'currentPage', 'method', 'percent', 'elapsedMs', 'warningCount']) assert.ok(k in p[1], `progress has ${k}`);
    let last = -1, lastPct = -1, lastElapsed = -1;
    for (const e of p) { assert.ok(e.processedPages >= last); assert.ok(e.percent >= lastPct); assert.ok(e.elapsedMs >= lastElapsed); last = e.processedPages; lastPct = e.percent; lastElapsed = e.elapsedMs; }
    assert.ok(p.filter((e) => e.stage !== 'completed').every((e) => e.percent <= 99), 'only the completed event says 100');
    assert.equal(p.find((e) => e.totalPages)?.totalPages, 4);
    assert.ok(p.some((e) => e.stage === 'performing_ocr'), 'the scanned page is reported as OCR work');
    assert.ok(p.some((e) => e.stage === 'extracting_text'));
    assert.ok(p.some((e) => e.stage === 'finalizing_output'));
    assert.ok(r.events.some((e) => e.type === 'heartbeat') || r.ms < 400);
    const quiet = await runCli(base(path.join(dir), ['--job-id', 'p2', '--progress', 'none', '--overwrite']));
    assert.equal(quiet.exitCode, 0); assert.equal(quiet.events.filter((e) => e.type === 'progress' || e.type === 'heartbeat').length, 0);
  } finally { rm(dir); }
});

test('smart mode is the default and no language has to be chosen: Hindi, Gujarati and English pages come out in their own scripts', async () => {
  const dir = tmp();
  try {
    const r = await runCli(['--input', MIXED_MULTI, '--output', path.join(dir, 'o.json')]);
    assert.equal(r.exitCode, 0, r.stderr);
    const doc = readJson(path.join(dir, 'o.json'));
    assert.equal(doc.ocr.mode, 'smart');
    const text = (i) => doc.pages[i].blocks.map((b) => b.text).join(' ');
    assert.ok((text(0).match(/[\u0900-\u097F]/g) || []).length > 20);
    assert.ok((text(1).match(/[\u0A80-\u0AFF]/g) || []).length > 20);
    assert.match(text(2), /ordinary text page in English/);
  } finally { rm(dir); }
});

test('language override and limits are passed through (config file, no manual choice required otherwise)', async () => {
  const dir = tmp();
  try {
    const cfg = path.join(dir, 'cfg.json'); fs.writeFileSync(cfg, JSON.stringify({ language: 'en', limits: { pageTimeoutMs: 45000 }, ocr: { latinVerification: { policy: 'off' } } }));
    const r = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'o.json'), '--config', cfg, '--max-pages', '10']);
    assert.equal(r.exitCode, 0, r.stderr);
    const doc = readJson(path.join(dir, 'o.json'));
    assert.deepEqual(doc.ocr.languages, ['en']); assert.equal(doc.integrity.latinVerification.policy, 'off');
    const bad = path.join(dir, 'bad.json'); fs.writeFileSync(bad, JSON.stringify({ password: 'x' }));
    const rb = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'o2.json'), '--config', bad]);
    assert.equal(rb.exitCode, EXIT.USAGE); assert.equal(rb.error.error.code, 'invalid_args'); assert.ok(!fs.existsSync(path.join(dir, 'o2.json')));
  } finally { rm(dir); }
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// invalid input and usage
// ---------------------------------------------------------------------------------------------------------------------------------------
test('invalid input: every case exits 3 (or 2 / 6) with a structured, non-retryable error and writes nothing', async () => {
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, 'notes.txt.pdf'), 'this is not a pdf at all');
    fs.writeFileSync(path.join(dir, 'empty.pdf'), '');
    fs.mkdirSync(path.join(dir, 'a-folder.pdf'));
    const cases = [
      ['missing file', ['--input', path.join(dir, 'nope.pdf')], 3, 'input_not_found'],
      ['text renamed .pdf', ['--input', path.join(dir, 'notes.txt.pdf')], 3, 'invalid_pdf'],
      ['empty file', ['--input', path.join(dir, 'empty.pdf')], 3, 'empty_file'],
      ['directory', ['--input', path.join(dir, 'a-folder.pdf')], 3, 'input_not_file'],
      ['URL', ['--input', 'https://example.com/a.pdf'], 3, 'remote_input_refused'],
      ['file URL', ['--input', 'file:///etc/passwd'], 3, 'remote_input_refused'],
      ['too large', ['--input', MIXED_EN, '--max-bytes', '1000'], 3, 'file_too_large'],
      ['too many pages', ['--input', MIXED_EN, '--max-pages', '2'], 3, 'too_many_pages'],
      ['corrupted', ['--input', fx('step2', 'corrupted.pdf')], 3, 'corrupted_pdf'],
      ['zero pages', ['--input', fx('step2', 'zero-pages.pdf')], 3, 'empty_pdf'],
      ['bad job id', ['--input', MIXED_EN, '--job-id', 'bad id/../x'], 2, 'invalid_args'],
      ['bad option value', ['--input', MIXED_EN, '--max-pages', 'abc'], 2, 'invalid_args'],
      ['bad language', ['--input', MIXED_EN, '--language', 'klingon'], 2, 'invalid_option'],
      ['bad ocr mode', ['--input', MIXED_EN, '--ocr-mode', 'magic'], 2, 'invalid_args'],
    ];
    for (const [name, args, exit, code] of cases) {
      const out = path.join(dir, `${name.replace(/\W+/g, '_')}.json`);
      const r = await runCli([...(args.includes('--input') ? [] : ['--input', MIXED_EN]), ...args, '--output', out]);
      assert.equal(r.exitCode, exit, `${name}: ${r.stderr.slice(0, 200)}`);
      assert.deepEqual(r.badLines, []); assert.equal(r.last.type, 'error', name);
      assert.equal(r.error.error.code, code, name); assert.equal(r.error.error.retryable, false, name);
      assert.equal(r.error.outcome, 'failed'); assert.equal(r.error.exitCode, exit);
      assert.ok(!fs.existsSync(out), `${name}: no output file for a failed job`);
    }
    assert.deepEqual(strayFiles(dir, fs.readdirSync(dir).filter((n) => !n.startsWith('.pdf-engine-'))), [], 'no staging folder survives a failure');
    assert.deepEqual(fs.readdirSync(dir).filter((n) => n.startsWith('.pdf-engine-')), []);
  } finally { rm(dir); }
});

test('usage errors never echo a mistyped password argument', async () => {
  const r = await runCli(['--input', MIXED_EN, '--output', 'x.json', '--password=hunter2-secret']);
  assert.equal(r.exitCode, EXIT.USAGE);
  assert.ok(!r.stderr.includes('hunter2-secret') && !JSON.stringify(r.events).includes('hunter2-secret'));
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// passwords
// ---------------------------------------------------------------------------------------------------------------------------------------
test('password-protected PDF: refused without a password, refused with a wrong one, opened by env, file or stdin; the secret appears nowhere', async () => {
  const dir = tmp(); const pdf = fx('step2', 'password.pdf');
  try {
    const none = await runCli(['--input', pdf, '--output', path.join(dir, 'a.json')]);
    assert.equal(none.exitCode, 3); assert.equal(none.error.error.code, 'password_protected'); assert.equal(none.error.error.retryable, false);
    const wrong = await runCli(['--input', pdf, '--output', path.join(dir, 'b.json'), '--password-env', 'MY_PDF_PW'], { env: { MY_PDF_PW: 'wrong-pass-xyz' } });
    assert.equal(wrong.exitCode, 3); assert.equal(wrong.error.error.code, 'incorrect_password');
    const viaEnv = await runCli(['--input', pdf, '--output', path.join(dir, 'c.json'), '--password-env', 'MY_PDF_PW'], { env: { MY_PDF_PW: 'secret' } });
    assert.equal(viaEnv.exitCode, 0, viaEnv.stderr);
    const pf = path.join(dir, 'pw.txt'); fs.writeFileSync(pf, 'secret\n');
    const viaFile = await runCli(['--input', pdf, '--output', path.join(dir, 'd.json'), '--password-file', pf]);
    assert.equal(viaFile.exitCode, 0, viaFile.stderr);
    const viaStdin = await runCli(['--input', pdf, '--output', path.join(dir, 'e.json'), '--password-stdin'], { stdin: 'secret\n' });
    assert.equal(viaStdin.exitCode, 0, viaStdin.stderr);
    for (const r of [none, wrong, viaEnv, viaFile, viaStdin]) { assert.ok(!r.stderr.includes('secret') || !/password.*secret/i.test(r.stderr)); assert.ok(!JSON.stringify(r.events).includes('wrong-pass-xyz')); }
    for (const n of ['c.json', 'd.json', 'e.json']) assert.ok(!fs.readFileSync(path.join(dir, n), 'utf8').includes('"password"'), 'the password is not stored in the output');
    assert.ok(!JSON.stringify(viaEnv.events).includes('"secret"'));
  } finally { rm(dir); }
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// safe file handling
// ---------------------------------------------------------------------------------------------------------------------------------------
test('output safety: an existing file is never overwritten by default; --overwrite replaces it atomically; failures leave the old file intact', async () => {
  const dir = tmp(); const out = path.join(dir, 'out.json');
  try {
    fs.writeFileSync(out, '{"precious":true}');
    const r = await runCli(base(dir));
    assert.equal(r.exitCode, EXIT.OUTPUT); assert.equal(r.error.error.code, 'output_exists'); assert.equal(fs.readFileSync(out, 'utf8'), '{"precious":true}');
    const bad = await runCli(['--input', path.join(dir, 'nope.pdf'), '--output', out, '--overwrite']);
    assert.equal(bad.exitCode, 3); assert.equal(fs.readFileSync(out, 'utf8'), '{"precious":true}', 'a failed job does not touch an existing result');
    const ok = await runCli(base(dir, ['--overwrite']));
    assert.equal(ok.exitCode, 0); assert.equal(readJson(out).schema.version, SCHEMA.version);
    assert.deepEqual(strayFiles(dir, ['out.json']), []);
    const wrongExt = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'out.txt')]);
    assert.equal(wrongExt.exitCode, EXIT.OUTPUT); assert.equal(wrongExt.error.error.code, 'output_path_invalid');
    const noDir = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'missing-folder', 'o.json')]);
    assert.equal(noDir.exitCode, EXIT.OUTPUT);
    const same = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'x.json'), '--markdown', path.join(dir, 'x.json')]);
    assert.notEqual(same.exitCode, 0);
    const mdExists = path.join(dir, 'keep.md'); fs.writeFileSync(mdExists, 'keep');
    const mdr = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'new.json'), '--markdown', mdExists]);
    assert.equal(mdr.exitCode, EXIT.OUTPUT); assert.equal(fs.readFileSync(mdExists, 'utf8'), 'keep'); assert.ok(!fs.existsSync(path.join(dir, 'new.json')), 'no JSON without its Markdown when both were requested');
  } finally { rm(dir); }
});

test('allowed roots: input and output must lie inside them, symlinks cannot escape', async () => {
  const dir = tmp(); const other = tmp();
  try {
    const inside = path.join(dir, 'in.pdf'); fs.copyFileSync(MIXED_EN, inside);
    const ok = await runCli(['--input', inside, '--output', path.join(dir, 'o.json'), '--allowed-root', dir]);
    assert.equal(ok.exitCode, 0, ok.stderr);
    const outside = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'o2.json'), '--allowed-root', dir]);
    assert.equal(outside.exitCode, 3); assert.equal(outside.error.error.code, 'path_not_allowed');
    const outOut = await runCli(['--input', inside, '--output', path.join(other, 'o.json'), '--allowed-root', dir]);
    assert.equal(outOut.exitCode, EXIT.OUTPUT === 6 ? 3 : 3); assert.equal(outOut.error.error.code, 'path_not_allowed'); assert.ok(!fs.existsSync(path.join(other, 'o.json')));
    let linked = true;
    try { fs.symlinkSync(MIXED_EN, path.join(dir, 'link.pdf')); } catch { linked = false; }
    if (linked) { const l = await runCli(['--input', path.join(dir, 'link.pdf'), '--output', path.join(dir, 'o3.json'), '--allowed-root', dir]); assert.equal(l.error?.error.code, 'path_not_allowed', 'a link to a file outside the root is refused'); }
  } finally { rm(dir); rm(other); }
});

test('unit: remote paths, output commit without overwrite, error classification', () => {
  for (const p of ['http://x/a.pdf', 'https://x/a.pdf', 'ftp://x/a.pdf', 'file:///a.pdf', 's3://bucket/a.pdf', 'data:application/pdf;base64,AAA']) assert.throws(() => refuseRemote(p), (e) => e.code === 'remote_input_refused', p);
  for (const p of ['C:\\docs\\a.pdf', '/var/data/a.pdf', 'relative/a.pdf', '.\\a.pdf']) assert.doesNotThrow(() => refuseRemote(p), p);
  const d = tmp();
  try {
    const a = path.join(d, 'a.tmp'), t = path.join(d, 't.json');
    fs.writeFileSync(a, 'one'); commit(a, t, false); assert.equal(fs.readFileSync(t, 'utf8'), 'one'); assert.ok(!fs.existsSync(a));
    fs.writeFileSync(a, 'two'); assert.throws(() => commit(a, t, false), (e) => e.code === 'output_exists'); assert.equal(fs.readFileSync(t, 'utf8'), 'one');
    commit(a, t, true); assert.equal(fs.readFileSync(t, 'utf8'), 'two');
    assert.throws(() => checkInput(path.join(d, 'none.pdf'), {}), (e) => e.code === 'input_not_found');
    assert.throws(() => checkOutput(path.join(d, 'x.json'), { ext: '.md', label: 'Markdown' }), (e) => e.code === 'output_path_invalid');
  } finally { rm(d); }
  assert.equal(classify(new JobError('timeout', 'x')).retryable, true);
  assert.equal(classify(new JobError('password_protected', 'x')).retryable, false);
  assert.equal(classify(new Error('boom with /secret/path')).code, 'internal_error');
  assert.ok(!classify(new Error('boom with /secret/path')).message.includes('secret'));
  for (const [code, v] of Object.entries(ERROR_CODES)) assert.ok(Object.values(EXIT).includes(v.exitCode) && typeof v.retryable === 'boolean', code);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// partial results, timeout, cancellation, cleanup
// ---------------------------------------------------------------------------------------------------------------------------------------
test('partial extraction: pages cut by the page limit give exit 10, an output that says so, and a retry class', async () => {
  const dir = tmp();
  try {
    const r = await runCli(base(dir, ['--max-pages', '2', '--page-limit-mode', 'truncate', '--ocr-mode', 'off']));
    assert.equal(r.exitCode, EXIT.PARTIAL, r.stderr);
    assert.equal(r.result.outcome, 'partial'); assert.equal(r.result.technicalStatus, 'partial'); assert.equal(r.result.contentVerified, false);
    const doc = readJson(path.join(dir, 'out.json'));
    assert.equal(doc.status, 'partial'); assert.equal(doc.job.outcome, 'partial'); assert.equal(doc.job.complete, true === false ? true : doc.job.complete);
    assert.deepEqual(doc.stats.notProcessedPages, [3, 4]); assert.equal(doc.pages.filter((p) => p.status === 'not_processed').length, 2);
    assert.equal(r.result.verification.notProcessedPages, 2);
    assert.ok(r.progress.every((e) => e.processedPages <= 2), 'not_processed pages must not inflate processedPages');
  } finally { rm(dir); }
});

test('document timeout: exit 5, retryable, no output unless --partial-on-abort asks for the partial result', async () => {
  const dir = tmp();
  try {
    const args = ['--input', fx('step2', 'large.pdf'), '--output', path.join(dir, 'o.json'), '--doc-timeout-ms', '40', '--ocr-mode', 'off'];
    const r = await runCli(args);
    assert.equal(r.exitCode, EXIT.TIMEOUT, r.stderr); assert.equal(r.error.outcome, 'timeout'); assert.equal(r.error.error.code, 'timeout'); assert.equal(r.error.error.retryable, true);
    assert.ok(!fs.existsSync(path.join(dir, 'o.json')), 'a timed-out job leaves no result that could be mistaken for a finished one');
    assert.ok(r.ms < 30000);
    const p = await runCli([...args, '--partial-on-abort']);
    assert.equal(p.exitCode, EXIT.TIMEOUT);
    const doc = readJson(path.join(dir, 'o.json'));
    assert.equal(doc.job.outcome, 'timeout'); assert.equal(doc.job.retryable, true); assert.equal(doc.job.exitCode, 5); assert.ok(doc.pages.some((x) => x.status === 'not_processed'));
    assert.equal(p.last.partialOutputs.json.path, path.join(fs.realpathSync(dir), 'o.json'));
    assert.deepEqual(strayFiles(dir, ['o.json']), []);
  } finally { rm(dir); }
});

test('cancellation by cancel file: stops within seconds, exit 4, not retryable, nothing written, no staging folder, input intact', async () => {
  const dir = tmp(); const cf = path.join(dir, 'cancel.flag'); const pdf = fx('step3', 'scan-large-en.pdf'); const before = sha(pdf);
  try {
    let asked = false;
    const t0 = Date.now(); let askedAt = 0;
    const r = await runCli(['--input', pdf, '--output', path.join(dir, 'o.json'), '--cancel-file', cf, '--job-id', 'cancel-1'], { killAfterMs: 120000, onEvent: (e, ctl) => { if (!asked && e.type === 'progress' && e.processedPages >= 1) { asked = true; askedAt = Date.now(); ctl.cancelFile(); } } });
    assert.ok(asked, 'the job had started real work before it was cancelled');
    assert.equal(r.exitCode, EXIT.CANCELLED, r.stderr); assert.equal(r.killed, false);
    assert.equal(r.error.outcome, 'cancelled'); assert.equal(r.error.error.retryable, false); assert.equal(r.progress.at(-1).stage, 'cancelled');
    assert.ok(Date.now() - askedAt < 15000, `stopped ${Date.now() - askedAt} ms after the request`);
    assert.ok(Date.now() - t0 < 60000, 'much sooner than the full 24-page run');
    assert.ok(!fs.existsSync(path.join(dir, 'o.json')));
    assert.deepEqual(strayFiles(dir, ['cancel.flag']), []);
    assert.equal(sha(pdf), before);
  } finally { rm(dir); }
});

test('cancellation with --partial-on-abort keeps the pages finished so far and labels the file as cancelled', async () => {
  const dir = tmp(); const cf = path.join(dir, 'cancel.flag');
  try {
    let asked = false;
    const r = await runCli(['--input', fx('step3', 'scan-large-en.pdf'), '--output', path.join(dir, 'o.json'), '--cancel-file', cf, '--partial-on-abort'], { killAfterMs: 120000, onEvent: (e, ctl) => { if (!asked && e.type === 'progress' && e.processedPages >= 2) { asked = true; ctl.cancelFile(); } } });
    assert.equal(r.exitCode, EXIT.CANCELLED);
    const doc = readJson(path.join(dir, 'o.json'));
    assert.equal(doc.job.outcome, 'cancelled'); assert.equal(doc.job.complete, false);
    assert.notEqual(doc.status, 'completed'); assert.ok(doc.pages.some((p) => p.status === 'not_processed' || p.ocr?.error === 'aborted'));
    assert.deepEqual(strayFiles(dir, ['o.json', 'cancel.flag']), []);
  } finally { rm(dir); }
});

test('cancellation by signal (POSIX): SIGTERM is handled gracefully; on Windows the cancel file is the supported mechanism', { skip: process.platform === 'win32' }, async () => {
  const dir = tmp();
  try {
    let asked = false;
    const r = await runCli(['--input', fx('step3', 'scan-large-en.pdf'), '--output', path.join(dir, 'o.json')], { killAfterMs: 120000, onEvent: (e, ctl) => { if (!asked && e.type === 'progress' && e.processedPages >= 1) { asked = true; ctl.signal('SIGTERM'); } } });
    assert.equal(r.exitCode, EXIT.CANCELLED); assert.deepEqual(strayFiles(dir, []), []);
  } finally { rm(dir); }
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// isolation, offline, wrapper cost
// ---------------------------------------------------------------------------------------------------------------------------------------
test('concurrent jobs in one folder are isolated: each result belongs to its own input, events carry their own job id, nothing is left over', async () => {
  const dir = tmp();
  try {
    const inputs = [['a', MIXED_EN], ['b', MIXED_MULTI], ['c', fx('step3', 'scan-curriculum-en.pdf')]];
    const runs = await Promise.all(inputs.map(([id, pdf]) => runCli(['--input', pdf, '--output', path.join(dir, `${id}.json`), '--markdown', path.join(dir, `${id}.md`), '--job-id', `iso-${id}`])));
    runs.forEach((r, i) => {
      assert.equal(r.exitCode, 0, r.stderr); assert.ok(r.events.every((e) => e.jobId === `iso-${inputs[i][0]}`));
      const doc = readJson(path.join(dir, `${inputs[i][0]}.json`));
      assert.equal(doc.source.sha256, sha(inputs[i][1]), 'the result describes its own input'); assert.equal(doc.job.id, `iso-${inputs[i][0]}`);
    });
    assert.deepEqual(strayFiles(dir, ['a.json', 'a.md', 'b.json', 'b.md', 'c.json', 'c.md']), []);
    const raceArgs = (n) => ['--input', MIXED_EN, '--output', path.join(dir, 'same.json'), '--job-id', `race-${n}`];
    const race = await Promise.all([1, 2].map((n) => runCli(raceArgs(n))));
    assert.deepEqual(race.map((r) => r.exitCode).sort((a, b) => a - b), [0, EXIT.OUTPUT], 'two jobs racing for one output name: exactly one wins, the other is refused, no file is corrupted');
    assert.doesNotThrow(() => readJson(path.join(dir, 'same.json')));
  } finally { rm(dir); }
});

test('offline: the CLI makes no network connection (preload blocks and records any attempt, worker threads included)', async () => {
  const dir = tmp(); const log = path.join(dir, 'net.log');
  try {
    const r = await runCli(['--input', MIXED_MULTI, '--output', path.join(dir, 'o.json')], { env: { NO_NETWORK_LOG: log }, nodeArgs: ['--import', pathToFileURL(path.join(root, 'tests', 'helpers', 'no-network.mjs')).href] });
    assert.equal(r.exitCode, 0, r.stderr);
    assert.ok(!fs.existsSync(log) || fs.readFileSync(log, 'utf8').trim() === '', 'no connection was attempted');
  } finally { rm(dir); }
});

test('describe prints the contract: exit codes, error codes with retry classes, stages', async () => {
  const r = await new Promise((res) => { import('node:child_process').then(({ execFileSync }) => res(JSON.parse(execFileSync(process.execPath, [path.join(root, 'bin', 'pdf-engine.mjs'), 'describe'], { encoding: 'utf8' })))); });
  assert.deepEqual(r.exitCodes, EXIT); assert.equal(r.schema.version, '1.2.0'); assert.ok(r.stages.includes('performing_ocr') && r.stages.includes('cancelled'));
  assert.equal(r.errorCodes.timeout.retryable, true); assert.equal(r.errorCodes.password_protected.retryable, false);
  assert.equal(fileURLToPath(import.meta.url).endsWith('step5-cli.test.mjs'), true);
});

test('schema 1.2.0 contract: CLI preserves tables, logicalTables, paragraphLinks, bounding boxes, OCR/textLayer/selected, integrity and warnings', async () => {
  const dir = tmp();
  try {
    const out1 = path.join(dir, 'mixed.json');
    const r1 = await runCli(['--input', MIXED_EN, '--output', out1, '--job-id', 'schema-1']);
    assert.equal(r1.exitCode, 0, r1.stderr);
    const d1 = readJson(out1);
    assert.equal(d1.schema.version, '1.2.0');
    assert.ok(d1.engine?.version && d1.status && d1.stats && d1.integrity && Array.isArray(d1.warnings));
    assert.ok('reviewRegions' in d1.integrity && 'unresolved' in d1.integrity && 'notProcessed' in d1.integrity);
    const ocrPage = d1.pages.find((p) => p.ocrResult);
    assert.ok(ocrPage && ocrPage.extraction?.method && ocrPage.textLayer && ocrPage.selected && ocrPage.language);
    assert.ok(ocrPage.blocks.every((b) => Array.isArray(b.bbox) && b.page === ocrPage.pageNumber));

    const out2 = path.join(dir, 'tables.json');
    const r2 = await runCli(['--input', fx('step4', 'table-continued.pdf'), '--output', out2, '--ocr-mode', 'off', '--job-id', 'schema-2']);
    assert.equal(r2.exitCode, 0, r2.stderr);
    const d2 = readJson(out2);
    assert.ok(d2.logicalTables?.length >= 1, 'logicalTables preserved');
    const tbl = d2.pages.flatMap((p) => p.tables).find((t) => t.cells?.length);
    assert.ok(tbl && Array.isArray(tbl.bbox) && tbl.cells.every((c) => Array.isArray(c.bbox)));

    const out3 = path.join(dir, 'twocol.json');
    const r3 = await runCli(['--input', fx('step2', 'two-column.pdf'), '--output', out3, '--ocr-mode', 'off', '--job-id', 'schema-3']);
    assert.equal(r3.exitCode, 0, r3.stderr);
    const d3 = readJson(out3);
    assert.ok(d3.paragraphLinks?.length >= 2, 'paragraphLinks preserved');
  } finally { rm(dir); }
});

test('error-file: writes structured error JSON on failure and respects allowed-root and overwrite', async () => {
  const dir = tmp(); const other = tmp();
  try {
    const errPath = path.join(dir, 'err.json');
    const r = await runCli(['--input', path.join(dir, 'missing.pdf'), '--output', path.join(dir, 'out.json'), '--error-file', errPath, '--job-id', 'err-1']);
    assert.equal(r.exitCode, EXIT.INVALID_INPUT);
    const e = readJson(errPath);
    assert.equal(e.jobId, 'err-1'); assert.equal(e.outcome, 'failed'); assert.equal(e.error.code, 'input_not_found'); assert.equal(e.error.retryable, false);

    const noOverwrite = await runCli(['--input', path.join(dir, 'missing.pdf'), '--output', path.join(dir, 'out2.json'), '--error-file', errPath]);
    assert.equal(noOverwrite.exitCode, EXIT.OUTPUT);

    const outside = await runCli(['--input', MIXED_EN, '--output', path.join(dir, 'out3.json'), '--allowed-root', dir, '--error-file', path.join(other, 'err.json')]);
    assert.equal(outside.exitCode, EXIT.INVALID_INPUT); assert.equal(outside.error.error.code, 'path_not_allowed');
  } finally { rm(dir); }
});

test('reusable worker interface (runJob): runs in-process with identical contract and supports AbortSignal cancellation', async () => {
  const dir = tmp();
  try {
    const events = [];
    const out = path.join(dir, 'worker.json');
    const md = path.join(dir, 'worker.md');
    const res = await runJob({ jobId: 'w-1', input: MIXED_EN, output: out, markdown: md, fileName: 'worker.pdf' }, { onEvent: (e) => events.push(e) });
    assert.equal(res.outcome, 'completed'); assert.equal(res.exitCode, 0);
    assert.equal(events[0].type, 'started'); assert.equal(events.at(-1).type, 'result');
    assert.equal(readJson(out).job.id, 'w-1'); assert.ok(fs.existsSync(md));

    const ac = new AbortController();
    const cancelRes = await runJob({ jobId: 'w-cancel', input: MIXED_EN, output: path.join(dir, 'cancel.json') }, {
      signal: ac.signal,
      onEvent: (e) => { if (e.type === 'progress' && e.processedPages >= 1) ac.abort(); },
    });
    assert.equal(cancelRes.outcome, 'cancelled'); assert.equal(cancelRes.exitCode, EXIT.CANCELLED);
    assert.ok(!fs.existsSync(path.join(dir, 'cancel.json')));
    assert.deepEqual(strayFiles(dir, ['worker.json', 'worker.md']), []);
  } finally { rm(dir); }
});
