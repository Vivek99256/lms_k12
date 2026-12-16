import assert from 'node:assert/strict';
import test from 'node:test';
import {alignOnRelation, colorize, layoutExpression, textWidth, type TypesetLayout} from './typeset-layout.ts';

const L = (s: string, size = 100) => layoutExpression(s, {size});
const texts = (l: TypesetLayout) => l.items.filter((i) => i.kind === 'text') as Extract<TypesetLayout['items'][number], {kind: 'text'}>[];
const rules = (l: TypesetLayout) => l.items.filter((i) => i.kind === 'rule') as Extract<TypesetLayout['items'][number], {kind: 'rule'}>[];

test('a stacked fraction centres numerator and denominator over a rule at least as wide as the widest part', () => {
  const l = L('3/4');
  const [n, d] = texts(l);
  const [r] = rules(l);
  assert.equal(rules(l).length, 1);
  const rc = (r.x1 + r.x2) / 2;
  const nc = n.x + textWidth(n.text, n.size) / 2, dc = d.x + textWidth(d.text, d.size) / 2;
  assert.ok(Math.abs(nc - rc) < 0.01 && Math.abs(dc - rc) < 0.01, 'both parts are centred on the rule');
  assert.ok(r.x2 - r.x1 >= Math.max(textWidth(n.text, n.size), textWidth(d.text, d.size)));
  assert.ok(n.y < r.y1 && d.y > r.y1, 'numerator above the rule, denominator below');
  assert.equal(n.size, d.size);
  assert.ok(n.size < 100, 'parts are scaled down');
});

test('the wider of numerator and denominator sets the rule width', () => {
  const l = L('1/1000');
  const [n, d] = texts(l);
  const [r] = rules(l);
  assert.ok(r.x2 - r.x1 >= textWidth(d.text, d.size));
  assert.ok(Math.abs((n.x + textWidth(n.text, n.size) / 2) - (r.x1 + r.x2) / 2) < 0.01);
});

test('the rule sits on the maths axis of the line, level with the minus sign of an operator', () => {
  const l = L('1/2 + 1/3');
  const plus = texts(l).find((t) => t.text === '+')!;
  const r = rules(l)[0];
  // the plus bar is centred 0.285 em above its baseline
  assert.ok(Math.abs((plus.y - 0.285 * plus.size) - r.y1) < 0.5);
});

test('terms are tokens: operands and operators of the top level', () => {
  const l = L('1/2 + 1/3 = 5/6');
  assert.equal(l.tokenCount, 5);
  assert.deepEqual(l.tokenText.filter((_, i) => i % 2 === 1), ['+', '=']);
  assert.equal(Math.max(...l.items.map((i) => i.token ?? 0)), 4);
});

test('minus is U+2212, never a hyphen, also for subtraction and a negative fraction', () => {
  for (const s of ['5 - 3', '-3/4', '2x - 7 = -1', '1/2 - 1/3']) {
    const l = L(s);
    assert.ok(texts(l).every((t) => !t.text.includes('-')), s);
    assert.ok(texts(l).some((t) => t.text === '−'), s);
  }
});

test('a negative fraction keeps the sign outside and the fraction positive', () => {
  const l = L('-3/4');
  const t = texts(l);
  assert.equal(t[0].text, '−');
  assert.deepEqual(t.slice(1).map((x) => x.text), ['3', '4']);
});

test('mixed numbers: whole part then a stacked fraction on the same baseline', () => {
  const l = L('2 1/3');
  assert.equal(l.tokenCount, 1);
  const t = texts(l);
  assert.deepEqual(t.map((x) => x.text), ['2', '1', '3']);
  assert.equal(l.roles[0], 'whole');
  assert.ok(t[0].size > t[1].size);
  assert.ok(t[0].x < Math.min(t[1].x, t[2].x));
});

test('exponents are smaller and raised, subscripts smaller and lowered', () => {
  const p = texts(L('x^2'));
  assert.ok(p[1].size < p[0].size && p[1].y < p[0].y);
  const s = texts(L('x₁'));
  assert.ok(s[1].size < s[0].size && s[1].y > s[0].y);
});

