import assert from 'node:assert/strict';
import test from 'node:test';
import {Rational, checkEquationChain, solveLinearExact} from '../../../maths-core.ts';
import {solveEquationSteps, sideText, termText, opLabel} from './equation-solver.ts';

const solve = (eq: string, v?: string) => { const r = solveEquationSteps(eq, v); assert.ok(r.ok, eq + ': ' + (r.ok ? '' : r.message)); return r; };
const rows = (eq: string) => solve(eq).steps.map((s) => s.eq);
const ops = (eq: string) => solve(eq).steps.map((s) => (s.op ? s.op.kind + (s.op.amount ? ':' + s.op.amount : '') : '-'));
const R = (s: string) => Rational.parse(s);

test('two-step equation: subtract then divide', () => {
  assert.deepEqual(rows('2x + 3 = 11'), ['2x + 3 = 11', '2x = 8', 'x = 4']);
  assert.deepEqual(ops('2x + 3 = 11'), ['-', 'subtract:3', 'divide:2']);
});

test('adding when the constant is negative', () => {
  assert.deepEqual(rows('3x - 5 = 10'), ['3x - 5 = 10', '3x = 15', 'x = 5']);
  assert.deepEqual(ops('3x - 5 = 10'), ['-', 'add:5', 'divide:3']);
});

test('one-step equations', () => {
  assert.deepEqual(rows('x + 7 = 10'), ['x + 7 = 10', 'x = 3']);
  assert.deepEqual(rows('5x = 20'), ['5x = 20', 'x = 4']);
  assert.deepEqual(rows('x = 9'), ['x = 9']);
});

test('variable on both sides: the smaller variable term is moved so the coefficient stays positive', () => {
  assert.deepEqual(rows('5x + 2 = 2x + 11'), ['5x + 2 = 2x + 11', '3x + 2 = 11', '3x = 9', 'x = 3']);
  assert.deepEqual(ops('5x + 2 = 2x + 11'), ['-', 'subtract:2x', 'subtract:2', 'divide:3']);
  assert.deepEqual(rows('2x + 11 = 5x + 2'), ['2x + 11 = 5x + 2', '11 = 3x + 2', '9 = 3x', '3 = x', 'x = 3']);
});

test('brackets are expanded first', () => {
  assert.deepEqual(rows('3(x + 2) = 15'), ['3(x + 2) = 15', '3x + 6 = 15', '3x = 9', 'x = 3']);
  assert.equal(solve('3(x + 2) = 15').steps[1].op!.kind, 'expand');
  assert.deepEqual(rows('2(x - 1) + 3 = 11'), ['2(x - 1) + 3 = 11', '2x + 1 = 11', '2x = 10', 'x = 5']);
});

test('fractions are cleared by the common denominator', () => {
  assert.deepEqual(rows('x/2 + 1/3 = 5'), ['x/2 + 1/3 = 5', '3x + 2 = 30', '3x = 28', 'x = 28/3']);
  assert.deepEqual(ops('x/2 + 1/3 = 5'), ['-', 'clear:6', 'subtract:2', 'divide:3']);
  assert.deepEqual(rows('(2x + 1)/3 = 5'), ['(2x + 1)/3 = 5', '2x/3 + 1/3 = 5', '2x + 1 = 15', '2x = 14', 'x = 7']);
});

test('negative coefficient and negative answer', () => {
  assert.deepEqual(rows('-2x = 6'), ['-2x = 6', 'x = -3']);
  assert.deepEqual(rows('4x + 9 = 1'), ['4x + 9 = 1', '4x = -8', 'x = -2']);
});

test('no solution and every value', () => {
  const none = solve('2x + 1 = 2x + 5');
  assert.equal(none.status, 'none');
  assert.equal(none.value, null);
  assert.equal(none.steps[none.steps.length - 1].eq, '1 = 5');
  const all = solve('3(x + 1) = 3x + 3');
  assert.equal(all.status, 'all');
  assert.equal(all.steps[all.steps.length - 1].eq, '3 = 3');
});

