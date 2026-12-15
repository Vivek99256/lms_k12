// The worked examples are DERIVED with the exact-rational module, never typed in: every number on screen comes from rational.ts and is asserted.
import {q, add, mul, neg, toString as qs, gcd, eq, type Q} from '../shared-sample/rational';
import {Expr as _E, tq, op, par, fr, plain, type Tok} from './Math';
void _E;

export type Step = {toks: Tok[]; why: string; final?: boolean; text: string};
const must = (cond: boolean, msg: string) => { if (!cond) throw new Error('arithmetic check failed: ' + msg); };
const lcmB = (a: bigint, b: bigint) => (a / gcd(a, b)) * b;
const ints = (v: bigint): Tok => ({t: 'int', v: (v < 0n ? -v : v).toString()});
const sg = (v: bigint): Tok[] => (v < 0n ? [{t: 'sign'}] : []);

/** a/b + c/d, shown as: problem, common denominator, one fraction, answer. */
export function addSteps(a: Q, b: Q): Step[] {
  const L = lcmB(a.d, b.d);
  const an = a.n * (L / a.d), bn = b.n * (L / b.d);
  const sum = add(a, b);
  must(an + bn === sum.n * (L / sum.d), 'sum numerator');
  must(eq(sum, q(an + bn, L)), 'sum equals');
  const pb = (x: Q): Tok[] => (x.n < 0n ? par(tq(x)) : tq(x));
  const withDen = (n: bigint): Tok[] => [...sg(n), fr([ints(n)], L.toString())];
  const answer = sum;
  return [
    {toks: [...tq(a), op('+'), ...pb(b)], why: `Add the two rational numbers.`, text: `${qs(a)} + (${qs(b)})`},
    {toks: [op('='), ...withDen(an), op('+'), ...par(withDen(bn))], why: `LCM of ${a.d} and ${b.d} is ${L}. Rewrite each fraction over ${L}.`, text: ''},
    {toks: [op('='), ...[fr([ints(an), op('+'), ...(bn < 0n ? par([...sg(bn), ints(bn)]) : [ints(bn)])], L.toString())]], why: `Same denominator, so add the numerators: ${an} + (${bn < 0n ? '\u2212' : ''}${bn < 0n ? -bn : bn}) = ${qs(q(an + bn, 1))}.`, text: ''},
    {toks: [op('='), ...tq(answer)], why: gcd(answer.n, answer.d) === 1n ? `${qs(answer)} is in lowest terms: no common factor of ${answer.n < 0n ? -answer.n : answer.n} and ${answer.d}.` : 'Reduce to lowest terms.', final: true, text: qs(answer)},
  ];
}

/** x * (y + z): brackets first, then the product. */
export function mulBracketSteps(x: Q, y: Q, z: Q): Step[] {
  const L = lcmB(y.d, z.d);
  const yn = y.n * (L / y.d), zn = z.n * (L / z.d);
  const inner = add(y, z);
  const prod = mul(x, inner);
  must(eq(inner, q(yn + zn, L)), 'bracket');
  const g = gcd(x.n * inner.n, x.d * inner.d);
  const rawN = x.n * inner.n, rawD = x.d * inner.d; // product before reducing
  must(eq(prod, q(rawN, rawD)), 'product');
  const over = (n: bigint): Tok[] => [...sg(n), fr([ints(n)], L.toString())];
  const out: Step[] = [
    {toks: [...tq(x), op('\u00d7'), ...par([...tq(y), op('+'), ...par(tq(z))], '{')], why: `Work out the bracket first.`, text: ''},
    {toks: [op('='), ...tq(x), op('\u00d7'), ...par([...over(yn), op('+'), ...par(over(zn))], '{')], why: `LCM of ${y.d} and ${z.d} is ${L}. Rewrite both over ${L}.`, text: ''},
    {toks: [op('='), ...tq(x), op('\u00d7'), ...tq(inner)], why: `${yn} + (${zn < 0n ? '\u2212' : ''}${zn < 0n ? -zn : zn}) = ${qs(q(yn + zn, 1))}, so the bracket is ${qs(inner)}.`, text: ''},
  ];
  if (g !== 1n) out.push({toks: [op('='), ...(rawN < 0n ? [{t: 'sign'} as Tok] : []), fr([ints(rawN)], rawD.toString())], why: `${x.n < 0n && inner.n < 0n ? 'Negative \u00d7 negative is positive. ' : ''}Multiply the numerators and the denominators.`, text: ''});
  out.push({toks: [op('='), ...tq(prod)], why: g !== 1n ? `Divide top and bottom by ${g}.` : 'Already in lowest terms.', final: true, text: qs(prod)});
  return out;
}

// ---- the two examples from the brief, checked against the literal expected strings ----
export const EX_ADD = addSteps(q(3, 8), q(-5, 7));
export const EX_MUL = mulBracketSteps(q(-3, 4), q(2, 3), q(-5, 6));
must(qs(add(q(3, 8), q(-5, 7))) === '\u221219/56', '3/8 + (-5/7)');
must(EX_ADD[EX_ADD.length - 1].text === '\u221219/56', 'add answer');
must(EX_MUL[EX_MUL.length - 1].text === '1/8', 'mul answer');
must(qs(neg(q(1, 8))) === '\u22121/8', 'neg');
export {plain};
