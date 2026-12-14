// Turns pdfjs text items into positioned, top-left-origin items, and resolves real font names.
const ASC = 0.8, DESC = 0.22; // box = baseline - 0.8 em ... baseline + 0.22 em. Fixed, so geometry never depends on a font's own metrics.

export function resolveFonts(page, content) {
  const out = new Map();
  for (const name of new Set(content.items.filter((i) => i.fontName).map((i) => i.fontName))) {
    let real = name, bold = false, italic = false, embedded = null, type = null;
    try {
      const f = page.commonObjs.get(name);
      real = f?.name || name; embedded = f ? !f.missingFile : null; type = f?.type || null;
      bold = !!f?.bold; italic = !!f?.italic;
    } catch { /* font not resolved (type3 / failed load): keep the loaded name */ }
    const n = real.replace(/^[A-Z]{6}\+/, '');
    out.set(name, { name: n, bold: bold || /bold|black|heavy|semibold|demi|extrabold/i.test(n), italic: italic || /italic|oblique/i.test(n), embedded, type });
  }
  return out;
}

export function normalizeItems(content, viewport, fonts, maxItems) {
  const items = [];
  let skipped = 0;
  for (const it of content.items) {
    if (typeof it.str !== 'string' || it.str === '') continue;
    if (items.length >= maxItems) { skipped++; continue; }
    const t = it.transform;
    const size = Math.hypot(t[2], t[3]) || it.height || 0;
    const [bx, by] = viewport.convertToViewportPoint(t[4], t[5]);
    // direction of the text run in page space; vertical/rotated runs are kept but not laid out
    const [ex, ey] = viewport.convertToViewportPoint(t[4] + (t[0] / (Math.hypot(t[0], t[1]) || 1)) * it.width, t[5] + (t[1] / (Math.hypot(t[0], t[1]) || 1)) * it.width);
    const rotated = Math.abs(ey - by) > 0.2 * Math.max(1, Math.abs(ex - bx)) && Math.abs(ey - by) > 1;
    const font = fonts.get(it.fontName) || { name: it.fontName, bold: false, italic: false };
    const space = it.str.trim() === '';
    const x0 = Math.min(bx, ex), x1 = Math.max(bx, ex);
    items.push({
      text: it.str, x0, x1, baseline: by, size, space,
      y0: rotated ? Math.min(by, ey) : by - size * ASC, y1: rotated ? Math.max(by, ey) : by + size * DESC,
      dir: it.dir || 'ltr', font: font.name, bold: font.bold, italic: font.italic, rotated, eol: !!it.hasEOL,
    });
  }
  return { items, skipped };
}
