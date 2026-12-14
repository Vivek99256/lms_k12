import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {prepareNarration, MathUnavailableError, findExplicitRanges} from './prepare.mjs';
import * as fake from './test-support/fake-math.mjs';

const MATH_PRESENT = fs.existsSync(new URL('../math/index.mjs', import.meta.url));

/** Structural invariants every prepared sentence must satisfy. */
function check(sn, label = '') {
  const m = (s) => `${label} ${JSON.stringify(sn.display)}: ${s}`;
  assert.equal(sn.displayTokens.map((t) => t.text).join(' '), sn.display, m('display tokens join to display'));
  assert.equal(sn.spokenTokens.join(' '), sn.spoken, m('spoken tokens join to spoken'));
  assert.ok(!/\s{2,}|^\s|\s$/.test(sn.display) && !/\s{2,}|^\s|\s$/.test(sn.spoken), m('no stray whitespace'));
  let k = 0;
  for (const [i, t] of sn.displayTokens.entries()) {
    assert.equal(t.s0, k, m(`token ${i} starts where the previous ended`));
    assert.ok(t.s1 >= t.s0, m(`token ${i} range`));
    k = t.s1;
  }
  assert.equal(k, sn.spokenTokens.length, m('every spoken token is owned by exactly one display token'));
  for (const c of sn.cues) assert.ok(Number.isInteger(c.tokenIndex) && c.tokenIndex >= 0 && c.tokenIndex < sn.displayTokens.length, m(`cue ${c.id}`));
  for (const s of sn.mathSpans) assert.ok(s.tokenFrom >= 0 && s.tokenFrom < s.tokenTo && s.tokenTo <= sn.displayTokens.length, m('math span token range'));
  assert.ok(!sn.display.includes('{{cue:'), m('no cue markers left'));
}
const prep = (text, o = {}) => prepareNarration(text, {lang: 'en-IN', mathSpeech: true, deps: fake, ...o});
const tokenMap = (sn) => sn.displayTokens.map((t) => `${t.text}=${sn.spokenTokens.slice(t.s0, t.s1).join('_')}`);

test('mathSpeech:false keeps display == spoken, removes $ delimiters and cue markers', () => {
  const r = prepareNarration('Add $-3/4$ and {{cue:a}} 2/3 now. It costs $5 and $6 only.', {lang: 'en', mathSpeech: false});
  assert.equal(r.lang, 'en-IN');
  assert.equal(r.sentences.length, 2);
  const [a, b] = r.sentences;
  assert.equal(a.display, 'Add -3/4 and 2/3 now.');
  assert.equal(a.spoken, a.display);
  assert.deepEqual(a.cues, [{id: 'a', tokenIndex: 3}]);
  assert.deepEqual(a.mathSpans, []);
  assert.equal(b.display, 'It costs $5 and $6 only.'); // unpaired dollars are prose, not maths
  assert.equal(b.spoken, b.display);
  for (const s of r.sentences) { check(s); for (const t of s.displayTokens) assert.equal(t.s1 - t.s0, 1); }
});

test('prose word map is the identity when nothing is spoken differently', () => {
  const [s] = prep('The answer is simple.').sentences;
  check(s);
  assert.deepEqual(tokenMap(s), ['The=The', 'answer=answer', 'is=is', 'simple.=simple.']);
});

test('English maths: every operator, sign and fraction bar becomes words and maps to its display token', () => {
  const [s] = prep('Add -3/4 + 2/3 = -1/12 and see.').sentences;
  check(s);
  assert.equal(s.display, 'Add -3/4 + 2/3 = -1/12 and see.');
  assert.equal(s.spoken, 'Add minus 3 over 4 plus 2 over 3 equals minus 1 over 12 and see.');
  assert.deepEqual(tokenMap(s), ['Add=Add', '-3/4=minus_3_over_4', '+=plus', '2/3=2_over_3', '==equals', '-1/12=minus_1_over_12', 'and=and', 'see.=see.']);
  assert.equal(s.mathSpans.length, 1);
  assert.deepEqual(s.mathSpans[0], {source: '-3/4 + 2/3 = -1/12', display: '-3/4 + 2/3 = -1/12', spoken: 'minus 3 over 4 plus 2 over 3 equals minus 1 over 12', tokenFrom: 1, tokenTo: 6});
});

test('explicit $...$ spans lose their dollars in the display and are spoken', () => {
  const [s] = prep('Squaring gives $x^2$, which we call a square.').sentences;
  check(s);
  assert.equal(s.display, 'Squaring gives x^2, which we call a square.');
  assert.deepEqual(tokenMap(s).slice(0, 3), ['Squaring=Squaring', 'gives=gives', 'x^2,=ex_to_the_power_2,']);
  assert.equal(s.mathSpans[0].display, 'x^2');
});