test('brackets grow to enclose a stacked fraction', () => {
  const plain = texts(L('(2)'));
  const tall = texts(L('(1/2)'));
  assert.ok(tall[0].size > plain[0].size * 1.4, 'opening bracket is scaled to the content');
  assert.equal(tall[0].text, '(');
  assert.equal(tall[tall.length - 1].text, ')');
  const l = L('(1/2)');
  const [n, d] = texts(l).filter((t) => t.text === '1' || t.text === '2');
  assert.ok(n.y - n.size * 0.74 >= 0 - 0.5 && d.y <= l.height + 0.5, 'content stays inside the layout box');
});

test('a radical draws the root sign and a bar over its argument', () => {
  const l = L('√(x + 1)');
  assert.ok(texts(l).some((t) => t.text === '√'));
  const bar = rules(l)[0];
  const x = texts(l).find((t) => t.text === 'x')!;
  assert.ok(bar.x2 >= x.x + textWidth('x', x.size), 'bar covers the argument');
  assert.ok(bar.y1 < x.y - 0.7 * x.size, 'bar is above the argument');
});

test('currency and units are upright text, not variables', () => {
  const c = L('₹250');
  assert.deepEqual(texts(c).map((t) => t.text), ['₹', '250']);
  assert.equal(c.roles[0], 'unit');
  assert.ok(!texts(c)[0].italic);
  const u = L('5 `kg`');
  assert.deepEqual(texts(u).map((t) => t.text), ['5', 'kg']);
  assert.equal(u.roles[1], 'unit');
  const d = L('90°');
  assert.deepEqual(texts(d).map((t) => t.text), ['90', '°']);
});

test('relations and operators use the proper glyphs', () => {
  const l = L('a ≤ 5 × 2 ÷ 3 ≠ 1');
  const s = texts(l).map((t) => t.text);
  for (const g of ['≤', '×', '÷', '≠']) assert.ok(s.includes(g), g);
});

test('every item stays inside the layout box (baseline between 0 and height, x within the width)', () => {
  for (const s of ['1/2 + 3/4 = 5/4', '(2x + 3)/(x - 1) = 5', '2 1/3 - 1/2', '√(16) + x^2', '|x - 3| = 2', '1/(1/2 + 1/3)']) {
    const l = L(s);
    for (const it of l.items) {
      if (it.kind === 'text') {
        assert.ok(it.y >= -0.01 && it.y <= l.height + 0.01, `${s}: ${it.text} y=${it.y} height=${l.height}`);
        assert.ok(it.x >= -0.01 && it.x + textWidth(it.text, it.size) <= l.width + 1, `${s}: ${it.text} x`);
      } else {
        assert.ok(it.x1 >= -0.01 && it.x2 <= l.width + 0.01 && it.y1 >= 0 && it.y1 <= l.height, `${s}: rule`);
      }
    }
  }
});

test('nested fractions shrink at every level', () => {
  const l = L('1/(1/2 + 1/3)');
  const sizes = new Set(texts(l).map((t) => Math.round(t.size)));
  assert.ok(sizes.size >= 2);
});

test('rows align on their first equals sign', () => {
  const rows = ['2x + 3 = 11', 'x = 4', '2x = 8'].map((s) => L(s));
  const {rows: a, width} = alignOnRelation(rows);
  const xs = a.map((r) => r.relX);
  assert.ok(xs.every((x) => x !== null && Math.abs(x - xs[0]!) < 1e-9));
  assert.ok(a.every((r) => r.width === width));
  // the sign glyph really is where relX says
  for (const r of a) {
    const eq = texts(r).find((t) => t.text === '=')!;
    assert.ok(Math.abs(eq.x + textWidth('=', eq.size) / 2 - r.relX!) < 1e-6);
  }
});

test('unreadable text still renders (as written) and reports the problem', () => {
  const l = L('2 ++ ?');
  assert.ok(l.error);
  assert.ok(l.items.length > 0);
});

