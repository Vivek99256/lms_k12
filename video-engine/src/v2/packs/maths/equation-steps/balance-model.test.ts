import assert from 'node:assert/strict';
import test from 'node:test';
import {balanceChain, balanceState} from './balance-model.ts';

test('sides become x blocks and unit blocks', () => {
  assert.deepEqual(balanceState('2x + 3 = 11', 'x'), {left: {x: 2, ones: 3}, right: {x: 0, ones: 11}});
  assert.deepEqual(balanceState('5x + 2 = 2x + 11', 'x'), {left: {x: 5, ones: 2}, right: {x: 2, ones: 11}});
  assert.deepEqual(balanceState('3(x + 2) = 15', 'x'), {left: {x: 3, ones: 6}, right: {x: 0, ones: 15}}, 'brackets are expanded by the exact form');
  assert.deepEqual(balanceState('x = 4', 'x'), {left: {x: 1, ones: 0}, right: {x: 0, ones: 4}});
});

test('no picture for negative, fractional or very large amounts', () => {
  assert.equal(balanceState('3x - 5 = 10', 'x'), null);
  assert.equal(balanceState('x/2 = 3', 'x'), null);
  assert.equal(balanceState('x = 40', 'x'), null);
  assert.equal(balanceState('x^2 = 4', 'x'), null);
});

test('a chain has pictures only if every step has one; both sides always stay equal in weight', () => {
  const c = balanceChain(['2x + 3 = 11', '2x = 8', 'x = 4'], 'x')!;
  assert.equal(c.length, 3);
  // weight with x = 4: every state balances
  for (const s of c) assert.equal(s.left.x * 4 + s.left.ones, s.right.x * 4 + s.right.ones);
  assert.equal(balanceChain(['3x - 5 = 10', '3x = 15'], 'x'), null);
});
