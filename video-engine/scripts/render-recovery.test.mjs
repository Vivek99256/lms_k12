// Recovery tests against REAL renders (browser, Remotion, ffmpeg) of a tiny 2-scene science video (184 frames).
// Slow (~10 min on a 2-core machine); run on its own: npm run test:recovery. Renders run one at a time.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {frameName} from './frame-store.mjs';
import {findTool, verifyMp4} from './encode.mjs';
import {buildFixture} from './recovery-fixture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOTAL = 184;
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'recovery-test-'));
const fx = buildFixture(path.join(base, 'fixture'));
const lockDir = path.join(base, 'locks');
let portBase = 4100 + Math.floor(Math.random() * 400);

/** Runs render-science.mjs; resolves {code, out, lines}. `onLine(line, child)` sees every stdout line (to kill or interfere mid-render). */
function render(name, {env = {}, args = [], onLine} = {}) {
  const out = path.join(base, `${name}.mp4`);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts/render-science.mjs'), '--manifest', fx.manifest, '--public', fx.publicDir, '--out', out, '--chunk', '40', '--concurrency', '2', '--keep-frames', ...args], {
      cwd: root,
      env: {...process.env, VIDEO_SCIENCE_STYLE: '1', VIDEO_ENGINE_PORT: String(portBase), VIDEO_ENGINE_PORT_LOCKS: lockDir, VIDEO_ENGINE_RETRY_DELAYS_MS: '500,500', VIDEO_ENGINE_FAULT: '', ...env},
    });
    const lines = [];
    let buf = '', err = '';
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); lines.push(line); onLine?.(line, child); }
    });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => resolve({code, out, lines, err, framesBase: `${out}.frames`}));
  });
}
const last = (r, prefix) => [...r.lines].reverse().find((l) => l.startsWith(prefix));
const drawn = (r) => Number((last(r, 'DRAWN') ?? 'DRAWN -1').split(' ')[1]);
const resumed = (r) => last(r, 'RESUME');
const errorLine = (r) => r.err.split('\n').find((l) => l.startsWith('ERROR')) ?? '';
async function assertGoodVideo(file) {
  const problems = await verifyMp4({ffprobe: findTool(root, 'ffprobe'), file, total: TOTAL, fps: 30, width: 1920, height: 1080});
  assert.deepEqual(problems, [], `video problems: ${problems.join('; ')}`);
}
const frameDir = (framesBase) => path.join(framesBase, fs.readdirSync(framesBase).find((d) => /^[0-9a-f]{16}$/.test(d)));

