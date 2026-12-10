// New path of analyze.mjs (a feature flag is on, or the language is not en-IN). The legacy path is covered by legacy.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.resolve(HERE, '..');
const FIX = path.join(HERE, 'fixtures');
const MATH_PRESENT = fs.existsSync(path.resolve(ENGINE, '..', 'edu-core', 'math', 'index.mjs'));
const profiles = JSON.parse(fs.readFileSync(path.join(ENGINE, 'profiles.json'), 'utf8'));
const capsAll = JSON.parse(fs.readFileSync(path.join(ENGINE, 'capabilities.json'), 'utf8'));
const base = JSON.parse(fs.readFileSync(path.join(FIX, 'legacy-input.json'), 'utf8'));
const golden = JSON.parse(fs.readFileSync(path.join(FIX, 'legacy-plan.golden.json'), 'utf8'));
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');

function cli(input, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-new-'));
  const inFile = path.join(dir, 'input.json'), outFile = path.join(dir, 'plan.json');
  fs.writeFileSync(inFile, JSON.stringify(input));
  const r = spawnSync(process.execPath, [path.join(ENGINE, 'analyze.mjs'), inFile, outFile], {encoding: 'utf8', env: {...process.env, ...env}});
  const plan = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : null;
  const bytes = fs.existsSync(outFile) ? fs.readFileSync(outFile) : null;
  fs.rmSync(dir, {recursive: true, force: true});
  return {status: r.status, stdout: r.stdout, stderr: r.stderr, plan, bytes};
}

const hiInput = {
  language: 'hi-IN', features: {multilingual: true},
  scenes: [
    {id: 'h1', n: 1, title: 'भिन्नों का जोड़', template: 'concept_intro', narration: 'आज हम भिन्नों को जोड़ना सीखेंगे। क्या आप तैयार हैं? डॉ. शर्मा ने 2.5 किलो सेब लिए।', concepts: [1], direction: {}},
    {id: 'h2', n: 2, title: 'सारांश', template: 'recap', narration: 'याद रखिए, 3 और 4 का लघुत्तम समापवर्त्य 12 होता है। शाबाश, सीखते रहिए!', concepts: [1], direction: {emphasis: ['लघुत्तम']}},
  ],
  source: {concepts: [{id: 1, name: 'भिन्न'}], concept_difficulty: [{concept_id: 1, score: 0.6}]},
};
const guInput = {
  language: 'gu-IN', features: {multilingual: true},
  scenes: [
    {id: 'g1', n: 1, title: 'અપૂર્ણાંકો', template: 'concept_intro', narration: 'આજે આપણે અપૂર્ણાંકો ઉમેરવાનું શીખીશું. શું તમે તૈયાર છો? કિંમત 2.5 રૂપિયા છે.', concepts: [1], direction: {}},
    {id: 'g2', n: 2, title: 'સારાંશ', template: 'recap', narration: 'યાદ રાખો, 3 અને 4 નો લ.સા.અ. 12 થાય છે. શાબાશ, શીખતા રહો!', concepts: [1], direction: {}},
  ],
  source: {concepts: [{id: 1, name: 'અપૂર્ણાંક'}], concept_difficulty: [{concept_id: 1, score: 0.6}]},
};

function checkPlan(plan, label) {
  for (const s of plan.sentences) {
    const m = `${label} ${s.id}`;
    assert.ok(typeof s.spoken === 'string' && s.spoken.length, `${m} spoken`);
    assert.equal(s.tokens.join(' '), s.spoken, `${m} tokens are the spoken tokens`);
    assert.equal(s.displayTokens.map((t) => t.text).join(' '), s.text, `${m} text is the display text`);
    let k = 0;
    for (const t of s.displayTokens) { assert.equal(t.s0, k); k = t.s1; }
    assert.equal(k, s.tokens.length, `${m} token map covers the spoken tokens`);
    for (const e of s.emphasis) assert.ok(e.wordIndex >= 0 && e.wordIndex < s.tokens.length, `${m} emphasis index`);
    let next = 0;
    for (const p of s.phrases) { assert.equal(p.startWord, next); next = p.endWord + 1; }
    assert.equal(next, s.tokens.length, `${m} phrases cover the tokens`);
    assert.ok(s.rate > 0 && Array.isArray(s.why));
    for (const c of s.cues) assert.ok(c.tokenIndex < s.displayTokens.length);
  }
}

