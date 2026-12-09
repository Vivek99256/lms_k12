import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMath } from './parse.mjs';
import { printMath, shape, collectVariables } from './ast.mjs';
import { evaluate } from './eval.mjs';
import { loadVectors, rng, randomExpr } from './helpers.mjs';

const parse = (s) => {
  const r = parseMath(s);
  assert.ok(r.ok, `${s}: ${JSON.stringify(r.errors)}`);
  return r.node;
};

test('parse-error vectors give helpful codes and never throw', () => {
  for (const v of loadVectors('parse-errors.json').vectors) {
    const r = parseMath(v.source);
    assert.equal(r.ok, false, v.id);
    assert.equal(r.errors[0].code, v.expect.code, `${v.id}: ${JSON.stringify(r.errors)}`);
    assert.equal(typeof r.errors[0].message, 'string');
    assert.ok(Number.isInteger(r.errors[0].pos) && r.errors[0].pos >= 0, v.id);
    if (v.expect.pos !== undefined) assert.equal(r.errors[0].pos, v.expect.pos, v.id);
  }
});

test('non-string and hostile input returns errors instead of throwing', () => {
  for (const bad of [undefined, null, 5, {}, [], 'x'.repeat(5000), '('.repeat(500) + '1' + ')'.repeat(500), '-'.repeat(3000), '\u0000', '2 +'.repeat(900)]) {
    const r = parseMath(bad);
    assert.equal(typeof r.ok, 'boolean');
  }
  assert.equal(parseMath('('.repeat(200) + '1' + ')'.repeat(200)).errors[0].code, 'too_deep');
});

test('precedence and associativity', () => {
  assert.deepEqual(shape(parse('1 + 2 × 3')), ['add', ['num', '1'], ['mul', ['num', '2'], ['num', '3']]]);
  assert.deepEqual(shape(parse('-2^2')), ['neg', ['pow', ['num', '2'], ['num', '2']]]);
  assert.deepEqual(shape(parse('2^3^2')), ['pow', ['num', '2'], ['pow', ['num', '3'], ['num', '2']]]);
  assert.deepEqual(shape(parse('10 − 2 − 3')), ['sub', ['sub', ['num', '10'], ['num', '2']], ['num', '3']]);
  assert.deepEqual(shape(parse('-3/4')), ['div', ['neg', ['num', '3']], ['num', '4']]);
  assert.deepEqual(shape(parse('2^-3')), ['pow', ['num', '2'], ['neg', ['num', '3']]]);
});

test('implicit multiplication', () => {
  assert.deepEqual(shape(parse('2x')), ['mul', ['num', '2'], ['var', 'x']]);
  assert.deepEqual(shape(parse('3(x+1)')), ['mul', ['num', '3'], ['group', ['add', ['var', 'x'], ['num', '1']]]]);
  assert.deepEqual(shape(parse('(a)(b)')), ['mul', ['group', ['var', 'a']], ['group', ['var', 'b']]]);
  assert.deepEqual(shape(parse('ab')), ['mul', ['var', 'a'], ['var', 'b']]);
  assert.deepEqual(shape(parse('2x²')), ['mul', ['num', '2'], ['pow', ['var', 'x'], ['num', '2']]]);
  assert.deepEqual(shape(parse('πr²')), ['mul', ['const', 'pi'], ['pow', ['var', 'r'], ['num', '2']]]);
  assert.deepEqual(shape(parse('2√3')), ['mul', ['num', '2'], ['sqrt', ['num', '3']]]);
});

test('implicit multiplication after a division is flagged as ambiguous', () => {
  assert.equal(parseMath('6÷2(1+2)').warnings[0].code, 'ambiguous_division_implicit');
  assert.equal(parseMath('1/2x').warnings.length, 1);
  assert.equal(parseMath('(1/2)x').warnings.length, 0);
  assert.equal(parseMath('2x/3').warnings.length, 0);
});

test('numbers: decimals, vulgar fractions, mixed numbers and percent', () => {
  assert.equal(parse('2.75').value.toString(), '11/4');
  assert.equal(parse('.5').raw, '.5');
  assert.equal(parse('2 1/3').type, 'mixed');
  assert.equal(parse('2½').type, 'mixed');
  assert.equal(parse('2 ½').type, 'mixed');
  assert.equal(parse('½').form, 'vulgar');
  assert.equal(parse('25%').type, 'percent');
  assert.equal(parse('3 / 4').type, 'div');
  // a plain "2 3/4" is a mixed number only when whitespace separates the integer parts
  assert.equal(parse('2 3/4').type, 'mixed');
  assert.deepEqual(shape(parse('2×3/4')), ['div', ['mul', ['num', '2'], ['num', '3']], ['num', '4']]);
});

