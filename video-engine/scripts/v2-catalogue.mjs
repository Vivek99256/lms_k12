// Writes src/v2/catalogue.generated.json from the components' metadata (no React, no browser, no network).
//   node scripts/v2-catalogue.mjs            write the file
//   node scripts/v2-catalogue.mjs --check    exit 1 when the file is out of date (nothing is written)
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'src/v2/catalogue.generated.json');
const {serialiseCatalogue, buildCatalogue} = await import(pathToFileURL(path.join(root, 'src/v2/catalogue.ts')).href);
const text = serialiseCatalogue(buildCatalogue());
const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
const c = JSON.parse(text);
const summary = `${c.packs.length} packs, ${c.packs.reduce((n, p) => n + p.components.length, 0)} components`;
if (process.argv.includes('--check')) {
  if (current === text) { console.log(`catalogue is up to date (${summary})`); process.exit(0); }
  console.error('catalogue.generated.json is out of date: run node scripts/v2-catalogue.mjs');
  process.exit(1);
}
fs.writeFileSync(file, text);
console.log(`${current === text ? 'unchanged' : 'written'} ${path.relative(root, file)} (${summary})`);
