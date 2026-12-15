import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Hybrid static checks pass (tokens, no 3D compile, no character imports)', () => {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'hybrid-regression.mjs')], {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /HYBRID REGRESSION: OK/);
});