test('interrupted render (process killed mid-way, like a worker restart) resumes from the saved frames', async () => {
  let killed = false;
  const first = await render('kill', {onLine: (l, child) => {
    // hard kill once some frames are on disk: no cleanup code runs, the port lock stays behind with a dead pid
    if (!killed && /^PROGRESS ([3-9]\d)/.test(l)) { killed = true; child.kill('SIGKILL'); }
  }});
  assert.equal(killed, true);
  assert.notEqual(first.code, 0);
  const second = await render('kill');
  assert.equal(second.code, 0, errorLine(second));
  const kept = Number(/RESUME (\d+)\//.exec(resumed(second))[1]);
  assert.ok(kept > 0, 'frames from the killed run are reused');
  assert.equal(drawn(second), TOTAL - kept, 'only the missing frames are drawn');
  assert.ok(second.lines.some((l) => l.startsWith('STAGE Resuming from saved frames')));
  await assertGoodVideo(second.out);
});

test('corrupted and missing frames are found and only those are drawn again', async () => {
  const dir = frameDir(path.join(base, 'kill.mp4.frames'));
  fs.writeFileSync(path.join(dir, frameName(7)), fs.readFileSync(path.join(dir, frameName(7))).subarray(0, 3000)); // truncated
  fs.writeFileSync(path.join(dir, frameName(90)), Buffer.alloc(9000, 1));                                          // garbage
  fs.rmSync(path.join(dir, frameName(150)));                                                                        // missing
  const r = await render('kill');
  assert.equal(r.code, 0, errorLine(r));
  assert.match(resumed(r), /RESUME 181\/184 invalid_removed=2/);
  assert.equal(drawn(r), 3);
  await assertGoodVideo(r.out);
});

test('an injected checkpoint-free crash (process.exit mid-chunk) also resumes', async () => {
  const first = await render('crash', {env: {VIDEO_ENGINE_FAULT: 'crash-after=50'}});
  assert.equal(first.code, 9);
  const second = await render('crash');
  assert.equal(second.code, 0, errorLine(second));
  assert.match(resumed(second), /RESUME 5\d\/184/);
  assert.ok(drawn(second) <= TOTAL - 50);
  await assertGoodVideo(second.out);
});

test('a crashed browser is replaced and the chunk retried, without starting over', async () => {
  const t0 = Date.now();
  const r = await render('browser', {env: {VIDEO_ENGINE_FAULT: 'browser-crash-once'}});
  assert.equal(r.code, 0, errorLine(r));
  // before the watchdog + abandon + exit guard this took ~250 s (Remotion's 240 s frame timeout); a normal run of this fixture is ~60 s
  assert.ok(Date.now() - t0 < 180000, `took ${Math.round((Date.now() - t0) / 1000)} s`);
  assert.ok(r.lines.some((l) => l.startsWith('RETRY chunk')), 'the chunk was retried');
  assert.ok(r.lines.some((l) => l.startsWith('STAGE Retrying a temporary error')));
  assert.ok(drawn(r) <= TOTAL + 40, 'at most one chunk drawn twice');
  await assertGoodVideo(r.out);
});

test('a temporary error is retried within the run', async () => {
  const r = await render('transient', {env: {VIDEO_ENGINE_FAULT: 'transient-once'}});
  assert.equal(r.code, 0, errorLine(r));
  assert.ok(r.lines.some((l) => l.startsWith('RETRY chunk 1')));
  assert.equal(drawn(r), TOTAL);
  await assertGoodVideo(r.out);
});

test('a port already taken on ::1 (the Next.js case) is skipped before rendering', async (t) => {
  const stranger = http.createServer((q, s) => s.end('<!DOCTYPE html>next'));
  const ok = await new Promise((res) => { stranger.once('error', () => res(false)); stranger.listen({port: portBase, host: '::1', ipv6Only: true}, () => res(true)); });
  if (!ok) return t.skip('no IPv6 loopback');
  try {
    const r = await render('portbusy', {args: ['--chunk', '600']});
    assert.equal(r.code, 0, errorLine(r));
    assert.equal(last(r, 'PORT'), `PORT ${portBase + 1}`);
    await assertGoodVideo(r.out);
  } finally { await new Promise((res) => stranger.close(res)); }
});

/** Starts a "Next.js" on [::1]:port (what localhost resolves to in the browser) once the render passes 20 %. */
function strangerAt20(name, extra) {
  let stranger = null, port = null;
  return render(name, {...extra, onLine: (l) => {
    const m = /^PORT (\d+)/.exec(l);
    if (m && port === null) port = Number(m[1]);
    if (!stranger && port && /^PROGRESS ([2-9]\d)/.test(l)) {
      stranger = http.createServer((q, s) => s.end('<!DOCTYPE html>next dev 404'));
      stranger.on('error', () => {});
      stranger.listen({port, host: '::1', ipv6Only: true});
    }
  }}).then(async (r) => { if (stranger) await new Promise((res) => stranger.close(res)); return {...r, started: !!stranger, port}; });
}

test('a program that takes the port BETWEEN chunks is avoided: the next chunk moves to a new port', async (t) => {
  const r = await strangerAt20('taken', {});
  if (!r.started) return t.skip('render ended before the stranger started');
  assert.equal(r.code, 0, errorLine(r));
  const ports = r.lines.filter((l) => l.startsWith('PORT')).map((l) => Number(l.split(' ')[1]));
  assert.ok(ports.length >= 2 && ports.at(-1) !== r.port, `moved off port ${r.port}: ${ports}`);
  assert.ok(r.lines.some((l) => /^RETRY chunk .*PORT_TAKEN|^HIJACK/.test(l)), 'the busy port was noticed');
  assert.ok(drawn(r) <= TOTAL + 40, 'no restart from zero');
  await assertGoodVideo(r.out);
});

test('a program that takes over the port DURING the render is detected; its frames are redrawn on a new port', async (t) => {
  let stranger = null, port = null;
  // one big chunk: Remotion's server stays up the whole time, so only the sentinel can notice the stranger
  const r = await render('hijack', {env: {VIDEO_ENGINE_SENTINEL_MS: '700'}, args: ['--chunk', '600'], onLine: (l) => {
    const m = /^PORT (\d+)/.exec(l);
    if (m && port === null) port = Number(m[1]);
    if (!stranger && port && /^PROGRESS ([2-9]\d)/.test(l)) {
      stranger = http.createServer((q, s) => s.end('<!DOCTYPE html>next dev 404'));
      stranger.on('error', () => {});
      stranger.listen({port, host: '::1', ipv6Only: true});
    }
  }});
  if (stranger) await new Promise((res) => stranger.close(res));
  if (!stranger) return t.skip('render ended before the stranger started');
  assert.equal(r.code, 0, errorLine(r));
  assert.ok(r.lines.some((l) => l.startsWith('HIJACK')), 'hijack detected');
  const ports = r.lines.filter((l) => l.startsWith('PORT')).map((l) => Number(l.split(' ')[1]));
  assert.ok(ports.length >= 2 && ports.at(-1) !== port, `moved off port ${port}: ${ports}`);
  await assertGoodVideo(r.out);
});

test('missing narration audio stops the render before any frame is drawn (exit 4)', async () => {
  const pub = path.join(base, 'pub-missing');
  fs.cpSync(fx.publicDir, pub, {recursive: true});
  fs.rmSync(path.join(pub, 'audio', 'r2.wav'));
  const out = path.join(base, 'missing.mp4');
  const r = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts/render-science.mjs'), '--manifest', fx.manifest, '--public', pub, '--out', out], {cwd: root, env: {...process.env, VIDEO_SCIENCE_STYLE: '1', VIDEO_ENGINE_PORT_LOCKS: lockDir, VIDEO_ENGINE_PORT: String(portBase)}});
    let err = '', so = '';
    child.stdout.on('data', (d) => { so += d; }); child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => resolve({code, err, so}));
  });
  assert.equal(r.code, 4);
  assert.match(r.err, /ASSETS_MISSING r2: narration audio missing/);
  assert.doesNotMatch(r.so, /RESUME/, 'nothing was rendered');
  assert.equal(fs.existsSync(out), false);
});

