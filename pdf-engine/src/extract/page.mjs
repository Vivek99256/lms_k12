// One page: pdfjs -> items/graphics -> tables, fractions, columns, blocks -> quality. Returns a plain JSON-serialisable page record.
import { resolveFonts, normalizeItems } from './items.mjs';
import { parseGraphics } from './graphics.mjs';
import { dedupeItems, buildRows, makeChunks, orderChunks, linesFromChunks, composeText, median } from './layout.mjs';
import { detectRuledTables, detectAlignedTables, detectShadedTables, mergeStackedTables, adoptTrailingRow } from './tables.mjs';
import { buildBlocks } from './blocks.mjs';
import { analyzePage } from './quality.mjs';
import { LANGUAGE_GUESS, scriptOf } from './constants.mjs';

const r1 = (v) => Math.round(v * 10) / 10;
const box = (o) => [r1(o.x0), r1(o.y0), r1(o.x1), r1(o.y1)];
const overlapX = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) / Math.max(1, Math.min(a[2] - a[0], b[2] - b[0]));

export class SizeStats {
  constructor(seed) { this.hist = new Map(seed || []); }
  /** the histogram as [size, characters] pairs, to carry into the next page-range run */
  export() { return [...this.hist.entries()]; }
  add(items) { for (const i of items) if (!i.space) { const k = Math.round(i.size * 2) / 2; this.hist.set(k, (this.hist.get(k) || 0) + i.text.length); } }
  body() {
    let total = 0; for (const v of this.hist.values()) total += v;
    let acc = 0;
    for (const [k, v] of [...this.hist.entries()].sort((a, b) => a[0] - b[0])) { acc += v; if (acc >= total / 2) return k; }
    return 11;
  }
}

function detectFractions(rules, items) {
  const out = []; const used = new Set(); const usedRules = new Set();
  const real = items.filter((i) => !i.space);
  for (const rule of rules.filter((r) => r.orient === 'h' && r.x1 - r.x0 >= 6 && r.x1 - r.x0 <= 260)) {
    const cx = (i) => (i.x0 + i.x1) / 2;
    const within = (i) => cx(i) >= rule.x0 - 3 && cx(i) <= rule.x1 + 3 && !used.has(i);
    const above = real.filter((i) => within(i) && i.y1 <= rule.y0 + 3 && i.y1 >= rule.y0 - 1.3 * i.size);
    const below = real.filter((i) => within(i) && i.y0 >= rule.y0 - 3 && i.y0 <= rule.y0 + 0.9 * i.size);
    if (!above.length || !below.length) continue;
    const ext = (g) => [Math.min(...g.map((i) => i.x0)), Math.max(...g.map((i) => i.x1))];
    const [a0, a1] = ext(above), [b0, b1] = ext(below);
    const inRule = (lo, hi) => (Math.min(hi, rule.x1 + 3) - Math.max(lo, rule.x0 - 3)) / Math.max(1, hi - lo) >= 0.8;
    if (!inRule(a0, a1) || !inRule(b0, b1)) continue;
    const txt = (g) => buildRows(g).map((r) => composeText(r.items, r.size).text).join(' ').replace(/\s+/g, ' ').trim();
    const num = txt(above), den = txt(below);
    const wrap = (s) => (/[\s+\-−×÷*/^=]/.test(s) ? `(${s})` : s);
    const size = Math.max(...above.map((i) => i.size));
    const base = rule.y0 + 0.25 * size;
    above.forEach((i) => used.add(i)); below.forEach((i) => used.add(i)); usedRules.add(rule);
    out.push({
      text: `${wrap(num)}/${wrap(den)}`, x0: Math.min(a0, b0, rule.x0), x1: Math.max(a1, b1, rule.x1), baseline: base, size, space: false,
      y0: base - size * 0.8, y1: base + size * 0.22, dir: 'ltr', font: above[0].font, bold: false, italic: false, rotated: false, eol: false, fraction: { numerator: num, denominator: den },
    });
  }
  return { synth: out, used, usedRules };
}

