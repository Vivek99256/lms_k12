// Blender adapter: which scenes it takes, the data-only track it writes, and that every problem falls back to Three.js without failing the video.
//   node --test scripts/blender.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {PLATE_FPS, buildTrack, judge, renderPlates, selectScenes, settings} from './blender.mjs';
import {prepareManifest} from './direct.mjs';

const prop = (id, name, pos = [0, 0, 0]) => ({id, type: 'prop', prop: name, pos, show: {s: 0}});
const shape = (id, name, pos = [0, 0, 0]) => ({id, type: 'shape', shape: name, pos, show: {s: 0}});
const spec = (objects, env = 'studio') => ({
  version: 2, idea: 'test', env, transition: 'fade', objects,
  camera: [{at: {s: 0}, focus: [objects[0].id], angle: 'three_quarter', dist: 'medium'}], guide: [], events: [], covers: [],
});
const scene = (id, objects, {env = 'studio', seconds = 10} = {}) => ({
  id, template: 'concept_intro', durationInFrames: seconds * 30, sentences: [],
  scene3d: {spec: spec(objects, env), starts: [0], amp: [], zcr: [], intents: ['fact'], renderer: 'three'},
});
const real = (id, opts) => scene(id, [prop('a', 'book', [-1.5, 0, 0]), prop('b', 'microscope', [1.5, 0, 0]), shape('c', 'cube', [0, 0, -2])], opts);

test('judge: Blender only where real objects benefit from its lighting', () => {
  assert.equal(judge(real('s1')).ok, true);
  assert.match(judge(scene('s2', [prop('a', 'book'), shape('b', 'cube'), shape('c', 'disc')])).reason, /fewer than two/);
  assert.match(judge(scene('s3', [prop('a', 'book'), prop('b', 'clock'), shape('c', 'cube'), shape('d', 'cube'), shape('e', 'cone')])).reason, /mostly abstract/);
  assert.match(judge(real('s4', {env: 'blueprint'})).reason, /blueprint/);
  assert.match(judge(scene('s5', [{id: 'p', type: 'sim', sim: 'pendulum'}, prop('a', 'book'), prop('b', 'clock')])).reason, /sim/);
  assert.equal(judge({id: 'x', template: 'concept_intro'}).ok, false);
});

test('selectScenes: best scenes first within the per-video limit; only a short opener gets mid quality', () => {
  const m = {fps: 30, scenes: [real('s1', {seconds: 15}), real('s2', {seconds: 40}), real('s3', {seconds: 50}), scene('s4', [prop('a', 'book')])]};
  const sel = selectScenes(m, 90);
  assert.deepEqual(sel.chosen.map((c) => [c.id, c.quality]), [['s1', 'mid'], ['s2', 'lean']]);
  assert.ok(sel.skipped.some((s) => s.id === 's3' && /90 s Blender limit/.test(s.reason)));
  assert.ok(sel.skipped.some((s) => s.id === 's4'));
  assert.equal(sel.seconds, 55);
  assert.equal(selectScenes(m, 0).chosen.length, 0);
  assert.equal(selectScenes({fps: 30, scenes: [real('s1', {seconds: 25})]}, 90).chosen[0].quality, 'lean');
});

