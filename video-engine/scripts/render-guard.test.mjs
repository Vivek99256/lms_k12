// node --test scripts/render-guard.test.mjs   (fast: no browser, no render)
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {PermanentError, TransientError, checkAssets, isPortFree, isTransient, probeSentinel, reservePort, sweepStaleTemp, wavSeconds, withRetry, writeSentinel} from './render-guard.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'guard-test-'));
// each test gets its own lock folder and port range, so tests (and real renders on 3410+) never meet
let base = 3600 + Math.floor(Math.random() * 300);
const range = (n = 4) => { const b = base; base += n + 1; process.env.VIDEO_ENGINE_PORT_LOCKS = tmp(); return {preferred: b, span: n}; };

const listen = (port, host) => new Promise((resolve, reject) => {
  const s = http.createServer((req, res) => res.end('<!DOCTYPE html><html>someone else</html>'));
  s.once('error', reject);
  s.listen({port, host, ipv6Only: host.includes(':')}, () => resolve(s));
});
const close = (s) => new Promise((r) => s.close(() => r()));

// 16-bit mono PCM WAV of `sec` seconds; `cut` bytes removed from the end to imitate a truncated file
const wav = (sec, cut = 0) => {
  const rate = 16000, n = Math.round(sec * rate), data = Buffer.alloc(n * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  const b = Buffer.concat([h, data]);
  return cut ? b.subarray(0, b.length - cut) : b;
};

test('a port taken on ::1 only (how Next.js hijacked localhost:3000) is skipped', async (t) => {
  const r = range();
  const s = await listen(r.preferred, '::1').catch(() => null);
  if (!s) return t.skip('no IPv6 loopback on this machine');
  try {
    assert.equal(await isPortFree(r.preferred), false);
    const got = await reservePort(r);
    assert.equal(got.port, r.preferred + 1);
    got.release();
  } finally { await close(s); }
});

test('a port taken on 127.0.0.1 is skipped too; a full range is a permanent PORT_BUSY (exit 5)', async () => {
  const r = range(2);
  const a = await listen(r.preferred, '127.0.0.1'), b = await listen(r.preferred + 1, '127.0.0.1');
  try {
    await assert.rejects(reservePort(r), (e) => e instanceof PermanentError && e.exitCode === 5 && /PORT_BUSY/.test(e.message));
  } finally { await close(a); await close(b); }
});

test('two reservations never share a port; release frees it again', async () => {
  const r = range();
  const a = await reservePort(r), b = await reservePort(r);
  assert.notEqual(a.port, b.port);
  a.release();
  const c = await reservePort(r);
  assert.equal(c.port, a.port);
  b.release(); c.release();
});

test('concurrent render PROCESSES pick different ports', async () => {
  const r = range(6);
  const script = `import {reservePort} from ${JSON.stringify(new URL('./render-guard.mjs', import.meta.url).href)};
    const g = await reservePort({preferred: ${r.preferred}, span: ${r.span}}); console.log(g.port); setTimeout(() => process.exit(0), 1500);`;
  const run = () => new Promise((resolve) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', script], {env: process.env});
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('close', () => resolve(Number(out.trim())));
  });
  const ports = await Promise.all([run(), run(), run()]);
  assert.equal(new Set(ports).size, 3, `ports ${ports}`);
});

test('a lock left by a killed render is taken over; a lock of a live process is respected', async () => {
  const r = range();
  const dir = process.env.VIDEO_ENGINE_PORT_LOCKS;
  fs.writeFileSync(path.join(dir, `${r.preferred}.lock`), JSON.stringify({pid: 999999}));                 // dead owner
  const live = spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 20000)']);
  try {
    fs.writeFileSync(path.join(dir, `${r.preferred + 1}.lock`), JSON.stringify({pid: live.pid}));          // live owner
    const a = await reservePort(r), b = await reservePort(r);
    assert.equal(a.port, r.preferred);
    assert.equal(b.port, r.preferred + 2);
    a.release(); b.release();
    assert.equal(fs.existsSync(path.join(dir, `${r.preferred + 1}.lock`)), true, 'a live owner keeps its lock');
  } finally { live.kill(); }
});

test('the sentinel tells our server, a stranger and nobody apart', async (t) => {
  const r = range();
  const dir = tmp();
  const sentinel = writeSentinel(dir);
  assert.equal(await probeSentinel(r.preferred, sentinel, 4000), 'down');
  const ours = http.createServer((req, res) => {
    const f = path.join(dir, decodeURIComponent(req.url.replace('/public/', '')));
    if (fs.existsSync(f)) res.end(fs.readFileSync(f)); else { res.statusCode = 404; res.end(); }
  });
  await new Promise((res) => ours.listen({port: r.preferred, host: '127.0.0.1'}, res));
  try {
    assert.equal(await probeSentinel(r.preferred, sentinel, 4000), 'ok');
    const stranger = await listen(r.preferred, '::1').catch(() => null);
    if (!stranger) return t.skip('no IPv6 loopback on this machine');
    assert.equal(await probeSentinel(r.preferred, sentinel, 4000), 'foreign');
    await close(stranger);
  } finally { await close(ours); }
});

