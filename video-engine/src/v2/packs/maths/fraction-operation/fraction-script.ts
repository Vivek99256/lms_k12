// The teaching script of a fraction sum or difference, as data: which stages are needed (convert mixed numbers, common denominator, combine, simplify,
// mixed result), the working line to show at each and the caption for it. Every number comes from `planFractionOp` (exact core), never typed in.
import {fracText, operandText, planFractionOp, type FractionOpPlan, type Frac, type Operand} from '../../../maths-core.ts';
import type {LabelKey} from '../labels.ts';

export type StageId = 'problem' | 'improper' | 'common' | 'combine' | 'simplify' | 'mixed';
export type OpStage = {
  id: StageId;
  /** Working line in the typeset notation (`= 9/12 + 8/12`). */
  row: string;
  caption: LabelKey;
  vars: Record<string, string | number>;
  /** Default length of the stage in ms (a planner budgets scene time from the sum). */
  ms: number;
  /** Term numbers of `row` that stand for the first and second operand (to colour them like their models), or null. */
  operandTokens: [number, number] | null;
};

const wrap = (s: string) => (s.startsWith('-') ? `(${s})` : s);
const sym = (op: '+' | '-') => op;

/** Signed numerator expression `(9 + 8)` or `(9 - 17)` for the combine row. */
function numeratorSum(plan: FractionOpPlan): string {
  const a = plan.aConv.n, b = plan.bConv.n;
  const left = String(a);
  const right = b < 0 ? `(${b})` : String(b);
  return `(${left} ${sym(plan.op)} ${right})`;
}

export function mixedText(m: NonNullable<FractionOpPlan['mixed']>): string { return `${m.neg ? '-' : ''}${m.whole} ${m.n}/${m.d}`; }

export function buildOperationScript(plan: FractionOpPlan, opts: {mixedResult?: boolean} = {}): OpStage[] {
  const stages: OpStage[] = [];
  const pair = (x: Frac, y: Frac) => `${fracText(x)} ${plan.op} ${wrap(fracText(y))}`;
  stages.push({id: 'problem', row: `${operandText(plan.a)} ${plan.op} ${wrap(operandText(plan.b))}`, caption: 'result', vars: {}, ms: 2400, operandTokens: [0, 2]});
  if (plan.hasMixedInput) stages.push({id: 'improper', row: `= ${pair(plan.aImp, plan.bImp)}`, caption: 'improper', vars: {}, ms: 2400, operandTokens: [1, 3]});
  if (!plan.sameDenominator) stages.push({id: 'common', row: `= ${pair(plan.aConv, plan.bConv)}`, caption: 'commonDenominator', vars: {lcd: plan.lcd, ka: plan.ka, kb: plan.kb}, ms: 3400, operandTokens: [1, 3]});
  const numerators = numeratorSum(plan);
  stages.push({
    id: 'combine', row: `= ${numerators}/${plan.lcd} = ${fracText(plan.combined)}`,
    caption: plan.op === '+' ? 'addNumerators' : 'subtractNumerators', vars: {}, ms: 3000, operandTokens: null,
  });
  if (plan.simplifyBy > 1) stages.push({id: 'simplify', row: `= ${fracText(plan.result)}`, caption: 'simplify', vars: {g: plan.simplifyBy}, ms: 2600, operandTokens: null});
  if (opts.mixedResult && plan.mixed) stages.push({id: 'mixed', row: `= ${mixedText(plan.mixed)}`, caption: 'asMixed', vars: {}, ms: 2400, operandTokens: null});
  return stages;
}

/** Whether pictures can show this sum: all values and the result non-negative and within a few wholes. */
export function modelable(plan: FractionOpPlan): boolean {
  const neg = plan.a.neg || plan.b.neg || plan.result.n < 0;
  const wholes = Math.ceil(Math.max(plan.aImp.n / plan.aImp.d, plan.bImp.n / plan.bImp.d, plan.result.n / plan.result.d, 1));
  return !neg && wholes <= 4 && plan.lcd <= 24;
}

export const planFrom = (a: Operand, b: Operand, op: '+' | '-') => planFractionOp(a, b, op);
