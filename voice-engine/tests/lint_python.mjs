// Lints the voice engine's Python with pyflakes (unused names, undefined names, syntax). Set VOICE_LINT_PYTHON to a python that has pyflakes installed
// (a dev tool only: `python -m pip install pyflakes`). Falls back to a syntax-only compile check and says so.
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const python = process.env.VOICE_LINT_PYTHON || 'python';
const files = ['render.py', 'check.py', 'verify.py', 'engine', 'tests'];
const flakes = spawnSync(python, ['-m', 'pyflakes', ...files], {cwd: root, encoding: 'utf8'});
if (flakes.error || /No module named pyflakes/.test(flakes.stderr)) {
  console.warn('pyflakes is not available: running the syntax-only check (set VOICE_LINT_PYTHON to a python with pyflakes).');
  const c = spawnSync(python, ['-I', '-m', 'compileall', '-q', ...files], {cwd: root, encoding: 'utf8'});
  process.stdout.write(c.stdout + c.stderr);
  process.exit(c.status ?? 1);
}
process.stdout.write(flakes.stdout + flakes.stderr);
process.exit(flakes.status ?? 1);
