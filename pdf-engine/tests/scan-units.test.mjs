// Step 3 unit tests that need no OCR engine: image processing, coordinate mapping, rule detection, metrics, languages, verification logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measure, stretchContrast, median3, rotate, rotateQuarter, estimateSkew, textDirection, eraseRules, thresholdAdaptive } from '../src/ocr/image.mjs';
import { analyse, apply, unmapPoint, unmapBox } from '../src/ocr/plan.mjs';
import { findRules } from '../src/ocr/rules.mjs';
import { cer, wer, editDistance, charAgreement, readingRows } from '../src/ocr/metrics.mjs';
import { parseLanguages, detectLanguages, withEnglish } from '../src/ocr/language.mjs';
import { substitutions, decide, verifyPage, ocrStructure } from '../src/ocr/verify.mjs';
import { itemsFromOcr } from '../src/ocr/run.mjs';

const W = 900, H = 1200;
const blank = (fill = 255) => ({ width: W, height: H, data: new Uint8Array(W * H).fill(fill) });
function textLines(skewDeg = 0) {
  const img = blank();
  for (let l = 0; l < 30; l++) for (let y = 100 + l * 30; y < 110 + l * 30; y++) for (let x = 80; x < (l % 3 ? 820 : 500); x++) if ((x >> 4) % 5) img.data[y * W + x] = 0; // lines of "words"
  return skewDeg ? rotate(img, skewDeg) : img;
}

test('measure: contrast is paper minus ink (not 0 on a clean page)', () => {
  const m = measure(textLines());
  assert.ok(m.contrast > 200, `contrast ${m.contrast}`);
  const faint = textLines(); for (let i = 0; i < faint.data.length; i++) faint.data[i] = 200 + faint.data[i] * 0.22; // paper 255, ink ~200
  assert.ok(measure(faint).contrast < 80);
});

test('skew: estimated angle, sign and the correction that straightens the page', () => {
  for (const a of [3, -3, 1.5, -1]) {
    const r = textLines(a), e = estimateSkew(r);
    assert.ok(Math.abs(e.angle - a) <= 0.5, `est ${e.angle} for ${a}`);
    const fixed = rotate(r, -e.angle);
    assert.ok(Math.abs(estimateSkew(fixed).angle) <= 0.5, 'residual skew after correction');
  }
  assert.equal(estimateSkew(textLines()).angle, 0);
});

test('analyse picks steps only from measurements', () => {
  assert.deepEqual(analyse(textLines()).steps, []);
  assert.ok(analyse(textLines(3)).steps.includes('deskew'));
  assert.equal(analyse(textLines(3)).correction, -analyse(textLines(3)).skew.angle);
  const noisy = textLines(); let s = 7; for (let i = 0; i < noisy.data.length; i++) { s = (s * 1103515245 + 12345) >>> 0; if ((s >>> 16) % 20 === 0) noisy.data[i] = noisy.data[i] ? 0 : 255; }
  assert.ok(analyse(noisy).steps.includes('median'));
  const shaded = textLines(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) shaded.data[y * W + x] = Math.round(shaded.data[y * W + x] * (0.35 + 0.65 * (x / W)));
  assert.ok(analyse(shaded).steps.includes('adaptive'));
});

test('stretch and median do what they say', () => {
  const faint = blank(200); for (let y = 100; y < 400; y++) for (let x = 100; x < 140; x++) faint.data[y * W + x] = 150;
  const s = stretchContrast(faint); assert.ok(measure(s).contrast > 200);
  const sp = blank(); sp.data[5 * W + 5] = 0; assert.equal(median3(sp).data[5 * W + 5], 255);
});

test('textDirection tells upright lines from sideways ones', () => {
  const img = textLines();
  assert.equal(textDirection(img), 'portrait-text');
  assert.equal(textDirection(rotateQuarter(img, 1)), 'sideways-text');
});

test('coordinates map back exactly for every quarter turn and deskew', () => {
  for (const q of [0, 1, 2, 3]) for (const sk of [0, 2, -2.5]) {
    const m = blank(); const px = 200, py = 300;
    for (let y = py - 2; y <= py + 2; y++) for (let x = px - 2; x <= px + 2; x++) m.data[y * W + x] = 0;
    let o = rotateQuarter(m, q); if (sk) o = rotate(o, sk);
    let sx = 0, sy = 0, n = 0;
    for (let y = 0; y < o.height; y++) for (let x = 0; x < o.width; x++) if (o.data[y * o.width + x] < 128) { sx += x; sy += y; n++; }
    const t = { quarters: q, skew: sk, srcWidth: W, srcHeight: H };
    const [bx, by] = unmapPoint(t, sx / n, sy / n);
    assert.ok(Math.abs(bx - px) < 1 && Math.abs(by - py) < 1, `q${q} skew${sk}: ${bx.toFixed(1)},${by.toFixed(1)}`);
    const box = unmapBox(t, { x0: sx / n - 3, y0: sy / n - 3, x1: sx / n + 3, y1: sy / n + 3 });
    assert.ok(box.x0 <= px && box.x1 >= px && box.y0 <= py && box.y1 >= py);
  }
  const { transform } = apply(blank(), [], { quarters: 1 }); assert.equal(transform.srcWidth, W);
});

