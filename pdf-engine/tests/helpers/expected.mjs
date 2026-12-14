// Compares an extraction with a fixture's *.expected.json. The expected files are written from the fixture's SOURCE (the data / HTML the
// PDF was printed from), never from the engine's output, so a pass means "the extractor recovered what the page really says".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractPdf } from '../../src/extract/index.mjs';
import { similarity } from './similarity.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES = path.join(here, '..', 'fixtures', 'step2');
const cache = new Map();

/** Extract a step2 fixture once per test process. */
export async function load(name, options = {}) {
  const key = name + JSON.stringify(options);
  if (!cache.has(key)) cache.set(key, extractPdf(fs.readFileSync(path.join(FIXTURES, `${name}.pdf`)), { fileName: `${name}.pdf`, ...options }));
  return cache.get(key);
}
export const expectedOf = (name) => JSON.parse(fs.readFileSync(path.join(FIXTURES, `${name}.expected.json`), 'utf8'));

export const norm = (s) => String(s ?? '').normalize('NFC').replace(/[\s ​-‍]+/g, ' ').trim();
export const allBlocks = (doc) => doc.pages.flatMap((p) => p.blocks);
const tableOf = (doc, b) => doc.pages[b.page - 1].tables.find((t) => t.id === b.tableId);

// Heading levels are RELATIVE (ranked by font size inside the document), not the source's h1/h2/h3. Tests opt in to ignoring them.
const RELAXED = { levels: false };
const MATCH = {
  // A first-page title may come out as 'title' or as a level-1 heading depending on whether the document has another larger heading.
  title: (b) => b.type === 'title' || (b.type === 'heading' && b.level === 1),
  h2: (b) => b.type === 'heading' && (RELAXED.levels || b.level === 2),
  h3: (b) => b.type === 'heading' && (RELAXED.levels || b.level === 3),
  paragraph: (b) => b.type === 'paragraph',
  bullets: (b) => b.type === 'list' && b.ordered === false,
  numbered: (b) => b.type === 'list' && b.ordered === true,
  caption: (b) => b.type === 'caption',
  table: (b) => b.type === 'table',
  raw: (b) => b.type !== 'table' && b.type !== 'figure',
};

/**
 * Walks the expected items in order and finds each one in the engine's blocks AFTER the previous match, so a wrong reading order is a
 * failure. Returns { problems[], minSimilarity, matched }.
 */
export function compareToExpected(doc, expected, { minSimilarity = 0.97, relaxHeadingLevels = false } = {}) {
  RELAXED.levels = relaxHeadingLevels;
  const blocks = allBlocks(doc);
  const problems = [];
  let cursor = 0, min = 1, matched = 0;
  expected.forEach((e, idx) => {
    const isTable = e.type === 'table';
    const want = isTable ? e.rows.flat().join(' ') : e.items ? e.items.join(' ') : e.text;
    let best = null;
    for (let i = cursor; i < blocks.length; i++) {
      const b = blocks[i];
      if (!MATCH[e.type]?.(b)) continue;
      const got = isTable ? (tableOf(doc, b)?.rows || []).flat().join(' ') : b.type === 'list' ? b.items.map((x) => x.text).join(' ') : b.text;
      const s = similarity(want, got);
      if (!best || s > best.s) best = { i, s, b };
      if (s >= 0.999) break;
    }
    if (!best) {
      const earlier = blocks.slice(0, cursor).some((b) => MATCH[e.type]?.(b) && similarity(want, b.type === 'table' ? (tableOf(doc, b)?.rows || []).flat().join(' ') : b.text || '') > minSimilarity);
      problems.push(`#${idx} ${e.type}: ${earlier ? 'found only BEFORE the previous item (reading order)' : 'not found'}: ${String(want).slice(0, 50)}`);
      return;
    }
    if (best.s < minSimilarity) { problems.push(`#${idx} ${e.type}: similarity ${best.s.toFixed(3)} < ${minSimilarity}: ${String(want).slice(0, 50)}`); return; }
    min = Math.min(min, best.s); matched++; cursor = best.i + 1;
    if (isTable) {
      const t = tableOf(doc, best.b);
      e.rows.forEach((row, r) => row.forEach((cell, c) => { if (norm(t?.rows?.[r]?.[c]) !== norm(cell)) problems.push(`#${idx} table cell [${r}][${c}] expected "${cell}" got "${t?.rows?.[r]?.[c]}"`); }));
      if (t.rows.length !== e.rows.length) problems.push(`#${idx} table has ${t.rows.length} rows, expected ${e.rows.length}`);
    }
  });
  return { problems, minSimilarity: min, matched, total: expected.length };
}

/** indic-unicode.expected.json is stored per page ({page,title,h2,paragraphs,...}); flatten it to the common item list. */
export function flattenPerPage(pages) {
  return pages.flatMap((p) => [
    p.title && { type: 'title', text: p.title }, p.h2 && { type: 'h2', text: p.h2 },
    ...(p.paragraphs || []).map((t) => ({ type: 'paragraph', text: t })),
  ].filter(Boolean));
}
