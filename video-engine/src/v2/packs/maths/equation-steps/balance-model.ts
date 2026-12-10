// What a balance scale shows for a linear equation: each side is `x` blocks plus unit blocks. Only equations whose sides are non-negative whole
// numbers of blocks have a picture (a negative amount of weight does not exist on a scale).
import {linearForm, parseExpression} from '../../../maths-core.ts';

export type Pan = {x: number; ones: number};
export type BalanceState = {left: Pan; right: Pan};
export const MAX_BLOCKS = 20;

export function balanceState(eq: string, variable: string): BalanceState | null {
  const p = parseExpression(eq);
  if (!p.ok || p.node.type !== 'rel' || p.node.op !== '=') return null;
  const L = linearForm(p.node.left, variable), R = linearForm(p.node.right, variable);
  if (!L || !R) return null;
  const pan = (a: typeof L.a, b: typeof L.b): Pan | null => {
    if (!a.isInteger() || !b.isInteger() || a.sign() < 0 || b.sign() < 0) return null;
    const x = Number(a.num), ones = Number(b.num);
    return x > MAX_BLOCKS || ones > MAX_BLOCKS ? null : {x, ones};
  };
  const l = pan(L.a, L.b), r = pan(R.a, R.b);
  return l && r ? {left: l, right: r} : null;
}

/** States for a whole chain, or null when any step has no picture. */
export function balanceChain(eqs: string[], variable: string): BalanceState[] | null {
  const out: BalanceState[] = [];
  for (const e of eqs) { const s = balanceState(e, variable); if (!s) return null; out.push(s); }
  return out;
}