test('findRules: table borders yes, a Devanagari-style headline and short strokes no', () => {
  const img = blank();
  const hline = (x0, x1, y, t = 3) => { for (let k = 0; k < t; k++) for (let x = x0; x <= x1; x++) img.data[(y + k) * W + x] = 0; };
  const vline = (x, y0, y1, t = 3) => { for (let k = 0; k < t; k++) for (let y = y0; y <= y1; y++) img.data[y * W + x + k] = 0; };
  hline(100, 800, 200); hline(100, 800, 300); hline(100, 800, 400); vline(100, 200, 400); vline(450, 200, 400); vline(800, 200, 400);
  // text-like headline: a 3 px line with strokes hanging below it, spanning 120 px
  hline(120, 240, 600); for (let x = 125; x < 240; x += 12) vline(x, 603, 640, 3);
  const rules = findRules(img);
  assert.equal(rules.filter((r) => r.orient === 'h').length, 3);
  assert.equal(rules.filter((r) => r.orient === 'v').length, 3);
  assert.ok(!rules.some((r) => r.orient === 'h' && r.pos > 500), 'the headline was taken for a table border');
  const erased = eraseRules(img, rules); assert.ok(erased.data[201 * W + 300] === 255 && erased.data[620 * W + 126] === 0, 'borders erased, hanging strokes kept');
});

test('metrics: CER / WER over code points, whitespace-insensitive', () => {
  assert.equal(cer('abc def', 'abc  def'), 0);
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(wer('a b c d', 'a b x d'), 0.25);
  assert.equal(cer('शिक्षा', 'शिक्षा'), 0);
  assert.ok(Math.abs(cer('शिक्षा', 'हिक्षा') - 1 / [...'शिक्षा'].length) < 1e-9);
  assert.equal(charAgreement('abc', 'xyz'), 0);
  assert.deepEqual(readingRows([{ text: 'b', bbox: [50, 10, 60, 20] }, { text: 'a', bbox: [10, 11, 20, 21] }, { text: 'c', bbox: [10, 40, 20, 50] }]), ['a b', 'c']);
});

test('languages: aliases, auto, override errors, script detection', () => {
  assert.equal(parseLanguages(undefined), null);
  assert.equal(parseLanguages('auto'), null);
  assert.deepEqual(parseLanguages('hi'), ['hin']);
  assert.deepEqual(parseLanguages(['Gujarati', 'en']), ['guj', 'eng']);
  assert.deepEqual(parseLanguages('hin+eng'), ['hin', 'eng']);
  assert.throws(() => parseLanguages('klingon'), /Unsupported OCR language/);
  assert.deepEqual(detectLanguages('यह पाठ्यक्रम विद्यार्थियों के लिए है').langs, ['hin']);
  assert.deepEqual(detectLanguages('આ અભ્યાસક્રમ છે').langs, ['guj']);
  assert.deepEqual(detectLanguages('Science विज्ञान पाठ्यक्रम').langs.sort(), ['eng', 'hin']);
  assert.deepEqual(detectLanguages('12 34 + 5 = 39').langs, []);
  assert.deepEqual(withEnglish(['hin']), ['hin', 'eng']);
});

// ---- verification logic on synthetic page records (no engine) ----
const words = (rows, conf = 92) => rows.flatMap((r, i) => r.split(' ').map((t, k) => ({ text: t, bbox: [10 + k * 60, 10 + i * 30, 60 + k * 60, 30 + i * 30], confidence: conf, line: i, paragraph: 1 })));
const textRec = (rows, { reliability = 'reliable', chars } = {}) => ({
  blocks: rows.map((t, i) => ({ id: `b${i}`, type: 'paragraph', text: t, bbox: [5, 5 + i * 30, 5 + t.split(' ').length * 60 + 10, 32 + i * 30] })), tables: [],
  quality: { charCount: chars ?? rows.join('').length, textLayer: { reliability } },
});
const ocrOf = (rows, conf = 92) => ({ words: words(rows, conf), confidence: conf });

test('verification: matching text layer is verified and kept', () => {
  const rows = ['विज्ञान पाठ्यचर्या कक्षा', 'यह पाठ्यक्रम विद्यार्थियों को सहायता'];
  const rec = textRec(rows, { reliability: 'structural_checks_passed' }), ocr = ocrOf(rows);
  const v = verifyPage(rec, ocr), d = decide(rec, ocr, v);
  assert.equal(d.source, 'text_layer'); assert.equal(d.status, 'verified'); assert.equal(d.reviewRequired, false);
  assert.ok(v.metrics.charAgreement >= 0.99 && v.metrics.orderAgreement === 1);
});