test('the hand font gets its own measurements', () => {
  assert.ok(textWidth('8', 100, 'hand') !== textWidth('8', 100, 'ui'));
  const h = layoutExpression('1/2', {size: 80, font: 'hand'});
  assert.ok(texts(h).every((t) => t.font === 'hand'));
});

test('colorize recolours by role without touching geometry', () => {
  const l = L('1/2 + 1/3');
  const c = colorize(l, (role) => (role === 'denominator' ? '#f00' : undefined));
  assert.equal(c.items.length, l.items.length);
  c.items.forEach((it, i) => assert.equal(it.color === '#f00', l.roles[i] === 'denominator'));
});

test('a line may start with a relation sign (working that continues a chain)', () => {
  const l = L('= 17/12');
  assert.equal(l.tokenCount, 2);
  assert.equal(l.tokenText[0], '=');
  assert.equal(l.relX !== null, true);
  const [eq] = texts(l);
  assert.equal(eq.text, '=');
  assert.equal(eq.x, 0);
  assert.equal(l.items.filter((i) => i.token === 1).length, 3, 'the fraction is term 1');
  assert.equal(L('≤ 3').tokenCount, 2);
});

test('a signed fraction keeps its plus or minus outside the stacked fraction', () => {
  const l = L('+3/4');
  const t = texts(l);
  assert.equal(t[0].text, '+');
  assert.deepEqual(t.slice(1).map((x) => x.text), ['3', '4']);
});

import {checkExpressions, statementsOf} from './typeset.meta.ts';
test('statementsOf splits only comma/semicolon-joined statements, never numbers or tuples', () => {
  assert.deepEqual(statementsOf('dx = 6, dy = 8'), ['dx = 6', 'dy = 8']);
  assert.deepEqual(statementsOf('x = 1; y = 2'), ['x = 1', 'y = 2']);
  assert.deepEqual(statementsOf('1,00,000 = 100000'), ['1,00,000 = 100000']);
  assert.deepEqual(statementsOf('(3, -2) = P'), ['(3, -2) = P']);
  assert.deepEqual(statementsOf('3/4 + 1/2'), ['3/4 + 1/2']);
});
test('an unreadable line of several statements is still an error, with the fix named', () => {
  const [issue] = checkExpressions(['dx = 6, dy = 8'], 'panels[1].params.lines[0].math');
  assert.equal(issue.level, 'error');
  assert.match(issue.message, /2 separate statements; give each its own line/);
  assert.deepEqual(checkExpressions(['dx = 6'], 'p'), []);
});

test('ordered pairs, intervals, sets and calls read as maths and typeset as one group', () => {
  for (const t of ['P = (4, 3)', 'Q = (-5, 2)', 'M = ((1+4)/2, (2+6)/2)', 'I = [2, 5)', 'A = {1, 2, 3}', 'f(2, 3) = 5', 'M = (2.5, 4)']) {
    assert.deepEqual(checkExpressions([t], 'p'), [], t);
    assert.ok(layoutExpression(t, {size: 60}).width > 0, t);
  }
  assert.ok(checkExpressions(['(4, +)'], 'p').some((i) => /in the group "4, \+"/.test(i.message)), 'every element must still be maths');
});
test('two groups written equal are compared element by element, exactly', () => {
  assert.deepEqual(checkExpressions(['M = ((1+4)/2, (2+6)/2) = (2.5, 4)'], 'p'), []);
  const bad = checkExpressions(['M = ((1+4)/2, (2+6)/2) = (2.5, 5)'], 'p');
  assert.equal(bad.length, 1);
  assert.match(bad[0].message, /is false: value 2 is 4 on one side and 5 on the other/);
  assert.match(checkExpressions(['(1, 2) = (1, 2, 3)'], 'p')[0].message, /2 and 3 values/);
  assert.deepEqual(checkExpressions(['(x, 2) = (3, 2)'], 'p'), [], 'a group with a variable is never judged');
});
