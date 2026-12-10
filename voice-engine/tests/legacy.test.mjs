// Legacy guarantee, part 1 (always runs): with features off and language en-IN or absent, analyze.mjs must produce a plan byte-identical to the golden.
// Part 2 (WAV md5) is legacy_audio.py and needs the English model.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.resolve(HERE, '..');
const FIX = path.join(HERE, 'fixtures');
const golden = JSON.parse(fs.readFileSync(path.join(FIX, 'legacy-golden.json'), 'utf8'));
const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');

function runAnalyze(input) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legacy-plan-'));
  const inFile = path.join(dir, 'input.json'), outFile = path.join(dir, 'plan.json');
  fs.writeFileSync(inFile, JSON.stringify(input));
  const r = spawnSync(process.execPath, [path.join(ENGINE, 'analyze.mjs'), inFile, outFile], {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  const bytes = fs.readFileSync(outFile);
  fs.rmSync(dir, {recursive: true, force: true});
  return bytes;
}

const base = JSON.parse(fs.readFileSync(path.join(FIX, 'legacy-input.json'), 'utf8'));
const goldenPlan = fs.readFileSync(path.join(FIX, 'legacy-plan.golden.json'));

test('legacy fixture: plan.json md5 equals the recorded golden', () => {
  assert.equal(md5(runAnalyze(base)), golden.planJsonMd5);
});

test('legacy fixture: plan.json is byte-identical to the golden file', () => {
  assert.ok(runAnalyze(base).equals(goldenPlan));
});

for (const [name, patch] of Object.entries({
  'language en-IN': {language: 'en-IN'},
  'features both false': {features: {multilingual: false, mathSpeech: false}},
  'features absent keys + en-IN': {language: 'en-IN', features: {}},
  'language null': {language: null},
})) {
  test(`legacy path is unchanged with ${name}`, () => {
    assert.equal(md5(runAnalyze({...base, ...patch})), golden.planJsonMd5);
  });
}

test('legacy path does not load edu-core (no dynamic import happens when features are off)', () => {
  const src = fs.readFileSync(path.join(ENGINE, 'analyze.mjs'), 'utf8');
  assert.ok(!/^\s*import\s.*edu-core/m.test(src), 'analyze.mjs must not statically import edu-core');
  assert.ok(!/from ['"].*edu-core/.test(src));
});