test('temporary errors are retried, permanent ones are not', async () => {
  assert.equal(isTransient(new Error('Tried to download file http://localhost:3000/public/audio/s19.wav, but the server sent no data for 20 seconds')), true);
  assert.equal(isTransient(new Error('Received a status code of 404 while downloading file')), true);
  assert.equal(isTransient(new Error('Protocol error (Runtime.callFunctionOn): Target closed')), true);
  assert.equal(isTransient(new Error('Timeout exceeded rendering the component')), true);
  assert.equal(isTransient(new Error("ENOENT: no such file or directory, open 'x.json'")), false);
  assert.equal(isTransient(new PermanentError('ASSETS_MISSING', 4)), false);
  let n = 0;
  assert.equal(await withRetry(async () => { if (++n < 3) throw new TransientError('flaky'); return 'done'; }, {attempts: 3, delays: [1, 1]}), 'done');
  assert.equal(n, 3);
  n = 0;
  await assert.rejects(withRetry(async () => { n++; throw new PermanentError('bad input', 4); }, {attempts: 3, delays: [1]}));
  assert.equal(n, 1, 'a permanent error is not repeated');
  const seen = [];
  await assert.rejects(withRetry(async () => { throw new TransientError('always'); }, {attempts: 2, delays: [1], onRetry: (e, a) => seen.push(a)}));
  assert.deepEqual(seen, [1]);
});

test('asset check: missing, unreadable and too-short narration are reported; good audio passes', () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'audio'));
  fs.writeFileSync(path.join(d, 'audio/a.wav'), wav(3));
  fs.writeFileSync(path.join(d, 'audio/short.wav'), wav(3, 40000)); // header says 3 s, only ~1.75 s on disk
  fs.writeFileSync(path.join(d, 'audio/junk.wav'), 'not a wav');
  assert.ok(Math.abs(wavSeconds(path.join(d, 'audio/a.wav')) - 3) < 0.01);
  const science = {fps: 30, scenes: [
    {id: 'ok', audio: 'audio/a.wav', spoken: [{end: 2.9, words: [{end: 2.9}]}]},
    {id: 'gone', audio: 'audio/missing.wav', spoken: []},
    {id: 'bad', audio: 'audio/junk.wav', spoken: []},
    {id: 'cut', audio: 'audio/short.wav', spoken: [{end: 2.8, words: []}]},
    {id: 'silent', audio: null},
  ]};
  const problems = checkAssets(science, d);
  assert.equal(problems.length, 3, problems.join(' | '));
  assert.match(problems.join('|'), /gone: narration audio missing/);
  assert.match(problems.join('|'), /bad: narration audio unreadable/);
  assert.match(problems.join('|'), /cut: narration audio is 1\.\d+ s but the words run to 2\.80 s/);
  // hybrid timings are in frames
  const hybrid = {fps: 30, scenes: [{id: 'h', audio: 'audio/a.wav', sentences: [{startFrame: 0, endFrame: 120}]}]};
  assert.match(checkAssets(hybrid, d).join(''), /words run to 4\.00 s/);
  // pictures: a folder path that does not exist is missing; a bare id and a URL are not files
  const pics = {fps: 30, scenes: [{id: 'p', audio: null, params: {image: 'images/none.png', icon: 'beaker.svg', url: 'https://x/y.png'}}]};
  assert.deepEqual(checkAssets(pics, d), ['picture missing (images/none.png)']);
});

test('temp sweep removes only engine leftovers idle for 24 h, never fresh ones or other programs\' folders', () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-test-'));
  const mk = (name, hoursOld) => {
    const d = path.join(t, name); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'x.js'), Buffer.alloc(1000));
    const at = new Date(Date.now() - hoursOld * 3600_000); fs.utimesSync(d, at, at);
  };
  mk('video-engine-old1', 30); mk('science-engine-old2', 48); mk('remotion-webpack-bundle-old3', 25);
  mk('video-engine-fresh', 2); mk('remotion-webpack-bundle-live', 1);       // a render running now
  mk('video-engine-ports', 99); mk('other-app-cache', 99);                   // port locks, foreign folder
  const r = sweepStaleTemp({dir: t});
  assert.equal(r.removed, 3);
  assert.equal(r.bytes, 3000);
  assert.deepEqual(fs.readdirSync(t).sort(), ['other-app-cache', 'remotion-webpack-bundle-live', 'video-engine-fresh', 'video-engine-ports']);
  fs.rmSync(t, {recursive: true, force: true});
});
