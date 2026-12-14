import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { similarity } from './helpers/similarity.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));

test('6. extraction + OCR work with all network access blocked', () => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pdfeng-net-')), 'attempts.log');
  const r = spawnSync(process.execPath, ['--require', path.join(dir, 'helpers', 'block-network.cjs'), path.join(dir, 'helpers', 'offline-child.mjs')], {
    encoding: 'utf8', timeout: 240000, env: { ...process.env, BLOCK_LOG: log },
  });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.split('\n').find((l) => l.startsWith('RESULT ')).slice(7));
  assert.equal(out.mainProbe, 'blocked');
  assert.equal(out.workerProbe, 'blocked', 'the block must be active inside worker threads too, or this test proves nothing');
  assert.match(out.text, /Plants make food/);
  const expected = JSON.parse(fs.readFileSync(path.join(dir, 'fixtures', 'expected.json'), 'utf8'));
  assert.ok(similarity(expected.hin.join(' '), out.ocr.text) > 0.85, out.ocr.text);
  // The only recorded attempts may be the two probes above; anything else is a real network call by the engine.
  const attempts = (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '').split('\n').filter(Boolean);
  const real = attempts.filter((a) => !a.includes('example.com'));
  assert.deepEqual(real, [], 'engine tried to use the network');
});

test('static: no remote URLs in engine source', () => {
  // Recursive: src/extract/* and any later sub-folder are inspected too. Comment-only lines are ignored.
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = walk(path.join(dir, '..', 'src')).filter((f) => /\.(m?js|cjs)$/.test(f));
  assert.ok(files.length >= 10, 'expected to inspect the whole src tree, found ' + files.length);
  assert.ok(files.some((f) => f.replace(/\\/g, '/').includes('/src/extract/')), 'src/extract/ was not inspected');
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(text, /https?:\/\//, `${path.relative(path.join(dir, '..'), f)} references a remote URL`);
  }
});
