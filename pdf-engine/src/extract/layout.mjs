// Rows, chunks, columns and reading order. Pure geometry on already-normalised items; no pdfjs here.
import { toScript, BULLETS } from './constants.mjs';

const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export { median };

/** Drops glyph runs drawn twice at (almost) the same spot (the "fake bold" trick). Returns how many were removed. */
export function dedupeItems(items) {
  const seen = new Map(); const out = []; let removed = 0;
  for (const it of items) {
    if (it.space) { out.push(it); continue; }
    const key = `${it.text}|${Math.round(it.x0 / 1.5)}|${Math.round(it.baseline / 1.5)}`;
    if (seen.has(key)) { removed++; continue; }
    seen.set(key, true); out.push(it);
  }
  return { items: out, removed };
}

/** Groups items into rows by baseline. Tolerance is relative to size so super/subscripts (shifted ~0.35 em) stay with their line,
 *  while the next line (>= ~1 em away) never merges. */
export function buildRows(items) {
  const sorted = [...items].sort((a, b) => a.baseline - b.baseline || a.x0 - b.x0);
  const rows = [];
  for (const it of sorted) {
    let row = null;
    for (let k = rows.length - 1; k >= 0 && k >= rows.length - 4; k--) {
      const r = rows[k];
      const maxSize = Math.max(r.size, it.size);
      const tol = 0.45 * maxSize;
      const small = Math.min(r.size, it.size) / maxSize;
      // equal-size items need an exact-ish baseline; a clearly smaller item may sit up to ~0.45 em off (script)
      const limit = small < 0.92 ? tol : 0.25 * it.size;
      if (Math.abs(it.baseline - r.baseline) <= limit) { row = r; break; }
    }
    if (!row) { row = { id: rows.length, items: [], baseline: it.baseline, size: it.size }; rows.push(row); }
    row.items.push(it);
    if (!it.space && it.size >= row.size - 0.01) { row.size = it.size; row.baseline = it.baseline; }
  }
  const finaliseRow = (r) => {
    r.items.sort((a, b) => a.x0 - b.x0);
    const real = r.items.filter((i) => !i.space);
    if (!real.length) return false;
    r.x0 = Math.min(...real.map((i) => i.x0)); r.x1 = Math.max(...real.map((i) => i.x1));
    r.y0 = Math.min(...real.map((i) => i.y0)); r.y1 = Math.max(...real.map((i) => i.y1));
    // An oversized BULLET glyph at the start of the row must not set the row size, or every word of the line becomes a 'superscript'
    // (bulleted lines in the NCERT text layers came out as ^{word} ^{word} ...). Only a bullet qualifies; a large math symbol still does.
    {
      const big = real.filter((i) => i.size >= r.size - 0.01);
      const rest = real.filter((i) => i.size < r.size - 0.01);
      const isBullet = (i) => BULLETS.has(i.text.trim()) || /^[\uf000-\uf8ff]$/.test(i.text.trim());
      if (big.length && big.every(isBullet) && rest.length >= 2) {
        const bases = rest.map((i) => i.baseline).sort((x, y) => x - y);
        r.size = Math.max(...rest.map((i) => i.size)); r.baseline = bases[bases.length >> 1];
      }
    }
    for (const i of real) {
      const off = i.baseline - r.baseline;
      i.script = i.size <= r.size * 0.92 && off < -0.12 * r.size ? 'sup' : i.size <= r.size * 0.92 && off > 0.1 * r.size ? 'sub' : null;
    }
    return true;
  };
  let active = rows.filter(finaliseRow).sort((a, b) => a.baseline - b.baseline);
  // Second pass: re-attach orphaned superscript/subscript rows (shifted 0.45..0.85 em or nested 2nd-order scripts)
  // back to their coordinate-matching base row when strictly smaller and horizontally aligned within an inline gap.
  const absorbed = new Set();
  for (let si = 0; si < active.length; si++) {
    const sr = active[si];
    const srReal = sr.items.filter((i) => !i.space);
    if (!srReal.length) continue;
    let host = null, bestDist = Infinity;
    for (let hi = 0; hi < active.length; hi++) {
      if (hi === si || absorbed.has(hi)) continue;
      const hr = active[hi];
      if (hr.size < sr.size * 1.28) continue;
      if (!srReal.every((it) => it.size <= hr.size * 0.78)) continue;
      const dy = sr.baseline - hr.baseline;
      const isSup = dy < -0.12 * hr.size && dy >= -0.85 * hr.size;
      const isSub = dy > 0.10 * hr.size && dy <= 0.55 * hr.size;
      if (!isSup && !isSub) continue;
      const alignsX = srReal.every((it) => it.x0 >= hr.x0 - 0.5 * hr.size && it.x0 <= hr.x1 + 1.2 * hr.size);
      if (!alignsX) continue;
      if (Math.abs(dy) < bestDist) { bestDist = Math.abs(dy); host = hr; }
    }
    if (host) {
      host.items.push(...srReal);
      absorbed.add(si);
      finaliseRow(host);
    }
  }
  active = active.filter((_, idx) => !absorbed.has(idx));
  return active.sort((a, b) => a.baseline - b.baseline).map((r, i) => ({ ...r, id: i }));
}

