import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyEquals, verifySteps, verifyClaim, solveLinear, solveEquation, solveQuadratic, equationStep, inequalityStep } from './verify.mjs';
import { parseMath } from './parse.mjs';
import { Rational } from './rational.mjs';
import { loadVectors, rng } from './helpers.mjs';

const V = loadVectors('verify.json');

test('verifyEquals vectors', () => {
  for (const v of V.equals) {
    const r = verifyEquals(v.a, v.b);
    assert.equal(r.status, v.expect, `${v.id}: ${JSON.stringify(r)}`);
    assert.equal(typeof r.reason, 'string');
  }
});

test('verifyClaim vectors', () => {
  for (const v of V.claims) {
    const r = verifyClaim(v.text, v.variablesAre ? { variablesAre: v.variablesAre } : {});
    assert.equal(r.status, v.expect, `${v.id}: ${JSON.stringify(r)}`);
  }
});

test('verifySteps vectors (correct chains and deliberate errors)', () => {
  for (const v of V.steps) {
    const r = verifySteps(v.steps, v.kind ? { kind: v.kind } : {});
    assert.equal(r.status, v.expectStatus, `${v.id}: ${JSON.stringify(r.steps.map((s) => s.status))}`);
    assert.deepEqual(r.steps.map((s) => s.status), v.expectSteps ?? r.steps.map((s) => s.status), v.id);
    assert.equal(r.steps.length, v.steps.length, v.id);
    for (const [idx, code] of Object.entries(v.expectCodes ?? {})) {
      assert.equal(r.steps[Number(idx)].detail?.code, code, `${v.id} step ${idx}`);
    }
    if (v.expectStatus === 'refuted') assert.ok(r.firstRefuted !== null, v.id);
  }
});

test('a wrong claim is never reported verified, whatever the order of checks', () => {
  const r = rng(31337);
  let refutedCount = 0;
  for (let i = 0; i < 400; i += 1) {
    const a = r.int(40) + 1; const b = r.int(40) + 1; const c = r.int(40) + 1;
    const truth = a + b * c;
    const good = verifyClaim(`${a} + ${b} × ${c} = ${truth}`);
    assert.equal(good.status, 'verified');
    const bad = verifyClaim(`${a} + ${b} × ${c} = ${truth + 1 + r.int(5)}`);
    assert.equal(bad.status, 'refuted');
    const wrongPrecedence = verifyClaim(`${a} + ${b} × ${c} = ${(a + b) * c}`);
    assert.equal(wrongPrecedence.status, (a + b) * c === truth ? 'verified' : 'refuted');
    refutedCount += 1;
  }
  assert.equal(refutedCount, 400);
});

test('polynomial identities hold on random inputs and fail when perturbed', () => {
  const r = rng(4242);
  for (let i = 0; i < 200; i += 1) {
    const p = r.int(9) - 4; const q = r.int(9) - 4;
    const left = `(x + ${p})(x + ${q})`;
    const right = `x² + ${p + q}x + ${p * q}`;
    assert.equal(verifyEquals(left, right).status, 'verified', `${left} ${right}`);
    assert.equal(verifyEquals(left, `${right} + 1`).status, 'refuted');
  }
});

test('unknown is returned instead of guessing', () => {
  assert.equal(verifyEquals('√2 + √2', '2√2').status, 'unknown');
  assert.equal(verifyEquals('x/x', '1').status, 'unknown');
  assert.equal(verifyEquals('x +', 'x').status, 'unknown');
  assert.equal(verifyEquals(undefined, 'x').status, 'unknown');
  assert.equal(verifyEquals({}, 'x').status, 'unknown');
  assert.equal(verifySteps(['x² < 4', 'x < 2'], { kind: 'inequality' }).status, 'unknown');
  assert.equal(verifySteps([], {}).status, 'unknown');
  assert.equal(verifySteps('not an array').status, 'unknown');
});

test('verifyEquals accepts Rationals, integers and {num, den}', () => {
  assert.equal(verifyEquals(Rational.of(1, 2), '0.5').status, 'verified');
  assert.equal(verifyEquals(4, '2²').status, 'verified');
  assert.equal(verifyEquals(4n, '5').status, 'refuted');
  assert.equal(verifyEquals({ num: '3', den: '4' }, '0.75').status, 'verified');
  assert.equal(verifyEquals(parseMath('1/2').node, '1/2').status, 'verified');
});

test('refuted equals carries a counterexample when variables are involved', () => {
  const r = verifyEquals('1/x', '2/x');
  assert.equal(r.status, 'refuted');
  assert.ok(r.detail.counterexample.at.x);
  const p = verifyEquals('(a+b)^2', 'a^2+b^2');
  assert.equal(p.status, 'refuted');
  assert.ok(p.detail.counterexample);
});

test('solveLinear returns an exact Rational or unknown', () => {
  assert.equal(solveLinear('x + 2 = 13', 'x').toString(), '11');
  assert.equal(solveLinear('2x + 3 = 11').toString(), '4');
  assert.equal(solveLinear('3x − 5 = 2x + 1', 'x').toString(), '6');
  assert.equal(solveLinear('x/3 + 1/2 = 5/6', 'x').toString(), '1');
  assert.equal(solveLinear('0.5x = 1.25').toString(), '5/2');
  assert.equal(solveLinear('−2x = 6').toString(), '-3');
  assert.ok(solveLinear('x = x + 1').status === 'unknown');
  assert.equal(solveLinear('x = x + 1').detail.kind, 'none');
  assert.equal(solveLinear('2x = x + x').detail.kind, 'all');
  assert.equal(solveLinear('x² = 4').status, 'unknown');
  assert.equal(solveLinear('x + y = 4', 'x').status, 'unknown');
  assert.equal(solveLinear('x + y = 4').status, 'unknown');
  assert.equal(solveLinear('x + 2').status, 'unknown');
  assert.equal(solveLinear('x + = 2').status, 'unknown');
});