test('the answer is substituted into the original equation', () => {
  const r = solve('2x + 3 = 11');
  assert.deepEqual(r.ok && r.check, {substituted: '2(4) + 3 = 11', result: '11 = 11', holds: true});
  const f = solve('x/2 + 1/3 = 5');
  assert.deepEqual(f.ok && f.check, {substituted: '(28/3)/2 + 1/3 = 5', result: '5 = 5', holds: true});
  const n = solve('4x + 9 = 1');
  assert.deepEqual(n.ok && n.check, {substituted: '4(-2) + 9 = 1', result: '1 = 1', holds: true});
});

test('other variable names and subscripts', () => {
  assert.deepEqual(rows('3y - 1 = 8'), ['3y - 1 = 8', '3y = 9', 'y = 3']);
  assert.equal(solve('3y - 1 = 8').variable, 'y');
  assert.equal(solveEquationSteps('a + b = 4', 'a').ok, false, 'two variables: the answer is not a single number');
});

test('unsolvable input is reported, not thrown', () => {
  for (const bad of ['x^2 = 4', '2 + 3', 'x = x * x', '1/x = 2', '2x +', 'x < 3', '2x + y = 3']) {
    const r = solveEquationSteps(bad);
    assert.equal(r.ok, false, bad);
  }
});

// A table of equations: the generated chain must be accepted by the core's independent step checker and end at the exact solution.
const TABLE = [
  '2x + 3 = 11', '3x - 5 = 10', 'x + 7 = 10', '5x = 20', '5x + 2 = 2x + 11', '2x + 11 = 5x + 2', '3(x + 2) = 15', '2(x - 1) + 3 = 11',
  'x/2 + 1/3 = 5', '(2x + 1)/3 = 5', '-2x = 6', '4x + 9 = 1', '7x - 3 = 4x + 12', '10 - x = 3', '6 = 2x - 4', '(x + 1)/2 = (x - 1)/3',
  '0.5x + 1 = 3', 'x/4 - x/6 = 1', '3(2x - 1) = 2(x + 5)', '-(x + 3) = 7', '2x/3 = 8', '9 = 3(x - 2)', '4(x + 1) - 2 = 3x + 5', '100x = 25',
  '-x/5 + 2 = 1', '5 - 2x = 3x - 10', 'x - 3/4 = 1/2', '(3 - x)/2 = 4', '12x + 7 = 12x + 7', 'x + 1 = x + 2',
];
test(`generated chains are verified by the core for ${TABLE.length} equations and reach the exact solution`, () => {
  for (const eq of TABLE) {
    const r = solve(eq);
    const chain = checkEquationChain(r.steps.map((s) => s.eq));
    if (r.status === 'unique') {
      assert.notEqual(chain.status, 'refuted', `${eq}: ${JSON.stringify(chain.steps.filter((s) => s.status === 'refuted'))}`);
      assert.equal(chain.firstRefuted, null, eq);
      const independent = solveLinearExact(eq, r.variable);
      assert.ok(independent && r.value && independent.eq(r.value), `${eq}: ${r.value} vs ${independent}`);
      assert.equal(r.check?.holds, true, `${eq}: substitution holds`);
      assert.ok(chain.steps.every((s) => s.status === 'verified'), `${eq}: every step provably equivalent: ${JSON.stringify(chain.steps.filter((s) => s.status !== 'verified'))}`);
    }
  }
});

test('text helpers', () => {
  assert.equal(termText(R('1'), 'x'), 'x');
  assert.equal(termText(R('-1'), 'x'), '-x');
  assert.equal(termText(R('3/4'), 'x'), '3x/4');
  assert.equal(termText(R('1/2'), 'x'), 'x/2');
  assert.equal(sideText(R('2'), R('-3'), 'x'), '2x - 3');
  assert.equal(sideText(R('0'), R('0'), 'x'), '0');
  assert.equal(sideText(R('0'), R('-5'), 'x'), '-5');
  assert.equal(sideText(R('-1'), R('0'), 'x'), '-x');
  assert.deepEqual(opLabel({kind: 'subtract', amount: '3'}), {key: 'subtractBoth', vars: {x: '3'}});
});
