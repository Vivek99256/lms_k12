// Per-page quality indicators and the "needs OCR" decision. No OCR happens here; this only says WHY a page cannot be trusted.
import { scriptOf, LANGUAGE_GUESS } from './constants.mjs';
import { validateIndicWord, validateIndicText, legacyEncodingSignal } from './indic.mjs';

const LEGACY_FONT = /kruti|dev\s?lys|devlys|shree|chanakya|walkman|saral|aakar|akruti|terafont|shusha|\bism\b|gujarati[- ]?(?:multi|saral)|hindi[- ]?(?:agra)/i;
const BULLET_PUA = new Set([0xf0b7, 0xf0a7, 0xf0d8, 0xf076, 0xf0fc, 0xf0a8, 0xf0e0]); // Symbol/Wingdings bullets are normal, not corruption
const isPUA = (cp) => cp >= 0xe000 && cp <= 0xf8ff && !BULLET_PUA.has(cp);
const isControl = (cp) => (cp < 0x20 && cp !== 9 && cp !== 10 && cp !== 13) || (cp >= 0x7f && cp <= 0x9f);

function union(boxes) {
  if (!boxes.length) return null;
  return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
}
const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);

/**
 * units: [{text, bbox}] one per line / table cell (what the reader will see).
 * rawItems: pdfjs-level items (text before any repair) for counting NUL/control chars even where composeText replaced them.
 */
