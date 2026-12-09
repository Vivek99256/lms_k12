import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLanguage, registerLanguage, normaliseLanguageCode, supportedLanguages, UnsupportedLanguageError,
  isWordChar, nfc, lowerLatin, wordTokens, cleanToken, phraseRegex,
} from './index.mjs';
import en from './en.mjs';

const hi = getLanguage('hi-IN');
const gu = getLanguage('gu-IN');
const eng = getLanguage('en-IN');

// ---------------------------------------------------------------- registry
test('normaliseLanguageCode accepts codes, short codes, names, any case, _ or -', () => {
  for (const [input, want] of [
    ['en', 'en-IN'], ['EN', 'en-IN'], ['en-IN', 'en-IN'], ['en_in', 'en-IN'], ['English', 'en-IN'], ['english', 'en-IN'],
    ['hi', 'hi-IN'], ['hi-IN', 'hi-IN'], ['HI_in', 'hi-IN'], ['Hindi', 'hi-IN'], ['hindi', 'hi-IN'],
    ['gu', 'gu-IN'], ['gu-in', 'gu-IN'], ['GU_IN', 'gu-IN'], ['Gujarati', 'gu-IN'], ['gujarati', 'gu-IN'],
    [undefined, 'en-IN'], [null, 'en-IN'], ['', 'en-IN'], ['  hi  ', 'hi-IN'],
  ]) assert.equal(normaliseLanguageCode(input), want, String(input));
});

test('unknown languages throw UnsupportedLanguageError naming the supported list', () => {
  for (const bad of ['fr', 'ta-IN', 'en-US', 'klingon', 42, {}]) {
    assert.throws(() => normaliseLanguageCode(bad), (e) => e instanceof UnsupportedLanguageError && /en-IN, hi-IN, gu-IN/.test(e.message) && e.code === 'unsupported_language');
  }
  assert.throws(() => getLanguage('fr'), UnsupportedLanguageError);
});

test('registerLanguage adds a language without a core change, and rejects incomplete adapters', () => {
  assert.throws(() => registerLanguage({code: 'xx-IN'}), TypeError);
  assert.throws(() => registerLanguage({...en, code: 'english'}), TypeError);
  const fake = {...en, code: 'xx-IN', baseCode: 'xx', name: 'Testish', aliases: ['xx', 'testish'], modelId: 'tiny-tts-xx-IN'};
  registerLanguage(fake);
  assert.equal(normaliseLanguageCode('Testish'), 'xx-IN');
  assert.equal(getLanguage('xx').code, 'xx-IN');
  assert.ok(supportedLanguages().includes('xx-IN'));
});

test('adapters expose the full contract', () => {
  for (const a of [eng, hi, gu]) {
    for (const k of ['splitSentences', 'tokenize', 'cleanToken', 'stem', 'normalise']) assert.equal(typeof a[k], 'function', `${a.code}.${k}`);
    assert.ok(a.stopwords instanceof Set && a.stopwords.size > 10, `${a.code} stopwords`);
    assert.ok(a.numberWords instanceof Set && a.numberWords.size > 10, `${a.code} numberWords`);
    assert.ok(a.units instanceof RegExp);
    assert.equal(typeof a.contrastWords, 'object');
    for (const k of ['closing', 'thinking', 'conjunction']) assert.ok(a.intentRules[k] instanceof RegExp, `${a.code} intentRules.${k}`);
    for (const k of ['misconception', 'example', 'step', 'fact']) assert.ok(Array.isArray(a.intentRules[k]) && a.intentRules[k].length, `${a.code} intentRules.${k}`);
    assert.ok(a.intentRules.transition.maxTokens > 0 && a.intentRules.transition.cues.length);
    for (const k of ['quiz', 'summary', 'misconception']) assert.ok(a.intentRules.sceneTitle[k] instanceof RegExp);
    assert.ok(a.emphasisRules && typeof a.emphasisRules.fullRuleSet === 'boolean');
    assert.match(a.modelId, /^tiny-tts-[a-z]{2}-IN$/);
    assert.ok(['en', 'hi', 'gu'].includes(a.mathLexiconCode));
  }
});

test('hi and gu are marked needs-native-review and do not borrow English emphasis rules', () => {
  for (const a of [hi, gu]) {
    assert.equal(a.review.status, 'needs-native-review');
    assert.equal(a.fullRuleSet, false);
    assert.equal(a.emphasisRules.fullRuleSet, false);
    assert.equal(a.emphasisRules.negation, null);
    assert.equal(a.emphasisRules.definedTermCue, null);
    assert.ok(!a.stopwords.has('the') && !a.stopwords.has('is'));
  }
  assert.equal(eng.fullRuleSet, true);
});

