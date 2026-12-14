// Markdown view of an extraction result. Nothing is summarised or reworded; uncertain content is marked with HTML comments.
const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();
const OCR_FULL = new Set(['scanned_page_no_text_layer', 'text_possibly_drawn_as_vector_outlines', 'legacy_font_encoding', 'suspected_custom_encoding', 'unmapped_glyphs', 'misordered_or_unmapped_indic', 'private_use_glyphs']);

export function toMarkdown(doc, { includeMargins = false } = {}) {
  const out = [];
  for (const p of doc.pages) {
    out.push(`<!-- page ${p.pageNumber} -->`);
    if (p.status === 'failed') { out.push(`> **Page ${p.pageNumber} could not be extracted** (${p.error?.code}).`); continue; }
    if (p.status === 'not_processed') { out.push(`> **Page ${p.pageNumber} was not processed** (${p.reason}).`); continue; }
    if (p.pageStatus === 'empty') { out.push('> *Blank page.*'); continue; }
    if (p.extraction) {
      const e = p.extraction, c = p.ocrResult?.confidence;
      out.push(`<!-- extraction: ${e.source === 'ocr' ? 'OCR text selected' : 'PDF text layer selected'}; ${e.status}${c != null ? `; OCR engine confidence ${c} (not an accuracy figure)` : ''}${p.ocrResult?.languages?.used ? `; languages ${p.ocrResult.languages.used.join('+')}` : ''} -->`);
      if (e.reviewRequired) out.push(`> **Page ${p.pageNumber} needs review:** ${(e.reasons ?? []).join('; ')}.`);
    }
    if (p.ocr.required && !p.ocr.performed) {
      out.push(`> **Page ${p.pageNumber} needs OCR** (${p.ocr.reasons.join(', ')}).`);
      // A page whose text layer is garbage is not dumped into the Markdown: downstream readers would treat it as content.
      if (p.ocr.reasons.some((r) => OCR_FULL.has(r))) continue;
    }
    const tables = new Map(p.tables.map((t) => [t.id, t]));
    for (const b of p.blocks) {
      switch (b.type) {
        case 'title': out.push(`# ${b.text}`); break;
        case 'heading': out.push(`${'#'.repeat(Math.min(6, b.level || 2))} ${b.text}`); break;
        case 'paragraph': out.push(b.boxed ? `> ${b.text}` : b.text); break;
        case 'list': out.push(b.items.map((it) => (b.ordered && /^\(?\d+[.)]$/.test(it.marker) ? `${it.marker.replace(/[()]/g, '')} ${it.text}` : `${b.ordered ? `- ${it.marker} ` : '- '}${it.text}`)).join('\n')); break;
        case 'equation': out.push(`<!-- equation, low confidence -->\n${b.text}`); break;
        case 'caption': out.push(`*${b.text}*`); break;
        case 'footnote': out.push(`> ${b.text}`); break;
        case 'figure': out.push(`<!-- figure ${b.figureId} at [${b.bbox.join(', ')}] -->`); break;
        case 'raw': out.push(`<!-- raw block: ${b.reason || 'uncertain structure'} -->\n${b.text}`); break;
        case 'table': {
          const t = tables.get(b.tableId);
          // a cell holding several paragraphs / bullet items keeps them as separate lines
          const grid = t.rows.map((r) => [...r]);
          const rawCells = new Set();
          for (const c of t.cells) if (c.paragraphs) { grid[c.row][c.col] = c.paragraphs.map((p) => `${p.marker ? p.marker + ' ' : ''}${p.text}`.replace(/\|/g, '\\|')).join('<br>'); rawCells.add(`${c.row},${c.col}`); }
          const fmt = (r, i) => r.map((v, j) => (rawCells.has(`${i},${j}`) ? v : cell(v)));
          const head = fmt(grid[0], 0), sep = head.map(() => '---');
          const note = t.detection === 'aligned' ? `<!-- table inferred from text alignment, confidence ${t.confidence} -->\n` : t.headerRows ? '' : '<!-- table: header row not detected, first row shown as header -->\n';
          out.push(note + [head, sep, ...grid.slice(1).map((r, i) => fmt(r, i + 1))].map((r) => `| ${r.join(' | ')} |`).join('\n'));
          break;
        }
        case 'header': case 'footer': case 'page_number': if (includeMargins) out.push(`<!-- ${b.type}: ${b.text} -->`); break;
        default: out.push(b.text);
      }
    }
  }
  return out.join('\n\n') + '\n';
}
