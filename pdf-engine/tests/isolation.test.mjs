import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const engine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(engine, '..');
const DEPS = ['pdfjs-dist', 'tesseract.js', '@napi-rs/canvas', '@tesseract.js-data/eng', '@tesseract.js-data/guj', '@tesseract.js-data/hin'];

test('8. engine dependencies are not part of the Next.js application', () => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const all = { ...rootPkg.dependencies, ...rootPkg.devDependencies, ...rootPkg.optionalDependencies };
  for (const d of DEPS) assert.ok(!(d in all), `${d} must not be in the root package.json`);
  assert.ok(!(rootPkg.workspaces), 'root must not be an npm workspace that would hoist engine deps');
  const rootLock = fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8');
  for (const d of ['node_modules/tesseract.js"', 'node_modules/@napi-rs/canvas"', 'node_modules/@tesseract.js-data']) assert.ok(!rootLock.includes(d), `${d} leaked into the root lockfile`);
  assert.ok(fs.existsSync(path.join(engine, 'package-lock.json')), 'engine has its own lockfile');
});

test('8. engine packages are not resolvable from the Next.js app, and the engine pins exact versions', () => {
  const fromRoot = createRequire(path.join(root, 'package.json'));
  for (const d of ['tesseract.js', '@napi-rs/canvas']) assert.throws(() => fromRoot.resolve(d), `${d} resolves from the app root`);
  const pkg = JSON.parse(fs.readFileSync(path.join(engine, 'package.json'), 'utf8'));
  for (const d of DEPS) assert.match(pkg.dependencies[d], /^\d+\.\d+\.\d+$/, `${d} not pinned exactly`);
});

test('8. no app code imports the engine, and the root tooling skips the folder', () => {
  const tsconfig = fs.readFileSync(path.join(root, 'tsconfig.json'), 'utf8');
  const eslint = fs.readFileSync(path.join(root, 'eslint.config.mjs'), 'utf8');
  assert.match(tsconfig, /"pdf-engine"/);
  assert.match(eslint, /pdf-engine\/\*\*/);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' || e.name.startsWith('.') ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const top of ['app', 'components', 'lib', 'contexts', 'hooks', 'services']) {
    const p = path.join(root, top);
    if (!fs.existsSync(p)) continue;
    for (const f of walk(p).filter((x) => /\.(m?[jt]sx?)$/.test(x))) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /pdf-engine/, `${f} references pdf-engine`);
  }
});
