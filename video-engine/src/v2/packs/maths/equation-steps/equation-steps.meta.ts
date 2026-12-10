import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {checkEquationChain, parseExpression} from '../../../maths-core.ts';
import {labelsSchema} from '../common.ts';
import type {LabelOverrides} from '../labels.ts';
import {balanceChain} from './balance-model.ts';
import {solveEquationSteps} from './equation-solver.ts';

export type EqStepParam = {eq: string; /** badge text shown between the previous step and this one, in the scene language */ op?: string};
export type EquationStepsParams = {
  /** A linear equation in one variable; the steps are generated exactly (brackets, fractions, variable on both sides). */
  equation?: string;
  /** Explicit steps instead of `equation`: each must follow from the previous one (checked exactly). */
  steps?: EqStepParam[];
  variable?: string;
  /** Substitute the answer back into the equation (default true; only for generated steps). */
  showCheck?: boolean;
  /** A balance scale beside the steps (only when every step is a non-negative whole number of blocks). */
  balance?: boolean;
  style?: 'type' | 'hand';
  enter?: At;
  /** Time of each step (narration-synced); missing ones follow every `stepGapMs`. */
  stepAt?: At[];
  stepGapMs?: number;
  labels?: LabelOverrides;
};

export const meta: ComponentMeta<EquationStepsParams> = {
  id: 'maths.equation_steps',
  version: 1,
  title: 'Equation steps',
  summary: 'Solves a linear equation one step at a time: each step is typeset, an operation badge says what was done to both sides, the changed terms are highlighted, then the answer is substituted back to check. Steps are generated exactly or supplied and verified for equivalence. Optional balance-scale picture.',
  intents: ['transform', 'derive', 'practice', 'represent'],
  modes: ['2d', 'whiteboard'],
  scripts: ['latin', 'devanagari', 'gujarati'],
  cost: 1,
  params: p.obj({
    equation: p.optional(p.math()),
    steps: p.optional(p.arr(p.obj({eq: p.math(), op: p.optional(p.str())}), {minItems: 2, maxItems: 10})),
    variable: p.optional(p.str({minLength: 1, maxLength: 3})),
    showCheck: p.optional(p.bool({default: true})),
    balance: p.optional(p.bool({default: false})),
    style: p.optional(p.str({oneOf: ['type', 'hand'], default: 'type'})),
    enter: p.optional(p.at()),
    stepAt: p.optional(p.arr(p.at())),
    stepGapMs: p.optional(p.num({min: 800, max: 8000, default: 2600})),
    labels: labelsSchema(),
  }),
  examples: [
    {name: 'two_step', params: {equation: '2x + 3 = 11', balance: true}, ms: 14000},
    {name: 'both_sides', params: {equation: '5x + 2 = 2x + 11'}, ms: 14000},
    {name: 'with_fractions', params: {equation: 'x/2 + 1/3 = 5'}, ms: 15000},
    {name: 'explicit_steps', params: {steps: [{eq: '3(x - 1) = 12'}, {eq: '3x - 3 = 12', op: 'Expand the bracket'}, {eq: '3x = 15', op: 'Add 3 to both sides'}, {eq: 'x = 5', op: 'Divide both sides by 3'}]}, ms: 11000},
  ],
  verify: (pr) => {
    const out: Issue[] = [];
    if (!pr.equation && !(pr.steps && pr.steps.length)) return [{path: 'equation', message: 'give `equation` or `steps`', level: 'error'}];
    if (pr.equation && pr.steps) out.push({path: 'steps', message: '`steps` replaces the generated steps; give only one of `equation` and `steps`', level: 'warning'});
    let chain: string[] = [];
    let variable = pr.variable;
    if (pr.steps && pr.steps.length) {
      chain = pr.steps.map((s) => s.eq);
      chain.forEach((e, i) => { const pe = parseExpression(e); if (!pe.ok) out.push({path: `steps[${i}].eq`, message: `cannot read "${e}": ${pe.message}`, level: 'error'}); });
      if (out.some((i) => i.level === 'error')) return out;
      const res = checkEquationChain(chain, pr.variable);
      res.steps.forEach((s) => {
        if (s.index === 0) return;
        if (s.status === 'refuted') out.push({path: `steps[${s.index}].eq`, message: `step "${s.source}" does not have the same solution as the step before it: ${s.reason}`, level: 'error'});
        else if (s.status === 'unknown') out.push({path: `steps[${s.index}].eq`, message: `could not confirm that "${s.source}" follows from the previous step: ${s.reason}`, level: 'warning'});
      });
      pr.steps.forEach((s, i) => { if (i > 0 && !s.op) out.push({path: `steps[${i}].op`, message: 'no badge text for this step', level: 'warning'}); });
    } else if (pr.equation) {
      const sol = solveEquationSteps(pr.equation, pr.variable);
      if (!sol.ok) return [{path: 'equation', message: `cannot solve: ${sol.message}`, level: 'error'}];
      chain = sol.steps.map((s) => s.eq);
      variable = sol.variable;
    }
    if (pr.balance) {
      const v = variable ?? 'x';
      if (!balanceChain(chain, v)) out.push({path: 'balance', message: 'no balance-scale picture for this equation (negative, fractional or very large amounts); it is left out', level: 'warning'});
    }
    return out;
  },
  naturalMs: (pr) => {
    const n = pr.steps?.length ?? (pr.equation ? (() => { const s = solveEquationSteps(pr.equation!, pr.variable); return s.ok ? s.steps.length + (pr.showCheck === false || !s.check ? 0 : 2) : 4; })() : 4);
    return n * (pr.stepGapMs ?? 2600);
  },
};
