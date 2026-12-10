import assert from 'node:assert/strict';
import test from 'node:test';
import {fallbackSegments, graphemeCount, joinIndicClusters, graphemeOffsets, isClusterBoundary, splitGraphemes, splitWords} from './graphemes.ts';
import {isIndic, scriptCounts, scriptOf, scriptRuns, scriptsIn} from './script.ts';

// [text, expected clusters]. Hindi/Gujarati strings were written for this table and cover conjuncts, reph, matras before/after, anusvara, nukta, ZWJ/ZWNJ.
const TABLE: [string, string[]][] = [
  ['क्ष', ['क्ष']],
  ['ज्ञ', ['ज्ञ']],
  ['श्र', ['श्र']],
  ['त्र', ['त्र']],
  ['ક્ષ', ['ક્ષ']],
  ['જ્ઞ', ['જ્ઞ']],
  ['ત્ર', ['ત્ર']],
  ['શ્ર', ['શ્ર']],
  ['क्षत्रज्ञश्र', ['क्ष', 'त्र', 'ज्ञ', 'श्र']],
  ['कर्म', ['क', 'र्म']],               // reph on ma
  ['किताब', ['कि', 'ता', 'ब']],         // matra i is drawn BEFORE the consonant but stays in its cluster
  ['संख्या', ['सं', 'ख्या']],            // anusvara; conjunct + aa matra
  ['क़', ['क़']],                         // nukta (precomposed)
  ['क\u093c', ['क\u093c']],              // nukta (decomposed)
  ['स्त्री', ['स्त्री']],                // three consonants joined, then ii matra
  ['द्वारा', ['द्वा', 'रा']],
  ['प्रश्न', ['प्र', 'श्न']],
  ['કર્મ', ['ક', 'ર્મ']],
  ['પરિમેય', ['પ', 'રિ', 'મે', 'ય']],
  ['સંખ્યા', ['સં', 'ખ્યા']],
  ['ક્\u200dષ', ['ક્\u200dષ']],           // ZWJ after virama asks for a half form: still one cluster
  ['क्\u200cष', ['क्\u200c', 'ष']],       // ZWNJ after virama keeps them apart (visible virama)
  ['a\u0301b', ['a\u0301', 'b']],        // Latin combining accent
  ['x=2', ['x', '=', '2']],
  ['', []],
];

test('grapheme clusters keep conjuncts, reph, matras, anusvara and nukta together', () => {
  for (const [text, want] of TABLE) assert.deepEqual(splitGraphemes(text), want, `split of ${JSON.stringify(text)}`);
});

test('concatenating the clusters returns the input, and offsets line up', () => {
  for (const [text] of TABLE) {
    const gs = splitGraphemes(text);
    assert.equal(gs.join(''), text);
    const offs = graphemeOffsets(text);
    assert.equal(offs.length, gs.length + 1);
    assert.equal(offs[offs.length - 1], text.length);
  }
});

test('a cut inside a conjunct is not a cluster boundary', () => {
  assert.equal(isClusterBoundary('क्ष', 1), false);
  assert.equal(isClusterBoundary('क्ष', 2), false);
  assert.equal(isClusterBoundary('क्ष', 3), true);
  assert.equal(graphemeCount('क्षत्र'), 2);
});

test('without Intl.Segmenter the fallback plus the virama join gives the same clusters', () => {
  for (const [text, want] of TABLE) {
    const raw = fallbackSegments(text);
    assert.equal(raw.join(''), text);
    assert.deepEqual(joinIndicClusters(raw), want, 'fallback split of ' + JSON.stringify(text));
  }
});

test('words split on whitespace only, and keep the spaces', () => {
  const w = splitWords('क्षेत्र  का नाम');
  assert.deepEqual(w.filter((x) => !x.space).map((x) => x.text), ['क्षेत्र', 'का', 'नाम']);
  assert.equal(w.map((x) => x.text).join(''), 'क्षेत्र  का नाम');
  assert.ok(w.every((x, i) => i === 0 || x.start === w[i - 1].end));
});

test('script detection', () => {
  assert.equal(scriptOf('Rational numbers'), 'latin');
  assert.equal(scriptOf('परिमेय संख्या'), 'devanagari');
  assert.equal(scriptOf('સંમેય સંખ્યા'), 'gujarati');
  assert.equal(scriptOf('3/4 + 2/3 = ?'), 'any');
  assert.equal(scriptOf(''), 'any');
  assert.equal(scriptOf('x = 2 વખત'), 'gujarati');
  assert.deepEqual(scriptsIn('a क ક b'), ['latin', 'devanagari', 'gujarati']);
  assert.equal(scriptCounts('abc').latin, 3);
  assert.equal(scriptOf('×÷'), 'any');  // multiplication and division signs sit in the Latin-1 block but are symbols
  assert.ok(isIndic('gujarati') && !isIndic('latin'));
});

test('script runs: neutrals join the run before them', () => {
  assert.deepEqual(scriptRuns('x = 2 ક્ષ।'), [{text: 'x = 2 ', script: 'latin'}, {text: 'ક્ષ।', script: 'gujarati'}]);
  assert.deepEqual(scriptRuns('12 क'), [{text: '12 क', script: 'devanagari'}]);
  assert.deepEqual(scriptRuns(''), []);
});
