// Resolves every runtime resource from this package's own node_modules so nothing is fetched at run time.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const LANGS = ['eng', 'guj', 'hin'];
// The LSTM-only "best_int" models are what tesseract.js asks for with OEM 1; they are the smallest of the best-quality set.
const MODEL_DIR = '4.0.0_best_int';

export const TESSDATA_DIR = path.join(ROOT, 'resources', 'tessdata');

function pkgDir(name) {
  return path.dirname(require.resolve(`${name}/package.json`));
}

/** Copies the three language models next to the engine (tesseract.js takes ONE langPath directory). Idempotent. */
export function ensureTessdata() {
  fs.mkdirSync(TESSDATA_DIR, { recursive: true });
  for (const lang of LANGS) {
    const src = path.join(pkgDir(`@tesseract.js-data/${lang}`), MODEL_DIR, `${lang}.traineddata.gz`);
    const dst = path.join(TESSDATA_DIR, `${lang}.traineddata.gz`);
    if (!fs.existsSync(src)) throw new Error(`Missing language model ${src}; run npm ci in pdf-engine.`);
    if (!fs.existsSync(dst) || fs.statSync(dst).size !== fs.statSync(src).size) fs.copyFileSync(src, dst);
  }
  return TESSDATA_DIR;
}

// pdfjs wants a trailing separator on these URLs/paths.
const withSep = (p) => (p.endsWith(path.sep) ? p : p + path.sep);

export function pdfjsResources() {
  const base = pkgDir('pdfjs-dist');
  return {
    standardFontDataUrl: withSep(path.join(base, 'standard_fonts')),
    cMapUrl: withSep(path.join(base, 'cmaps')),
    cMapPacked: true,
  };
}

export const ROOT_DIR = ROOT;
