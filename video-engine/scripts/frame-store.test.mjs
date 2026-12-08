// node --test scripts/frame-store.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {chunks, computeKey, frameName, jpegInfo, missing, readCheckpoint, removeStale, scan, writeCheckpoint, writeFrame} from './frame-store.mjs';

// A minimal JPEG: SOI, SOF0 with the given size, filler, EOI. jpegInfo only reads headers, so this is enough to exercise validation.
const jpeg = (w = 1920, h = 1080, len = 4000) => {
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const body = Buffer.alloc(len, 0x11);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, body, Buffer.from([0xff, 0xd9])]);
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fs-test-'));

test('a whole JPEG of the right size is valid', () => {
  const d = tmp(); writeFrame(d, 5, jpeg());
  assert.deepEqual(jpegInfo(path.join(d, frameName(5))), {ok: true, width: 1920, height: 1080});
});

test('scan keeps whole frames and deletes truncated, empty, junk, wrong-size, temporary and out-of-range files', () => {
  const d = tmp();
  writeFrame(d, 0, jpeg()); writeFrame(d, 1, jpeg());
  fs.writeFileSync(path.join(d, frameName(2)), jpeg().subarray(0, 2500));          // cut off: no EOI
  fs.writeFileSync(path.join(d, frameName(3)), '');                                // empty
  fs.writeFileSync(path.join(d, frameName(4)), Buffer.alloc(5000, 7));             // not a JPEG
  fs.writeFileSync(path.join(d, frameName(5)), jpeg(1280, 720));                   // wrong size
  fs.writeFileSync(path.join(d, frameName(99)), jpeg());                           // beyond the video
  fs.writeFileSync(path.join(d, `${frameName(6)}.123.tmp`), 'partial');            // killed mid-write
  const {valid, removed} = scan(d, 10, 1920, 1080);
  assert.deepEqual([...valid].sort(), [0, 1]);
  assert.equal(removed, 6);
  assert.deepEqual(fs.readdirSync(d).sort(), [frameName(0), frameName(1)]);
});

test('valid frames are never rewritten by a scan', () => {
  const d = tmp(); writeFrame(d, 0, jpeg()); const before = fs.statSync(path.join(d, frameName(0))).mtimeMs;
  scan(d, 3, 1920, 1080);
  assert.equal(fs.statSync(path.join(d, frameName(0))).mtimeMs, before);
});

test('missing lists exactly the frames not yet valid, and chunks keeps order', () => {
  const todo = missing(10, new Set([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.deepEqual(todo, [8, 9]);
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  // 28,800 frames with 20,000 done: only the remaining 8,800 are queued.
  const done = new Set(Array.from({length: 20000}, (_, i) => i));
  assert.equal(missing(28800, done).length, 8800);
});

test('writeFrame leaves no temporary file behind', () => {
  const d = tmp(); writeFrame(d, 1, jpeg());
  assert.deepEqual(fs.readdirSync(d), [frameName(1)]);
});

test('the key changes with the manifest and the pictures, not with the audio', () => {
  const root = tmp(); fs.mkdirSync(path.join(root, 'src')); fs.writeFileSync(path.join(root, 'src/a.ts'), 'a'); fs.writeFileSync(path.join(root, 'package.json'), '{}');
  const pub = tmp(); fs.mkdirSync(path.join(pub, 'audio')); fs.writeFileSync(path.join(pub, 'audio/s1.wav'), 'one'); fs.writeFileSync(path.join(pub, 'pic.png'), 'p');
  const k = (m, extra) => computeKey({manifest: m, root, publicSrc: pub, extra});
  const base = k({scenes: [1]}, 'x');
  assert.equal(k({scenes: [1]}, 'x'), base);
  assert.notEqual(k({scenes: [2]}, 'x'), base, 'edited narration/plan');
  assert.notEqual(k({scenes: [1]}, 'y'), base, 'different render settings');
  fs.writeFileSync(path.join(pub, 'audio/s1.wav'), 'changed audio');
  assert.equal(k({scenes: [1]}, 'x'), base, 'audio never changes a frame');
  fs.writeFileSync(path.join(pub, 'pic.png'), 'different picture');
  assert.notEqual(k({scenes: [1]}, 'x'), base, 'a changed picture does');
  fs.writeFileSync(path.join(root, 'src/a.ts'), 'engine changed');
  assert.notEqual(k({scenes: [1]}, 'x'), base, 'a changed engine does');
});

test('outputs written into the job folder after a run do not change the key (a retry keeps its saved frames)', () => {
  const root = tmp(); fs.mkdirSync(path.join(root, 'src')); fs.writeFileSync(path.join(root, 'src/a.ts'), 'a'); fs.writeFileSync(path.join(root, 'package.json'), '{}');
  const pub = tmp(); fs.mkdirSync(path.join(pub, 'pictures')); fs.writeFileSync(path.join(pub, 'pictures/p.png'), 'p');
  const k = () => computeKey({manifest: {scenes: [1]}, root, publicSrc: pub, extra: 'x'});
  const base = k();
  for (const f of ['manifest.json', 'poster.png', 'subtitles.vtt', 'subtitles.srt', 'video.mp4', 'video.mp4.part.mp4', 'render.log']) fs.writeFileSync(path.join(pub, f), 'output');
  for (const d of ['preserved', 'out', 'science/out']) { fs.mkdirSync(path.join(pub, d), {recursive: true}); fs.writeFileSync(path.join(pub, d, 'v.mp4'), 'output'); }
  fs.writeFileSync(path.join(pub, 'science/out/x.rejected.mp4'), 'bad');
  assert.equal(k(), base);
  fs.writeFileSync(path.join(pub, 'pictures/q.png'), 'new picture');
  assert.notEqual(k(), base, 'a new picture still changes it');
});

test('removeStale deletes only older key folders', () => {
  const b = tmp();
  for (const n of ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb']) fs.mkdirSync(path.join(b, n));
  fs.writeFileSync(path.join(b, '.render.lock'), '');
  assert.equal(removeStale(b, 'bbbbbbbbbbbbbbbb'), 1);
  assert.deepEqual(fs.readdirSync(b).sort(), ['.render.lock', 'bbbbbbbbbbbbbbbb']);
});

test('checkpoint round-trips', () => {
  const d = tmp(); writeCheckpoint(d, {key: 'k', scope: 's', valid: 3});
  const c = readCheckpoint(d); assert.equal(c.key, 'k'); assert.equal(c.valid, 3); assert.ok(c.updatedAt);
  assert.equal(readCheckpoint(tmp()), null);
});