test('native-script strings in the adapters are NFC', () => {
  for (const a of [hi, gu]) {
    for (const w of [...a.stopwords, ...a.numberWords, ...Object.keys(a.contrastWords)]) assert.equal(w, w.normalize('NFC'), w);
    for (const re of [a.intentRules.closing, a.intentRules.thinking, a.intentRules.conjunction, ...a.intentRules.fact, ...a.intentRules.example]) assert.equal(re.source, re.source.normalize('NFC'));
  }
});

// ---------------------------------------------------------------- unicode helpers
test('word characters include letters, vowel signs, virama, nukta and digits but not punctuation or danda', () => {
  for (const ch of ['a', 'Z', 'é', 'क', 'ा', 'ि', '्', '़', 'ं', 'ક', 'ા', 'ૃ', '૦', '5', '३', '‍']) assert.ok(isWordChar(ch), ch);
  for (const ch of [' ', '.', ',', '।', '॥', '?', '-', '+', '=', '%']) assert.ok(!isWordChar(ch), ch);
});

test('cleanToken keeps Devanagari/Gujarati letters and matras, lower-cases Latin only', () => {
  assert.equal(cleanToken('Hello,'), 'hello');
  assert.equal(cleanToken('isn’t'), 'isn’t');
  assert.equal(cleanToken('well-known!'), 'well-known');
  assert.equal(cleanToken('भिन्नों,'), 'भिन्नों');
  assert.equal(cleanToken('सीखेंगे।'), 'सीखेंगे');
  assert.equal(cleanToken('ઉદાહરણ:'), 'ઉદાહરણ');
  assert.equal(cleanToken('ગુજરાતી.'), 'ગુજરાતી');
  assert.equal(cleanToken('x²'), 'x²');
  assert.equal(cleanToken('2.5'), '25'); // same as the legacy cleaner: separators are dropped
  assert.equal(cleanToken('—'), '');
  assert.equal(lowerLatin('ABC क ખ Σ'), 'abc क ખ Σ');
});

