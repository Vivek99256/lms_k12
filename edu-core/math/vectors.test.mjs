import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { speakMath } from './speech.mjs';
import { verifyEquals, verifyClaim } from './verify.mjs';
import { parseMath } from './parse.mjs';
import { evaluate } from './eval.mjs';
import { Rational } from './rational.mjs';
import './index.mjs';
import { rng, randomExpr } from './helpers.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'vectors');

test('every vector file is valid JSON, UTF-8 and NFC, with unique ids per list', () => {
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 5);
  for (const f of files) {
    const raw = readFileSync(join(dir, f), 'utf8');
    assert.ok(!raw.includes('\uFFFD'), `${f}: replacement character`);
    assert.equal(raw, raw.normalize('NFC'), `${f} is not NFC`);
    const data = JSON.parse(raw);
    for (const [key, list] of Object.entries(data)) {
      if (!Array.isArray(list) || !list.length || typeof list[0] !== 'object') continue;
      const ids = list.map((x) => x.id).filter(Boolean);
      assert.equal(new Set(ids).size, ids.length, `${f}.${key}: duplicate ids`);
    }
  }
});

test('vector coverage: the cases the product depends on are present', () => {
  const all = ['evaluate.json', 'verify.json', 'spans.json', 'speech.json', 'analyse.json', 'parse-errors.json']
    .map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  for (const needle of ['x + 2 = 13', '3² + 4² = 5²', 'a(b + c) = ab + ac', '-3/4 + 2/3 = -1/12', '(−2) × (−3) = 6', '|−5| = 5', '½ + ¼ = ¾', 'sign_not_flipped', '1/0', 'Std 8', 'Chapter 1.2', '5-10 minutes', 'well-known', 'e.g.']) {
    assert.ok(all.includes(needle), `missing vector: ${needle}`);
  }
});

test('differential: exact value claims verify, and off-by-one claims are refuted', () => {
  const r = rng(24680);
  let checked = 0;
  for (let i = 0; i < 1500; i += 1) {
    const src = randomExpr(r, 3, false);
    const p = parseMath(src);
    if (!p.ok || p.warnings.length) continue;
    const v = evaluate(p.node);
    if (!v.ok) continue;
    const text = v.value.toString();
    assert.equal(verifyEquals(src, text).status, 'verified', `${src} = ${text}`);
    assert.equal(verifyClaim(`(${src}) = ${text}`).status, 'verified', src);
    const off = v.value.add(Rational.of(1, 7));
    assert.equal(verifyEquals(src, off.toString()).status, 'refuted', `${src} vs ${off}`);
    checked += 1;
  }
  assert.ok(checked > 500);
});

test('speakMath never throws and never leaks symbols on arbitrary text', () => {
  const r = rng(13579);
  const alphabet = '0123456789.+-−×÷*/^()[]{}|=<>≤≥≠≈√%²³½¼xyzabπ_ ';
  const forbidden = /[.?!,;:\u0964\u0965+\-\u2212\u00D7\u00F7=<>\u2264\u2265\u2260\u2248\u221A^()[\]{}|/*%\u00B2\u00B3\u03C0_]/u;
  for (let i = 0; i < 3000; i += 1) {
    let s = '';
    const n = r.int(25);
    for (let k = 0; k < n; k += 1) s += alphabet[r.int(alphabet.length)];
    for (const lang of ['en', 'hi', 'gu']) {
      const res = speakMath(s, lang);
      assert.equal(typeof res.ok, 'boolean');
      if (res.ok) assert.doesNotMatch(res.spoken, forbidden, `${s}: ${res.spoken}`);
      else assert.equal(res.spoken, '');
    }
  }
});

test('no subject, chapter or concept names appear in the maths source', () => {
  const banned = /\b(trigonometry|geometry|algebra|calculus|chapter\s*\d|std\s*\d|ncert|cbse|gseb)\b/i;
  for (const f of readdirSync(dirname(dir)).filter((x) => x.endsWith('.mjs') && !x.endsWith('.test.mjs') && x !== 'helpers.mjs')) {
    const text = readFileSync(join(dirname(dir), f), 'utf8');
    assert.doesNotMatch(text, banned, f);
  }
});
