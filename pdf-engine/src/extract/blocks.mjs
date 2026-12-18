// Lines -> structural blocks (heading, paragraph, list, caption, footnote, equation, raw). Uses size, weight, spacing and indentation;
// text patterns (list markers, "Figure 1.2") are only supporting evidence and never decide alone for headings.
import { BULLETS, MATH_CHARS } from './constants.mjs';

const MARKER_NUM = /^(\(?[\p{Nd}]{1,3}[.)]|\(?[a-zA-Z][.)]|\(?(?:[ivxlcdm]{1,6}|[IVXLCDM]{1,6})[.)])\s+(?=\S)/u;
const CAPTION = /^(fig(?:ure)?|table|chart|diagram|plate|map|graph|image|photo|चित्र|आकृति|सारणी|तालिका|ચિત્ર|આકૃતિ|કોષ્ટક)\.?\s*[\p{Nd}]/iu;
const TERMINAL = /[.!?।॥:;]$/;

function marker(line, ctx) {
  const t = line.text;
  if (ctx.drawnBullet && ctx.drawnBullet(line)) return { ordered: false, token: '•', rest: t, drawn: true };
  const first = [...t][0];
  if (BULLETS.has(first) && /^\S\s+\S/u.test(t)) return { ordered: false, token: first, rest: t.slice(first.length).trim() };
  const m = t.match(MARKER_NUM);
  if (m) return { ordered: true, token: m[1], rest: t.slice(m[0].length) };
  return null;
}

const mathCount = (t) => [...t].filter((c) => MATH_CHARS.has(c)).length;
const alphaWords = (t) => (t.match(/[\p{L}]{3,}/gu) || []).length;