/** Text + runs for a list of items on one row (sorted by x). Spaces come from explicit space glyphs or from a visible gap. */
export function composeText(items, refSize) {
  let text = ''; let prevEnd = null; let pending = false;
  const runs = []; const features = { sup: 0, sub: 0 };
  let bold = 0, chars = 0, italic = 0;
  const push = (s, script, it) => {
    const last = runs[runs.length - 1];
    if (last && last.script === script && last.bold === it.bold) last.raw += s; else runs.push({ raw: s, script, bold: it.bold, italic: it.italic, font: it.font, size: +it.size.toFixed(2) });
  };
  for (const it of items) {
    if (it.space) { pending = true; continue; }
    let s = it.text;
    if (/^\s/.test(s)) { pending = true; s = s.replace(/^\s+/, ''); }
    const trailing = /\s$/.test(s); s = s.replace(/\s+$/, '');
    if (!s) { if (trailing) pending = true; continue; }
    const gap = prevEnd == null ? 0 : it.x0 - prevEnd;
    const needSpace = text !== '' && !it.script && (pending || gap > 0.2 * refSize);
    const sp = text !== '' && it.script && pending;
    if (needSpace || sp) { text += ' '; if (runs.length) push(' ', null, it); }
    s = s.replace(/\u0000/g, '\uFFFD');
    if (it.script) {
      features[it.script]++;
      const u = toScript(it.script, s);
      text += u ?? (it.script === 'sup' ? `^{${s}}` : `_{${s}}`);
    } else text += s;
    push(s, it.script || null, it);
    pending = trailing; prevEnd = Math.max(prevEnd ?? -1e9, it.x1);
    const n = s.length; chars += n; if (it.bold) bold += n; if (it.italic) italic += n;
  }
  return { text, runs, features, boldFraction: chars ? bold / chars : 0, italicFraction: chars ? italic / chars : 0, chars };
}

/** Splits a row into chunks at visible gaps wider than 0.8 em. A table cell boundary or a column gutter is wider; a word space is not. */
export function makeChunks(row, gapEm = 0.8) {
  const chunks = []; let cur = null;
  const flush = () => { if (cur) { cur.items = cur.all; chunks.push(cur); cur = null; } };
  for (const it of row.items) {
    if (it.space) { if (cur) cur.all.push(it); continue; }
    const gap = cur ? it.x0 - cur.x1 : 0;
    if (cur && gap > gapEm * Math.max(row.size, 1) * (it.script ? 1.2 : 1)) flush();
    if (!cur) cur = { row: row.id, all: [], x0: it.x0, x1: it.x1, y0: it.y0, y1: it.y1, baseline: row.baseline, size: row.size };
    cur.all.push(it);
    cur.x1 = Math.max(cur.x1, it.x1); cur.x0 = Math.min(cur.x0, it.x0); cur.y0 = Math.min(cur.y0, it.y0); cur.y1 = Math.max(cur.y1, it.y1);
  }
  flush();
  for (const c of chunks) {
    const t = composeText(c.items, row.size);
    Object.assign(c, t, { len: t.text.length });
  }
  return chunks;
}