test('buildTrack: names and finite numbers only, one picture per 1/12 s, same solved state as Three.js', () => {
  const s = real('s1', {seconds: 2});
  const t = buildTrack(s, 30, 'lean');
  assert.equal(t.version, 1);
  assert.equal(t.frames.length, 2 * PLATE_FPS);
  assert.deepEqual([t.width, t.height, t.fps, t.quality, t.env], [1280, 720, 12, 'lean', 'studio']);
  assert.deepEqual(t.objects.map((o) => [o.id, o.prop ?? o.shape, o.shadow]), [['a', 'book', false], ['b', 'microscope', true], ['c', 'cube', true]]);
  for (const f of t.frames) {
    assert.equal(f.o.length, 3);
    for (const o of f.o) {
      assert.equal(o.length, 10);
      o.slice(0, 9).forEach((v) => assert.ok(Number.isFinite(v)));
      assert.match(o[9], /^#[0-9A-Fa-f]{6}$/);
    }
    assert.equal(f.c.length, 7);
    f.c.forEach((v) => assert.ok(Number.isFinite(v)));
  }
  assert.deepEqual(t.frames[5].o[1].slice(1, 4), [1.5, 0, 0]);
  assert.equal(JSON.stringify(t).includes('function'), false);
});

test('settings: off unless a Blender path is configured; 90 s default limit', () => {
  assert.deepEqual(settings({}), {exe: '', maxSeconds: 90});
  assert.deepEqual(settings({VIDEO_BLENDER_PATH: ' C:/b.exe ', VIDEO_BLENDER_MAX_SECONDS: '30'}), {exe: 'C:/b.exe', maxSeconds: 30});
  assert.equal(settings({VIDEO_BLENDER_MAX_SECONDS: 'x'}).maxSeconds, 90);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'blender-test-'));

test('renderPlates: without Blender every scene stays Three.js and nothing is written', async () => {
  const m = {fps: 30, scenes: [real('s1')]};
  const dir = tmp();
  try {
    const off = await renderPlates(m, {publicDir: dir, cacheDir: path.join(dir, 'c'), env: {}});
    assert.equal(off.rendered, false);
    assert.equal(off.manifest, m);
    const logs = [];
    const missing = await renderPlates(m, {publicDir: dir, cacheDir: path.join(dir, 'c'), env: {VIDEO_BLENDER_PATH: path.join(dir, 'nope.exe')}, log: (l) => logs.push(l)});
    assert.equal(missing.manifest.scenes[0].scene3d.renderer, 'three');
    assert.ok(logs.some((l) => l.startsWith('FALLBACK blender')));
    const other = {fps: 30, scenes: [{id: 's1', template: 'concept_intro', durationInFrames: 30}]};
    assert.equal((await renderPlates(other, {publicDir: dir, cacheDir: dir, env: {VIDEO_BLENDER_PATH: process.execPath}})).manifest, other);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('renderPlates: a Blender that fails falls back per scene, reports it and never throws', async () => {
  const dir = tmp();
  try {
    const logs = [];
    // Node stands in for a broken Blender: it rejects the Blender arguments and exits at once.
    const r = await renderPlates({fps: 30, scenes: [real('s1', {seconds: 1})]}, {publicDir: dir, cacheDir: path.join(dir, 'c'), env: {VIDEO_BLENDER_PATH: process.execPath}, log: (l) => logs.push(l)});
    assert.equal(r.rendered, true);
    assert.equal(r.manifest.scenes[0].scene3d.renderer, 'three');
    assert.equal(r.manifest.scenes[0].scene3d.plate, undefined);
    assert.ok(logs.some((l) => /^FALLBACK s1: Blender did not finish/.test(l)));
    assert.equal(fs.readdirSync(path.join(dir, 'c')).some((f) => f.startsWith('job-')), false);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('renderPlates: complete cached pictures are reused and linked into the public dir', async () => {
  const dir = tmp();
  try {
    const m = {fps: 30, scenes: [real('s1', {seconds: 1})]};
    const env = {VIDEO_BLENDER_PATH: process.execPath};
    const logs = [];
    await renderPlates(m, {publicDir: path.join(dir, 'pub'), cacheDir: path.join(dir, 'c'), env, log: (l) => logs.push(l)});
    const cached = fs.readdirSync(path.join(dir, 'c')).find((f) => f.startsWith('s1-'));
    for (let i = 0; i < PLATE_FPS; i++) fs.writeFileSync(path.join(dir, 'c', cached, `p-${String(i).padStart(4, '0')}.jpg`), Buffer.alloc(3000, 1));
    const r = await renderPlates(m, {publicDir: path.join(dir, 'pub'), cacheDir: path.join(dir, 'c'), env});
    assert.equal(r.rendered, false);
    assert.deepEqual(r.manifest.scenes[0].scene3d.plate, {dir: `plates/${cached}`, step: 30 / PLATE_FPS, count: PLATE_FPS});
    assert.equal(r.manifest.scenes[0].scene3d.renderer, 'blender');
    assert.equal(fs.readdirSync(path.join(dir, 'pub', 'plates', cached)).length, PLATE_FPS);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('prepareManifest: every other visual style passes through untouched', () => {
  const m = {visualStyle: 'animated_visual_explanation', fps: 30, scenes: [{id: 's1', template: 'concept_intro', plan3d: {}}]};
  assert.equal(prepareManifest(m, os.tmpdir()), m);
});