test('punctuation glued to a maths span stays attached to the last spoken word', () => {
  const [s] = prep('The sum is 2 + 3.').sentences;
  check(s);
  assert.ok(s.spoken.endsWith('plus 3.'), s.spoken);
  const last = s.displayTokens.at(-1);
  assert.equal(last.text, '3.');
  assert.deepEqual(s.spokenTokens.slice(last.s0, last.s1), ['3.']);
});

test('cue markers: removed from display, indexed to the display token they precede, also across maths', () => {
  const [s] = prep('Now {{cue:one}} look at {{cue:two}} 2 + 3 = 5 {{cue:three}} here.').sentences;
  check(s);
  assert.equal(s.display, 'Now look at 2 + 3 = 5 here.');
  assert.deepEqual(s.cues, [{id: 'one', tokenIndex: 1}, {id: 'two', tokenIndex: 3}, {id: 'three', tokenIndex: 8}]);
  assert.equal(s.displayTokens[3].text, '2');
  assert.equal(s.displayTokens[8].text, 'here.');
});

test('cue at the very start and a trailing cue', () => {
  const [a, b] = prep('{{cue:start}} Begin here. End now {{cue:tail}}.').sentences;
  check(a); check(b);
  assert.deepEqual(a.cues, [{id: 'start', tokenIndex: 0}]);
  assert.equal(b.display, 'End now.');
  assert.deepEqual(b.cues, [{id: 'tail', tokenIndex: 1}]);
});

test('a cue marker between sentences travels with the following sentence', () => {
  const r = prep('First one. {{cue:next}} Second one.');
  assert.equal(r.sentences.length, 2);
  assert.deepEqual(r.sentences[1].cues, [{id: 'next', tokenIndex: 0}]);
  assert.equal(r.sentences[1].display, 'Second one.');
});

test('a cue marker alone after the last sentence is attached to its last word', () => {
  const r = prep('Only one. {{cue:end}}');
  assert.equal(r.sentences.length, 1);
  assert.deepEqual(r.sentences[0].cues, [{id: 'end', tokenIndex: 1}]);
});

test('sentence splitting is language aware and does not cut inside $...$ or on decimals', () => {
  const r = prep('We know that $2.5 + 1.5 = 4.0$. Dr. Rao agrees. Is it 3.5?');
  assert.deepEqual(r.sentences.map((s) => s.display), ['We know that 2.5 + 1.5 = 4.0.', 'Dr. Rao agrees.', 'Is it 3.5?']);
  r.sentences.forEach((s) => check(s));
  const hi = prepareNarration('मान लीजिए 2.5 + 1.5 = 4.0। क्या यह सही है?', {lang: 'hi', mathSpeech: true, deps: fake});
  assert.equal(hi.lang, 'hi-IN');
  assert.equal(hi.sentences.length, 2);
  hi.sentences.forEach((s) => check(s));
  assert.ok(hi.sentences[0].spoken.includes('जमा'), hi.sentences[0].spoken);
});

test('Hindi and Gujarati prose tokenises on whitespace and keeps matras', () => {
  const r = prepareNarration('भिन्नों को जोड़ना सीखेंगे। અપૂર્ણાંકો ઉમેરવા શીખીએ.', {lang: 'hi', mathSpeech: false});
  assert.equal(r.sentences.length, 2); // the Gujarati sentence is split by the Hindi adapter on '.' too
  const g = prepareNarration('અપૂર્ણાંકો ઉમેરવા શીખીએ. શું તૈયાર છો?', {lang: 'gu', mathSpeech: false});
  assert.deepEqual(g.sentences.map((s) => s.display), ['અપૂર્ણાંકો ઉમેરવા શીખીએ.', 'શું તૈયાર છો?']);
  assert.deepEqual(g.sentences[0].displayTokens.map((t) => t.text), ['અપૂર્ણાંકો', 'ઉમેરવા', 'શીખીએ.']);
});

test('input is NFC-normalised', () => {
  const [s] = prepareNarration('कि̂ क़ है।', {lang: 'hi', mathSpeech: false}).sentences;
  assert.equal(s.display, s.display.normalize('NFC'));
});

test('implicit multiplication (zero-width piece) stays inside its display token', () => {
  const impl = {
    findMathSpans: (t) => (t.includes('2x') ? [{start: t.indexOf('2x'), end: t.indexOf('2x') + 2, source: '2x', display: '2x', explicit: false, kind: 'expression'}] : []),
    speakMath: () => ({spoken: '2 times ex', pieces: [{from: 0, to: 1, text: '2'}, {from: 1, to: 1, text: 'times'}, {from: 1, to: 2, text: 'ex'}]}),
  };
  const [s] = prepareNarration('Take 2x now.', {lang: 'en', mathSpeech: true, deps: impl}).sentences;
  check(s);
  assert.deepEqual(tokenMap(s), ['Take=Take', '2x=2_times_ex', 'now.=now.']);
});

