import assert from 'node:assert/strict';
import test from 'node:test';
import {Rational, gcd, parseOperand, planFractionOp} from '../../../maths-core.ts';
import {buildOperationScript, modelable, mixedText} from './fraction-script.ts';
import {layoutExpression} from '../typeset/typeset-layout.ts';

// [a, op, b, result n/d (lowest terms), mixed result text or null, simplifyBy, lcd]
type Row = [string, '+' | '-', string, string, string | null, number, number];
const CASES: Row[] = [
  ['1/2', '+', '1/3', '5/6', null, 1, 6],
  ['1/4', '+', '1/4', '1/2', null, 2, 4],
  ['3/4', '+', '2/3', '17/12', '1 5/12', 1, 12],
  ['1/2', '-', '1/3', '1/6', null, 1, 6],
  ['2/3', '-', '1/4', '5/12', null, 1, 12],
  ['5/6', '-', '1/6', '2/3', null, 2, 6],
  ['7/8', '+', '5/8', '3/2', '1 1/2', 4, 8],
  ['1/2', '+', '1/2', '1', null, 2, 2],
  ['0', '+', '3/5', '3/5', null, 1, 5],
  ['3/5', '-', '3/5', '0', null, 5, 5],
  ['0/4', '+', '1/4', '1/4', null, 1, 4],
  ['-1/2', '+', '1/3', '-1/6', null, 1, 6],
  ['1/2', '+', '-1/3', '1/6', null, 1, 6],
  ['-1/2', '-', '1/3', '-5/6', null, 1, 6],
  ['1/3', '-', '1/2', '-1/6', null, 1, 6],
  ['-3/4', '-', '-1/4', '-1/2', null, 2, 4],
  ['5/3', '+', '4/3', '3', null, 3, 3],
  ['9/4', '-', '1/4', '2', null, 4, 4],
  ['7/3', '+', '5/2', '29/6', '4 5/6', 1, 6],
  ['2 1/3', '+', '1 1/2', '23/6', '3 5/6', 1, 6],
  ['3 1/4', '-', '1 3/4', '3/2', '1 1/2', 2, 4],
  ['1 1/2', '-', '2 1/3', '-5/6', null, 1, 6],
  ['5', '+', '1/2', '11/2', '5 1/2', 1, 2],
  ['5', '-', '1/2', '9/2', '4 1/2', 1, 2],
  ['1/10', '+', '1/100', '11/100', null, 1, 100],
  ['1/6', '+', '1/15', '7/30', null, 1, 30],
  ['5/12', '+', '7/18', '29/36', null, 1, 36],
  ['5/12', '-', '7/18', '1/36', null, 1, 36],
  ['11/15', '-', '2/5', '1/3', null, 5, 15],
  ['2/9', '+', '4/9', '2/3', null, 3, 9],
  ['3/8', '+', '5/12', '19/24', null, 1, 24],
  ['1/7', '+', '6/7', '1', null, 7, 7],
  ['8/5', '+', '9/10', '5/2', '2 1/2', 5, 10],
  ['1/2', '+', '0.25', '3/4', null, 1, 4],
  ['½', '+', '¼', '3/4', null, 1, 4],
  ['-2 1/2', '+', '1 1/4', '-5/4', '-1 1/4', 1, 4],
  ['4/6', '+', '5/10', '7/6', '1 1/6', 5, 30],
  ['100/3', '-', '99/3', '1/3', null, 1, 3],
  ['13/7', '-', '13/7', '0', null, 7, 7],
  ['1/1000', '+', '1/1000', '1/500', null, 2, 1000],
  ['-1/3', '+', '-1/6', '-1/2', null, 3, 6],
  ['2/3', '-', '5/6', '-1/6', null, 1, 6],
  ['11/4', '+', '1/4', '3', null, 4, 4],
  ['1', '+', '1', '2', null, 1, 1],
  ['3/10', '+', '7/10', '1', null, 10, 10],
  ['2/5', '+', '3/4', '23/20', '1 3/20', 1, 20],
  ['7/12', '-', '1/4', '1/3', null, 4, 12],
];

const rationalOf = (s: string): Rational => {
  const m = /^(-?\d+)(?:\/(\d+))?$/.exec(s)!;
  return Rational.of(m[1], m[2] ?? 1);
};

test(`fraction plans: ${CASES.length} cases against hand-computed results`, () => {
  assert.ok(CASES.length >= 40);
  for (const [as, op, bs, res, mixed, g, lcd] of CASES) {
    const a = parseOperand(as), b = parseOperand(bs);
    assert.ok(a && b, `${as} ${op} ${bs}: operands read`);
    const plan = planFractionOp(a, b, op);
    const tag = `${as} ${op} ${bs}`;
    assert.ok(plan.exact.eq(rationalOf(res)), `${tag}: exact ${plan.exact} vs ${res}`);
    assert.equal(plan.result.d === 1 ? String(plan.result.n) : `${plan.result.n}/${plan.result.d}`, res, `${tag}: result text`);
    assert.equal(plan.mixed ? mixedText(plan.mixed) : null, mixed, `${tag}: mixed form`);
    assert.equal(plan.simplifyBy, g, `${tag}: simplify factor`);
    assert.equal(plan.lcd, lcd, `${tag}: common denominator`);
  }
});