/** Column-aware reading order. Finds vertical gutters from NARROW chunks only (full-width lines and tables never create one),
 *  treats rows that cross a gutter as full-width separators, and reads each run of rows left column first, then right. */
export function orderChunks(chunks, body, depth = 0) {
  if (chunks.length < 2 || depth > 3) return [chunks];
  const minX = Math.min(...chunks.map((c) => c.x0)), maxX = Math.max(...chunks.map((c) => c.x1));
  const width = maxX - minX;
  const narrow = chunks.filter((c) => c.x1 - c.x0 < 0.6 * width);
  if (narrow.length < 6) return [chunks];
  const iv = narrow.map((c) => [c.x0, c.x1]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [a, b] of iv) { const l = merged[merged.length - 1]; if (l && a <= l[1]) l[1] = Math.max(l[1], b); else merged.push([a, b]); }
  let best = null;
  for (let i = 0; i + 1 < merged.length; i++) {
    const g = { x0: merged[i][1], x1: merged[i + 1][0] };
    if (g.x1 - g.x0 < Math.max(2 * body, 16)) continue;
    const L = narrow.filter((c) => c.x1 <= g.x0 + 1), R = narrow.filter((c) => c.x0 >= g.x1 - 1);
    const rowsL = new Set(L.map((c) => c.row)).size, rowsR = new Set(R.map((c) => c.row)).size;
    const charsL = L.reduce((a, c) => a + c.len, 0), charsR = R.reduce((a, c) => a + c.len, 0);
    if (rowsL < 3 || rowsR < 3 || charsL < 80 || charsR < 80) continue;
    const score = Math.min(charsL, charsR);
    if (!best || score > best.score) best = { ...g, score };
  }
  if (!best) return [chunks];
  const mid = (best.x0 + best.x1) / 2;
  const byRow = new Map();
  for (const c of chunks) { if (!byRow.has(c.row)) byRow.set(c.row, []); byRow.get(c.row).push(c); }
  const rowIds = [...byRow.keys()].sort((a, b) => Math.min(...byRow.get(a).map((c) => c.baseline)) - Math.min(...byRow.get(b).map((c) => c.baseline)));
  const out = []; let run = [];
  const flush = () => {
    if (!run.length) return;
    const L = run.filter((c) => (c.x0 + c.x1) / 2 < mid), R = run.filter((c) => (c.x0 + c.x1) / 2 >= mid);
    for (const part of [L, R]) if (part.length) out.push(...orderChunks(part, body, depth + 1));
    run = [];
  };
  for (const id of rowIds) {
    const cs = byRow.get(id);
    const spans = cs.some((c) => c.x0 < best.x1 - 1 && c.x1 > best.x0 + 1);
    if (spans) { flush(); out.push(cs); } else run.push(...cs);
  }
  flush();
  return out;
}

/** Lines of one reading-order region: chunks of the same row joined left to right. */
export function linesFromChunks(chunks) {
  const byRow = new Map();
  for (const c of chunks) { if (!byRow.has(c.row)) byRow.set(c.row, []); byRow.get(c.row).push(c); }
  const lines = [];
  for (const cs of byRow.values()) {
    cs.sort((a, b) => a.x0 - b.x0);
    const items = cs.flatMap((c) => c.items);
    const size = Math.max(...cs.map((c) => c.size));
    const t = composeText(items.sort((a, b) => a.x0 - b.x0), size);
    const real = items.filter((i) => !i.space);
    lines.push({
      ...t, size, baseline: cs[0].baseline,
      x0: Math.min(...cs.map((c) => c.x0)), x1: Math.max(...cs.map((c) => c.x1)), y0: Math.min(...cs.map((c) => c.y0)), y1: Math.max(...cs.map((c) => c.y1)),
      chunkCount: cs.length, firstChunk: cs[0].text, chunkX0s: cs.map((c) => c.x0), fonts: [...new Set(real.map((i) => i.font))], dir: real.some((i) => i.dir === 'rtl') ? 'rtl' : 'ltr',
    });
  }
  return lines.sort((a, b) => a.baseline - b.baseline);
}
