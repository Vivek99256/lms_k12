// Counting-model helpers: place value, tally groups and grid fitting for arrays of counters. Pure; importable by plain Node.

export const MAX_BLOCK_VALUE = 999; // hundreds, tens, ones as flat tiles; larger numbers need a different model

/** Place-value parts of a whole number: 342 -> {hundreds: 3, tens: 4, ones: 2}. */
export function decompose(n: number): {hundreds: number; tens: number; ones: number} {
  const v = Math.max(0, Math.min(MAX_BLOCK_VALUE, Math.floor(Number.isFinite(n) ? n : 0)));
  return {hundreds: Math.floor(v / 100), tens: Math.floor((v % 100) / 10), ones: v % 10};
}
export const valueOf = (d: {hundreds: number; tens: number; ones: number}): number => d.hundreds * 100 + d.tens * 10 + d.ones;

/** Tally groups: every complete group of five is four strokes crossed by a fifth. */
export function tallyGroups(n: number): {full: number; rest: number} {
  const v = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
  return {full: Math.floor(v / 5), rest: v % 5};
}

/** Largest square cell size for a rows x cols grid inside width x height, with a gap that is a fraction of the cell. */
export function fitGrid(rows: number, cols: number, width: number, height: number, gapFrac = 0.18, extraCols = 0, extraRows = 0) {
  const r = Math.max(1, rows), c = Math.max(1, cols);
  // total = cell * (c + (c - 1) * gapFrac) + extras that the caller counts in whole cells
  const cell = Math.min(width / (c + (c - 1) * gapFrac + extraCols), height / (r + (r - 1) * gapFrac + extraRows));
  const gap = cell * gapFrac;
  const w = c * cell + (c - 1) * gap, h = r * cell + (r - 1) * gap;
  return {cell, gap, w, h, x0: (width - w) / 2, y0: (height - h) / 2};
}

export type Range = {from: number; to: number}; // inclusive, 0-based
/** Split `n` cells at index `k` into [0..k-1] and [k..n-1] (empty parts omitted). */
export function splitAt(n: number, k: number): Range[] {
  const cut = Math.max(0, Math.min(n, Math.floor(k)));
  const out: Range[] = [];
  if (cut > 0) out.push({from: 0, to: cut - 1});
  if (cut < n) out.push({from: cut, to: n - 1});
  return out;
}

// ------------------------------------------------------------------------------------------------ base-ten layout

export type Slot = {x: number; y: number; w: number; h: number};
export type Level = 0 | 1 | 2; // ones, tens, hundreds
export type BaseTenLayout = {c: number; boxes: Record<Level, Slot>; slots: (n: number) => Record<Level, Slot[]>; headingY: number};

/** Positions of `count` tiles of a place value inside a column box. A flat is 10c x 10c, a rod c x 10c, a unit c x c. */
export function columnSlots(level: Level, count: number, c: number, box: Slot): Slot[] {
  const out: Slot[] = [];
  if (level === 2) {
    const gap = c * 0.8, tile = 10 * c, per = Math.max(1, Math.floor((box.w + gap) / (tile + gap)));
    for (let i = 0; i < count; i++) { const col = i % per, row = Math.floor(i / per); out.push({x: box.x + col * (tile + gap), y: box.y + row * (tile + gap), w: tile, h: tile}); }
  } else if (level === 1) {
    const gap = c * 0.55, tile = c, per = Math.max(1, Math.floor((box.w + gap) / (tile + gap)));
    for (let i = 0; i < count; i++) { const col = i % per, row = Math.floor(i / per); out.push({x: box.x + col * (tile + gap), y: box.y + row * (10 * c + gap), w: tile, h: 10 * c}); }
  } else {
    const gap = c * 0.3, per = Math.max(1, Math.min(5, Math.floor((box.w + gap) / (c + gap))));
    for (let i = 0; i < count; i++) { const col = i % per, row = Math.floor(i / per); out.push({x: box.x + col * (c + gap), y: box.y + row * (c + gap), w: c, h: c}); }
  }
  return out;
}

const extent = (slots: Slot[]) => ({w: slots.length ? Math.max(...slots.map((s) => s.x + s.w)) : 0, h: slots.length ? Math.max(...slots.map((s) => s.y + s.h)) : 0});

/**
 * Largest tile size `c` such that every place value, for every state in `counts` (for example before and after a regrouping), fits its column.
 * Columns are three equal thirds of the width; the bottom `headingH` px are kept for the column headings.
 */
export function fitBaseTen(counts: {hundreds: number; tens: number; ones: number}[], width: number, height: number, headingH: number, gap = 24): {c: number; boxes: Record<Level, Slot>} {
  const colW = (width - 2 * gap) / 3, usableH = Math.max(40, height - headingH);
  const boxes: Record<Level, Slot> = {2: {x: 0, y: 0, w: colW, h: usableH}, 1: {x: colW + gap, y: 0, w: colW, h: usableH}, 0: {x: 2 * (colW + gap), y: 0, w: colW, h: usableH}};
  const max = {hundreds: Math.max(0, ...counts.map((k) => k.hundreds)), tens: Math.max(0, ...counts.map((k) => k.tens)), ones: Math.max(0, ...counts.map((k) => k.ones))};
  let c = Math.min(usableH / 10, colW / 3);
  for (let i = 0; i < 80; i++, c *= 0.95) {
    const fits = (lvl: Level, n: number) => { const e = extent(columnSlots(lvl, n, c, {...boxes[lvl], x: 0, y: 0})); return e.w <= colW + 0.5 && e.h <= usableH + 0.5; };
    if (fits(2, max.hundreds) && fits(1, max.tens) && fits(0, max.ones)) break;
  }
  return {c, boxes};
}

/** Counts after breaking one tile of `from` into ten of the level below (`break`) or merging ten into one of the level above (`make`). Null when impossible. */
export function regroupCounts(d: {hundreds: number; tens: number; ones: number}, from: 'hundreds' | 'tens' | 'ones', mode: 'break' | 'make'): {hundreds: number; tens: number; ones: number} | null {
  const r = {...d};
  if (mode === 'break') {
    if (from === 'hundreds' && r.hundreds >= 1) { r.hundreds -= 1; r.tens += 10; return r; }
    if (from === 'tens' && r.tens >= 1) { r.tens -= 1; r.ones += 10; return r; }
    return null;
  }
  // make: ten units of `from` become one of the next level up
  if (from === 'ones' && r.ones >= 10) { r.ones -= 10; r.tens += 1; return r; }
  if (from === 'tens' && r.tens >= 10) { r.tens -= 10; r.hundreds += 1; return r; }
  return null;
}

/**
 * The tile counts before and after a regroup of `value`. A number's own digits never hold ten of a kind, so "make" starts from the number drawn with one tile
 * of the next level already broken up (138 as 1 hundred, 2 tens, 18 ones) and ends on the digits. Null when that is impossible (nothing to break up).
 */
export function regroupStates(value: number, from: 'hundreds' | 'tens' | 'ones', mode: 'break' | 'make') {
  const d = decompose(value);
  if (mode === 'break') { const after = regroupCounts(d, from, 'break'); return after ? {before: d, after} : null; }
  const up = from === 'ones' ? 'tens' : from === 'tens' ? 'hundreds' : null;
  if (!up) return null;
  const before = regroupCounts(d, up, 'break');
  const after = before ? regroupCounts(before, from, 'make') : null;
  return before && after ? {before, after} : null;
}