test('unicode operators and brackets', () => {
  for (const [a, b] of [['5 − 3', '5 - 3'], ['5 – 3', '5 - 3'], ['6 × 7', '6 * 7'], ['6 · 7', '6 * 7'], ['6 ⋅ 7', '6 * 7'], ['8 ÷ 2', '8 ÷ 2'],
    ['[1 + 2]', '(1 + 2)'], ['{1 + 2}', '(1 + 2)'], ['4 ∕ 2', '4 / 2']]) {
    assert.deepEqual(shape(parse(a)).slice(0, 1), shape(parse(b)).slice(0, 1), `${a} vs ${b}`);
  }
  assert.equal(parse('{1 + 2}').bracket, '{');
});

test('variables: Latin, Greek, subscripts', () => {
  assert.deepEqual(collectVariables(parse('x_1 + x₂ + y_12 + α + θ₁')), ['x_1', 'x_2', 'y_12', 'α', 'θ_1']);
  assert.equal(parse('π').type, 'const');
  assert.deepEqual(collectVariables(parse('x²')), ['x']);
  assert.deepEqual(collectVariables(parse('xⁿ')), ['n', 'x']);
});

test('relations and chains', () => {
  for (const [src, op] of [['a = b', '='], ['a ≠ b', '≠'], ['a != b', '≠'], ['a < b', '<'], ['a > b', '>'], ['a ≤ b', '≤'], ['a <= b', '≤'],
    ['a ≥ b', '≥'], ['a >= b', '≥'], ['a ≈ b', '≈'], ['a == b', '=']]) {
    const n = parse(src);
    assert.equal(n.type, 'rel', src);
    assert.equal(n.op, op, src);
  }
  const chain = parse('1 < x ≤ 5');
  assert.equal(chain.type, 'chain');
  assert.deepEqual(chain.ops, ['<', '≤']);
});

test('groups remember the user brackets and positions point into the source', () => {
  const n = parse('2 × (3 + 4)');
  assert.equal(n.right.type, 'group');
  assert.equal(n.right.bracket, '(');
  assert.equal(n.right.start, 4);
  assert.equal(n.right.end, 11);
  assert.equal(n.opStart, 2);
  const src = '|x − 2| + √(y)';
  const t = parse(src);
  assert.equal(src.slice(t.left.start, t.left.end), '|x − 2|');
  assert.equal(src.slice(t.right.start, t.right.end), '√(y)');
});

test('absolute value parses nested and adjacent bars', () => {
  assert.equal(parse('||x| − 1|').type, 'abs');
  assert.equal(parse('|a||b|').type, 'mul');
  // a bar always closes the innermost open bar, so a stray third bar is reported rather than guessed
  assert.equal(parseMath('|x|y|').errors[0].code, 'unclosed_bar');
});

test('printMath is idempotent: print(parse(print(x))) === print(x), and values survive', () => {
  const r = rng(2024);
  let checked = 0;
  for (let i = 0; i < 1500; i += 1) {
    const src = randomExpr(r, 4, true);
    const first = parseMath(src);
    if (!first.ok) continue;
    const printed = printMath(first.node);
    const second = parseMath(printed);
    assert.ok(second.ok, `${src} -> ${printed}: ${JSON.stringify(second.errors)}`);
    assert.equal(printMath(second.node), printed, src);
    const env = { x: '3', y: '-2/5', a: '7', b: '1/3' };
    const v1 = evaluate(first.node, env);
    const v2 = evaluate(second.node, env);
    assert.equal(v1.ok, v2.ok, src);
    if (v1.ok) assert.ok(v1.value.eq(v2.value), `${src} -> ${printed}`);
    else assert.equal(v1.code, v2.code, src);
    checked += 1;
  }
  assert.ok(checked > 1000);
});

test('fuzz: arbitrary characters never throw', () => {
  const r = rng(99);
  const alphabet = '0123456789.+-−×÷*/^()[]{}|=<>≤≥≠≈√%²³½¼xyzabπ_ ,:;!?$@#\t\n';
  for (let i = 0; i < 3000; i += 1) {
    let s = '';
    const n = r.int(30);
    for (let k = 0; k < n; k += 1) s += alphabet[r.int(alphabet.length)];
    const res = parseMath(s);
    assert.equal(typeof res.ok, 'boolean');
    if (res.ok) assert.equal(typeof printMath(res.node), 'string');
    else assert.ok(res.errors.length >= 1 && typeof res.errors[0].code === 'string');
  }
});
