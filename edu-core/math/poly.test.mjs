import test from 'node:test';
import assert from 'node:assert/strict';
import { Poly, polyFromNode } from './poly.mjs';
import { parseMath } from './parse.mjs';
import { Rational } from './rational.mjs';
import { evaluate } from './eval.mjs';
import { rng, randomExpr } from './helpers.mjs';

const poly = (s) => {
  const r = polyFromNode(parseMath(s).node);
  assert.ok(r.ok, `${s}: ${r.reason}`);
  return r.poly;
};

test('expansion produces a canonical form', () => {
  assert.equal(poly('(a+b)^2').toString(), poly('a^2 + 2ab + b^2').toString());
  assert.ok(poly('(x+1)(x−1)').equals(poly('x² − 1')));
  assert.ok(poly('x + x').equals(poly('2x')));
  assert.ok(poly('x − x').isZero());
  assert.ok(poly('x/2 + x/2').equals(poly('x')));
  assert.ok(poly('(x+1)^0').equals(poly('1')));
  assert.ok(poly('50%x').equals(poly('x/2')));
  assert.ok(poly('2π').equals(poly('π + π')));
  assert.equal(poly('x_1 + x₁').toString(), '2*x_1');
});

test('ratioTo finds nonzero rational multiples only', () => {
  assert.equal(poly('2x + 4').ratioTo(poly('x + 2')).toString(), '1/2');
  assert.equal(poly('x + 2').ratioTo(poly('−x − 2')).toString(), '-1');
  assert.equal(poly('x + 2').ratioTo(poly('x + 3')), null);
  assert.equal(poly('x').ratioTo(poly('0')), null);
});

test('non-polynomials are classified, not guessed', () => {
  const code = (s) => polyFromNode(parseMath(s).node).code;
  assert.equal(code('1/x'), 'not_polynomial');
  assert.equal(code('x^(1/2)'), 'not_polynomial');
  assert.equal(code('2^x'), 'not_polynomial');
  assert.equal(code('|x|'), 'not_polynomial');
  assert.equal(code('√x'), 'not_polynomial');
  assert.equal(code('√2'), 'irrational');
  assert.equal(code('1/0'), 'div_zero');
  assert.equal(code('x/0'), 'div_zero');
  assert.equal(code('√(−4)'), 'domain');
  assert.equal(code('(x+1)^1000'), 'too_large');
  assert.equal(code('a = b'), 'relation');
});

test('univariate coefficient extraction', () => {
  assert.deepEqual(poly('3x² − 2x + 5').univariate('x').map(String), ['5', '-2', '3']);
  assert.equal(poly('x + y').univariate('x'), null);
  assert.equal(poly('x² + 1').degreeIn('x'), 2);
  assert.equal(poly('x²y + y').totalDegree(), 3);
  assert.deepEqual(poly('b + a').vars(), ['a', 'b']);
});

test('polynomial value at a point equals exact evaluation of the expression', () => {
  const r = rng(9001);
  const env = { x: Rational.of(3, 2), y: Rational.of(-2, 5), a: Rational.of(7), b: Rational.of(1, 3) };
  let tested = 0;
  for (let i = 0; i < 600; i += 1) {
    const src = randomExpr(r, 3, true);
    const parsed = parseMath(src);
    if (!parsed.ok) continue;
    const pr = polyFromNode(parsed.node);
    const ev = evaluate(parsed.node, env);
    if (!pr.ok || !ev.ok) continue;
    // evaluate the polynomial's canonical form by rebuilding it from its terms
    let total = Rational.of(0);
    for (const t of pr.poly.terms.values()) {
      let term = t.c;
      for (const [v, e] of t.m) term = term.mul(env[v].pow(e));
      total = total.add(term);
    }
    assert.ok(total.eq(ev.value), `${src}: ${total} vs ${ev.value}`);
    tested += 1;
  }
  assert.ok(tested > 100);
});

test('Poly basics', () => {
  assert.ok(Poly.zero().isZero());
  assert.equal(Poly.constant(Rational.of(3)).constantValue().toString(), '3');
  assert.equal(Poly.variable('x').constantValue(), null);
  assert.equal(Poly.variable('x').pow(3).degreeIn('x'), 3);
});
