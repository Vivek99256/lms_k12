import test from 'node:test';
import assert from 'node:assert/strict';
import { speakMath, registerMathLexicon, getMathLexicon, supportedMathLanguages, UnsupportedMathLanguageError } from './speech.mjs';
import './index.mjs';
import { parseMath } from './parse.mjs';
import { loadVectors, rng, randomExpr } from './helpers.mjs';

const SV = loadVectors('speech.json');
const FORBIDDEN = /[.?!,;:\u0964\u0965+\-\u2212\u00D7\u00F7=<>\u2264\u2265\u2260\u2248\u221A^()[\]{}|/*%\u00B2\u00B3\u03C0\u00BD\u00BC\u00BE_\\]/u;

test('spoken forms for en, hi and gu', () => {
  for (const v of SV.vectors) {
    for (const lang of ['en', 'hi', 'gu']) {
      const r = speakMath(v.source, lang);
      assert.equal(r.ok, true, `${v.id}/${lang}`);
      assert.equal(r.spoken, v[lang].normalize('NFC'), `${v.id}/${lang}`);
    }
  }
});

test('style overrides', () => {
  for (const v of SV.styles) {
    assert.equal(speakMath(v.source, v.lang, { style: v.style }).spoken, v.expect, v.id);
  }
});

test('pieces are in reading order, point into the source, and join to the spoken text', () => {
  for (const v of SV.vectors) {
    for (const lang of ['en', 'hi', 'gu']) {
      const r = speakMath(v.source, lang);
      assert.equal(r.spoken, r.pieces.map((p) => p.text).filter(Boolean).join(' '));
      for (const p of r.pieces) {
        assert.ok(p.text.length > 0 && p.text === p.text.trim() && !/\s{2}/.test(p.text), `${v.id}/${lang}`);
        assert.ok(Number.isInteger(p.from) && Number.isInteger(p.to) && p.from >= 0 && p.to >= p.from && p.to <= v.source.length, `${v.id}/${lang}: ${JSON.stringify(p)}`);
      }
    }
  }
});

test('digit pieces map to their own characters', () => {
  const r = speakMath('x + 2.75 = 13', 'en');
  const byText = (t) => r.pieces.filter((p) => p.text === t);
  const src = 'x + 2.75 = 13';
  assert.equal(src.slice(byText('13')[0].from, byText('13')[0].to), '13');
  assert.equal(src.slice(byText('point')[0].from, byText('point')[0].to), '.');
  assert.equal(src.slice(byText('equals')[0].from, byText('equals')[0].to), '=');
  assert.equal(src.slice(byText('plus')[0].from, byText('plus')[0].to), '+');
  assert.equal(src.slice(byText('ex')[0].from, byText('ex')[0].to), 'x');
});

test('spoken output never contains sentence punctuation or maths symbols (random expressions, all languages)', () => {
  const r = rng(60606);
  let spoken = 0;
  for (let i = 0; i < 1200; i += 1) {
    const src = randomExpr(r, 4, true) + (r.chance(30) ? ` ${r.pick(['=', '<', '≤', '≠', '>'])} ${randomExpr(r, 2, true)}` : '');
    if (!parseMath(src).ok) continue;
    for (const lang of ['en', 'hi', 'gu']) {
      const res = speakMath(src, lang);
      assert.equal(res.ok, true, src);
      assert.ok(res.spoken.length > 0, src);
      assert.doesNotMatch(res.spoken, FORBIDDEN, `${src} (${lang}): ${res.spoken}`);
      assert.doesNotMatch(res.spoken, /\s{2}|^\s|\s$/, `${src}: spacing`);
      assert.equal(res.spoken, res.spoken.normalize('NFC'));
      // digits only as ASCII digit strings, no other number characters
      assert.doesNotMatch(res.spoken, /[\u0966-\u096F\u0AE6-\u0AEF]/);
      spoken += 1;
    }
  }
  assert.ok(spoken > 2000);
});

test('English letter names are spelled phonetically for every letter', () => {
  const lex = getMathLexicon('en');
  for (const c of 'abcdefghijklmnopqrstuvwxyz') {
    const w = lex.letters[c];
    assert.ok(w && w !== c, c);
    assert.equal(speakMath(c, 'en').spoken, w);
    assert.equal(speakMath(c.toUpperCase(), 'en').spoken, w);
  }
  assert.equal(lex.letters.x, 'ex');
  assert.equal(lex.letters.y, 'why');
  assert.equal(lex.letters.z, 'zed');
  assert.equal(lex.letters.q, 'kyoo');
  assert.equal(lex.letters.p, 'pee');
  assert.equal(lex.letters.a, 'ay');
});

test('Hindi and Gujarati lexicons are marked as needing native review and are NFC', () => {
  for (const code of ['hi', 'gu']) {
    const lex = getMathLexicon(code);
    assert.equal(lex.review.status, 'needs-native-review');
    assert.ok(lex.review.note.length > 20);
    assert.equal(speakMath('x + 1', code).review.status, 'needs-native-review');
    const walk = (o, path) => {
      if (typeof o === 'string') assert.equal(o, o.normalize('NFC'), `${code}:${path}`);
      else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { assert.equal(k, k.normalize('NFC')); walk(v, `${path}.${k}`); }
    };
    walk(lex, code);
  }
  assert.equal(speakMath('x + 1', 'en').review, undefined);
});

test('Hindi and Gujarati output is native script plus digits only', () => {
  for (const [code, range] of [['hi', /^[\u0900-\u097F0-9 ]+$/], ['gu', /^[\u0A80-\u0AFF0-9 ]+$/]]) {
    for (const v of SV.vectors) assert.match(speakMath(v.source, code).spoken, range, `${v.id}/${code}`);
  }
});

test('language names and codes are normalised; unknown languages throw a named error', () => {
  for (const code of ['en', 'EN', 'en-IN', 'en_in', 'english', 'English']) assert.equal(speakMath('1', code).lang, 'en-IN');
  for (const code of ['hi', 'hi-IN', 'hindi', 'HI_in']) assert.equal(speakMath('1', code).lang, 'hi-IN');
  for (const code of ['gu', 'gu-IN', 'Gujarati']) assert.equal(speakMath('1', code).lang, 'gu-IN');
  assert.throws(() => speakMath('1', 'fr'), (e) => e instanceof UnsupportedMathLanguageError && e.name === 'UnsupportedLanguageError' && /en-IN/.test(e.message));
});

test('a new language needs only a lexicon file', () => {
  const en = getMathLexicon('en');
  registerMathLexicon('xx-TEST', { ...en, code: 'xx-TEST', templates: { ...en.templates, add: '{a} and also {b}' } });
  assert.equal(speakMath('1 + 2', 'xx').spoken, '1 and also 2');
  assert.ok(supportedMathLanguages().includes('xx-TEST'));
  assert.throws(() => registerMathLexicon('yy', { style: {}, words: {}, letters: {}, templates: {} }), TypeError);
  assert.throws(() => registerMathLexicon('', en), TypeError);
});

test('invalid maths is reported, not spoken', () => {
  const r = speakMath('2 +', 'en');
  assert.equal(r.ok, false);
  assert.equal(r.spoken, '');
  assert.deepEqual(r.pieces, []);
  assert.equal(r.errors[0].code, 'unexpected_end');
});

test('a span from findMathSpans can be spoken directly', () => {
  const r = speakMath({ source: 'x + 2 = 13', display: 'x + 2 = 13' }, 'en');
  assert.equal(r.spoken, 'ex plus 2 equals 13');
});

test('mixed numbers and vulgar fractions in ordinal, by and over styles', () => {
  assert.equal(speakMath('3 3/4', 'en').spoken, '3 and 3 fourths');
  assert.equal(speakMath('2½', 'en').spoken, '2 and 1 half');
  assert.equal(speakMath('2 1/3', 'en', { style: { fraction: 'over' } }).spoken, '2 and 1 over 3');
  assert.equal(speakMath('7/12', 'en').spoken, '7 twelfths');
  assert.equal(speakMath('7/1', 'en').spoken, '7 over 1');
});

test('a negative number after a binary minus is not read as "minus minus"', () => {
  assert.equal(speakMath('5 - (-3)', 'en').spoken, '5 minus negative 3');
  assert.equal(speakMath('-3 - (-4) = 1', 'en').spoken, 'minus 3 minus negative 4 equals 1');
  assert.equal(speakMath('(-2) × (-3)', 'en').spoken, 'minus 2 times minus 3');
  assert.equal(speakMath('5 - 3', 'en').spoken, '5 minus 3');
});