test('cleanToken equals the legacy ASCII cleaner on ASCII input', () => {
  const legacy = (t) => t.replace(/[^A-Za-z0-9'’-]/g, '').toLowerCase();
  for (const t of ['Welcome', 'numbers.', "isn't", '"quoted"', '(brackets)', 'e.g.', '12/05', 'well-known', '3,000', 'A+B', 'it’s', 'O\'Neil.', '...']) assert.equal(cleanToken(t), legacy(t), t);
});

test('tokenisation keeps Devanagari and Gujarati words whole, matras included', () => {
  const t = hi.tokenize('  भिन्नों को  जोड़ना सीखेंगे। ');
  assert.deepEqual(t, ['भिन्नों', 'को', 'जोड़ना', 'सीखेंगे।']);
  assert.deepEqual(gu.tokenize('અપૂર્ણાંકો ઉમેરવા શીખીએ.'), ['અપૂર્ણાંકો', 'ઉમેરવા', 'શીખીએ.']);
  assert.deepEqual(wordTokens('क्षत्रिय, ज्ञान; ક્ષમા ज़रूर isn\'t 2.5'), ['क्षत्रिय', 'ज्ञान', 'ક્ષમા', 'ज़रूर', "isn't", '2', '5']);
  assert.deepEqual(eng.tokenize(''), []);
  assert.deepEqual(eng.tokenize('  a  b '), ['a', 'b']);
});

test('nfc normalises Unicode composition exclusions (U+0958 is stored as क + nukta)', () => {
  assert.equal(nfc('क़'), 'क़');
  assert.equal(nfc('क़'), 'क़');
  assert.equal(nfc('é'), 'é');
});

test('phraseRegex has Unicode word boundaries (works where \\b does not)', () => {
  const re = phraseRegex(['है']);
  assert.ok(re.test('यह सही है।'));
  assert.ok(!re.test('वह हैरान था'));
  assert.ok(phraseRegex(['well done']).test('Well   done!'));
  assert.ok(!phraseRegex(['is']).test('this'));
});

// ---------------------------------------------------------------- sentence splitting
const S = (a, text) => a.splitSentences(text);

test('English: splits on . ? ! and keeps closers', () => {
  assert.deepEqual(S(eng, 'First one. Is it two? Yes! Done.'), ['First one.', 'Is it two?', 'Yes!', 'Done.']);
  assert.deepEqual(S(eng, 'He said "stop." Then he left.'), ['He said "stop."', 'Then he left.']);
  assert.deepEqual(S(eng, 'Really?! Yes.'), ['Really?!', 'Yes.']);
  assert.deepEqual(S(eng, 'No terminator at all'), ['No terminator at all']);
  assert.deepEqual(S(eng, '   '), []);
  assert.deepEqual(S(eng, ''), []);
});

test('English: never splits on decimals, abbreviations, list numbers, initials, ellipsis continuations', () => {
  assert.deepEqual(S(eng, 'The value is 2.5 and the next is 0.75. Done.'), ['The value is 2.5 and the next is 0.75.', 'Done.']);
  assert.deepEqual(S(eng, 'Dr. Rao met Mr. Shah and Mrs. Patel.'), ['Dr. Rao met Mr. Shah and Mrs. Patel.']);
  assert.deepEqual(S(eng, 'See Fig. 2 for details. Next, look at Ch. 3.'), ['See Fig. 2 for details.', 'Next, look at Ch. 3.']);
  assert.deepEqual(S(eng, 'Use e.g. a ruler, i.e. a straight edge, to draw it.'), ['Use e.g. a ruler, i.e. a straight edge, to draw it.']);
  assert.deepEqual(S(eng, 'Turn to Exercise No. 5 now. Good.'), ['Turn to Exercise No. 5 now.', 'Good.']);
  assert.deepEqual(S(eng, '1. Add the numerators. 2. Keep the denominator.'), ['1. Add the numerators.', '2. Keep the denominator.']);
  assert.deepEqual(S(eng, 'Ask A. Kumar about it. Then go.'), ['Ask A. Kumar about it.', 'Then go.']);
  assert.deepEqual(S(eng, 'Fruits, vegetables, etc. and grains are food. Eat them.'), ['Fruits, vegetables, etc. and grains are food.', 'Eat them.']);
  assert.deepEqual(S(eng, 'Wait... then go.'), ['Wait... then go.']);
  assert.deepEqual(S(eng, 'Costs Rs. 50 only.'), ['Costs Rs. 50 only.']);
  assert.deepEqual(S(eng, 'Visit www.example.com today. Thanks.'), ['Visit www.example.com today.', 'Thanks.']);
});

test('English: a labelled point at the end of a sentence still ends it when a sentence opener follows', () => {
  assert.deepEqual(S(eng, 'Join the points A and B. Then draw the arc.'), ['Join the points A and B.', 'Then draw the arc.']);
  assert.deepEqual(S(eng, 'Mark the point A. Then mark B.'), ['Mark the point A.', 'Then mark B.']);
});

test('Hindi: splits on danda, double danda, ?, ! and .', () => {
  assert.deepEqual(S(hi, 'यह पहला वाक्य है। क्या यह दूसरा है? हाँ॥ वाह! अंतिम.'), ['यह पहला वाक्य है।', 'क्या यह दूसरा है?', 'हाँ॥', 'वाह!', 'अंतिम.']);
  assert.deepEqual(S(hi, 'भिन्न जोड़िए।अगला'), ['भिन्न जोड़िए।अगला']); // no space after the danda: not a boundary (typo tolerance is not guessed)
});

test('Hindi: no split on decimals, abbreviations, list numbers; a word like है before a stop still ends the sentence', () => {
  assert.deepEqual(S(hi, 'डॉ. शर्मा ने 2.5 किलो सेब लिए। यह सच है.'), ['डॉ. शर्मा ने 2.5 किलो सेब लिए।', 'यह सच है.']);
  assert.deepEqual(S(hi, '1. पहले जोड़ें। 2. फिर घटाएँ।'), ['1. पहले जोड़ें।', '2. फिर घटाएँ।']);
  assert.deepEqual(S(hi, 'देखिए Fig. 2 और e.g. यह उदाहरण है।'), ['देखिए Fig. 2 और e.g. यह उदाहरण है।']);
  assert.deepEqual(S(hi, 'मान 3.14 है। अच्छा।'), ['मान 3.14 है।', 'अच्छा।']);
});

test('Gujarati: splits on . ? ! and danda when present; keeps dotted abbreviations and decimals', () => {
  assert.deepEqual(S(gu, 'આ પહેલું વાક્ય છે. શું આ બીજું છે? હા! ત્રીજું છે।'), ['આ પહેલું વાક્ય છે.', 'શું આ બીજું છે?', 'હા!', 'ત્રીજું છે।']);
  assert.deepEqual(S(gu, 'તે ગુ.સા.અ. ની પુસ્તક છે. બીજું વાક્ય.'), ['તે ગુ.સા.અ. ની પુસ્તક છે.', 'બીજું વાક્ય.']);
  assert.deepEqual(S(gu, 'કિંમત 2.5 રૂપિયા છે. 1. પહેલું પગલું.'), ['કિંમત 2.5 રૂપિયા છે.', '1. પહેલું પગલું.']);
  assert.deepEqual(S(gu, 'ડૉ. મહેતા આવ્યા. તે ગયા.'), ['ડૉ. મહેતા આવ્યા.', 'તે ગયા.']);
  assert.deepEqual(S(gu, 'જો x = 2.5 તો શું? સારું.'), ['જો x = 2.5 તો શું?', 'સારું.']);
});

test('splitSentenceSpans returns offsets that slice back to the sentences', () => {
  const text = 'One. Two?  Three!';
  const spans = eng.splitSentenceSpans(text);
  assert.deepEqual(spans.map((s) => text.slice(s.start, s.end)), ['One.', 'Two?', 'Three!']);
  const t2 = 'यह है।  वह है?';
  assert.deepEqual(hi.splitSentenceSpans(t2).map((s) => t2.slice(s.start, s.end)), ['यह है।', 'वह है?']);
});

// ---------------------------------------------------------------- legacy parity of the English heuristics
test('English adapter data equals the legacy constants', () => {
  assert.ok(eng.stopwords.has('the') && eng.stopwords.has("it's") && eng.stopwords.has('under'));
  assert.ok(eng.numberWords.has('million') && eng.numberWords.has('seven'));
  assert.ok(eng.units.test('kilograms') && eng.units.test('Newton') && !eng.units.test('kilo'));
  assert.equal(eng.contrastWords.never, 1.0);
  assert.equal(eng.stem("numbers"), 'number');
  assert.equal(eng.stem('adding'), 'adding'); // legacy rule: only strip when 4+ letters remain
  assert.equal(eng.stem('fractions'), 'fraction');
  assert.equal(eng.stem("fraction's"), 'fraction');
  assert.equal(eng.stem('is'), 'is');
});

test('English intent cues keep the legacy wording', () => {
  const R = eng.intentRules;
  assert.ok(R.closing.test('Well done, keep exploring!'));
  assert.ok(R.misconception.some((r) => r.test('Some people think it is odd.')));
  assert.ok(R.misconception.some((r) => r.test('It isn\'t a mistake.')));
  assert.ok(R.example.some((r) => r.test('For example, take 3.')));
  assert.ok(R.step.some((r) => r.test('Step one, find a common denominator.')));
  assert.ok(R.transition.cues.some((r) => r.test('Now we add them.')));
  assert.ok(R.fact.some((r) => r.test('A rational number is a number.')));
  assert.ok(R.thinking.test('Pause the video and think.'));
  assert.ok(R.conjunction.test('because'));
});

test('hi and gu intent cues match native-script phrases', () => {
  assert.ok(hi.intentRules.closing.test('शाबाश, सीखते रहिए!'));
  assert.ok(hi.intentRules.step[0].test('पहले हर बराबर करें।'));
  assert.ok(hi.intentRules.example[0].test('उदाहरण के लिए 3 लीजिए।'));
  assert.ok(hi.intentRules.transition.cues[0].test('अब आगे बढ़ें।'));
  assert.ok(!hi.intentRules.transition.cues[0].test('अबोध बालक'));
  assert.ok(gu.intentRules.closing.test('શાબાશ, શીખતા રહો!'));
  assert.ok(gu.intentRules.step[0].test('પહેલા છેદ સરખા કરો.'));
  assert.ok(gu.intentRules.example[1].test('દાખલા તરીકે 3 લો.'));
  assert.ok(gu.intentRules.sceneTitle.summary.test('સારાંશ'));
});

test('stemmers are conservative on native script (never below three code points)', () => {
  assert.equal(hi.stem('भिन्नों'), 'भिन्न');
  assert.equal(hi.stem('का'), 'का');
  assert.equal(gu.stem('અપૂર્ણાંકોમાં'), gu.stem('અપૂર્ણાંકો'));
  assert.ok([...gu.stem('માં')].length >= 2);
});
