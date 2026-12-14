// Links between pages: a table that carries on over a page break and a paragraph that is cut by a page break.
// NOTHING is merged: every table and block keeps its own page, coordinates and text. The links say "these belong together" so a reader (or the
// concept pipeline) can treat them as one, and a link that is only a guess says so in `confidence` and `reasons`.

const edges = (t) => [...new Set(t.cells.flatMap((c) => [Math.round(c.bbox[0]), Math.round(c.bbox[2])]))].sort((a, b) => a - b);
const sameColumns = (a, b, tol = 4) => { const x = edges(a), y = edges(b); return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= tol); };
const sameHeader = (a, b) => a.rows[0] && b.rows[0] && a.rows[0].length === b.rows[0].length && a.rows[0].every((c, i) => c.trim().toLowerCase() === b.rows[0][i].trim().toLowerCase() && c.trim());
const BODY = new Set(['heading', 'paragraph', 'list', 'table', 'caption', 'equation', 'footnote', 'figure']);

/** Text blocks of a page in reading order, without running headers, footers and page numbers. */
// A bare page number the page-furniture pass did not recognise (landscape pages, short documents) must not hide a table at the page end.
const pageNumberLike = (b, p) => b.type === 'paragraph' && /^\W*([\p{Nd}]{1,4}|[ivxlcdm]{1,6})\W*$/iu.test(b.text.trim()) && (b.bbox[1] >= 0.88 * p.height || b.bbox[3] <= 0.12 * p.height);
const bodyBlocks = (p) => p.blocks.filter((b) => BODY.has(b.type) && !pageNumberLike(b, p)).sort((a, b) => a.readingOrder - b.readingOrder);

export function linkContinuations(pages) {
  const done = pages.filter((p) => p.status === 'ok');
  const logical = [];
  const byTable = new Map();
  let nextId = 1;
  const open = (t, page) => { const l = { id: `lt${nextId++}`, tableIds: [t.id], pages: [page], columns: t.nCols, header: null, headerRepeated: false, confidence: 1, reasons: [], warnings: [] }; if (t.headerRows) l.header = t.rows[0]; logical.push(l); byTable.set(t.id, l); return l; };

  for (let i = 0; i < done.length; i++) {
    const p = done[i];
    for (const t of p.tables) if (!byTable.has(t.id)) open(t, p.pageNumber);
    const q = done[i + 1];
    if (!q || q.pageNumber !== p.pageNumber + 1) continue;
    const pb = bodyBlocks(p), qb = bodyBlocks(q);
    const last = pb.at(-1), first = qb[0];
    if (!last || !first || last.type !== 'table' || first.type !== 'table') continue; // another block between them = a different table
    const a = p.tables.find((t) => t.id === last.tableId), b = q.tables.find((t) => t.id === first.tableId);
    if (!a || !b || a.nCols !== b.nCols) continue;
    const exact = sameColumns(a, b), shifted = !exact && sameColumns(a, b, 22); // the same table is often re-laid on the next page a few points wider
    if (!exact && !shifted) continue;
    const reasons = ['last_block_on_page_is_a_table', 'first_block_on_next_page_is_a_table', exact ? 'same_column_edges' : 'column_edges_shifted_by_up_to_22pt'];
    const repeated = a.headerRows && sameHeader(a, b);
    if (repeated) reasons.push('header_row_repeated');
    const nearBottom = a.bbox[3] >= 0.8 * p.height;
    if (nearBottom) reasons.push('first_table_reaches_the_bottom_of_the_page');
    // A table that carries on over a page break runs to the bottom of the page. One that stops mid-page followed by a table with the same
    // columns (even the same header) is more likely a second table of the same kind, so it is not linked.
    if (!nearBottom) continue;
    const confidence = repeated ? (exact ? 0.95 : 0.8) : exact ? 0.8 : 0.65;
    const l = byTable.get(a.id);
    byTable.set(b.id, l); l.tableIds.push(b.id); l.pages.push(q.pageNumber); l.confidence = Math.min(l.confidence, confidence);
    for (const r of reasons) if (!l.reasons.includes(r)) l.reasons.push(r);
    if (repeated) l.headerRepeated = true;
    if (!l.header && b.headerRows) l.header = b.rows[0];
    b.continuedFrom = a.id; a.continuesOn = b.id; first.continuedFrom = last.id; last.continuesOn = first.id;
    if (confidence < 0.7) { l.reviewRequired = true; l.warnings.push('The columns of the two tables do not line up exactly and no header row is repeated: confirm against the pages that this is one table.'); }
    if (!l.header) l.warnings.push('No header row was recognised: the continuation rows cannot be tied to column names with confidence.');
  }
  for (const l of logical) {
    const ts = l.tableIds.map((id) => done.flatMap((p) => p.tables).find((t) => t.id === id));
    l.rowCount = ts.reduce((n, t, k) => n + t.rows.length - (k > 0 && l.headerRepeated && t.headerRows ? 1 : 0), 0);
  }

  // A paragraph cut by a page break: it stops without sentence-final punctuation at the bottom and the next page starts with a lower-case or
  // connecting word. Marked as a link (confidence < 1), never merged.
  const paragraphLinks = [];
  for (let i = 0; i + 1 < done.length; i++) {
    const p = done[i], q = done[i + 1];
    if (q.pageNumber !== p.pageNumber + 1) continue;
    const last = bodyBlocks(p).at(-1), first = bodyBlocks(q)[0];
    if (!last || !first || last.type !== 'paragraph' || first.type !== 'paragraph') continue;
    if (last.bbox[3] < 0.75 * p.height) continue;
    if (/[.!?।॥:;)"”’\]]\s*$/u.test(last.text.trim())) continue;
    if (!/^[\p{Ll}\u0900-\u097F\u0A80-\u0AFF]/u.test(first.text.trim())) continue;
    last.continuesOn = first.id; first.continuedFrom = last.id;
    paragraphLinks.push({ from: last.id, to: first.id, confidence: 0.7, reasons: ['no_sentence_end_at_the_bottom_of_the_page', 'next_page_starts_mid_sentence'] });
  }
  // The same across a COLUMN break: reading order moves from the bottom of one column to the top of the next, mid-sentence.
  for (const p of done) {
    const bs = bodyBlocks(p);
    for (let i = 0; i + 1 < bs.length; i++) {
      const a = bs[i], b = bs[i + 1];
      if (a.type !== 'paragraph' || b.type !== 'paragraph' || a.continuesOn || b.continuedFrom) continue;
      if (!(b.bbox[1] < a.bbox[1] - 40 && b.bbox[0] > a.bbox[2] - 20)) continue; // next block is higher up and in a column to the right
      if (/[.!?।॥:;)"”’\]]\s*$/u.test(a.text.trim()) || !/^[\p{Ll}\u0900-\u097F\u0A80-\u0AFF]/u.test(b.text.trim())) continue;
      a.continuesOn = b.id; b.continuedFrom = a.id;
      paragraphLinks.push({ from: a.id, to: b.id, confidence: 0.7, reasons: ['no_sentence_end_at_the_bottom_of_the_column', 'next_column_starts_mid_sentence'] });
    }
  }
  return { logicalTables: logical.filter((l) => l.tableIds.length > 1), paragraphLinks };
}