test('English capabilities entry is unchanged by the Hindi and Gujarati additions', () => {
  assert.equal(md5(JSON.stringify(capsAll['tiny-tts-en-IN'])), '804ca105ac963382198e7629cb76c77a');
  assert.ok(capsAll['tiny-tts-hi-IN'] && capsAll['tiny-tts-gu-IN']);
  assert.equal(capsAll['tiny-tts-hi-IN'].expressionIntensity, 0.5);
});

test('new path with English and no maths: every legacy plan field equals the legacy plan', () => {
  const r = cli({...base, features: {multilingual: true}});
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.plan.engine, 'tiny-tts-en-IN');
  assert.equal(r.plan.lang, 'en-IN');
  assert.equal(r.plan.sentences.length, golden.sentences.length);
  golden.sentences.forEach((g, i) => {
    for (const key of Object.keys(g)) assert.deepEqual(r.plan.sentences[i][key], g[key], `${g.id}.${key}`);
    for (const key of ['lang', 'spoken', 'displayTokens', 'cues']) assert.ok(key in r.plan.sentences[i], `${g.id} gains ${key}`);
    assert.equal(r.plan.sentences[i].spoken, g.text);
  });
  assert.deepEqual(r.plan.sceneDifficulty, golden.sceneDifficulty);
  checkPlan(r.plan, 'en');
});

test('a non-canonical spelling of English with both features off is still the legacy path (byte-identical)', () => {
  const goldenBytes = fs.readFileSync(path.join(FIX, 'legacy-plan.golden.json'));
  for (const language of ['en', 'English', 'en_in']) {
    const r = cli({...base, language});
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.bytes.equals(goldenBytes), language);
  }
});

test('legacy path works when edu-core is not deployed', () => {
  const r = cli(base, {EDU_CORE_DIR: path.join(os.tmpdir(), 'no-such-edu-core')});
  assert.equal(r.status, 0, r.stderr);
  assert.equal(md5(r.bytes), JSON.parse(fs.readFileSync(path.join(FIX, 'legacy-golden.json'), 'utf8')).planJsonMd5);
});

test('new path without edu-core fails with a clear message instead of guessing', () => {
  const r = cli({...base, features: {multilingual: true}}, {EDU_CORE_DIR: path.join(os.tmpdir(), 'no-such-edu-core')});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /edu_core_unavailable/);
  assert.match(r.stderr, /edu-core could not be loaded/);
});

test('unsupported language fails with the supported list', () => {
  const r = cli({...base, language: 'fr-FR', features: {multilingual: true}});
  assert.equal(r.status, 1);
  assert.match(r.stderr, /unsupported_language/);
  assert.match(r.stderr, /en-IN, hi-IN, gu-IN/);
  const r2 = cli({...base, language: 'ta-IN'});
  assert.equal(r2.status, 1);
});

test('Hindi plan: engine label, language, spoken tokens and starter-rule markers', () => {
  const r = cli(hiInput);
  assert.equal(r.status, 0, r.stderr);
  const p = r.plan;
  assert.equal(p.engine, 'tiny-tts-hi-IN');
  assert.equal(p.lang, 'hi-IN');
  assert.equal(p.languageReview.status, 'needs-native-review');
  assert.equal(p.sentences.length, 5); // "डॉ." and "2.5" do not split
  checkPlan(p, 'hi');
  const byId = Object.fromEntries(p.sentences.map((s) => [s.id, s]));
  assert.equal(byId['h1.2'].intent, 'question');
  assert.ok(byId['h1.2'].finalRiseSt >= 0.8);
  assert.equal(byId['h2.2'].intent, 'closing');
  assert.equal(byId['h2.1'].intent, 'summary');
  assert.ok(byId['h1.1'].emphasis.some((e) => e.word === 'भिन्नों' && e.reason === 'concept key term'), JSON.stringify(byId['h1.1'].emphasis));
  assert.ok(byId['h2.1'].emphasis.some((e) => e.reason === 'number'));
  assert.ok(byId['h1.1'].why.some((w) => /starter rule set/.test(w)));
  assert.ok(byId['h1.3'].text.startsWith('डॉ.') && byId['h1.3'].text.includes('2.5'));
});

