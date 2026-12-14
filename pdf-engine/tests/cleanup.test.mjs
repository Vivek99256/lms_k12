import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));

test('7. after terminate() the process exits by itself and leaves no files behind', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfeng-tmp-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfeng-cwd-'));
  const t0 = Date.now();
  // The child never calls process.exit; a leaked worker thread or handle would keep it alive until this timeout.
  const r = spawnSync(process.execPath, [path.join(dir, 'helpers', 'cleanup-child.mjs')], {
    cwd, encoding: 'utf8', timeout: 120000, env: { ...process.env, TEMP: tmp, TMP: tmp, TMPDIR: tmp },
  });
  assert.equal(r.error, undefined, `child did not exit on its own: ${r.error}`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /DONE \d+/);
  assert.deepEqual(fs.readdirSync(tmp), [], 'temp dir not empty');
  assert.deepEqual(fs.readdirSync(cwd), [], 'files written to cwd (e.g. traineddata cache)');
  console.log(`  child ran ${Date.now() - t0} ms and exited cleanly`);
});