/**
 * `override` (Step 3) replaces the PDF text layer and vector graphics with externally supplied input, so OCR words go through the SAME layout,
 * table and block code as a text layer: { items: normalised items (top-left points), rules: ruling lines, rawText }.
 */
export async function extractPage(pdf, pageNumber, ctx, override = null) {
  const t0 = performance.now();
  const page = await pdf.getPage(pageNumber);
  try {
    const viewport = page.getViewport({ scale: 1 });
    const width = viewport.width, height = viewport.height;
    let content = null, fonts = new Map(), all, skipped = 0, graphics;
    if (override?.items) {
      all = override.items; graphics = { rules: override.rules || [], images: [], marks: [], fills: override.fills || [], curveCount: 0 };
    } else {
      content = await page.getTextContent();
      const opList = await page.getOperatorList(); // also loads the fonts so commonObjs can name them
      fonts = resolveFonts(page, content);
      ({ items: all, skipped } = normalizeItems(content, viewport, fonts, ctx.limits.maxTextItemsPerPage));
      graphics = parseGraphics(opList, viewport);
      // Step 4: words OCR read inside image regions join the text layer's own items, so one layout pass orders both together
      if (override?.extraItems?.length) all = all.concat(override.extraItems);
      if (override?.extraRules?.length) graphics.rules = graphics.rules.concat(override.extraRules);
    }
    const warnings = [];
    const warn = (code, message, extra = {}) => warnings.push({ code, message, page: pageNumber, ...extra });
    if (skipped) warn('text_item_limit', `${skipped} text items beyond the per-page limit were not processed.`);

    const rawText = override?.items ? (override.rawText ?? '') : content.items.filter((i) => typeof i.str === 'string').map((i) => i.str + (i.hasEOL ? '\n' : '')).join('').replace(/\u0000/g, '\uFFFD');
    const rotated = all.filter((i) => i.rotated);
    let upright = all.filter((i) => !i.rotated);
    const dd = dedupeItems(upright); upright = dd.items;
    if (dd.removed) warn('duplicate_text_removed', `${dd.removed} text runs drawn twice at the same position were merged.`);
    // A fully OCR-read page has its own scale (a scan is not drawn at the sizes of the text pages before it): body size comes from that page alone.
    const sizes = override?.items ? new SizeStats() : ctx.sizes;
    sizes.add(upright);
    const body = sizes.body();

    // ---- tables with rules, then fractions ----
    const ruled = detectRuledTables(graphics.rules, upright, graphics.fills || []);
    {
      const shaded = detectShadedTables(graphics.fills || [], upright.filter((i) => !ruled.consumed.has(i)), width, height, ruled.tables.map((t) => t.bbox));
      ruled.tables.push(...shaded.tables); ruled.tables = mergeStackedTables(ruled.tables); ruled.boxes.push(...shaded.boxes); for (const i of shaded.consumed) ruled.consumed.add(i);
    }
    for (let k = 0; k < ruled.tables.length; k++) {
      const t = ruled.tables[k]; if (t.detection === 'aligned') continue;
      const a = adoptTrailingRow(t, upright.filter((i) => !ruled.consumed.has(i)));
      if (a.consumed.length) { ruled.tables[k] = a.table; for (const i of a.consumed) ruled.consumed.add(i); }
    }
    let remaining = upright.filter((i) => !ruled.consumed.has(i));
    const inTable = (r) => ruled.tables.some((t) => r.x0 >= t.bbox[0] - 3 && r.x1 <= t.bbox[2] + 3 && r.y0 >= t.bbox[1] - 3 && r.y1 <= t.bbox[3] + 3);
    const looseRules = graphics.rules.filter((r) => !inTable(r));
    const fr = detectFractions(looseRules, remaining);
    remaining = remaining.filter((i) => !fr.used.has(i)).concat(fr.synth);
    for (const f of fr.synth) warn('stacked_fraction_linearised', `Stacked fraction written as "${f.text}"; check against the page image.`, { bbox: box(f) });

    // ---- rows, chunks, aligned tables ----
    const rows = buildRows(remaining);
    for (const r of rows) r.chunks = makeChunks(r);
    const aligned = detectAlignedTables(rows, body);
    const tables = [...ruled.tables, ...aligned.tables];
    const flowRows = rows.filter((r) => !aligned.usedRows.has(r.id));
    const chunks = flowRows.flatMap((r) => r.chunks);
    // Header/footer rows hold unrelated pieces (title, section, page number) that must not be fused into one line.
    chunks.forEach((c, k) => { if (c.y1 <= height * 0.09 || c.y0 >= height * 0.91) c.row = `${c.row}-m${k}`; });

    // ---- reading order, lines, blocks ----
    const regionsChunks = orderChunks(chunks, body);
    const regions = regionsChunks.map((cs) => ({ cs, lines: linesFromChunks(cs), x0: Math.min(...cs.map((c) => c.x0)), x1: Math.max(...cs.map((c) => c.x1)) })).filter((r) => r.lines.length);
    const pitches = [];
    for (const rg of regions) for (let i = 1; i < rg.lines.length; i++) {
      const a = rg.lines[i - 1], b = rg.lines[i], d = b.baseline - a.baseline;
      if (Math.abs(a.size - body) < 0.12 * body && Math.abs(b.size - body) < 0.12 * body && d > 0 && d < 2.2 * body) pitches.push(d);
    }
    const pitch = median(pitches) || 1.3 * body;
    const pageBox = [0, 0, width, height];
    const figures = graphics.images.map((b, k) => ({ id: `p${pageNumber}-f${k + 1}`, type: 'image', bbox: box(b) }));
    const nearGraphic = (line) => [...figures.map((f) => f.bbox), ...tables.map((t) => t.bbox)].some((g) => overlapX([line.x0, 0, line.x1, 0], [g[0], 0, g[2], 0]) > 0.3 && (Math.abs(line.y0 - g[3]) < 50 || Math.abs(g[1] - line.y1) < 50));
    const footnoteTop = height * 0.7;
    let blocks = [];
    for (const rg of regions) {
      const region = { x0: rg.x0, x1: rg.x1 };
      const bs = buildBlocks(rg.lines, { body, pitch, region, nearFigure: nearGraphic, drawnBullet: (line) => graphics.marks.some((m) => (m.y0 + m.y1) / 2 >= line.y0 && (m.y0 + m.y1) / 2 <= line.y1 && m.x1 <= line.x0 + 1 && line.x0 - m.x1 <= 2.2 * line.size), isFootnoteZone: (b) => b.y0 >= footnoteTop });
      blocks.push(...bs);
    }

    // ---- tables and figures go into reading order by position ----
    const insertAt = (entry, gb) => {
      let idx = blocks.findIndex((b) => b.y0 >= gb[1] - 1 && overlapX([b.x0, 0, b.x1, 0], [gb[0], 0, gb[2], 0]) > 0.2);
      if (idx < 0) idx = blocks.length;
      blocks.splice(idx, 0, entry);
    };
    const extra = [
      ...tables.map((t, k) => ({ y: t.bbox[1], entry: { type: 'table', x0: t.bbox[0], y0: t.bbox[1], x1: t.bbox[2], y1: t.bbox[3], tableIndex: k, text: t.rows.map((r) => r.join(' | ')).join('\n'), confidence: t.confidence, lines: [] }, gb: t.bbox })),
      ...figures.map((f) => ({ y: f.bbox[1], entry: { type: 'figure', x0: f.bbox[0], y0: f.bbox[1], x1: f.bbox[2], y1: f.bbox[3], figureId: f.id, text: '', confidence: 1, lines: [] }, gb: f.bbox })),
      ...(rotated.length ? [{ y: Math.min(...rotated.map((i) => i.y0)), entry: { type: 'raw', x0: Math.min(...rotated.map((i) => i.x0)), y0: Math.min(...rotated.map((i) => i.y0)), x1: Math.max(...rotated.map((i) => i.x1)), y1: Math.max(...rotated.map((i) => i.y1)), text: rotated.map((i) => i.text).join(' ').replace(/\s+/g, ' ').trim(), rawReason: 'rotated_text', confidence: 0.3, lines: [] }, gb: [0, Math.min(...rotated.map((i) => i.y0)), width, 0] }] : []),
    ].sort((a, b) => a.y - b.y);
    for (const e of extra) insertAt(e.entry, e.gb);
    if (rotated.length) warn('rotated_text', 'Rotated or vertical text was kept as a raw block and not laid out.');
    for (const t of tables) for (const w of t.warnings) warn('table_inferred', w, { bbox: t.bbox.map(r1) });

    // caption -> figure/table link
    for (const b of blocks) if (b.type === 'caption') {
      const g = [...figures.map((f) => ({ id: f.id, bb: f.bbox })), ...tables.map((t, k) => ({ id: `p${pageNumber}-t${k + 1}`, bb: t.bbox }))]
        .filter((g2) => overlapX([b.x0, 0, b.x1, 0], [g2.bb[0], 0, g2.bb[2], 0]) > 0.3).sort((p, q) => Math.min(Math.abs(b.y0 - p.bb[3]), Math.abs(p.bb[1] - b.y1)) - Math.min(Math.abs(b.y0 - q.bb[3]), Math.abs(q.bb[1] - b.y1)))[0];
      if (g) b.refersTo = g.id;
    }

    // ---- final block records ----
    const margin = [];
    const outBlocks = blocks.map((b, k) => {
      const id = `p${pageNumber}-b${k + 1}`;
      const rec = { id, type: b.type, text: b.text, readingOrder: k, page: pageNumber, bbox: box(b), confidence: b.confidence != null ? +b.confidence.toFixed(2) : null };
      if (b.type === 'heading') Object.assign(rec, { fontSize: +b.size.toFixed(1), bold: !!b.bold, level: null });
      if (b.type === 'list') { rec.ordered = b.ordered; rec.items = b.items.map((it) => ({ marker: it.marker, text: it.text, bbox: box({ x0: it.x0, y0: Math.min(...it.lines.map((l) => l.y0)), x1: Math.max(...it.lines.map((l) => l.x1)), y1: Math.max(...it.lines.map((l) => l.y1)) }) })); }
      if (ruled.boxes.some((bx) => (b.x0 + b.x1) / 2 >= bx.bbox[0] && (b.x0 + b.x1) / 2 <= bx.bbox[2] && (b.y0 + b.y1) / 2 >= bx.bbox[1] && (b.y0 + b.y1) / 2 <= bx.bbox[3])) rec.boxed = true; // inside a single bordered box
      if (b.type === 'table') { rec.tableId = `p${pageNumber}-t${b.tableIndex + 1}`; }
      if (b.type === 'figure') rec.figureId = b.figureId;
      if (b.type === 'caption' && b.refersTo) rec.refersTo = b.refersTo;
      if (b.type === 'raw') rec.reason = b.rawReason;
      if (b.lines?.length) {
        const f = { superscript: b.features.sup, subscript: b.features.sub };
        if (f.superscript || f.subscript) rec.features = f;
        rec.runs = b.lines.flatMap((l) => l.runs).filter((r) => r.script).map((r) => ({ text: r.raw, script: r.script }));
        if (!rec.runs.length) delete rec.runs;
        rec.lineCount = b.lines.length; rec.direction = b.lines.some((l) => l.dir === 'rtl') ? 'rtl' : 'ltr';
        const sc = new Set([...b.text].map((c) => scriptOf(c.codePointAt(0))).filter(Boolean));
        if (sc.size) rec.language = [...sc].map((s) => LANGUAGE_GUESS[s]);
      }
      if (b.type !== 'table' && b.type !== 'figure') {
        if (b.y1 <= height * 0.09) margin.push({ id, zone: 'top', y: b.y0 });
        else if (b.y0 >= height * 0.91) margin.push({ id, zone: 'bottom', y: b.y0 });
      }
      return rec;
    });
    const tableRecs = tables.map((t, k) => ({ id: `p${pageNumber}-t${k + 1}`, page: pageNumber, detection: t.detection, confidence: t.confidence, bbox: t.bbox.map(r1), nRows: t.nRows, nCols: t.nCols, headerRows: t.headerRows, rows: t.rows, cells: t.cells.map((c) => ({ ...c, bbox: c.bbox?.map(r1) })), warnings: t.warnings }));

    // ---- quality / OCR decision ----
    const units = [
      ...blocks.flatMap((b) => (b.lines || []).map((l) => ({ text: l.text, bbox: [l.x0, l.y0, l.x1, l.y1] }))),
      ...tables.flatMap((t) => t.cells.map((c) => ({ text: c.text, bbox: c.bbox || t.bbox }))),
    ];
    const fontList = [...fonts.values()].map((f) => ({ name: f.name, bold: f.bold, italic: f.italic, embedded: f.embedded, type: f.type }));
    const qa = analyzePage({ units, rawItems: all, fonts: fontList, width, height, images: graphics.images, curveCount: graphics.curveCount, ruleCount: graphics.rules.length });
    if (qa.ocr.required) warn('ocr_required', `Text layer is not reliable (${qa.ocr.reasons.join(', ')}). OCR is needed for this page.`);
    if (qa.quality.textLayer.reliability === 'suspicious') warn('suspicious_text_layer', `${qa.quality.textLayer.indic.invalidWords} Indic word(s) contain impossible character sequences. The text is kept unchanged; verify it against the rendered page.`);
    if (qa.status === 'empty') warn('blank_page', 'No text, images or graphics found on this page.');
    if (qa.status === 'graphics_only') warn('graphics_only_page', 'Page has images or drawings but no text layer.');
    if (graphics.curveCount >= 40) warn('vector_graphics', `${graphics.curveCount} curve/diagonal path segments: drawn diagrams are not reported as figure regions.`);
    for (const c of qa.ocr.candidates) warn('image_region_without_text', 'A large image has no text layer over it; it may contain text.', { bbox: c.bbox });
    for (const b of outBlocks) if (b.type === 'equation') warn('equation_low_confidence', 'Equation detected from layout; verify against the page image.', { bbox: b.bbox });

    const text = outBlocks.map((b) => (b.type === 'table' ? tableRecs.find((t) => t.id === b.tableId).rows.map((r) => r.join(' | ')).join('\n') : b.text)).filter(Boolean).join('\n');
    const record = {
      pageNumber, status: 'ok', width: r1(width), height: r1(height), rotation: page.rotate || 0,
      rawText, text, blocks: outBlocks, tables: tableRecs, figures, fonts: fontList,
      quality: qa.quality, ocr: qa.ocr, language: qa.language, pageStatus: qa.status, direction: all.some((i) => i.dir === 'rtl') ? 'rtl' : 'ltr',
      warnings, margin, durationMs: Math.round(performance.now() - t0),
    };
    if (ctx.limits.includeTextItems) record.textItems = all.filter((i) => !i.space).map((i) => ({ text: i.text, bbox: box(i), fontSize: +i.size.toFixed(1), font: i.font, direction: i.dir, ...(i.script ? { script: i.script } : {}), ...(i.rotated ? { rotated: true } : {}) }));
    return record;
  } finally {
    page.cleanup();
  }
}
