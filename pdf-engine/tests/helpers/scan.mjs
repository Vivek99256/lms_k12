// Shared helpers for the Step 3 tests: fixture access, cached extractions, truth comparison, fake OCR workers.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPdf } from '../../src/extract/index.mjs';
import { cer, truthRows, truthLines, ocrRows } from '../../src/ocr/metrics.mjs';

export const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'step3');
export const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'));
export const bytes = (name) => fs.readFileSync(path.join(dir, `${name}.pdf`));

const cache = new Map();
/** One extraction per (fixture, options) for the whole test run: OCR is slow, and the tests only read the result. */
export async function extractCached(name, ocr, extra = {}) {
  const key = `${name}|${JSON.stringify(ocr)}|${JSON.stringify(extra)}`;
  if (!cache.has(key)) cache.set(key, extractPdf(bytes(name), { fileName: `${name}.pdf`, ocr, ...extra }));
  return cache.get(key);
}

/** CER of one page's OCR output against the text drawn into the fixture. Skewed / rotated pages use the engine's own line order. */
export function pageCer(doc, name, pageNo) {
  const p = doc.pages[pageNo - 1], tp = truth[name].pages[pageNo - 1];
  const ordered = /skew|badscan|rot/.test(name);
  const got = ordered ? p.ocrResult.lines.map((l) => l.text).join(' ') : ocrRows(p.ocrResult.words);
  return cer(ordered ? truthLines(tp) : truthRows(tp), got);
}

/** A stand-in for a tesseract.js worker: no model loading, controllable latency and failures. */
export function fakeWorkerFactory({ delayMs = 0, failOnCall = null, hang = false, text = 'Hello World again today', onRecognize = null, stats = {} } = {}) {
  stats.created = 0; stats.terminated = 0; stats.active = 0; stats.maxActive = 0; stats.calls = 0;
  return async () => {
    stats.created++;
    return {
      setParameters: async () => {},
      reinitialize: async () => {},
      terminate: async () => { stats.terminated++; },
      recognize: async () => {
        const n = ++stats.calls;
        stats.active++; stats.maxActive = Math.max(stats.maxActive, stats.active);
        try {
          onRecognize?.(n);
          if (hang) await new Promise(() => {});
          if (delayMs) await new Promise((r) => setTimeout(r, typeof delayMs === 'function' ? delayMs(n) : delayMs));
          if (failOnCall === n || (Array.isArray(failOnCall) && failOnCall.includes(n))) throw new Error('simulated worker crash');
          const words = text.split(' ').map((t, i) => ({ text: t, confidence: 92, bbox: { x0: 100 + i * 120, y0: 100, x1: 200 + i * 120, y1: 130 } }));
          return { data: { text, confidence: 92, blocks: [{ paragraphs: [{ lines: [{ bbox: { x0: 100, y0: 100, x1: 100 + words.length * 120, y1: 130 }, confidence: 92, words }] }] }] } };
        } finally { stats.active--; }
      },
    };
  };
}
