import test from 'node:test';
import assert from 'node:assert/strict';
import { findMathSpans } from './detect.mjs';
import { loadVectors, rng } from './helpers.mjs';

const S = loadVectors('spans.json');

test('maths inside prose is detected', () => {
  for (const v of S.detect) {
    const spans = findMathSpans(v.text, { lang: 'en' });
    assert.deepEqual(spans.map((s) => s.display), v.expect.map((e) => e.display), `${v.id}: ${JSON.stringify(spans.map((s) => s.display))}`);
    spans.forEach((s, i) => {
      for (const [k, val] of Object.entries(v.expect[i])) if (k !== 'display') assert.equal(s[k], val, `${v.id}.${k}`);
    });
  }
});

test('ordinary prose is left alone', () => {
  for (const text of S.none) {
    assert.deepEqual(findMathSpans(text, { lang: 'en' }).map((s) => s.display), [], text);
  }
});

test('explicit $...$ spans', () => {
  for (const v of S.explicit) {
    const spans = findMathSpans(v.text);
    assert.equal(spans.length, v.expect.length, `${v.id}: ${JSON.stringify(spans)}`);
    spans.forEach((s, i) => {
      for (const [k, val] of Object.entries(v.expect[i])) assert.equal(s[k], val, `${v.id}.${k}`);
    });
  }
});

test('offsets always point at the text they describe', () => {
  const texts = [...S.detect.map((v) => v.text), ...S.none, ...S.explicit.map((v) => v.text),
    'Let $a + b$ and x + 2 = 5 and $y^2 = 4$ end', 'x=1 y=2 -3 +4 5×6 7÷8 (9+1)=10'];
  for (const t of texts) {
    const spans = findMathSpans(t);
    let last = 0;
    for (const s of spans) {
      assert.ok(s.start >= last, `${t}: overlapping or unsorted spans`);
      assert.ok(s.end > s.start && s.end <= t.length);
      last = s.end;
      if (s.explicit) {
        assert.equal(t.slice(s.start, s.end), `$${s.display}$`, t);
        assert.equal(t.slice(s.innerStart, s.innerEnd), s.display, t);
        assert.equal(s.source, s.display);
      } else {
        assert.equal(t.slice(s.start, s.end), s.display, t);
        assert.equal(s.source.length, s.display.length, 'normalisation never changes length');
      }
      assert.equal(typeof s.kind, 'string');
    }
  }
});

test('detection is deterministic and never throws on arbitrary text', () => {
  const r = rng(321);
  const alphabet = 'abxy 0123456789.+-−×÷*/^()=<>≤≥½²√%|$\\_,:;\n का મ';
  for (let i = 0; i < 3000; i += 1) {
    let t = '';
    const n = r.int(40);
    for (let k = 0; k < n; k += 1) t += alphabet[r.int(alphabet.length)];
    const a = findMathSpans(t);
    const b = findMathSpans(t);
    assert.deepEqual(a, b);
    let last = 0;
    for (const s of a) {
      assert.ok(s.start >= last && s.end <= t.length && s.end > s.start, JSON.stringify([t, s]));
      last = s.end;
    }
  }
});

test('non-string input returns an empty list', () => {
  for (const x of [undefined, null, 5, {}, '']) assert.deepEqual(findMathSpans(x), []);
});

test('auto detection can be switched off', () => {
  const spans = findMathSpans('x + 2 = 13 and $y$', { auto: false });
  assert.equal(spans.length, 1);
  assert.equal(spans[0].explicit, true);
});
