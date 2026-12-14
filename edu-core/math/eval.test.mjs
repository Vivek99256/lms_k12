import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMath } from './parse.mjs';
import { evaluate, evaluateRelation } from './eval.mjs';
import { Rational } from './rational.mjs';
import { loadVectors, rng } from './helpers.mjs';

const run = (src, env) => {
  const p = parseMath(src);
  assert.ok(p.ok, `${src}: ${JSON.stringify(p.errors)}`);
  return evaluate(p.node, env);
};

test('evaluate vectors', () => {
  for (const v of loadVectors('evaluate.json').vectors) {
    const r = run(v.expr, v.env);
    if (v.expect.value !== undefined) {
      assert.equal(r.ok, true, `${v.id}: ${JSON.stringify(r)}`);
      assert.equal(r.value.toString(), v.expect.value, v.id);
    } else {
      assert.equal(r.ok, false, `${v.id} should fail`);
      assert.equal(r.code, v.expect.code, v.id);
      assert.equal(typeof r.message, 'string');
    }
  }
});

test('unbound variable reports which variable', () => {
  const r = run('x + y', { x: 1 });
  assert.equal(r.code, 'unbound_variable');
  assert.equal(r.variable, 'y');
});

test('huge powers are refused instead of hanging', () => {
  assert.equal(run('9^9999999').code, 'too_large');
  assert.equal(run('(99999999999999999999^1000)^1000').code, 'too_large');
  assert.equal(run('2^10000').ok, true);
});

test('random rational arithmetic through the parser equals BigInt arithmetic', () => {
  const r = rng(777);
  const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
  for (let i = 0; i < 1500; i += 1) {
    const a = BigInt(r.int(99) + 1); const b = BigInt(r.int(99) + 1);
    const c = BigInt(r.int(99) + 1); const d = BigInt(r.int(99) + 1);
    const op = r.pick(['+', '-', '×', '÷']);
    const res = run(`(${a}/${b}) ${op} (${c}/${d})`);
    let num; let den;
    if (op === '+') { num = a * d + c * b; den = b * d; }
    else if (op === '-') { num = a * d - c * b; den = b * d; }
    else if (op === '×') { num = a * c; den = b * d; }
    else { num = a * d; den = b * c; }
    const g = gcd(num, den) || 1n;
    assert.equal(res.value.toString(), den / g === 1n ? String(num / g) : `${num / g}/${den / g}`);
  }
});

test('decimal literals are exact (no floating point)', () => {
  const r = rng(5);
  for (let i = 0; i < 500; i += 1) {
    const whole = r.int(1000);
    const frac = String(r.int(100000)).padStart(5, '0');
    const res = run(`${whole}.${frac}`);
    assert.equal(res.value.num * 100000n, (BigInt(whole) * 100000n + BigInt(frac)) * res.value.den);
  }
  assert.equal(run('0.1 × 3').value.toString(), '3/10');
  assert.equal(run('1/3 + 1/3 + 1/3').value.toString(), '1');
});

test('evaluateRelation checks claims exactly', () => {
  const rel = (s, env) => evaluateRelation(parseMath(s).node, env);
  assert.equal(rel('3² + 4² = 5²').holds, true);
  assert.equal(rel('1/3 < 1/2').holds, true);
  assert.equal(rel('1 < 2 ≤ 2 < 3').holds, true);
  assert.equal(rel('1 < 3 < 2').holds, false);
  assert.equal(rel('x > 2', { x: '5/2' }).holds, true);
  assert.equal(rel('1/0 = 1').code, 'div_zero');
  assert.equal(rel('x = 1').code, 'unbound_variable');
});

test('env accepts Rational, bigint, integer and string bindings', () => {
  assert.equal(run('x + y + z + w', { x: Rational.of(1, 2), y: 2n, z: 3, w: '1/2' }).value.toString(), '6');
});