test('verification: a structurally valid but systematically wrong mapping selects OCR (and says why)', () => {
  const truth = ['विषय के उद्देश्य और शिक्षा', 'विज्ञान का लक्ष्य विशेष शिक्षक'];
  const wrong = truth.map((t) => t.replaceAll('व', 'ह').replaceAll('श', 'म'));
  const rec = textRec(wrong, { reliability: 'structural_checks_passed' }), ocr = ocrOf(truth);
  const v = verifyPage(rec, ocr), d = decide(rec, ocr, v);
  assert.equal(d.source, 'ocr'); assert.equal(d.status, 'ocr_selected'); assert.ok(v.pattern.consistent);
  assert.ok(v.pattern.recurring.some((p) => p.pair === 'ह→व'));
  assert.match(d.reasons.join(' '), /consistent_character_substitution/);
  assert.equal(v.regions[0].textLayer, wrong[0], 'the text layer text is preserved verbatim in the verification record');
});

test('verification: scattered disagreement with confident OCR -> review required, never silently resolved', () => {
  const rec = textRec(['alpha beta gamma delta', 'one two three four five'], { reliability: 'reliable' });
  const ocr = ocrOf(['alpxa betq gammz delte', 'ona two thrae fovr five']);
  const v = verifyPage(rec, ocr), d = decide(rec, ocr, v);
  assert.equal(d.status, 'review_required'); assert.equal(d.reviewRequired, true); assert.equal(d.source, 'text_layer');
});

test('verification: unreliable text layer + usable OCR -> OCR; unusable OCR -> review required', () => {
  const rows = ['ाविज्ञान पाठ् यक्रम'];
  const rec = textRec(rows, { reliability: 'unreliable' });
  assert.equal(decide(rec, ocrOf(['विज्ञान पाठ्यक्रम'], 90), verifyPage(rec, ocrOf(['विज्ञान पाठ्यक्रम'], 90))).source, 'ocr');
  const bad = ocrOf(['xx yy'], 30), d = decide(rec, bad, verifyPage(rec, bad));
  assert.equal(d.status, 'review_required'); assert.equal(d.reviewRequired, true);
});

test('verification: low OCR confidence cannot overrule the text layer; Indic structural-only pages stay flagged', () => {
  const rec = textRec(['विज्ञान पाठ्यक्रम'], { reliability: 'structural_checks_passed' });
  const ocr = ocrOf(['qwe rty'], 35), d = decide(rec, ocr, verifyPage(rec, ocr));
  assert.equal(d.source, 'text_layer'); assert.equal(d.status, 'unverified'); assert.equal(d.reviewRequired, true);
  const rec2 = textRec(['plain english text here'], { reliability: 'reliable' }), d2 = decide(rec2, ocrOf(['qwe rty'], 35), verifyPage(rec2, ocrOf(['qwe rty'], 35)));
  assert.equal(d2.status, 'unverified'); assert.equal(d2.reviewRequired, false);
});

test('verification: no text layer -> OCR only; OCR-only text next to a text layer is reported', () => {
  const none = { blocks: [], tables: [], quality: { charCount: 0, textLayer: { reliability: 'none' } } };
  const d = decide(none, ocrOf(['hello world']), verifyPage(none, ocrOf(['hello world'])));
  assert.equal(d.source, 'ocr'); assert.equal(d.status, 'ocr_only');
  const rec = textRec(['first line']); const ocr = ocrOf(['first line', 'second line only visible']);
  const v = verifyPage(rec, ocr); assert.ok(v.metrics.ocrOnlyShare > 0.4 && v.orphans.includes('second'));
});

test('substitutions: alignment yields the (text layer -> OCR) pairs', () => {
  const s = substitutions('शिक्षा', 'हिक्षा'); assert.deepEqual(s.pairs, [['श', 'ह']]);
  assert.deepEqual(substitutions('abc', 'abc').pairs, []);
});

test('ocrStructure: impossible Indic sequences in OCR output are noticed', () => {
  assert.equal(ocrStructure({ words: [{ text: 'विज्ञान' }, { text: 'पाठ्यक्रम' }] }).ok, true);
  assert.equal(ocrStructure({ words: ['ाविज', 'ेपाठ', 'ीक', 'ुम'].map((text) => ({ text })) }).ok, false);
});

test('itemsFromOcr: spaces are explicit and boxes follow the OCR words', () => {
  const ocr = { words: [{ text: 'ab', bbox: [10, 10, 30, 22] }, { text: 'cd', bbox: [34, 10, 54, 22] }], lines: [{ words: [0, 1], baselineY: 20 }] };
  const items = itemsFromOcr(ocr);
  assert.deepEqual(items.map((i) => i.text), ['ab', ' ', 'cd']);
  assert.ok(items[1].space && items[0].x1 === 30 && items[2].x0 === 34);
});

test('thresholdAdaptive removes an uneven background', () => {
  const img = blank(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) img.data[y * W + x] = 90 + Math.round((x / W) * 160);
  for (let y = 300; y < 310; y++) for (let x = 100; x < 800; x++) img.data[y * W + x] = Math.max(0, img.data[y * W + x] - 80);
  const b = thresholdAdaptive(img, 51, 12);
  assert.equal(b.data[305 * W + 150], 0); assert.equal(b.data[305 * W + 700], 0); assert.equal(b.data[100 * W + 150], 255); assert.equal(b.data[100 * W + 700], 255);
});
