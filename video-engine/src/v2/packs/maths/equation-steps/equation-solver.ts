// Step-by-step solution of a linear equation in one variable, computed exactly (rational coefficients, fractions and brackets allowed). The steps follow
// the textbook sequence: expand and collect, clear fractions, gather the variable on one side, move the constant, divide, then substitute to check.
// Every row is an equation that has the same solution as the one before; `checkEquationChain` (the core) can confirm that independently.
import {Rational, evaluateExact, linearForm, parseExpression, type MathNode} from '../../../maths-core.ts';
import type {LabelKey} from '../labels.ts';
import {lcm} from '../../../maths-core.ts';

export type OpKind = 'add' | 'subtract' | 'multiply' | 'divide' | 'expand' | 'collect' | 'clear';
export type EqOp = {kind: OpKind; /** the amount written in plain maths text (`3`, `2x`, `1/2`) */ amount?: string};
export type EqStep = {eq: string; op: EqOp | null};
export type EqSolution =
  | {ok: true; variable: string; steps: EqStep[]; status: 'unique' | 'none' | 'all'; value: Rational | null; check: {substituted: string; result: string; holds: boolean} | null}
  | {ok: false; message: string};

/** The label and its placeholders for an operation badge. */
export function opLabel(op: EqOp): {key: LabelKey; vars: Record<string, string>} {
  const x = op.amount ?? '';
  switch (op.kind) {
    case 'add': return {key: 'addBoth', vars: {x}};
    case 'subtract': return {key: 'subtractBoth', vars: {x}};
    case 'multiply': return {key: 'multiplyBoth', vars: {x}};
    case 'divide': return {key: 'divideBoth', vars: {x}};
    case 'expand': return {key: 'expand', vars: {}};
    case 'collect': return {key: 'simplifyBoth', vars: {}};
    case 'clear': return {key: 'clearFractions', vars: {x}};
  }
}

const ratText = (r: Rational) => r.toString();
const abs = (r: Rational) => r.abs();

/** `3x`, `x`, `-x`, `x/2`, `3x/4` for coefficient a of variable v (a != 0). */
export function termText(a: Rational, v: string): string {
  const neg = a.sign() < 0;
  const m = abs(a);
  const body = m.isInteger() ? (m.num === 1n ? v : `${m.num}${v}`) : m.num === 1n ? `${v}/${m.den}` : `${m.num}${v}/${m.den}`;
  return (neg ? '-' : '') + body;
}

/** One side `a v + b` as text. */
export function sideText(a: Rational, b: Rational, v: string): string {
  const parts: string[] = [];
  if (!a.isZero()) parts.push(termText(a, v));
  if (!b.isZero() || parts.length === 0) {
    if (parts.length === 0) parts.push(ratText(b));
    else parts.push(`${b.sign() < 0 ? '-' : '+'} ${ratText(abs(b))}`);
  }
  return parts.length === 2 ? `${parts[0]} ${parts[1]}` : parts[0];
}

const squash = (s: string) => s.replace(/\s+/g, '').replace(/[−–]/g, '-');

function variablesOf(node: MathNode, out: Set<string> = new Set()): Set<string> {
  switch (node.type) {
    case 'var': out.add(node.name + (node.sub ? '_' + node.sub : '')); break;
    case 'neg': case 'pos': case 'sqrt': case 'abs': case 'percent': case 'group': variablesOf(node.arg, out); break;
    case 'add': case 'sub': case 'pow': case 'mul': case 'div': case 'rel': variablesOf(node.left, out); variablesOf(node.right, out); break;
    case 'chain': node.operands.forEach((o) => variablesOf(o, out)); break;
    default: break;
  }
  return out;
}

const hasBrackets = (n: MathNode): boolean => {
  switch (n.type) {
    case 'group': return true;
    case 'neg': case 'pos': case 'percent': return hasBrackets(n.arg);
    case 'add': case 'sub': case 'mul': case 'div': case 'rel': return hasBrackets(n.left) || hasBrackets(n.right);
    default: return false;
  }
};

/** Substitute a value for the variable by text: `2x + 3 = 11` with 4 gives `2(4) + 3 = 11`. */
function substituteText(source: string, node: MathNode, v: string, value: Rational): string | null {
  const spans: {start: number; end: number}[] = [];
  const walk = (n: MathNode) => {
    switch (n.type) {
      case 'var': if (n.name + (n.sub ? '_' + n.sub : '') === v) spans.push({start: n.start, end: n.end}); break;
      case 'neg': case 'pos': case 'sqrt': case 'abs': case 'percent': case 'group': walk(n.arg); break;
      case 'add': case 'sub': case 'pow': case 'mul': case 'div': case 'rel': walk(n.left); walk(n.right); break;
      default: break;
    }
  };
  walk(node);
  if (!spans.length) return null;
  const val = `(${ratText(value)})`;
  let out = source;
  for (const s of spans.sort((a, b) => b.start - a.start)) out = out.slice(0, s.start) + val + out.slice(s.end);
  return out;
}

