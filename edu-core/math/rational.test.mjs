import test from 'node:test';
import assert from 'node:assert/strict';
import { Rational } from './rational.mjs';
import { rng } from './helpers.mjs';

const R = (n, d = 1) => Rational.of(n, d);

test('Rational.of reduces and keeps the denominator positive', () => {
  assert.equal(R(2, 4).toString(), '1/2');
  assert.equal(R(-2, 4).toString(), '-1/2');
  assert.equal(R(2, -4).toString(), '-1/2');
  assert.equal(R(-2, -4).toString(), '1/2');
  assert.equal(R(0, 7).toString(), '0');
  assert.equal(R(6, 3).toString(), '2');
  assert.equal(R(5n, 10n).toString(), '1/2');
  assert.equal(R('12', '18').toString(), '2/3');
  assert.throws(() => R(1, 0), RangeError);
  assert.throws(() => R(1.5), TypeError);
});

test('Rational.parse reads integers, fractions and exact decimals', () => {
  const cases = [
    ['5', '5'], ['-3/4', '-3/4'], ['2.75', '11/4'], ['.5', '1/2'], ['0.125', '1/8'], ['+7', '7'], ['-0.5/2', '-1/4'],
    ['10', '10'], ['0', '0'], ['007', '7'], ['\u22123', '-3'], ['1.0', '1'], [' 6/8 ', '3/4'],
  ];
  for (const [src, want] of cases) assert.equal(Rational.parse(src).toString(), want, src);
  for (const bad of ['', 'abc', '1/0', '1/', '/2', '1.2.3', '--1', '1e5', '.', '-']) {
    assert.equal(Rational.tryParse(bad), null, bad);
    assert.throws(() => Rational.parse(bad), SyntaxError, bad);
  }
});

test('arithmetic is exact', () => {
  assert.equal(R(1, 2).add(R(1, 3)).toString(), '5/6');
  assert.equal(R(1, 2).sub(R(1, 3)).toString(), '1/6');
  assert.equal(R(2, 3).mul(R(3, 4)).toString(), '1/2');
  assert.equal(R(2, 3).div(R(4, 9)).toString(), '3/2');
  assert.equal(Rational.parse('0.1').add(Rational.parse('0.2')).toString(), '3/10');
  assert.throws(() => R(1).div(R(0)), RangeError);
  assert.equal(R(-3, 4).neg().toString(), '3/4');
  assert.equal(R(-3, 4).abs().toString(), '3/4');
  assert.equal(R(-3, 4).reciprocal().toString(), '-4/3');
});

test('pow handles integer exponents including negative and zero', () => {
  assert.equal(R(2).pow(10).toString(), '1024');
  assert.equal(R(2).pow(-3).toString(), '1/8');
  assert.equal(R(-2, 3).pow(3).toString(), '-8/27');
  assert.equal(R(-2, 3).pow(-2).toString(), '9/4');
  assert.equal(R(5).pow(0).toString(), '1');
  assert.throws(() => R(0).pow(-1), RangeError);
  assert.throws(() => R(2).pow(10 ** 7), RangeError);
});

test('roots are exact or null', () => {
  assert.equal(R(9, 16).root(2).toString(), '3/4');
  assert.equal(R(-8).root(3).toString(), '-2');
  assert.equal(R(2).root(2), null);
  assert.equal(R(-4).root(2), null);
  assert.equal(R(1, 8).root(3).toString(), '1/2');
});

test('compare, sign and predicates', () => {
  assert.equal(R(1, 3).cmp(R(1, 2)), -1);
  assert.equal(R(2, 4).cmp(R(1, 2)), 0);
  assert.equal(R(-1, 3).cmp(R(-1, 2)), 1);
  assert.ok(R(1, 2).eq(R(3, 6)));
  assert.ok(R(1, 3).lt(R(1, 2)) && R(1, 2).gt(R(1, 3)) && R(1, 2).lte(R(1, 2)) && R(1, 2).gte(R(1, 2)));
  assert.ok(R(4, 2).isInteger() && !R(1, 2).isInteger());
  assert.ok(R(0, 5).isZero());
  assert.equal(R(-5, 2).sign(), -1);
  assert.equal(R(0).sign(), 0);
  assert.equal(R(3).sign(), 1);
});

test('toDecimal shows exact decimals and marks repeating expansions with an ellipsis', () => {
  assert.equal(Rational.parse('2.75').toDecimal(), '2.75');
  assert.equal(R(1, 3).toDecimal(), '0.333333333333...');
  assert.equal(R(-1, 3).toDecimal(), '-0.333333333333...');
  assert.equal(R(1, 7).toDecimal(6), '0.142857...');
  assert.equal(R(5).toDecimal(), '5');
  assert.equal(R(1, 8).toDecimal(), '0.125');
  assert.equal(R(1, 1024).toDecimal(3), '0.000...');
  assert.equal(R(-7, 2).toDecimal(), '-3.5');
});

test('toJSON and toString', () => {
  assert.deepEqual(R(-3, 4).toJSON(), { num: '-3', den: '4' });
  assert.equal(JSON.stringify(R(1, 2)), '{"num":"1","den":"2"}');
  assert.deepEqual(Rational.from({ num: '-3', den: '4' }).toJSON(), { num: '-3', den: '4' });
});

test('random arithmetic agrees with an independent BigInt cross-check', () => {
  const r = rng(12345);
  const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
  for (let i = 0; i < 2000; i += 1) {
    const [a, b, c, d] = [BigInt(r.int(2001)) - 1000n, BigInt(r.int(1000) + 1), BigInt(r.int(2001)) - 1000n, BigInt(r.int(1000) + 1)];
    const x = R(a, b);
    const y = R(c, d);
    const check = (got, num, den) => {
      const g = gcd(num, den) || 1n;
      let n = num / g;
      let dd = den / g;
      if (dd < 0n) { n = -n; dd = -dd; }
      assert.equal(got.num, n);
      assert.equal(got.den, dd);
    };
    check(x.add(y), a * d + c * b, b * d);
    check(x.sub(y), a * d - c * b, b * d);
    check(x.mul(y), a * c, b * d);
    if (c !== 0n) check(x.div(y), a * d, b * c);
    assert.equal(x.cmp(y), a * d < c * b ? -1 : a * d > c * b ? 1 : 0);
    // decimal round trip: parse(toDecimal) of a terminating value returns the same number
    const dec = x.toDecimal(40);
    if (!dec.endsWith('...')) assert.ok(Rational.parse(dec).eq(x), dec);
  }
});
