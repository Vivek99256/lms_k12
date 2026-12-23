// Table detection. Two independent signals, never a fixed template:
//  1. ruled tables: horizontal + vertical ruling lines forming a grid (exact; spans from missing dividers)
//  2. aligned tables: consecutive rows whose chunks start at the same x positions (no rules; lower confidence, always labelled)
import { buildRows, composeText, median, makeChunks } from './layout.mjs';
import { BULLETS } from './constants.mjs';

const TOL = 2.5;

function cluster(vals, tol) {
  const s = [...vals].sort((a, b) => a - b); const out = [];
  for (const v of s) { const l = out[out.length - 1]; if (l && v - l.max <= tol) { l.vals.push(v); l.max = v; } else out.push({ vals: [v], max: v }); }
  return out.map((c) => c.vals.reduce((a, b) => a + b, 0) / c.vals.length);
}

function components(rules) {
  const parent = rules.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a, b) => { parent[find(a)] = find(b); };
  const touch = (a, b) => {
    if (a.orient === b.orient) {
      if (a.orient === 'h') return Math.abs(a.y0 - b.y0) <= TOL && a.x0 <= b.x1 + TOL && b.x0 <= a.x1 + TOL;
      return Math.abs(a.x0 - b.x0) <= TOL && a.y0 <= b.y1 + TOL && b.y0 <= a.y1 + TOL;
    }
    const h = a.orient === 'h' ? a : b, v = a.orient === 'h' ? b : a;
    return v.x0 >= h.x0 - TOL && v.x0 <= h.x1 + TOL && h.y0 >= v.y0 - TOL && h.y0 <= v.y1 + TOL;
  };
  for (let i = 0; i < rules.length; i++) for (let j = i + 1; j < rules.length; j++) if (touch(rules[i], rules[j])) union(i, j);
  const groups = new Map();
  rules.forEach((r, i) => { const k = find(i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  return [...groups.values()];
}

const inside = (it, b, pad = 1) => { const cx = (it.x0 + it.x1) / 2, cy = (it.y0 + it.y1) / 2; return cx >= b.x0 - pad && cx <= b.x1 + pad && cy >= b.y0 - pad && cy <= b.y1 + pad; };

const NUMBERED = /^\(?[\p{Nd}]{1,3}[.)]\s|^\(?[a-zA-Z][.)]\s/u;
/**
 * Cell text stays one string (Step 2 contract). A cell that holds several paragraphs or bullet items also gets `paragraphs`, so a long
 * cell (NCERT learning-outcome tables) keeps its items separate instead of one run-on sentence.
 */
function cellText(items) {
  const real = items.filter((i) => !i.space);
  if (!real.length) return { text: '', bold: false, paragraphs: [] };
  const rows = buildRows(items);
  const parts = rows.map((r) => ({ ...composeText(r.items, r.size), baseline: r.baseline, size: r.size }));
  const pitch = median(parts.slice(1).map((p, i) => p.baseline - parts[i].baseline).filter((d) => d > 0)) || 0;
  const paragraphs = [];
  parts.forEach((p, i) => {
    const t = p.text.trim(); if (!t) return;
    const first = t.split(/\s+/)[0];
    const marker = BULLETS.has(first) ? first : (NUMBERED.test(t) ? first : null);
    const gap = i && pitch ? p.baseline - parts[i - 1].baseline : 0;
    const prevEnd = i ? parts[i - 1].text.trim() : '';
    const sentenceEnd = /[।.?!][)'’”]*$/.test(prevEnd); // an item that ends with a full stop is complete; the next line starts a new item
    if (!paragraphs.length || marker || sentenceEnd || (pitch && gap > 1.5 * pitch)) paragraphs.push({ marker, text: marker && BULLETS.has(marker) ? t.slice(marker.length).trim() : t });
    else paragraphs[paragraphs.length - 1].text += ' ' + t;
  });
  return { text: parts.map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim(), bold: parts.every((p) => p.boldFraction > 0.9), paragraphs: paragraphs.map((p) => ({ ...p, text: p.text.replace(/\s+/g, ' ').trim() })) };
}

/** Ruled tables. Returns {tables, consumed:Set(items)} */
export function detectRuledTables(rules, items, fills = []) {
  const tables = []; const consumed = new Set(); const boxes = [];
  // Ignore page-wide hairlines that belong to nothing (header underline etc.) by requiring a real grid.
  for (const comp of components(rules)) {
    const hs = comp.filter((r) => r.orient === 'h'), vs = comp.filter((r) => r.orient === 'v');
    if (hs.length < 2 || vs.length < 2) continue;
    const xs = cluster(vs.map((v) => v.x0), TOL), ys = cluster(hs.map((h) => h.y0), TOL);
    if (xs.length < 2 || ys.length < 2) continue;
    const bbox = { x0: xs[0], x1: xs[xs.length - 1], y0: ys[0], y1: ys[ys.length - 1] };
    const nR = ys.length - 1, nC = xs.length - 1;
    // One bordered cell is a text box (a note, a definition), not a table. Its text stays in the normal flow, marked as boxed.
    if (nR === 1 && nC === 1) { boxes.push({ bbox: [bbox.x0, bbox.y0, bbox.x1, bbox.y1] }); continue; }
    const vAt = (x, ymid) => vs.some((v) => Math.abs(v.x0 - x) <= TOL && v.y0 - TOL <= ymid && v.y1 + TOL >= ymid);
    const hAt = (y, xmid) => hs.some((h) => Math.abs(h.y0 - y) <= TOL && h.x0 - TOL <= xmid && h.x1 + TOL >= xmid);
    const taken = Array.from({ length: nR }, () => Array(nC).fill(false));
    const cells = [];
    for (let r = 0; r < nR; r++) for (let c = 0; c < nC; c++) {
      if (taken[r][c]) continue;
      let cs = 1, rs = 1;
      const ymid = (ys[r] + ys[r + 1]) / 2;
      while (c + cs < nC && !vAt(xs[c + cs], ymid)) cs++;
      for (;;) {
        if (r + rs >= nR) break;
        const xmid = (xs[c] + xs[c + 1]) / 2;
        if (hAt(ys[r + rs], xmid)) break;
        rs++;
      }
      for (let rr = r; rr < r + rs; rr++) for (let cc = c; cc < c + cs; cc++) taken[rr][cc] = true;
      cells.push({ row: r, col: c, rowSpan: rs, colSpan: cs, bbox: [xs[c], ys[r], xs[c + cs], ys[r + rs]] });
    }
    const inTable = items.filter((i) => inside(i, bbox));
    for (const cell of cells) {
      const b = { x0: cell.bbox[0], y0: cell.bbox[1], x1: cell.bbox[2], y1: cell.bbox[3] };
      const its = inTable.filter((i) => inside(i, b, 0));
      const t = cellText(its);
      cell.text = t.text; cell.bold = t.bold; if (t.paragraphs.length > 1) cell.paragraphs = t.paragraphs;
      its.forEach((i) => consumed.add(i));
    }
    // A note box drawn in the same frame under the table ("For the details of ... refer to circular ...") is one cell spanning every column, with
    // sentence-length text. It is not a table row: it goes back to the normal text flow as a boxed paragraph.
    let nRows = nR;
    const lastCells = cells.filter((c) => c.row + c.rowSpan - 1 === nRows - 1);
    if (nRows >= 3 && nC >= 2 && lastCells.length === 1 && lastCells[0].colSpan === nC && lastCells[0].rowSpan === 1 && (lastCells[0].text.match(/\S+/g) || []).length >= 8) {
      const note = lastCells[0];
      cells.splice(cells.indexOf(note), 1);
      for (const i of inTable) if (inside(i, { x0: note.bbox[0], y0: note.bbox[1], x1: note.bbox[2], y1: note.bbox[3] }, 0)) consumed.delete(i);
      boxes.push({ bbox: note.bbox.slice(), note: true });
      nRows--; ys.pop(); bbox.y1 = ys[ys.length - 1];
    }
    // A header band drawn as ONE shaded shape (no vertical separators) over several columns: when its text falls into separate chunks that each sit
    // inside one of the columns below, they are that many header cells. A merged header ("Class 9" centred over two columns) is one chunk and stays merged.
    const split = [];
    for (const cell of cells.filter((c) => c.row === 0 && c.rowSpan === 1 && c.colSpan > 1)) {
      const b = { x0: cell.bbox[0], y0: cell.bbox[1], x1: cell.bbox[2], y1: cell.bbox[3] };
      const its = inTable.filter((i) => inside(i, b, 0));
      const chunks = buildRows(its).flatMap((r) => makeChunks(r));
      const edges = xs.filter((x) => x >= cell.bbox[0] - TOL && x <= cell.bbox[2] + TOL);
      const colOf = (ch) => { for (let k = 0; k + 1 < edges.length; k++) if (ch.x0 >= edges[k] - 2 && ch.x1 <= edges[k + 1] + 2) return k; return -1; };
      const where = chunks.map(colOf);
      if (chunks.length >= 2 && where.every((k) => k >= 0) && new Set(where).size >= 2) split.push({ cell, edges, chunks, where });
    }
    for (const sp of split) {
      const { cell, edges, chunks, where } = sp;
      cells.splice(cells.indexOf(cell), 1);
      const c0 = xs.findIndex((x) => Math.abs(x - edges[0]) <= TOL);
      edges.slice(0, -1).forEach((x, k) => cells.push({ row: 0, col: c0 + k, rowSpan: 1, colSpan: 1, bbox: [x, cell.bbox[1], edges[k + 1], cell.bbox[3]], text: chunks.filter((_, j) => where[j] === k).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0).map((ch) => ch.text.trim()).join(' '), bold: cell.bold, splitFromMergedBand: true }));
    }
    cells.sort((a, b) => a.row - b.row || a.col - b.col);
    const grid = Array.from({ length: nRows }, () => Array(nC).fill(''));
    for (const c of cells) grid[c.row][c.col] = c.text;
    const first = cells.filter((c) => c.row === 0 && c.text);
    // header evidence: bold text, or a shaded band over the first row that the second row does not have
    const covered = (r) => { const y0 = ys[r], y1 = ys[r + 1]; const w = bbox.x1 - bbox.x0; let sum = 0; for (const f of fills) { const ox = Math.min(f.x1, bbox.x1) - Math.max(f.x0, bbox.x0), oy = Math.min(f.y1, y1) - Math.max(f.y0, y0); if (ox > 0 && oy > 0.6 * (y1 - y0)) sum += ox; } return sum / w; };
    const shadedHeader = nRows >= 2 && covered(0) >= 0.8 && covered(1) < 0.3;
    tables.push({
      detection: 'ruled', confidence: 0.95, bbox: [bbox.x0, bbox.y0, bbox.x1, bbox.y1], nRows, nCols: nC, cells: cells.map(({ bold, ...c }) => c), rows: grid,
      headerRows: (first.length && first.every((c) => c.bold)) || (shadedHeader && first.length) ? 1 : null,
      warnings: split.length ? ['A header band drawn as one shape was split into cells where its text lines up with the columns below.'] : [],
    });
  }
  return { tables, consumed, boxes };
}

/**
 * Tables whose cells are SHADED BOXES with no ruling lines (the NCERT learning-outcome tables: a dark header band over two tinted columns).
 * The edges of the boxes play the role of ruling lines, so the exact same grid / span logic applies. Page-sized backgrounds are not boxes.
 */
export function detectShadedTables(fills, items, pageW, pageH, taken = []) {
  const usable = fills.filter((f) => f.x1 - f.x0 >= 20 && f.y1 - f.y0 >= 10 && (f.x1 - f.x0) * (f.y1 - f.y0) <= 0.5 * pageW * pageH
    && !taken.some((t) => f.x0 >= t[0] - 3 && f.x1 <= t[2] + 3 && f.y0 >= t[1] - 3 && f.y1 <= t[3] + 3));
  if (usable.length < 2) return { tables: [], consumed: new Set(), boxes: [] };
  const rules = usable.flatMap((f) => [
    { orient: 'h', x0: f.x0, x1: f.x1, y0: f.y0, y1: f.y0, w: 1 }, { orient: 'h', x0: f.x0, x1: f.x1, y0: f.y1, y1: f.y1, w: 1 },
    { orient: 'v', x0: f.x0, x1: f.x0, y0: f.y0, y1: f.y1, w: 1 }, { orient: 'v', x0: f.x1, x1: f.x1, y0: f.y0, y1: f.y1, w: 1 }]);
  const r = detectRuledTables(rules, items, usable);
  // Per-line shading strips around ONE column of text (a shaded text box, Word paragraph shading) are not a table: fewer than two columns carry text.
  r.tables = r.tables.filter((t) => {
    if (new Set(t.cells.filter((c) => c.text).map((c) => c.col)).size >= 2) return true;
    r.boxes.push({ bbox: t.bbox.slice(), shadedBox: true });
    for (const i of items) if (inside(i, { x0: t.bbox[0], y0: t.bbox[1], x1: t.bbox[2], y1: t.bbox[3] }, 0)) r.consumed.delete(i);
    return false;
  });
  for (const t of r.tables) { t.detection = 'shaded'; t.confidence = 0.8; t.warnings = [...t.warnings, 'Cell boundaries come from shaded boxes, not ruling lines.']; }
  return r;
}

/**
 * A header band and the body below it are often drawn as two separate shapes. Tables that touch end to end, with the same column edges,
 * are ONE table. The merged table says it was joined and keeps every cell's own coordinates.
 */
export function mergeStackedTables(tables) {
  const sorted = [...tables].sort((a, b) => a.bbox[1] - b.bbox[1]);
  const out = [];
  for (const t of sorted) {
    const p = out[out.length - 1];
    const colEdges = (x) => [...new Set(x.cells.flatMap((c) => [Math.round(c.bbox[0]), Math.round(c.bbox[2])]))].sort((a, b) => a - b);
    const sameCols = p && p.nCols === t.nCols && colEdges(p).length === colEdges(t).length && colEdges(p).every((v, i) => Math.abs(v - colEdges(t)[i]) <= 3);
    if (p && p.detection !== 'aligned' && t.detection !== 'aligned' && sameCols && Math.abs(t.bbox[1] - p.bbox[3]) <= 6) {
      const cells = [...p.cells, ...t.cells.map((c) => ({ ...c, row: c.row + p.nRows }))];
      const rows = [...p.rows, ...t.rows];
      const headerRows = p.headerRows ?? (p.nRows === 1 && t.nRows >= 1 ? 1 : null);
      out[out.length - 1] = { ...p, detection: p.detection === t.detection ? p.detection : 'ruled+shaded', bbox: [Math.min(p.bbox[0], t.bbox[0]), p.bbox[1], Math.max(p.bbox[2], t.bbox[2]), t.bbox[3]], nRows: p.nRows + t.nRows, cells, rows, headerRows, confidence: Math.min(p.confidence, t.confidence),
        warnings: [...new Set([...p.warnings, ...t.warnings, ...(p.headerRows == null && headerRows === 1 ? ['Header row inferred from position: a single-row band directly above the body.'] : [])])], mergedFrom: 2 };
    } else out.push(t);
  }
  return out;
}

/** Aligned (rule-less) tables from chunked rows. `rows` come from buildRows + makeChunks; only rows with >=2 chunks can start/continue a run. */
export function detectAlignedTables(rows, body) {
  const tables = []; const usedRows = new Set();
  const cand = rows.filter((r) => r.chunks.length >= 2);
  let run = [];
  const closeRun = () => {
    if (run.length >= 3) {
      const t = tryBuild(run, body);
      if (t) { tables.push(t); run.forEach((r) => usedRows.add(r.id)); }
    }
    run = [];
  };
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered = [...rows].sort((a, b) => a.baseline - b.baseline);
  // A list item is drawn as [bullet glyph] [text]: two chunks, but not table cells
  const isBulletRow = (r) => r.chunks.length >= 2 && r.chunks[0].len <= 2 && (BULLETS.has(r.chunks[0].text.trim()) || /^[o○◦▪]$/.test(r.chunks[0].text.trim()) || /[\uf000-\uf8ff]/.test(r.chunks[0].text));
  // A large bold section heading must never be pulled into an aligned-table run (e.g., beside a margin note).
  const hasSectionHeading = (r) => r.chunks.some((c) => c.size >= body * 1.2 && c.boldFraction > 0.9 && c.len <= 100 && !/[.;,]$/.test(c.text.trim()));
  for (const r of ordered) {
    if (isBulletRow(r) || hasSectionHeading(r)) { closeRun(); continue; }
    const prev0 = run[run.length - 1];
    if (r.chunks.length < 2) {
      // A wrapped cell: one column carries on while the other is empty. It joins the run only when it starts exactly under a column of the run
      // and sits close to the line above; whether it is a new row or a wrapped line is decided from the row spacing in tryBuild.
      const c = r.chunks[0];
      if (prev0 && c && c.len <= 60 && r.baseline - prev0.baseline <= 1.6 * Math.max(prev0.size, r.size)
        && run.some((q) => q.chunks.length >= 2 && q.chunks.some((k) => Math.abs(k.x0 - c.x0) <= 4))) { run.push(r); continue; }
      closeRun(); continue;
    }
    const prev = run[run.length - 1];
    if (prev && r.baseline - prev.baseline > 2.6 * Math.max(prev.size, r.size)) closeRun();
    run.push(r);
  }
  closeRun();
  void cand; void byId;
  return { tables, usedRows };
}

/** Physical lines -> logical rows. Padded table rows are spaced wider than the lines inside one cell; where all spacing is equal every line is a row. */
function groupWrapped(run) {
  if (run.length < 3) return run.map((r) => [r]);
  const pitches = run.slice(1).map((r, i) => r.baseline - run[i].baseline);
  const lo = Math.min(...pitches), hi = Math.max(...pitches);
  const groups = [[run[0]]];
  if (hi < 1.25 * lo) { run.slice(1).forEach((r) => groups.push([r])); return groups; }
  run.slice(1).forEach((r, i) => { if (pitches[i] <= 1.15 * lo) groups[groups.length - 1].push(r); else groups.push([r]); });
  return groups;
}

function tryBuild(run0, body) {
  const groups = groupWrapped(run0);
  const hasSingles = run0.some((r) => r.chunks.length < 2);
  // a run that only exists because of single-chunk lines, without any spacing evidence of wrapping, is not a table
  if (hasSingles && groups.length === run0.length) return null;
  const run = groups.length === run0.length ? run0 : groups.map((g) => ({ id: g[0].id, ids: g.map((r) => r.id), chunks: g.flatMap((r) => r.chunks), x0: Math.min(...g.map((r) => r.x0)), x1: Math.max(...g.map((r) => r.x1)), y0: Math.min(...g.map((r) => r.y0)), y1: Math.max(...g.map((r) => r.y1)), baseline: g[0].baseline, size: g[0].size, wrapped: g.length > 1 }));
  if (groups.length !== run0.length && run.length < 3) return null;
  const x0s = cluster(run.flatMap((r) => r.chunks.map((c) => c.x0)), 4);
  const support = (x) => run.filter((r) => r.chunks.some((c) => Math.abs(c.x0 - x) <= 4)).length;
  const cols = x0s.filter((x) => support(x) >= Math.max(2, Math.ceil(run.length * 0.6)));
  if (cols.length < 2) return null;
  const colOf = (c) => { let k = 0; for (let i = 0; i < cols.length; i++) if (c.x0 >= cols[i] - 4) k = i; return k; };
  const grid = run.map((r) => { const row = Array(cols.length).fill(''); for (const c of [...r.chunks].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) { const k = colOf(c); row[k] = row[k] ? row[k] + ' ' + c.text : c.text; } return row; });
  // a first column made only of list markers is a list, not a table
  // A first column that is (mostly) list markers (a. b. c. / i. ii. / bullets) is a list whose items carry on in the second column, not a table
  const MARK = /^(\(?[\p{Nd}]{1,3}[.)]|\(?[a-zA-Z][.)]|\(?[ivxlcdm]{1,6}[.)]?|[•▪◦‣∙●■□○–—*·\uf0b7\uf0a7-])$/u;
  const markerCell = (t) => { const toks = t.trim().split(/\s+/).filter(Boolean); return toks.length > 0 && toks.every((k) => MARK.test(k)); };
  if (grid.filter((row) => markerCell(row[0])).length >= Math.ceil(0.6 * grid.length)) return null;
  const lens = run.flatMap((r) => r.chunks.map((c) => c.len));
  const colMeans = cols.map((_, k) => median(grid.map((row) => row[k].length).filter(Boolean)));
  if (median(lens) > 45) return null; // long chunks on every row = multi-column prose, not a table
  if (cols.length === 2 && run.length >= 6 && colMeans.every((m) => m > 30)) return null;
  if (cols.length === 2 && Math.max(...colMeans) > 36 && run.some((r, ri) => ri > 0 && r.chunks.some((c) => c.size >= body * 1.15 && c.boldFraction > 0.9))) return null;
  const aligned = run.filter((r) => r.chunks.every((c) => cols.some((x) => Math.abs(c.x0 - x) <= 4))).length / run.length;
  const boldFirst = run[0].chunks.every((c) => c.boldFraction > 0.9);
  const bbox = [Math.min(...run.map((r) => r.x0)), Math.min(...run.map((r) => r.y0)), Math.max(...run.map((r) => r.x1)), Math.max(...run.map((r) => r.y1))];
  return {
    detection: 'aligned', confidence: +(0.5 + 0.3 * aligned).toFixed(2), bbox, nRows: run.length, nCols: cols.length,
    // Cell boxes are the inferred column span x the text row's extent, so every cell still has source coordinates.
    cells: grid.flatMap((row, r) => row.map((text, c) => ({ row: r, col: c, rowSpan: 1, colSpan: 1, bbox: [cols[c], run[r].y0, c + 1 < cols.length ? cols[c + 1] : bbox[2], run[r].y1].map((v) => +v.toFixed(1)), text }))), rows: grid,
    headerRows: boldFirst ? 1 : null, rowIds: run.flatMap((r) => r.ids ?? [r.id]),
    warnings: ['No ruling lines: columns were inferred from text alignment. Merged cells cannot be detected.' + (run.some((r) => r.wrapped) ? ' Wrapped cell lines were joined using the row spacing.' : ' Wrapped cell text cannot be detected.')],
  };
}

/**
 * A ruled table whose LAST row lost its ruling lines (a row cut by a page break is often drawn without its bottom border): text sitting directly
 * under the table, in the table's own columns, is that row. It is added as an inferred row (every cell says so, the table says so) and the items
 * are consumed so they are not also reported as a paragraph. Nothing is added unless the text starts inside at least two of the table's columns
 * (or the one column of a one-column table), so a paragraph under a table is not pulled into it.
 */
export function adoptTrailingRow(table, items) {
  if (table.detection === 'aligned' || !table.cells?.length || table.nCols < 2) return { table, consumed: [] };
  const last = table.nRows - 1;
  const lastCells = table.cells.filter((c) => c.row === last && c.colSpan === 1);
  if (lastCells.length !== table.nCols) return { table, consumed: [] };
  const heights = table.cells.filter((c) => c.rowSpan === 1).map((c) => c.bbox[3] - c.bbox[1]);
  const h = median(heights) || 14;
  const cols = [...lastCells].sort((a, b) => a.col - b.col);
  const near = items.filter((i) => !i.space && i.y0 >= table.bbox[3] - 1 && i.y0 <= table.bbox[3] + Math.max(10, 0.6 * h) && i.x0 >= table.bbox[0] - 2 && i.x1 <= table.bbox[2] + 2);
  if (!near.length) return { table, consumed: [] };
  const colOf = (i) => cols.findIndex((c) => (i.x0 + i.x1) / 2 >= c.bbox[0] - 2 && (i.x0 + i.x1) / 2 <= c.bbox[2] + 2);
  if (near.some((i) => colOf(i) < 0)) return { table, consumed: [] };
  // one row only: every item on the same text band (a second band is a paragraph or another row, and is left alone)
  const top = Math.min(...near.map((i) => i.y0));
  const band = near.filter((i) => i.y0 <= top + 0.9 * Math.max(...near.map((x) => x.y1 - x.y0)));
  const filled = new Set(band.map(colOf));
  if (filled.size < Math.min(2, table.nCols)) return { table, consumed: [] };
  // text continuing below the band at line spacing means the band is a first line of a paragraph, not a row
  const bandBottom = Math.max(...band.map((i) => i.y1));
  const more = items.filter((i) => !i.space && !band.includes(i) && i.y0 > bandBottom - 1 && i.y0 <= bandBottom + 1.6 * (bandBottom - top) && i.x0 >= table.bbox[0] - 2 && i.x1 <= table.bbox[2] + 2);
  if (more.length) return { table, consumed: [] };
  const text = cols.map((_, k) => band.filter((i) => colOf(i) === k).sort((a, b) => a.x0 - b.x0).map((i) => i.text).join('').replace(/\s+/g, ' ').trim());
  const y0 = Math.min(...band.map((i) => i.y0)), y1 = Math.max(...band.map((i) => i.y1));
  const cells = [...table.cells, ...cols.map((c, k) => ({ row: table.nRows, col: c.col, rowSpan: 1, colSpan: 1, bbox: [c.bbox[0], table.bbox[3], c.bbox[2], Math.max(y1 + 2, table.bbox[3] + 2)].map((v) => +v.toFixed(1)), text: text[k], inferred: true }))];
  const out = { ...table, nRows: table.nRows + 1, cells, rows: [...table.rows, text], bbox: [table.bbox[0], table.bbox[1], table.bbox[2], Math.max(y1 + 2, table.bbox[3])], inferredRows: (table.inferredRows ?? 0) + 1,
    warnings: [...table.warnings, 'The last row has no ruling lines (a row cut by the page break); it was added from text alignment in the table\'s own columns.'] };
  return { table: out, consumed: band };
}
