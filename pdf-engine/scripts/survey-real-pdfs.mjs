// Read-only survey: runs the engine over real PDFs already in the system (nothing is modified or copied).
import fs from 'node:fs';
import path from 'node:path';
import { extractPdf } from '../src/extract/index.mjs';

const roots = process.argv.slice(2);
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (['node_modules', 'vendor', '.git', 'out'].includes(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.pdf$/i.test(e.name)) files.push(p); } };
roots.forEach(walk);
const rows = [];
for (const f of files) {
  const sz = fs.statSync(f).size; if (sz > 40e6 || sz < 2000) continue;
  const t = performance.now();
  const d = await extractPdf(fs.readFileSync(f), { fileName: path.basename(f), limits: { maxPages: 30, includeTextItems: false } });
  const sc = d.quality.scripts || {};
  rows.push({ file: f.replace(/\\/g, '/'), kb: Math.round(sz / 1024), status: d.status, pages: d.stats.totalPages, ocr: d.stats.ocrRequiredPages.length, tables: d.stats.tables, figs: d.stats.figures, gu: sc.gujarati || 0, hi: sc.devanagari || 0, la: sc.latin || 0, ms: Math.round(performance.now() - t), q: d.quality.score });
}
fs.writeFileSync(process.env.SURVEY_OUT || 'out/survey.json', JSON.stringify(rows, null, 1));
for (const r of rows) console.log(`${r.status.padEnd(20)} p${String(r.pages).padStart(4)} ocr${String(r.ocr).padStart(3)} t${String(r.tables).padStart(3)} gu${String(r.gu).padStart(5)} hi${String(r.hi).padStart(5)} la${String(r.la).padStart(6)} q${r.q} ${r.ms}ms ${r.file.split('/').slice(-3).join('/')}`);
console.log(rows.length, 'files');
