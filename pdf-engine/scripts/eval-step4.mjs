// Step 4 real-PDF runner: smart (production) routing over a whole PDF, with wall time, peak resident memory and the review summary.
//   node scripts/eval-step4.mjs <file.pdf> <outDir> [--mode smart|auto|off|force] [--policy sample|all|suspicious|off]
import fs from 'node:fs';
import path from 'node:path';
import { extractPdf, toMarkdown } from '../src/extract/index.mjs';

const [file, outDir, ...rest] = process.argv.slice(2);
const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d; };
const mode = opt('mode', 'smart'), policy = opt('policy', 'sample');
fs.mkdirSync(outDir, { recursive: true });
let peak = 0; const tick = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 200);
const t0 = performance.now();
const doc = await extractPdf(fs.readFileSync(file), { fileName: path.basename(file), ocr: { mode, latinVerification: { policy } } });
clearInterval(tick); peak = Math.max(peak, process.memoryUsage().rss);
const name = path.basename(file, '.pdf');
fs.writeFileSync(path.join(outDir, `${name}.${mode}.json`), JSON.stringify(doc, null, 1));
fs.writeFileSync(path.join(outDir, `${name}.${mode}.md`), toMarkdown(doc));
const trust = Object.fromEntries(Object.entries(doc.integrity?.pages ?? {}).map(([k, v]) => [k, v.length]));
console.log(JSON.stringify({ file: name, mode, policy, status: doc.status, pages: doc.pages.length, seconds: +((performance.now() - t0) / 1000).toFixed(1), peakRssMB: Math.round(peak / 1048576), integrity: doc.integrity?.level, trust, reviewRegions: doc.integrity?.reviewRequired?.length, latin: doc.integrity?.latinVerification }));