export function buildBlocks(lines, ctx) {
  const { body, pitch, region } = ctx;
  const out = [];
  let cur = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  const mk = (type, line) => ({ type, lines: [line], x0: line.x0, x1: line.x1, y0: line.y0, y1: line.y1, size: line.size, bold: line.boldFraction > 0.9, italic: line.italicFraction > 0.9, features: { ...line.features } });
  const grow = (b, line) => { b.lines.push(line); b.x0 = Math.min(b.x0, line.x0); b.x1 = Math.max(b.x1, line.x1); b.y0 = Math.min(b.y0, line.y0); b.y1 = Math.max(b.y1, line.y1); b.features.sup += line.features.sup; b.features.sub += line.features.sub; };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], prev = lines[i - 1], next = lines[i + 1];
    const pitchBefore = prev ? line.baseline - prev.baseline : Infinity;
    const pitchAfter = next ? next.baseline - line.baseline : Infinity;
    const mk0 = marker(line, ctx);
    const ratio = line.size / body;
    const boldLine = line.boldFraction > 0.9;

    // ---- heading ----
    let heading = false, hConf = 0;
    const prevWrappedBoldTitle = prev && prev.boldFraction > 0.9 && Math.abs(prev.size - line.size) < 0.6 && pitchBefore < 1.6 * line.size && /[.;,]$/.test(prev.text);
    const letteredSubheading = mk0 && mk0.ordered && /^\(?[a-zA-Z][.)]\s+\p{Lu}/u.test(line.text) && boldLine && ratio >= 1.04;
    if (ratio >= 1.15 && line.chars <= 220) { heading = true; hConf = Math.min(0.95, 0.6 + (ratio - 1.15)); }
    else if (boldLine && ratio >= 0.95 && line.chars <= 120 && !/[.;,]$/.test(line.text) && !line.text.includes('=') && !prevWrappedBoldTitle && (!mk0 || letteredSubheading) && pitchBefore >= 1.2 * pitch && !(next && next.boldFraction > 0.9 && pitchAfter < 1.3 * pitch)) { heading = true; hConf = 0.6; }
    if (heading) {
      if (cur && cur.type === 'heading' && Math.abs(cur.size - line.size) < 0.5 && pitchBefore < 1.6 * line.size && cur.lines.length < 3) { grow(cur, line); continue; }
      flush(); cur = mk('heading', line); cur.confidence = hConf; continue;
    }

    // ---- list ----
    if (mk0) {
      const sameList = cur && cur.type === 'list' && cur.ordered === mk0.ordered && pitchBefore < 2.4 * pitch;
      const item = { marker: mk0.token, text: mk0.rest, x0: line.x0, textX0: mk0.drawn ? line.x0 : (line.chunkX0s[1] ?? line.x0 + 1.2 * line.size), drawn: !!mk0.drawn, lines: [line] };
      if (sameList) { cur.items.push(item); grow(cur, line); }
      else { flush(); cur = mk('list', line); cur.ordered = mk0.ordered; cur.items = [item]; cur.confidence = mk0.ordered ? 0.7 : 0.85; }
      continue;
    }
    if (cur && cur.type === 'list') {
      const last = cur.items[cur.items.length - 1];
      // continuation of the previous item: indented like its text, normal spacing
      if (line.x0 >= last.textX0 - 2 && pitchBefore < 1.5 * pitch) { last.text += ' ' + line.text; last.lines.push(line); grow(cur, line); continue; }
      flush();
    }

    // ---- caption ----
    if (CAPTION.test(line.text) && line.chars <= 200 && (ratio <= 1.0 || line.italicFraction > 0.5 || ctx.nearFigure(line))) {
      if (cur && cur.type === 'caption' && pitchBefore < 1.6 * line.size) { grow(cur, line); continue; }
      flush(); cur = mk('caption', line); cur.confidence = ctx.nearFigure(line) ? 0.9 : 0.7; continue;
    }
    if (cur && cur.type === 'caption' && pitchBefore < 1.5 * pitch && ratio <= 1.0 && !marker(line, ctx)) { grow(cur, line); continue; }

    // ---- paragraph (and later footnote / equation) ----
    if (cur && cur.type === 'paragraph') {
      const last = cur.lines[cur.lines.length - 1];
      const extra = pitchBefore > 1.35 * pitch;
      const indent = line.x0 - cur.x0 > 1.0 * line.size;
      const lastShort = last.x1 < region.x1 - 0.12 * (region.x1 - region.x0);
      const sizeChange = Math.abs(line.size - last.size) > 0.12 * last.size;
      if (!extra && !sizeChange && !(indent && lastShort) && pitchBefore < 1.9 * Math.max(line.size, 1)) { grow(cur, line); continue; }
    }
    flush(); cur = mk('paragraph', line);
  }
  flush();

  // ---- finish blocks ----
  const textW = region.x1 - region.x0;
  return out.map((b) => {
    let text;
    if (b.type === 'list') text = b.items.map((it) => (it.drawn ? it.text : `${it.marker} ${it.text}`.trim())).join('\n');
    else text = joinLines(b.lines);
    const nb = { ...b, text };
    if (b.type === 'paragraph') {
      const cx = (b.x0 + b.x1) / 2, rc = (region.x0 + region.x1) / 2;
      const centered = Math.abs(cx - rc) <= 0.06 * textW && (b.x1 - b.x0) < 0.85 * textW;
      const m = mathCount(text), hasScript = b.features.sup + b.features.sub > 0;
      if (b.lines.length <= 2 && b.lines[0].chars <= 100 && ((centered && (m >= 1 || hasScript || text.includes('=')) && alphaWords(text) <= 4) || (m >= 3 && alphaWords(text) <= 2 && (text.includes('=') || hasScript || /[\p{Nd}]/u.test(text))))) { nb.type = 'equation'; nb.confidence = 0.55; }
      else if (ctx.isFootnoteZone(b) && b.size <= 0.88 * body && /^([\p{Nd}]{1,2}|[*†‡§¹²³⁴⁵⁶⁷⁸⁹])[\s.)]/u.test(text)) { nb.type = 'footnote'; nb.confidence = 0.6; }
      else nb.confidence = 0.8;
    }
    return nb;
  });
}

function joinLines(lines) {
  let t = lines[0].text; let hyph = 0;
  for (let i = 1; i < lines.length; i++) {
    const s = lines[i].text;
    if (/[\p{L}]-$/u.test(t) && /^\p{Ll}/u.test(s)) { t += s; hyph++; } // keep the hyphen: we cannot know if it is a real compound
    else t += ' ' + s;
  }
  return t;
}