test('an ffmpeg failure keeps every frame; the next run only encodes', async () => {
  const first = await render('ffmpeg', {env: {VIDEO_ENGINE_FAULT: 'ffmpeg-fail'}});
  assert.equal(first.code, 2);
  assert.match(errorLine(first), /ffmpeg failed/);
  assert.ok(first.lines.some((l) => l.startsWith('RETRY encode')), 'encode retried once in the run');
  assert.equal(fs.existsSync(first.out), false, 'no broken MP4 under the real name');
  const second = await render('ffmpeg');
  assert.equal(second.code, 0, errorLine(second));
  assert.match(resumed(second), /RESUME 184\/184/);
  assert.equal(drawn(second), 0, 'no frame drawn again');
  await assertGoodVideo(second.out);
});

test('the result matches a straight render frame-for-frame in timing (A/V sync unchanged)', async () => {
  // the resumed video (kill.mp4, drawn over three runs) against one uninterrupted render: same length, same audio length, both start at 0
  // sentinel checked every 0.7 s: our own server must never be mistaken for a stranger
  const straight = await render('straight', {env: {VIDEO_ENGINE_SENTINEL_MS: '700'}});
  assert.equal(straight.code, 0, errorLine(straight));
  assert.ok(!straight.lines.some((l) => l.startsWith('HIJACK') || l.startsWith('RETRY')), 'no false alarm on a healthy render');
  await assertGoodVideo(straight.out);
  await assertGoodVideo(path.join(base, 'kill.mp4'));
  // same frames: the kept JPEGs of both runs are byte-identical for a sample of frames (deterministic renderer)
  const a = frameDir(path.join(base, 'kill.mp4.frames')), b = frameDir(path.join(base, 'straight.mp4.frames'));
  let same = 0;
  for (const n of [0, 45, 92, 120, 183]) if (Buffer.compare(fs.readFileSync(path.join(a, frameName(n))), fs.readFileSync(path.join(b, frameName(n)))) === 0) same++;
  assert.ok(same >= 4, `${same}/5 sampled frames identical`);
});

test.after(() => { fs.rmSync(base, {recursive: true, force: true}); });
