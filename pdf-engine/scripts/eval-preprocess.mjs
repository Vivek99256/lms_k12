// Step 3 evaluation: runs OCR on the scanned fixtures under different settings and compares CER/WER against the KNOWN text that was drawn
// into them (tests/fixtures/step3/truth.json), with time and peak memory. Used to decide which preprocessing is applied by default.
//   node scripts/eval-preprocess.mjs --exp dpi|preprocess|erase|lang  [--fixtures a,b] [--pages 1,2]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { OcrPool } from '../src/ocr/pool.mjs';
import { ocrPage } from '../src/ocr/run.mjs';
import { parseLanguages } from '../src/ocr/language.mjs';
import { cer, wer, truthRows, truthLines, ocrRows } from '../src/ocr/metrics.mjs';
import { pdfjsResources } from '../src/resources.mjs';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'step3');
const truth = JSON.parse(fs.readFileSync(path.join(dir, 'truth.json'), 'utf8'));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const exp = arg('exp', 'dpi');
const pagesSel = arg('pages', '1,2').split(',').map(Number);

const EXPS = {
  dpi: { fixtures: ['scan-curriculum-en', 'scan-curriculum-hi', 'scan-curriculum-gu', 'scan-en-100dpi', 'scan-hi-badscan'], variants: [150, 200, 300].map((dpi) => ({ label: `dpi ${dpi}`, o: { dpi } })) },
  preprocess: { fixtures: ['scan-en-skew3', 'scan-hi-skew3', 'scan-en-noisy', 'scan-hi-noisy', 'scan-en-lowcontrast', 'scan-hi-lowcontrast', 'scan-en-uneven', 'scan-hi-uneven', 'scan-en-blur', 'scan-en-badscan', 'scan-hi-badscan', 'scan-en-rot90', 'scan-hi-rot180'],
    variants: [{ label: 'none', o: { preprocess: 'none' } }, { label: 'auto', o: { preprocess: 'auto' } }, { label: 'stretch', o: { preprocess: ['stretch'] } }, { label: 'median', o: { preprocess: ['median'] } }, { label: 'adaptive', o: { preprocess: ['adaptive'] } }, { label: 'deskew', o: { preprocess: ['deskew'] } }] },
  erase: { fixtures: ['scan-curriculum-en', 'scan-curriculum-hi', 'scan-curriculum-gu'], variants: [{ label: 'keep borders', o: { eraseRules: false } }, { label: 'erase borders', o: { eraseRules: true } }] },
  lang: { fixtures: ['scan-curriculum-en', 'scan-curriculum-hi', 'scan-curriculum-gu', 'scan-mixed'], variants: [{ label: 'all 3 langs', o: { languages: ['en', 'hi', 'gu'] } }, { label: 'auto', o: {} }, { label: 'correct set', o: { __truthLang: true } }] },
};
const E = EXPS[exp]; if (!E) throw new Error(`unknown --exp ${exp}`);
const fixtures = arg('fixtures') ? arg('fixtures').split(',') : E.fixtures;

const pool = new OcrPool();
let peak = 0; const tick = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 100);
const results = {};
for (const f of fixtures) {
  const file = path.join(dir, `${f}.pdf`); if (!fs.existsSync(file)) { console.log('missing', f); continue; }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), ...pdfjsResources(), useSystemFonts: false, verbosity: 0 }).promise;
  for (const pn of pagesSel.filter((n) => n <= doc.numPages)) {
    const page = await doc.getPage(pn);
    const tp = truth[f]?.pages?.[pn - 1]; if (!tp) continue;
    const skewed = /skew|badscan/.test(f);
    const ref = skewed ? truthLines(tp) : truthRows(tp);
    for (const v of E.variants) {
      const o = { ...v.o };
      if (o.__truthLang) { delete o.__truthLang; o.languages = [truth[f].lang === 'mixed' ? 'en' : truth[f].lang]; if (truth[f].lang === 'mixed') o.languages = ['en', 'hi', 'gu']; }
      if (o.languages) o.languages = parseLanguages(o.languages);
      let r;
      try { r = await ocrPage(page, { pool, dpi: 200, timeoutMs: 60_000, ...o }); } catch (e) {
        const k = v.label; results[k] ??= { c: [], w: [], ms: [], conf: [], failed: 0 }; results[k].failed = (results[k].failed || 0) + 1; results[k].c.push(1); results[k].w.push(1); results[k].ms.push(60_000); results[k].conf.push(0);
        console.log(`${f} p${pn} [${k}] FAILED ${e.code || e.message} (counted as CER 100%, 60 s)`); continue;
      }
      // a skewed page cannot be regrouped into rows by y; use the engine's own line order there
      const got = /skew|badscan/.test(f) ? r.lines.map((l) => l.text).join(' ') : ocrRows(r.words);
      const k = v.label; results[k] ??= { c: [], w: [], ms: [], conf: [] };
      results[k].c.push(cer(ref, got)); results[k].w.push(wer(ref, got)); results[k].ms.push(r.timing.totalMs); results[k].conf.push(r.confidence);
      console.log(`${f} p${pn} [${k}] CER ${(cer(ref, got) * 100).toFixed(1)}% WER ${(wer(ref, got) * 100).toFixed(1)}% conf ${r.confidence} ${r.timing.totalMs} ms steps=${r.preprocessing.steps.join(',') || '-'} q=${r.orientation.quarterTurns} langs=${r.languages.used.join('+')}`);
    }
    page.cleanup();
  }
  await doc.destroy();
}
clearInterval(tick); await pool.terminate();
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
console.log('\nvariant'.padEnd(18), 'mean CER'.padStart(10), 'mean WER'.padStart(10), 'mean conf'.padStart(10), 'mean ms'.padStart(9), 'pages');
for (const [k, v] of Object.entries(results)) console.log(k.padEnd(17), v.failed ? `(${v.failed} timed out)`.padEnd(14) : ''.padEnd(14), `${(mean(v.c) * 100).toFixed(2)}%`.padStart(10), `${(mean(v.w) * 100).toFixed(2)}%`.padStart(10), mean(v.conf).toFixed(1).padStart(10), String(Math.round(mean(v.ms))).padStart(9), v.c.length);
console.log(`peak RSS ${(peak / 1048576).toFixed(0)} MB`);