/** Solve `equation` (one `=` between two linear sides) in `variable` (default: the only variable). Never throws. */
export function solveEquationSteps(equation: string, variable?: string): EqSolution {
  const parsed = parseExpression(equation);
  if (!parsed.ok) return {ok: false, message: parsed.message};
  const node = parsed.node;
  if (node.type !== 'rel' || node.op !== '=') return {ok: false, message: 'needs an equation with one = sign'};
  const vars = [...variablesOf(node)];
  const v = variable ?? vars[0];
  if (!v || vars.length !== 1 || (variable && !vars.includes(variable))) return {ok: false, message: vars.length > 1 ? 'more than one variable; say which to solve for' : 'no variable to solve for'};
  const L = linearForm(node.left, v), R = linearForm(node.right, v);
  if (!L || !R) return {ok: false, message: 'the equation is not linear in ' + v};
  let a1 = L.a, b1 = L.b, a2 = R.a, b2 = R.b;
  const steps: EqStep[] = [{eq: equation.trim(), op: null}];
  const push = (op: EqOp) => steps.push({eq: `${sideText(a1, b1, v)} = ${sideText(a2, b2, v)}`, op});

  // 1. brackets and like terms
  const canonical = `${sideText(a1, b1, v)} = ${sideText(a2, b2, v)}`;
  if (squash(canonical) !== squash(equation)) push({kind: hasBrackets(node) ? 'expand' : 'collect'});

  // 2. clear fractions
  const dens = [a1, b1, a2, b2].map((r) => Number(r.den));
  const L0 = dens.reduce((acc, d) => lcm(acc, d), 1);
  if (L0 > 1) {
    const k = Rational.of(L0);
    a1 = a1.mul(k); b1 = b1.mul(k); a2 = a2.mul(k); b2 = b2.mul(k);
    push({kind: 'clear', amount: String(L0)});
  }

  // 3. gather the variable on the side where its coefficient stays positive
  let varLeft = true;
  if (!a1.isZero() && !a2.isZero()) {
    if (a1.gte(a2)) {
      push2(steps, v, a1 = a1.sub(a2), b1, Rational.of(0), b2, {kind: 'subtract', amount: termText(a2, v)});
      a2 = Rational.of(0);
    } else {
      push2(steps, v, Rational.of(0), b1, a2 = a2.sub(a1), b2, {kind: 'subtract', amount: termText(a1, v)});
      a1 = Rational.of(0);
      varLeft = false;
    }
  } else if (a1.isZero() && !a2.isZero()) varLeft = false;

  // an equation whose variable cancelled is true for every value or for none
  if (a1.isZero() && a2.isZero()) {
    const holds = b1.eq(b2);
    if (steps[steps.length - 1].eq !== `${ratText(b1)} = ${ratText(b2)}`) steps.push({eq: `${ratText(b1)} = ${ratText(b2)}`, op: null});
    return {ok: true, variable: v, steps, status: holds ? 'all' : 'none', value: null, check: null};
  }

  // 4. move the constant off the variable's side
  const constSide = varLeft ? b1 : b2;
  if (!constSide.isZero()) {
    const amt = ratText(abs(constSide));
    const kind: OpKind = constSide.sign() > 0 ? 'subtract' : 'add';
    if (varLeft) { b2 = b2.sub(b1); b1 = Rational.of(0); } else { b1 = b1.sub(b2); b2 = Rational.of(0); }
    steps.push({eq: `${sideText(a1, b1, v)} = ${sideText(a2, b2, v)}`, op: {kind, amount: amt}});
  }

  // 5. divide by the coefficient
  const coef = varLeft ? a1 : a2;
  const other = varLeft ? b2 : b1;
  const value = other.div(coef);
  if (!coef.eq(Rational.of(1))) {
    const dividedEq = varLeft ? `${v} = ${ratText(value)}` : `${ratText(value)} = ${v}`;
    steps.push({eq: dividedEq, op: {kind: 'divide', amount: ratText(coef)}});
  }
  const last = steps[steps.length - 1].eq;
  if (last !== `${v} = ${ratText(value)}`) steps.push({eq: `${v} = ${ratText(value)}`, op: null});

  // 6. substitute into the original equation
  let check: {substituted: string; result: string; holds: boolean} | null = null;
  if (!Object.keys(parsed.slots).length) {
    const subst = substituteText(equation, node, v, value);
    if (subst) {
      const m = subst.split('=');
      if (m.length === 2) {
        const lv = evaluateExact(m[0]), rv = evaluateExact(m[1]);
        if (lv && rv) check = {substituted: subst.trim(), result: `${ratText(lv)} = ${ratText(rv)}`, holds: lv.eq(rv)};
      }
    }
  }
  return {ok: true, variable: v, steps, status: 'unique', value, check};
}

function push2(steps: EqStep[], v: string, na1: Rational, nb1: Rational, na2: Rational, nb2: Rational, op: EqOp) {
  steps.push({eq: `${sideText(na1, nb1, v)} = ${sideText(na2, nb2, v)}`, op});
}
