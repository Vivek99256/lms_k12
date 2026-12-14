// Unicode-aware validation of Gujarati / Devanagari sequences: valid text must never be flagged, impossible sequences must be.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { validateIndicWord, validateIndicText, legacyEncodingSignal } from '../src/extract/indic.mjs';
import { analyzePage } from '../src/extract/quality.mjs';

const ok = (w) => assert.deepEqual(validateIndicWord(w), [], `${w} [${[...w].map((c) => c.codePointAt(0).toString(16))}] wrongly flagged`);
const bad = (w, code) => assert.ok(validateIndicWord(w).includes(code), `${w} expected ${code}, got ${validateIndicWord(w)}`);

describe('valid Hindi (Devanagari) sequences are not flagged', () => {
  for (const w of ['विषय', 'शिक्षा', 'कक्षा', 'ज्ञान', 'क्षत्रिय', 'श्रीमान', 'द्वारा', 'विद्यालय', 'स्त्री', 'पुस्तकें', 'हँसना', 'दुःख', 'महान्', 'क़ानून', 'ज़रूरत', 'फ़ोन', 'डॉक्टर', 'ऑफ़िस', 'कृषि', 'ऋषि', 'अंतर्राष्ट्रीय', 'राष्ट्रीय', 'उत्तर्', 'प्रत्येक', 'संप्राप्ति', 'हिंदी', 'सीखने', 'पढ़ना', 'लिखित', 'कुत्ते', 'मैं', 'आयोग', 'क्‍ष', 'क्‌ष', '२०२६', 'ॐ', 'कवि', 'चूड़ियाँ']) test(w, () => ok(w));
});
describe('valid Gujarati sequences are not flagged', () => {
  for (const w of ['ગુજરાતી', 'પ્રકરણ', 'વિજ્ઞાન', 'ક્ષેત્ર', 'જ્ઞાન', 'સ્ત્રી', 'શિક્ષણ', 'વિદ્યાર્થી', 'પ્રકાશસંશ્લેષણ', 'અભ્યાસ', 'ઉકળે', 'સેલ્સિયસ', 'ડિગ્રી', 'માઁ', 'ઑ', 'ઑફિસ', 'દુઃખ', 'સંસ્કૃત', 'કર્મ', 'ધર્મ', 'ક઼', '૨૦૨૬', 'સો']) test(w, () => ok(w));
});
describe('impossible sequences are flagged (and the text is not altered)', () => {
  test('vowel sign at the start of a word (visual-order matra)', () => { bad('िशक्षक', 'starts_with_dependent_sign'); bad('ંपररिचेश', 'starts_with_dependent_sign'); bad('િવજ્ઞાન', 'starts_with_dependent_sign'); });
  test('two vowel signs in a row', () => { bad('कोिशका', 'vowel_sign_after_vowel_sign'); bad('चूिड़', 'vowel_sign_after_vowel_sign'); bad('સૃિષ્ટ', 'vowel_sign_after_vowel_sign'); });
  test('vowel sign after an independent vowel', () => bad('अा', 'vowel_sign_after_vowel'));
  test('vowel sign directly after virama', () => { bad('क्ा', 'vowel_sign_after_virama'); bad('ક્ા', 'vowel_sign_after_virama'); });
  test('virama after a vowel sign or at the start', () => { bad('काः्', 'virama_after_non_consonant'); bad('्कल', 'starts_with_dependent_sign'); });
  test('nukta after a non-consonant', () => bad('का़', 'nukta_after_non_consonant'));
  test('modifier after virama', () => bad('क्ं', 'modifier_after_invalid'));
  test('Latin letters glued into an Indic word', () => bad('कabक', 'latin_inside_indic_word'));
  test('a mark right after punctuation has nothing to attach to', () => bad('(ि', 'starts_with_dependent_sign'));
  test('validation never modifies its input', () => { const w = 'कोिशका'; const copy = String(w); validateIndicWord(w); assert.equal(w, copy); });
});
describe('validateIndicText', () => {
  test('counts only Indic words and reports a rate and examples', () => {
    const r = validateIndicText('This is English विषय कोिशका ।'.split(' '));
    assert.equal(r.words, 2); assert.equal(r.invalidWords, 1); assert.equal(r.rate, 0.5);
    assert.equal(r.examples[0].text, 'कोिशका');
  });
  test('plain English has zero Indic words', () => assert.equal(validateIndicText('The quick brown fox'.split(' ')).words, 0));
});
describe('legacy-encoding content signal', () => {
  test('KrutiDev-style Latin gibberish is suspicious', () => {
    const r = legacyEncodingSignal("dksf'kdk thou dh ewy bdkbZ gS bl ikB esa ge dksf\"kdk ds izdkj lh[ksaxs fo'kku {ks=Qy ,oa vk;ru x| i| izkd`frd ifjfLFkfr");
    assert.ok(r.suspicious >= 3 && r.ratio > 0.1, JSON.stringify(r));
  });
  test('normal English with contractions and code-like words is not suspicious', () => {
    const r = legacyEncodingSignal("Don't worry; the teacher's notes aren't long. We'll see what they're saying, and they've said it's fine. Particles move and attract.");
    assert.equal(r.suspicious, 0, JSON.stringify(r));
  });
});

const page = (lines) => analyzePage({ units: lines.map((text) => ({ text, bbox: [0, 0, 100, 10] })), rawItems: lines.map((text) => ({ text, x0: 0, y0: 0, x1: 100, y1: 10 })), fonts: [{ name: 'NirmalaUI' }], width: 595, height: 842, images: [], curveCount: 0, ruleCount: 0 });
describe('page-level decision', () => {
  test('clean Hindi and Gujarati lines: not OCR, structural checks passed, original wording untouched', () => {
    const r = page(['विषय शिक्षा कक्षा ज्ञान विद्यालय पुस्तकें', 'ગુજરાતી પ્રકરણ વિજ્ઞાન શિક્ષણ ક્ષેત્ર']);
    assert.equal(r.ocr.required, false);
    assert.equal(r.quality.textLayer.reliability, 'structural_checks_passed');
    assert.equal(r.quality.textLayer.verifyWithOcr, true);
  });
  test('a handful of impossible sequences make the text layer unreliable and require OCR', () => {
    const r = page(['िशक्षा कोिशका चूिड़याँ िवषय ह िंदी सजीव जगत और अन्य शब्द', 'कक्षा विषय शिक्षा']);
    assert.equal(r.quality.textLayer.reliability, 'unreliable');
    assert.ok(r.ocr.reasons.includes('misordered_or_unmapped_indic'));
  });
  test('a single stray sequence in a long valid page is only "suspicious" (no OCR), so a typo cannot reject a good page', () => {
    const good = Array.from({ length: 60 }, () => 'विषय शिक्षा कक्षा ज्ञान');
    const r = page([...good, 'कोिशका']);
    assert.equal(r.quality.textLayer.reliability, 'suspicious');
    assert.equal(r.ocr.required, false);
  });
  test('Indic text with an unmapped glyph (U+FFFD) always requires OCR', () => assert.ok(page(['विषय शिक्ष\uFFFD कक्षा']).ocr.reasons.includes('unmapped_glyphs')));
  test('Latin-only pages are "reliable" and never carry the Indic note', () => {
    const r = page(['The quick brown fox jumps over the lazy dog and runs away from home.']);
    assert.equal(r.quality.textLayer.reliability, 'reliable'); assert.equal(r.quality.textLayer.note, null);
  });
});