export function analyzePage({ units, rawItems, fonts, width, height, images, curveCount, ruleCount }) {
  let chars = 0, words = 0, repl = 0, ctrl = 0, pua = 0, indicWords = 0, orphanWords = 0, symbolChars = 0, nonSpace = 0;
  const scripts = { latin: 0, gujarati: 0, devanagari: 0, other: 0 };
  const badUnits = [];
  const allTokens = [];
  for (const it of rawItems) {
    for (const ch of it.text) {
      const cp = ch.codePointAt(0);
      if (/\s/.test(ch)) continue;
      nonSpace++;
      if (cp === 0xfffd) repl++; else if (isControl(cp)) ctrl++; else if (isPUA(cp)) pua++;
      const s = scriptOf(cp); if (s) scripts[s]++;
      else if (cp > 0x7f && /\p{L}/u.test(ch)) scripts.other++;
      if ('{}|~^`\\¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿×÷'.includes(ch)) symbolChars++;
    }
  }
  chars = nonSpace;
  for (const u of units) {
    let bad = /\uFFFD|\u0000/.test(u.text);
    for (const w of u.text.split(/\s+/).filter(Boolean)) {
      words++;
      allTokens.push(w);
      const cps = [...w].map((c) => c.codePointAt(0));
      if (cps.some((c) => scriptOf(c) === 'gujarati' || scriptOf(c) === 'devanagari')) {
        indicWords++;
        if (validateIndicWord(w).length) bad = true; // region to re-read; the text itself is never altered
      }
    }
    if (bad) badUnits.push(u.bbox);
  }
  const legacyFonts = fonts.filter((f) => LEGACY_FONT.test(f.name)).map((f) => f.name);
  const symbolRatio = nonSpace ? symbolChars / nonSpace : 0;
  const indic = validateIndicText(allTokens);
  orphanWords = indic.byCode.starts_with_dependent_sign || 0;
  const orphanRate = indicWords ? orphanWords / indicWords : 0;
  const legacy = legacyEncodingSignal(allTokens.join(' '));
  // A correctly encoded page has (almost) no impossible sequences. A real PDF can still hold the odd one (a typo, a stray mark), so a
  // single hit only makes the page "suspicious"; a few hits, or a noticeable share of the words, make the text layer unreliable.
  const indicUnreliable = (indic.invalidWords >= 3 && indic.rate > 0.02) || (indic.invalidWords >= 1 && indic.rate > 0.1);

  const reasons = [];
  // In Indic text a glyph without a Unicode mapping (NUL / U+FFFD) always destroys a letter, so even one counts.
  if ((indicWords > 0 && repl + ctrl >= 1) || (repl + ctrl >= 3 && (repl + ctrl) / Math.max(chars, 1) > 0.005)) reasons.push('unmapped_glyphs');
  if (indicUnreliable) reasons.push('misordered_or_unmapped_indic');
  if (legacyFonts.length && chars > 0) reasons.push('legacy_font_encoding');
  else if (symbolRatio > 0.25 && chars > 30) reasons.push('suspected_custom_encoding');
  else if (legacy.suspicious >= 5 && legacy.ratio > 0.3) reasons.push('legacy_encoding_content_pattern'); // judged from the text itself, not from font or producer names
  if (pua >= 3 && pua / Math.max(chars, 1) > 0.02) reasons.push('private_use_glyphs');

  const pageArea = width * height;
  const imageCover = images.length ? Math.min(1, images.reduce((a, b) => a + area([b.x0, b.y0, b.x1, b.y1]), 0) / pageArea) : 0;
  const textBoxes = rawItems.filter((i) => !i.space).map((i) => [i.x0, i.y0, i.x1, i.y1]);
  const textArea = textBoxes.reduce((a, b) => a + area(b), 0) / pageArea;
  let status = 'ok';
  if (chars < 10) {
    if (imageCover >= 0.4) reasons.unshift('scanned_page_no_text_layer');
    else if (curveCount >= 60 && images.length === 0) reasons.unshift('text_possibly_drawn_as_vector_outlines');
    else if (!images.length && curveCount < 3 && ruleCount < 3) status = 'empty';
    else if (images.length || curveCount) status = 'graphics_only';
    else status = 'empty';
  } else if (imageCover >= 0.7 && chars < 200) reasons.unshift('image_dominant_page_sparse_text');

  // Large pictures with no text over them might hold text (diagrams, scanned inserts). Reported, never acted on in Step 2.
  const candidates = images
    .filter((b) => area([b.x0, b.y0, b.x1, b.y1]) >= 0.15 * pageArea)
    .filter((b) => !textBoxes.some((t) => (t[0] + t[2]) / 2 >= b.x0 && (t[0] + t[2]) / 2 <= b.x1 && (t[1] + t[3]) / 2 >= b.y0 && (t[1] + t[3]) / 2 <= b.y1))
    .map((b) => ({ bbox: [b.x0, b.y0, b.x1, b.y1].map((v) => +v.toFixed(1)), reason: 'large_image_without_text_layer' }));

  const ocrRequired = reasons.length > 0;
  const regions = reasons.some((r) => ['scanned_page_no_text_layer', 'text_possibly_drawn_as_vector_outlines', 'legacy_font_encoding', 'suspected_custom_encoding', 'legacy_encoding_content_pattern'].includes(r))
    ? [[0, 0, width, height]] : (union(badUnits) ? badUnits.map((b) => b.map((v) => +v.toFixed(1))) : []);

  let score = 1;
  if (status === 'empty' || status === 'graphics_only') score = chars ? 1 : 0;
  score -= Math.min(0.9, (repl + ctrl + pua) / Math.max(chars, 1) * 20 + orphanRate * 2 + Math.min(0.5, indic.rate * 3) + (legacyFonts.length ? 0.6 : 0) + (symbolRatio > 0.25 ? 0.5 : 0));
  if (ocrRequired) score = Math.min(score, 0.2);
  score = Math.max(0, +score.toFixed(2));
  const level = status === 'empty' ? 'none' : ocrRequired ? 'poor' : score >= 0.85 ? 'good' : score >= 0.6 ? 'fair' : 'poor';

  const textIssues = reasons.filter((r) => ['unmapped_glyphs', 'misordered_or_unmapped_indic', 'legacy_font_encoding', 'suspected_custom_encoding', 'legacy_encoding_content_pattern', 'private_use_glyphs'].includes(r));
  const hasIndic = indicWords > 0;
  // reliability of the TEXT LAYER (what pdf.js returned), independent of whether the page is also scanned:
  //  unreliable               impossible sequences / unmapped glyphs / legacy encoding: do not use the text, OCR the page
  //  suspicious               a few impossible sequences: usable but must be verified against the rendered page
  //  structural_checks_passed Indic text with no impossible sequence. A wrong-but-valid mapping (one letter printed as another) cannot be
  //                           seen without comparing with the page image, so this is NOT a statement that the text is correct
  //  reliable                 no Indic text and no problem found
  //  none                     no text layer
  const reliability = chars === 0 ? 'none' : textIssues.length ? 'unreliable' : (indic.invalidWords > 0 || indic.byCode.latin_inside_indic_word) ? 'suspicious' : hasIndic ? 'structural_checks_passed' : 'reliable';
  const textLayer = {
    reliability,
    verifyWithOcr: reliability === 'unreliable' || reliability === 'suspicious' || reliability === 'structural_checks_passed',
    indic: { words: indic.words, invalidWords: indic.invalidWords, invalidRate: +indic.rate.toFixed(4), violations: indic.byCode, examples: indic.examples },
    legacyEncoding: { suspiciousTokens: legacy.suspicious, ratio: +legacy.ratio.toFixed(3) },
    note: hasIndic ? 'Indic text is checked for impossible character sequences only; a valid-looking but wrong character mapping can be confirmed only by comparing with the rendered page (OCR).' : null,
  };
  const totalScript = scripts.latin + scripts.gujarati + scripts.devanagari + scripts.other;
  const dominant = totalScript ? Object.entries(scripts).sort((a, b) => b[1] - a[1])[0][0] : null;
  const present = Object.entries(scripts).filter(([k, v]) => k !== 'other' && v >= Math.max(3, 0.03 * totalScript)).map(([k]) => k);
  return {
    status,
    quality: {
      score, level, charCount: chars, wordCount: words, replacementChars: repl, controlChars: ctrl, privateUseChars: pua, orphanIndicMarkWords: orphanWords, indicWords,
      textLayer, symbolRatio: +symbolRatio.toFixed(3), legacyFonts, textCoverage: +Math.min(1, textArea).toFixed(3), imageCoverage: +imageCover.toFixed(3), vectorPathCount: curveCount, ruleCount,
    },
    ocr: { required: ocrRequired, reason: reasons[0] || null, reasons, regions, candidates },
    language: { scripts, dominantScript: dominant, scriptsPresent: present, languageGuess: present.map((s) => LANGUAGE_GUESS[s]).filter(Boolean), mixed: present.length > 1 },
  };
}
