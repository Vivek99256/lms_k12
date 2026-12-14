import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
// @ts-expect-error plain .mjs scripts (no type declarations)
import {ensureV2Fonts, v2Problems} from '../../../scripts/v2-gate.mjs';
// @ts-expect-error plain .mjs scripts (no type declarations)
import {hasV2Scenes, listHooks, runPrepareHooks} from '../../../scripts/v2-prepare.mjs';
import {registerTestPack, sampleManifestScene} from './test-fixtures.ts';

registerTestPack();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const manifest = () => ({fps: 30, width: 1920, height: 1080, captions: true, cues: [], meta: {}, scenes: [sampleManifestScene()]});

test('a manifest without scene_v2 is not a v2 manifest (the render path stays as before)', () => {
  assert.equal(hasV2Scenes({scenes: [{template: 'recap'}, {template: 'cycle'}]}), false);
  assert.equal(hasV2Scenes(manifest()), true);
});

test('the gate refuses a scene_v2 scene that is not version 2', async () => {
  const m = manifest();
  (m.scenes[0].params as Record<string, unknown>).version = 1;
  const problems = await v2Problems(m, root);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /needs params\.version 2/);
});

test('the gate reports component, parameter and cue errors in one short line each', async () => {
  const m = manifest();
  const p = m.scenes[0].params as any;
  p.panels[0].component = 'maths.nothing_here';
  p.panels[1].enter = {cue: 'ghost'};
  const problems: string[] = await v2Problems(m, root);
  assert.ok(problems.some((x) => x.includes('unknown component "maths.nothing_here"')));
  assert.ok(problems.some((x) => x.includes('cue "ghost" is not written in the narration')));
  assert.ok(problems.every((x) => x.length <= 200 && !x.includes('\n')));
});

test('a valid scene passes the gate, with cues taken from the manifest sentences', async () => {
  assert.deepEqual(await v2Problems(manifest(), root), []);
});

test('prepare hooks run in file-name order, skip _ and . files and must return the manifest', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-hooks-'));
  try {
    fs.writeFileSync(path.join(dir, 'b-second.mjs'), "export async function prepare(m){ return {...m, order: [...(m.order ?? []), 'b']}; }");
    fs.writeFileSync(path.join(dir, 'a-first.mjs'), "export async function prepare(m){ return {...m, order: [...(m.order ?? []), 'a']}; }");
    fs.writeFileSync(path.join(dir, '_skipped.mjs'), 'throw new Error("must not load")');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'x');
    assert.deepEqual(listHooks(dir).map((f: string) => path.basename(f)), ['a-first.mjs', 'b-second.mjs']);
    const out = await runPrepareHooks({scenes: []}, {root, log: () => {}}, dir);
    assert.deepEqual(out.order, ['a', 'b']);
    fs.writeFileSync(path.join(dir, 'c-bad.mjs'), 'export async function prepare(){ return null; }');
    await assert.rejects(() => runPrepareHooks({scenes: []}, {root, log: () => {}}, dir), /must return the manifest/);
    fs.rmSync(path.join(dir, 'c-bad.mjs'));
    fs.writeFileSync(path.join(dir, 'd-nofn.mjs'), 'export const x = 1;');
    await assert.rejects(() => runPrepareHooks({scenes: []}, {root, log: () => {}}, dir), /must export async function prepare/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('the shipped example hook exists and is skipped by the loader', () => {
  assert.ok(fs.existsSync(path.join(root, 'scripts', 'v2-prepare', '_example.mjs')));
  assert.ok(!listHooks(path.join(root, 'scripts', 'v2-prepare')).some((f: string) => path.basename(f) === '_example.mjs'));
});

test('v2 fonts: copied from the engine public dir when the bundle copy lacks them, reported when absent everywhere', async () => {
  const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'v2-fonts-'));
  try {
    const missing: string[] = await ensureV2Fonts(root, pub);
    assert.deepEqual(missing, [], 'every v2 font exists in public/fonts and is copied');
    assert.ok(fs.existsSync(path.join(pub, 'fonts', 'Inter.ttf')));
  } finally { fs.rmSync(pub, {recursive: true, force: true}); }
});
