// Runs the Step 3 pipeline on selected pages of a real PDF and reports, per page: text-layer reliability, OCR confidence, agreement,
// the decision, and time. Also writes the rendered page and both texts so they can be checked against the visible page by eye.
//   node scripts/eval-real.mjs <file.pdf> <pages e.g. 1-11 | 1,19-40,128> [--mode verify|auto|force] [--out dir] [--dpi 200] [--languages hi] [--png]
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pdfjsResources } from '../src/resources.mjs';
import { extractPage, SizeStats } from '../src/extract/page.mjs';
import { DEFAULT_LIMITS } from '../src/extract/constants.mjs';
import { createOcrContext, applyOcr, closeOcr } from '../src/ocr/stage.mjs';
import { renderGrey } from '../src/ocr/render.mjs';
import { toPng } from '../src/ocr/image.mjs';

const [file, spec] = process.argv.slice(2);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
if (!file || !spec) { console.error('usage: eval-real.mjs <pdf> <pages> [--mode m] [--out dir] [--dpi n] [--languages l] [--png]'); process.exit(2); }
const pages = spec.split(',').flatMap((s) => { const [a, b] = s.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; });
const out = arg('out', path.resolve('eval-real-out')); fs.mkdirSync(out, { recursive: true });
const name = path.basename(file, '.pdf');

const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), ...pdfjsResources(), useSystemFonts: false, isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
const octx = createOcrContext({ mode: arg('mode', 'verify'), dpi: +arg('dpi', 200), languages: arg('languages', null) });
const ctx = { limits: DEFAULT_LIMITS, sizes: new SizeStats() };
let peak = 0; const tick = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 100);
const rows = [], dump = [];
const t0 = performance.now();
for (const n of pages.filter((p) => p <= pdf.numPages)) {
  const rec = await extractPage(pdf, n, ctx);
  const t1 = performance.now();
  const res = await applyOcr(pdf, n, rec, octx, ctx);
  const ms = Math.round(performance.now() - t1);
  const e = res.extraction;
  rows.push({ page: n, rel: rec.quality.textLayer.reliability, needsOcr: rec.ocr.required, src: e?.source ?? '-', status: e?.status ?? res.ocr.error ?? '-', review: !!e?.reviewRequired, agree: res.verification?.metrics?.charAgreement ?? null, conf: res.ocrResult?.confidence ?? null, langs: res.ocrResult?.languages.used.join('+') ?? '-', steps: res.ocrResult?.preprocessing.steps.join(',') || '-', q: res.ocrResult?.orientation.quarterTurns ?? '-', ms });
  dump.push({ page: n, extraction: e, textLayer: res.textLayer?.text ?? rec.text, ocr: res.ocrResult?.text, selected: res.selected?.text, tables: (res.tables || []).length, verification: res.verification && { metrics: res.verification.metrics, pattern: res.verification.pattern, regions: res.verification.regions.map((r) => ({ status: r.status, a: r.charAgreement, tl: r.textLayer, ocr: r.ocr })) } });
  if (process.argv.includes('--png')) { const pg = await pdf.getPage(n); const r = await renderGrey(pg, 100); fs.writeFileSync(path.join(out, `${name}-p${n}.png`), await toPng(r.image)); pg.cleanup(); }
  const r = rows.at(-1);
  console.log(`p${String(n).padEnd(3)} layer=${r.rel.padEnd(24)} ${r.src.padEnd(10)} ${String(r.status).padEnd(26)} review=${r.review ? 'Y' : 'n'} agree=${r.agree ?? '-'} conf=${r.conf ?? '-'} ${r.langs} steps=${r.steps} q=${r.q} ${ms} ms`);
}
clearInterval(tick); await closeOcr(octx); await pdf.destroy();
const total = Math.round(performance.now() - t0);
fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify({ file: path.basename(file), pages: rows, dump }, null, 1));
const sum = (k) => rows.reduce((a, r) => a + (r[k] || 0), 0);
console.log(`\n${name}: ${rows.length} pages, ${total} ms total (${Math.round(total / rows.length)} ms/page incl. text extraction), OCR ms/page ${Math.round(sum('ms') / rows.length)}, peak RSS ${(peak / 1048576).toFixed(0)} MB`);
console.log(`selected: OCR ${rows.filter((r) => r.src === 'ocr').length}, text layer ${rows.filter((r) => r.src === 'text_layer').length}, review required ${rows.filter((r) => r.review).length}`);
