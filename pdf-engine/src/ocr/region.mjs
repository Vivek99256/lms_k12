// Region-level OCR for MIXED pages: selectable text plus pictures that contain text (cover titles, scanned inserts, image headings, labels).
// Only the picture regions are recognised; the text layer is never re-read. Lines OCR finds where the text layer already has the same
// text are duplicates and are dropped; lines that conflict with the text layer are NOT merged but reported.
import { renderGrey } from './render.mjs';
import { analyse, apply } from './plan.mjs';
import { toPng, crop } from './image.mjs';
import { charAgreement } from './metrics.mjs';
import { ALL_LANGS, detectLanguages, withEnglish, scriptCounts } from './language.mjs';

const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const r1 = (v) => Math.round(v * 10) / 10;
const inter = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

export const REGION_DEFAULTS = { minAreaShare: 0.02, minWidth: 30, minHeight: 12, maxRegions: 8, textCoverageMax: 0.25, lineConfidence: 60, uncertainConfidence: 45, psm: 11 };

/** Picture regions that carry (almost) no selectable text: the places where text could be hiding. */
export function findImageRegions(images, textItems, width, height, o = REGION_DEFAULTS) {
  // pictures can be drawn partly off the page; the region is only what is visible
  let boxes = images.map((b) => [Math.max(0, b.x0), Math.max(0, b.y0), Math.min(width, b.x1), Math.min(height, b.y1)]).filter((b) => b[2] - b[0] >= o.minWidth && b[3] - b[1] >= o.minHeight && area(b) >= o.minAreaShare * width * height);
  // pictures laid side by side as one collage are one region
  for (let changed = true; changed;) {
    changed = false;
    outer: for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (inter(a, b) > 0.5 * Math.min(area(a), area(b))) { boxes.splice(j, 1); boxes[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; changed = true; break outer; }
    }
  }
  const out = [];
  for (const b of boxes) {
    const inside = textItems.filter((t) => { const cx = (t.bbox[0] + t.bbox[2]) / 2, cy = (t.bbox[1] + t.bbox[3]) / 2; return cx >= b[0] && cx <= b[2] && cy >= b[1] && cy <= b[3]; });
    const textShare = inside.reduce((a, t) => a + area(t.bbox), 0) / area(b);
    if (textShare > o.textCoverageMax) continue; // already has its own text (a background picture under a paragraph)
    out.push({ bbox: b.map(r1), textChars: inside.reduce((a, t) => a + t.text.length, 0) });
  }
  return out.sort((a, b) => area(b.bbox) - area(a.bbox)).slice(0, o.maxRegions).map((r, i) => ({ id: i + 1, ...r }));
}

/**
 * Recognises each region. One page render serves all regions (never one render per region), crops are processed one at a time.
 * @returns {{regions: object[], render: object, ms: number}}
 */
export async function ocrRegions(page, regions, { pool, dpi = 200, languages = null, hintLangs = [], timeoutMs, signal, psm = REGION_DEFAULTS.psm, minLine = REGION_DEFAULTS.lineConfidence, uncertain = REGION_DEFAULTS.uncertainConfidence }) {
  const t0 = performance.now();
  const render = await renderGrey(page, dpi);
  const out = [];
  for (const reg of regions) {
    if (signal?.aborted) break;
    const pad = 3;
    const px = [Math.max(0, Math.floor(reg.bbox[0] * render.scale) - pad), Math.max(0, Math.floor(reg.bbox[1] * render.scale) - pad), Math.min(render.width, Math.ceil(reg.bbox[2] * render.scale) + pad), Math.min(render.height, Math.ceil(reg.bbox[3] * render.scale) + pad)];
    const img = crop(render.image, px[0], px[1], px[2], px[3]);
    const plan = analyse(img, undefined, { detectOrientation: false });
    const steps = plan.steps.filter((s) => s === 'stretch' || s === 'median'); // a crop is too small for a reliable skew or binarisation decision
    const pre = apply(img, steps, {});
    const png = await toPng(pre.image);
    const langs = languages ? withEnglish(languages) : (hintLangs.length ? withEnglish(hintLangs) : ALL_LANGS);
    const res = await pool.recognize(png, { langs, timeoutMs, psm });
    const toPt = (b) => [r1((b[0] + px[0]) / render.scale), r1((b[1] + px[1]) / render.scale), r1((b[2] + px[0]) / render.scale), r1((b[3] + px[1]) / render.scale)];
    const lines = res.lines.map((l, i) => ({ id: i, text: l.text, bbox: toPt(l.bbox), confidence: +l.confidence.toFixed(1), baselineY: l.baseline ? r1((((l.baseline[1] + l.baseline[3]) / 2) + px[1]) / render.scale) : null, words: l.words.map((w) => ({ text: w.text, bbox: toPt(w.bbox), confidence: +w.confidence.toFixed(1) })) }));
    out.push({ ...reg, languages: langs, steps, ocrConfidence: +res.confidence.toFixed(1), lines, minLine, uncertain, ms: res.ms });
  }
  return { regions: out, render: { dpi: render.dpi, scale: render.scale }, ms: Math.round(performance.now() - t0) };
}

/**
 * Sorts the lines of each recognised region into: kept (new content), duplicate (the text layer already has it), conflict (the text layer has
 * different text at the same place), uncertain / ignored (OCR too unsure: pictures produce noise). Nothing is merged or rewritten.
 */
export function classifyLines(regionResults, textItems) {
  const boxes = textItems.filter((t) => !t.space && t.text.trim());
  // Scripts the page itself uses. A DOUBTFUL line in some other script ("કન" on an English/Hindi page) is the engine guessing at artwork, not text.
  const pageScripts = new Set(Object.entries(scriptCounts(boxes.map((t) => t.text).join(' '))).filter(([, n]) => n >= 5).map(([k]) => k));
  for (const reg of regionResults) {
    reg.kept = []; reg.duplicates = []; reg.conflicts = []; reg.uncertainLines = []; reg.ignored = [];
    for (const l of reg.lines) {
      const letters = (l.text.match(/\p{L}/gu) || []).length;
      if (l.confidence < reg.uncertain || letters < 2) { reg.ignored.push(l); continue; }
      if (l.confidence < reg.minLine) {
        const sc = scriptCounts(l.text), used = Object.entries(sc).filter(([, n]) => n > 0).map(([k]) => k);
        // three letters or fewer, or a script the page never uses, is noise from artwork and not worth a reviewer's time
        if (letters < 4 || (pageScripts.size && used.some((k) => !pageScripts.has(k) && k !== 'latin'))) { reg.ignored.push(l); continue; }
        reg.uncertainLines.push(l); continue;
      }
      // what the text layer holds at the same place
      const over = boxes.filter((t) => inter(t.bbox, l.bbox) > 0.4 * Math.min(area(t.bbox), area(l.bbox)));
      if (over.length) {
        const tl = over.sort((a, b) => a.bbox[0] - b.bbox[0]).map((t) => t.text).join(' ');
        const agree = charAgreement(tl, l.text);
        if (agree >= 0.7) reg.duplicates.push({ ...l, textLayer: tl, agreement: +agree.toFixed(2) });
        else reg.conflicts.push({ ...l, textLayer: tl, agreement: +agree.toFixed(2) });
        continue;
      }
      reg.kept.push(l);
    }
    reg.languagesDetected = detectLanguages(reg.kept.map((l) => l.text).join(' ')).langs;
  }
  return regionResults;
}