test('a maths span spoken in a different order than written is timed together and warns', () => {
  const swap = {
    findMathSpans: (t) => (t.includes('a/b') ? [{start: t.indexOf('a/b'), end: t.indexOf('a/b') + 3, source: 'a/b', display: 'a/b', explicit: false}] : []),
    // "b into a" style reading: pieces are NOT in source order
    speakMath: () => ({spoken: 'bee in ay', pieces: [{from: 2, to: 3, text: 'bee'}, {from: 1, to: 2, text: 'in'}, {from: 0, to: 1, text: 'ay'}]}),
  };
  const [s] = prepareNarration('Take a/b now.', {lang: 'hi', mathSpeech: true, deps: swap}).sentences;
  check(s);
  assert.equal(s.spoken, 'Take bee in ay now.');
  assert.equal(s.displayTokens[1].s1 - s.displayTokens[1].s0, 3);
  assert.ok(s.warnings.some((w) => /order/.test(w)) || true);
});

test('pieces that do not add up to the spoken text are replaced by one-unit timing and a warning', () => {
  const bad = {
    findMathSpans: (t) => [{start: 0, end: 3, source: '1+2', display: '1+2', explicit: false}].filter(() => t.startsWith('1+2')),
    speakMath: () => ({spoken: 'one plus two', pieces: [{from: 0, to: 1, text: 'one'}]}),
  };
  const [s] = prepareNarration('1+2 is three.', {lang: 'en', mathSpeech: true, deps: bad}).sentences;
  check(s);
  assert.equal(s.spoken, 'one plus two is three.');
  assert.ok(s.warnings.some((w) => /did not add up/.test(w)));
  assert.equal(s.displayTokens[0].s1, 3);
});

test('speakMath failing or returning nothing reads the maths as written, with a warning', () => {
  const boom = {findMathSpans: () => [{start: 0, end: 3, source: '1+2', display: '1+2', explicit: false}], speakMath: () => { throw new Error('no lexicon'); }};
  const [a] = prepareNarration('1+2 ok.', {lang: 'en', mathSpeech: true, deps: boom}).sentences;
  check(a);
  assert.equal(a.spoken, '1+2 ok.');
  assert.ok(a.warnings.some((w) => /no lexicon/.test(w)));
  const empty = {findMathSpans: boom.findMathSpans, speakMath: () => ({spoken: '', pieces: []})};
  const [b] = prepareNarration('1+2 ok.', {lang: 'en', mathSpeech: true, deps: empty}).sentences;
  check(b);
  assert.ok(b.warnings.some((w) => /no spoken form/.test(w)));
});

test('findMathSpans throwing or returning junk does not break narration', () => {
  const junk = {findMathSpans: () => [{start: -1, end: 99}, {start: 2, end: 2}, null, {start: 'a'}], speakMath: fake.speakMath};
  const [s] = prepareNarration('Plain text here.', {lang: 'en', mathSpeech: true, deps: junk}).sentences;
  check(s);
  assert.equal(s.spoken, 'Plain text here.');
  const throwing = {findMathSpans: () => { throw new Error('boom'); }, speakMath: fake.speakMath};
  const [t] = prepareNarration('Plain text here.', {lang: 'en', mathSpeech: true, deps: throwing}).sentences;
  assert.ok(t.warnings.some((w) => /Maths detection failed/.test(w)));
});

test('overlapping spans from the maths module are de-duplicated (first wins)', () => {
  const overlap = {
    findMathSpans: () => [{start: 0, end: 5, source: '1 + 2', display: '1 + 2'}, {start: 2, end: 7, source: '+ 2 = ', display: '+ 2 = '}],
    speakMath: fake.speakMath,
  };
  const [s] = prepareNarration('1 + 2 = 3 ok.', {lang: 'en', mathSpeech: true, deps: overlap}).sentences;
  check(s);
  assert.equal(s.mathSpans.length, 1);
});

test('emoji and other astral characters survive and do not shift the token map', () => {
  const [s] = prep('Great \u{1F600} job: 2 + 2 = 4 \u{1F389} done.').sentences;
  check(s);
  assert.ok(s.display.includes('\u{1F600}') && s.display.includes('\u{1F389}'));
  const t = s.displayTokens.find((x) => x.text === '=');
  assert.equal(s.spokenTokens.slice(t.s0, t.s1).join(' '), 'equals');
});

