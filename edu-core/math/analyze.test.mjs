import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseMath } from './analyze.mjs';
import { loadVectors } from './helpers.mjs';

function matches(actual, expected, path) {
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path} should be an array`);
    if (expected.every((e) => e && typeof e === 'object')) {
      expected.forEach((e, i) => matches(actual[i], e, `${path}[${i}]`));
    } else {
      assert.deepEqual([...actual].sort(), [...expected].sort(), path);
    }
  } else if (expected && typeof expected === 'object') {
    assert.ok(actual && typeof actual === 'object', `${path} should be an object`);
    for (const [k, v] of Object.entries(expected)) matches(actual[k], v, `${path}.${k}`);
  } else {
    assert.equal(actual, expected, path);
  }
}

test('analyse vectors', () => {
  for (const v of loadVectors('analyse.json').vectors) {
    matches(analyseMath(v.expr), v.expect, v.id);
  }
});

test('invalid input gives a structured report, not an exception', () => {
  for (const bad of ['', '((', '2 +', 'two plus three', null, undefined, 42]) {
    const a = analyseMath(bad);
    assert.equal(a.valid, false);
    assert.ok(a.errors.length >= 1);
    assert.equal(a.kind, null);
    assert.deepEqual(a.variables, []);
  }
});

test('value is reported as exact Rational JSON', () => {
  const a = analyseMath('1/3 + 1/6');
  assert.deepEqual(a.value, { num: '1', den: '2' });
  assert.equal(a.valueDecimal, '0.5');
  assert.equal(analyseMath('1/3').valueDecimal, '0.333333333333...');
});