test('solveLinear agrees with exact substitution on random equations', () => {
  const r = rng(808);
  for (let i = 0; i < 300; i += 1) {
    const a = r.int(19) - 9 || 3; const b = r.int(41) - 20; const c = r.int(41) - 20;
    const eq = `${a}x + ${b} = ${c}`;
    const s = solveLinear(eq, 'x');
    assert.ok(s instanceof Rational, eq);
    assert.equal(verifyClaim(`${a}(${s.toString()}) + ${b} = ${c}`).status, 'verified', eq);
  }
});

test('solveQuadratic finds rational roots only', () => {
  const q = solveQuadratic('x² − 5x + 6 = 0', 'x');
  assert.deepEqual(q.roots.map(String), ['2', '3']);
  assert.deepEqual(solveQuadratic('x² = 9').roots.map(String), ['-3', '3']);
  assert.deepEqual(solveQuadratic('2x² − x − 1 = 0').roots.map(String), ['-1/2', '1']);
  assert.deepEqual(solveQuadratic('x² + 2x + 1 = 0').roots.map(String), ['-1']);
  assert.equal(solveQuadratic('x² − 2 = 0').status, 'unknown'); // irrational roots
  assert.equal(solveQuadratic('x² + 1 = 0').status, 'unknown'); // no real roots
  assert.equal(solveEquation('x³ = 8').status, 'unknown');
  assert.equal(solveEquation('x² + 1 = 0').kind, 'none');
});

test('equation steps: multiples, swapped sides and different solutions', () => {
  const p = (s) => parseMath(s).node;
  assert.equal(equationStep(p('2x + 3 = 11'), p('4x + 6 = 22')).status, 'verified');
  assert.equal(equationStep(p('2x + 3 = 11'), p('11 = 2x + 3')).status, 'verified');
  assert.equal(equationStep(p('2x + 3 = 11'), p('−2x − 3 = −11')).status, 'verified');
  assert.equal(equationStep(p('2x + 3 = 11'), p('x = 5')).status, 'refuted');
  assert.equal(equationStep(p('1 = 2'), p('3 = 4')).status, 'verified'); // both always false
  assert.equal(equationStep(p('x = x'), p('2 = 2')).status, 'verified'); // both always true
  assert.equal(equationStep(p('x = x'), p('2 = 3')).status, 'refuted');
  assert.equal(equationStep(p('x³ = 8'), p('x = 2')).status, 'unknown');
});

test('inequality steps: sign rule in both directions', () => {
  const p = (s) => parseMath(s).node;
  assert.equal(inequalityStep(p('−3x ≥ 9'), p('x ≤ −3')).status, 'verified');
  assert.equal(inequalityStep(p('−3x ≥ 9'), p('x ≥ −3')).detail.code, 'sign_not_flipped');
  assert.equal(inequalityStep(p('3x ≥ 9'), p('x ≤ 3')).detail.code, 'sign_flipped_wrongly');
  assert.equal(inequalityStep(p('x/−2 < 3'), p('x > −6')).status, 'verified');
  assert.equal(inequalityStep(p('x/−2 < 3'), p('x < −6')).status, 'refuted');
  assert.equal(inequalityStep(p('x < 3'), p('x + 1 < 4')).status, 'verified');
  assert.equal(inequalityStep(p('x < 3'), p('x ≤ 3')).status, 'refuted');
  assert.equal(inequalityStep(p('x = 3'), p('x < 3')).status, 'unknown');
  assert.equal(inequalityStep(p('2x + y < 3'), p('4x + 2y < 6')).status, 'verified');
  assert.equal(inequalityStep(p('2x + y < 3'), p('−4x − 2y < −6')).detail.code, 'sign_not_flipped');
  assert.equal(inequalityStep(p('2x + y < 3'), p('4x + 2y > 6')).detail.code, 'sign_flipped_wrongly');
});

test('random inequality chains: correct transformations verify, sign mistakes are caught', () => {
  const r = rng(555);
  for (let i = 0; i < 300; i += 1) {
    const a = (r.int(9) + 1) * (r.chance(50) ? 1 : -1);
    const b = r.int(21) - 10;
    const c = r.int(21) - 10;
    const op = r.pick(['<', '>', '≤', '≥']);
    const flip = { '<': '>', '>': '<', '≤': '≥', '≥': '≤' };
    const bound = Rational.of(c - b).div(Rational.of(a));
    const good = a > 0 ? op : flip[op];
    const bad = a > 0 ? flip[op] : op;
    const start = `${a}x + ${b} ${op} ${c}`;
    assert.equal(verifySteps([start, `x ${good} ${bound.toString()}`], { kind: 'inequality' }).status, 'verified', start);
    assert.equal(verifySteps([start, `x ${bad} ${bound.toString()}`], { kind: 'inequality' }).status, 'refuted', start);
  }
});

test('a tight integer fraction after a division sign is one number', () => {
  assert.equal(verifyEquals('1/2 ÷ 3/4', '2/3').status, 'verified');
  assert.equal(verifyEquals('12 ÷ 12/5', '5').status, 'verified');
  assert.equal(verifyEquals('8/2/2', '2').status, 'verified'); // plain slashes stay left to right
  assert.equal(verifyEquals('1/2 ÷ 3/4', '1/24').status, 'refuted');
});
