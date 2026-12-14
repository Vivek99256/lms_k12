import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {operandValue, parseOperand, planFractionOp} from '../../../maths-core.ts';
import {labelsSchema} from '../common.ts';
import type {LabelOverrides} from '../labels.ts';
import {buildOperationScript, modelable} from './fraction-script.ts';
import type {StageId} from './fraction-script.ts';

export type FractionOperationParams = {
  /** First fraction as text: `3/4`, `7/4`, `2 1/3`, `-1/2`, `0.25`. */
  a: string;
  b: string;
  op: '+' | '-';
  /** The answer the lesson states (optional). `verify` rejects it if it is not exactly a op b. */
  result?: string;
  /** Finish by writing an improper result as a mixed number. */
  mixedResult?: boolean;
  /** Draw bar models alongside the working (default true; skipped automatically for negatives and very large denominators). */
  showModel?: boolean;
  enter?: At;
  /** Start of each later stage, tied to the narration; missing ones follow on at a natural pace. */
  stageAt?: Partial<Record<Exclude<StageId, 'problem'>, At>>;
  labels?: LabelOverrides;
};

const STAGE_KEYS: Exclude<StageId, 'problem'>[] = ['improper', 'common', 'combine', 'simplify', 'mixed'];
const AT = p.optional(p.at());

export const meta: ComponentMeta<FractionOperationParams> = {
  id: 'maths.fraction_operation',
  version: 1,
  title: 'Fraction addition and subtraction',
  summary: 'Adds or subtracts two fractions (like or unlike denominators, mixed numbers, negatives) step by step: bar models split into equal parts, the common denominator, combining the numerators, simplifying, and an optional mixed-number answer. Every number shown is computed exactly; a wrong stated answer is rejected.',
  intents: ['combine', 'transform', 'derive', 'represent'],
  modes: ['2d'],
  scripts: ['latin', 'devanagari', 'gujarati'],
  cost: 2,
  params: p.obj({
    a: p.math(),
    b: p.math(),
    op: p.str({oneOf: ['+', '-']}),
    result: p.optional(p.math()),
    mixedResult: p.optional(p.bool({default: false})),
    showModel: p.optional(p.bool({default: true})),
    enter: AT,
    stageAt: p.optional(p.obj(Object.fromEntries(STAGE_KEYS.map((k) => [k, AT])))),
    labels: labelsSchema(),
  }),
  examples: [
    {name: 'unlike_add', params: {a: '3/4', b: '2/3', op: '+', result: '17/12', mixedResult: true}, ms: 15000},
    {name: 'unlike_subtract', params: {a: '5/6', b: '1/4', op: '-', result: '7/12'}, ms: 11000},
    {name: 'like_add_simplify', params: {a: '3/8', b: '1/8', op: '+', result: '1/2'}, ms: 9000},
    {name: 'mixed_inputs', params: {a: '2 1/3', b: '1 1/2', op: '+', result: '3 5/6', mixedResult: true}, ms: 17000},
    {name: 'negative_result', params: {a: '1/3', b: '1/2', op: '-', result: '-1/6'}, ms: 9000},
  ],
  verify: (pr) => {
    const out: Issue[] = [];
    const a = parseOperand(pr.a), b = parseOperand(pr.b);
    if (!a) out.push({path: 'a', message: `"${pr.a}" is not a fraction, mixed number or decimal`, level: 'error'});
    if (!b) out.push({path: 'b', message: `"${pr.b}" is not a fraction, mixed number or decimal`, level: 'error'});
    if (pr.op !== '+' && pr.op !== '-') out.push({path: 'op', message: 'op must be + or -', level: 'error'});
    if (!a || !b || (pr.op !== '+' && pr.op !== '-')) return out;
    const plan = planFractionOp(a, b, pr.op);
    if (pr.result !== undefined) {
      const stated = parseOperand(pr.result);
      if (!stated) out.push({path: 'result', message: `"${pr.result}" is not a fraction or mixed number`, level: 'error'});
      else if (!operandValue(stated).eq(plan.exact)) out.push({path: 'result', message: `stated result ${pr.result} is wrong: ${pr.a} ${pr.op} ${pr.b} = ${plan.result.d === 1 ? plan.result.n : `${plan.result.n}/${plan.result.d}`}`, level: 'error'});
    }
    if (pr.mixedResult && !plan.mixed) out.push({path: 'mixedResult', message: 'the result is not an improper fraction, so there is no mixed-number step', level: 'warning'});
    const present = new Set(buildOperationScript(plan, {mixedResult: pr.mixedResult}).map((s) => s.id));
    for (const k of Object.keys(pr.stageAt ?? {})) if (!present.has(k as StageId)) out.push({path: `stageAt.${k}`, message: `this sum has no "${k}" stage, so the time is unused`, level: 'warning'});
    if (pr.showModel !== false && !modelable(plan)) out.push({path: 'showModel', message: 'no bar model is drawn for this sum (negative values, more than 4 wholes or more than 24 equal parts); the working is shown alone', level: 'warning'});
    return out;
  },
  naturalMs: (pr) => {
    const a = parseOperand(pr.a), b = parseOperand(pr.b);
    if (!a || !b) return 6000;
    return buildOperationScript(planFractionOp(a, b, pr.op), {mixedResult: pr.mixedResult}).reduce((t, s) => t + s.ms, 800);
  },
};