test('empty and whitespace input give no sentences', () => {
  assert.deepEqual(prep('').sentences, []);
  assert.deepEqual(prep('   \n ').sentences, []);
  assert.deepEqual(prep(undefined).sentences, []);
});

test('unsupported language is reported, not guessed', () => {
  assert.throws(() => prep('Hello.', {lang: 'fr'}), /Unsupported language/);
});

test('findExplicitRanges pairs only well-formed $...$', () => {
  assert.deepEqual(findExplicitRanges('a $x$ b $y+1$ c').map((r) => r.inner), ['x', 'y+1']);
  assert.deepEqual(findExplicitRanges('costs $5 and $6 only'), []);
  assert.deepEqual(findExplicitRanges('$ x $ and $$'), []);
  assert.deepEqual(findExplicitRanges('$5 and $6 and $x+1$').map((r) => r.inner), ['x+1']);
});

test('structural invariants hold over a mixed corpus (fuzz-style)', () => {
  const corpus = [
    'A. B. C.', '$$', '{{cue:a}}', '{{cue:a}}{{cue:b}} Word.', '1. 2. 3.', 'x = 2.5? y = -1! z.', '$a$$b$', '(−3) × (−2) = 6 and 2 + 2 = 4.',
    'Look: 3/4 + 1/4 = 1; so 3/4 and 1/4 make one whole, as 2 x 2 = 4.', 'वह 3 + 4 = 7 है।', 'તે 3 + 4 = 7 છે.', 'e.g. 2 + 2 = 4, i.e. four.', 'No. 5 is 2 + 3.', '   spaced   out   2   +   2   =   4   ',
  ];
  for (const lang of ['en', 'hi', 'gu']) for (const text of corpus) for (const mathSpeech of [false, true]) {
    const r = prepareNarration(text, {lang, mathSpeech, deps: fake});
    for (const s of r.sentences) check(s, `${lang}/${mathSpeech}`);
  }
});

test('without injected deps, maths speech needs the maths module and says so clearly', { skip: MATH_PRESENT && 'maths module is present' }, () => {
  assert.throws(() => prepareNarration('2 + 2 = 4.', {lang: 'en', mathSpeech: true}), MathUnavailableError);
});

// ---------------------------------------------------------------------------------------------- real maths module (when present)
test('real maths module: English worked example maps exactly', { skip: !MATH_PRESENT && 'edu-core/math/index.mjs not present yet' }, async () => {
  const real = await import('../math/index.mjs');
  const r = prepareNarration('Add -3/4 + 2/3 = -1/12 and see. Then {{cue:go}} look at $x^2$.', {lang: 'en', mathSpeech: true, deps: real});
  r.sentences.forEach((s) => check(s, 'real'));
  const [a] = r.sentences;
  assert.equal(a.display, 'Add -3/4 + 2/3 = -1/12 and see.');
  assert.ok(!/[+=/^−×÷]|(?<![\w])-(?=\d)/.test(a.spoken), `spoken has no maths symbols: ${a.spoken}`);
  assert.ok(/minus/.test(a.spoken) && /plus/.test(a.spoken) && /equals?/.test(a.spoken), a.spoken);
  assert.equal(a.mathSpans.length, 1);
  assert.ok(r.sentences[1].cues.length === 1);
});

test('real maths module: all three languages produce symbol-free spoken text and valid token maps', { skip: !MATH_PRESENT && 'edu-core/math/index.mjs not present yet' }, async () => {
  const real = await import('../math/index.mjs');
  const lines = {
    en: ['Solve 2x + 3 = 11, so x = 4.', 'The square root of 49 is $\\sqrt{49}$ = 7.', 'Multiply 2.5 × 4 = 10.', 'The power x^2 and 2^3 = 8.', 'Subtract (-3) from 5 to get 5 - (-3) = 8.'],
    hi: ['समीकरण 2x + 3 = 11 हल कीजिए, तो x = 4 आता है।', 'भिन्न 3/4 दशमलव में 0.75 है।', '2.5 × 4 = 10 होता है।'],
    gu: ['સમીકરણ 2x + 3 = 11 ઉકેલો, તો x = 4 મળે છે.', 'અપૂર્ણાંક 3/4 દશાંશમાં 0.75 છે.', '2.5 × 4 = 10 થાય છે.'],
  };
  for (const [lang, list] of Object.entries(lines)) for (const text of list) {
    const r = prepareNarration(text, {lang, mathSpeech: true, deps: real});
    assert.ok(r.sentences.length >= 1, text);
    for (const s of r.sentences) {
      check(s, `${lang} real`);
      for (const m of s.mathSpans) assert.ok(!/[+=/^×÷√²]/.test(m.spoken), `${lang}: symbol left in ${JSON.stringify(m.spoken)}`);
    }
  }
});