test('Gujarati plan: engine label, language, intents', () => {
  const r = cli(guInput);
  assert.equal(r.status, 0, r.stderr);
  const p = r.plan;
  assert.equal(p.engine, 'tiny-tts-gu-IN');
  assert.equal(p.lang, 'gu-IN');
  assert.equal(p.sentences.length, 5); // the dotted abbreviation "લ.સા.અ." and "2.5" do not split
  checkPlan(p, 'gu');
  const byId = Object.fromEntries(p.sentences.map((s) => [s.id, s]));
  assert.equal(byId['g1.2'].intent, 'question');
  assert.equal(byId['g2.2'].intent, 'closing');
  assert.ok(byId['g2.1'].text.includes('લ.સા.અ.'));
});

test('hi and gu degrade instead of applying English rules: only digits, plan words, key terms and starter contrast words are stressed', () => {
  const allowed = new Set(['contrast word', 'number', 'unit', 'concept key term', 'stressed in the plan']);
  for (const input of [hiInput, guInput]) {
    const r = cli(input);
    for (const s of r.plan.sentences) for (const e of s.emphasis) assert.ok(allowed.has(e.reason), `${s.id}: ${e.reason}`);
  }
  // English-only cues in Hindi text do nothing: "called"/"not a" are Latin words here
  const r = cli({...hiInput, scenes: [{...hiInput.scenes[1], n: 2, narration: 'यह not a mistake है। इसे called भिन्न कहते हैं।'}]});
  assert.equal(r.status, 0, r.stderr);
  for (const s of r.plan.sentences) for (const e of s.emphasis) assert.notEqual(e.reason, 'negated noun');
});

test('the plan stress list and key terms work with native script (stems)', () => {
  const r = cli(hiInput);
  const s = r.plan.sentences.find((x) => x.id === 'h2.1');
  assert.ok(s.emphasis.some((e) => e.reason === 'stressed in the plan' || e.reason === 'number'), JSON.stringify(s.emphasis));
});

test('maths speech on: tokens are spoken tokens, text is the display text (real maths module)', { skip: !MATH_PRESENT && 'edu-core/math/index.mjs not present yet' }, () => {
  const input = {
    language: 'en-IN', features: {multilingual: true, mathSpeech: true},
    scenes: [{id: 'm1', n: 2, title: 'Worked example', template: 'worked_example', narration: 'Add -3/4 + 2/3 = -1/12 and see. Then {{cue:note}} look at the denominators.', concepts: [1], direction: {}}],
    source: {concepts: [{id: 1, name: 'Rational numbers'}], concept_difficulty: []},
  };
  const r = cli(input);
  assert.equal(r.status, 0, r.stderr);
  const [a, b] = r.plan.sentences;
  assert.equal(a.text, 'Add -3/4 + 2/3 = -1/12 and see.');
  assert.ok(a.tokens.length > a.displayTokens.length, 'spoken has more tokens than display');
  assert.ok(!/[+=/]/.test(a.spoken), a.spoken);
  assert.equal(a.mathSpans.length, 1);
  assert.deepEqual(b.cues, [{id: 'note', tokenIndex: 1}]);
  checkPlan(r.plan, 'math');
});

test('maths speech with an injected maths double (no dependency on the maths module)', async () => {
  const {buildNewPlan} = await import(pathToFileURL(path.join(ENGINE, 'analyze-lang.mjs')).href);
  const eduDir = path.resolve(ENGINE, '..', 'edu-core');
  const lang = await import(pathToFileURL(path.join(eduDir, 'lang', 'index.mjs')).href);
  const prep = await import(pathToFileURL(path.join(eduDir, 'narration', 'prepare.mjs')).href);
  const fake = await import(pathToFileURL(path.join(eduDir, 'narration', 'test-support', 'fake-math.mjs')).href);
  const edu = {lang, prepareNarration: (t, o) => prep.prepareNarration(t, {...o, deps: fake})};
  const input = {
    language: 'hi-IN', features: {multilingual: true, mathSpeech: true},
    scenes: [{id: 'm1', n: 2, title: 'उदाहरण', template: 'worked_example', narration: 'जोड़िए -3/4 + 2/3 = -1/12 और देखिए।', concepts: [], direction: {}}],
    source: {},
  };
  const plan = await buildNewPlan(input, profiles, capsAll, edu);
  checkPlan(plan, 'fake-math');
  const [s] = plan.sentences;
  assert.equal(s.text, 'जोड़िए -3/4 + 2/3 = -1/12 और देखिए।');
  assert.ok(s.spoken.includes('जमा') && s.spoken.includes('over'));
  assert.equal(plan.mathSpeech, true);
});