test('plan invariants hold for every case: common denominator, multipliers, lowest terms', () => {
  for (const [as, op, bs] of CASES) {
    const plan = planFractionOp(parseOperand(as)!, parseOperand(bs)!, op);
    const tag = `${as} ${op} ${bs}`;
    assert.equal(plan.lcd % plan.aImp.d, 0, tag);
    assert.equal(plan.lcd % plan.bImp.d, 0, tag);
    // minimal: no smaller positive number is a multiple of both denominators
    for (let k = 1; k < plan.lcd; k++) assert.ok(!(k % plan.aImp.d === 0 && k % plan.bImp.d === 0), `${tag}: ${k} would also do`);
    assert.equal(plan.aConv.n, plan.aImp.n * plan.ka, tag);
    assert.equal(plan.bConv.n, plan.bImp.n * plan.kb, tag);
    assert.equal(plan.aConv.d, plan.lcd);
    assert.equal(plan.bConv.d, plan.lcd);
    assert.equal(plan.combined.n, op === '+' ? plan.aConv.n + plan.bConv.n : plan.aConv.n - plan.bConv.n, tag);
    assert.equal(plan.result.n === 0 ? 1 : gcd(plan.result.n, plan.result.d), 1, `${tag}: result is in lowest terms`);
    assert.ok(plan.result.d > 0);
    if (plan.mixed) {
      const back = (plan.mixed.whole * plan.mixed.d + plan.mixed.n) * (plan.mixed.neg ? -1 : 1);
      assert.equal(back / plan.mixed.d, plan.result.n / plan.result.d, `${tag}: mixed form equals the result`);
      assert.ok(plan.mixed.n > 0 && plan.mixed.n < plan.mixed.d);
    }
  }
});

test('the script has the right stages: only what the numbers need', () => {
  const ids = (a: string, op: '+' | '-', b: string, mixed = false) => buildOperationScript(planFractionOp(parseOperand(a)!, parseOperand(b)!, op), {mixedResult: mixed}).map((s) => s.id);
  assert.deepEqual(ids('1/2', '+', '1/3'), ['problem', 'common', 'combine']);
  assert.deepEqual(ids('1/4', '+', '1/4'), ['problem', 'combine', 'simplify']);
  assert.deepEqual(ids('3/4', '+', '2/3', true), ['problem', 'common', 'combine', 'mixed']);
  assert.deepEqual(ids('3/4', '+', '2/3', false), ['problem', 'common', 'combine'], 'mixed result is optional');
  assert.deepEqual(ids('2 1/3', '+', '1 1/2'), ['problem', 'improper', 'common', 'combine']);
  assert.deepEqual(ids('2 1/4', '+', '1 3/4', true), ['problem', 'improper', 'combine', 'simplify']);
  assert.deepEqual(ids('7/8', '+', '5/8', true), ['problem', 'combine', 'simplify', 'mixed']);
});

test('working lines are readable maths: they all typeset and the numbers are the computed ones', () => {
  const plan = planFractionOp(parseOperand('3/4')!, parseOperand('2/3')!, '+');
  const rows = buildOperationScript(plan, {mixedResult: true}).map((s) => s.row);
  assert.deepEqual(rows, ['3/4 + 2/3', '= 9/12 + 8/12', '= (9 + 8)/12 = 17/12', '= 1 5/12']);
  for (const r of rows) assert.equal(layoutExpression(r, {size: 60}).error, undefined, r);
  const neg = buildOperationScript(planFractionOp(parseOperand('1/3')!, parseOperand('1/2')!, '-')).map((s) => s.row);
  assert.deepEqual(neg, ['1/3 - 1/2', '= 2/6 - 3/6', '= (2 - 3)/6 = -1/6']);
  for (const r of neg) assert.equal(layoutExpression(r, {size: 60}).error, undefined, r);
  const second = buildOperationScript(planFractionOp(parseOperand('1/2')!, parseOperand('-1/3')!, '+')).map((s) => s.row);
  assert.equal(second[0], '1/2 + (-1/3)');
});

test('operand tokens point at the two operands of the row', () => {
  const stages = buildOperationScript(planFractionOp(parseOperand('2 1/3')!, parseOperand('1 1/2')!, '+'));
  for (const s of stages) {
    if (!s.operandTokens) continue;
    const l = layoutExpression(s.row, {size: 60});
    assert.ok(l.tokenText[s.operandTokens[0]].length > 0 && l.tokenText[s.operandTokens[1]].length > 0, s.id);
    assert.ok(l.tokenText[s.operandTokens[0] + 1] === '+', `${s.id}: operator sits between the operands`);
  }
});

test('pictures are offered only for non-negative sums of moderate size', () => {
  const m = (a: string, op: '+' | '-', b: string) => modelable(planFractionOp(parseOperand(a)!, parseOperand(b)!, op));
  assert.equal(m('1/2', '+', '1/3'), true);
  assert.equal(m('7/8', '+', '5/8'), true);
  assert.equal(m('1/3', '-', '1/2'), false);
  assert.equal(m('-1/2', '+', '1/3'), false);
  assert.equal(m('7/2', '+', '9/2'), false, '8 wholes is too many');
  assert.equal(m('1/10', '+', '1/100'), false, 'a hundred parts cannot be drawn');
});

test('operands that are not fractions are refused', () => {
  for (const bad of ['x/2', '1/0', '2^3', '1/2/3', '', '3 +', '0.5/2']) assert.equal(parseOperand(bad), null, bad);
});
