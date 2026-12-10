import assert from 'node:assert/strict';
import test from 'node:test';
import {parseExpression} from './expr.ts';

const f = (s: string) => { const r = parseExpression(s); if (!r.ok) throw new Error(`${s}: ${r.error}`); return r.fn; };
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test('arithmetic, precedence and associativity', () => {
  near(f('1 + 2 * 3')(0), 7);
  near(f('(1 + 2) * 3')(0), 9);
  near(f('2 ^ 3 ^ 2')(0), 512);              // right associative
  near(f('-x^2')(3), -9);                      // unary minus below power
  near(f('2^-1')(0), 0.5);
  near(f('10 - 4 - 3')(0), 3);                 // left associative
  near(f('8 / 4 / 2')(0), 1);
});

test('x, constants and functions', () => {
  near(f('x^2 - 4')(3), 5);
  near(f('sin(pi / 2)')(0), 1);
  near(f('cos(0) + e')(0), 1 + Math.E);
  near(f('sqrt(x)')(16), 4);
  near(f('abs(x - 5)')(2), 3);
  near(f('ln(e^2)')(0), 2);
  near(f('tan(pi / 4)')(0), 1);
  near(f('SIN(x)')(0), 0);
});

test('implicit multiplication reads like textbooks', () => {
  near(f('2x')(3), 6);
  near(f('2x^2')(3), 18);
  near(f('3(x + 1)')(1), 6);
  near(f('x(x - 1)')(4), 12);
  near(f('(x + 1)(x - 1)')(3), 8);
  near(f('2 sin(x)')(Math.PI / 2), 2);
  near(f('2pi')(0), 2 * Math.PI);
});

test('undefined values are NaN, not exceptions', () => {
  assert.ok(Number.isNaN(f('1 / x')(0)));
  assert.ok(Number.isNaN(f('sqrt(x)')(-1)));
  assert.ok(Number.isNaN(f('ln(x)')(0)));
  assert.ok(Number.isNaN(f('x^0.5')(-4)));
  near(f('x^(1/3)')(-8), -2);
  assert.ok(Number.isNaN(f('tan(pi / 2)')(0)));
});

test('anything outside the grammar is rejected, with a message', () => {
  const bad = [
    '', '   ', 'alert(1)', 'x.y', 'a + 1', 'constructor', '__proto__', 'process.exit()', 'x; y', '[1]', '{}', '"s"', "'s'", 'x = 1', 'x == 1',
    'Math.sin(x)', 'sin x', 'sinx', 'log(x)', 'exp(x)', 'floor(x)', '1..2', '1.2.3', 'x $ 2', '`x`', 'x\\y', '(1 + 2', '1 + 2)', '1 +', '* 2', 'x ** 2', 'this', 'window', 'eval(1)', 'Function("x")', 'import(1)', '1 || 2', '!x', 'x % 2', 'x,y',
  ];
  for (const s of bad) {
    const r = parseExpression(s);
    assert.equal(r.ok, false, `should reject: ${JSON.stringify(s)}`);
    if (!r.ok) assert.ok(r.error.length > 0);
  }
});

test('huge or deeply nested input is refused, not executed', () => {
  assert.equal(parseExpression('x+'.repeat(200) + 'x').ok, false);
  assert.equal(parseExpression('('.repeat(100) + 'x' + ')'.repeat(100)).ok, false);
  assert.equal(parseExpression('-'.repeat(100) + 'x').ok, false);
  assert.equal(parseExpression(null as unknown as string).ok, false);
});

test('unicode operators and pi are accepted', () => {
  near(f('2 × x ÷ 4')(6), 3);
  near(f('x \u2212 1')(5), 4);
  near(f('π')(0), Math.PI);
});
