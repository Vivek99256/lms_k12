import type {PackMeta} from '../../types.ts';
import {meta as typeset} from './typeset/typeset.meta.ts';
import {meta as fractionModel} from './fraction-model/fraction-model.meta.ts';
import {meta as fractionOperation} from './fraction-operation/fraction-operation.meta.ts';
import {meta as numberLine} from './number-line/number-line.meta.ts';
import {meta as equationSteps} from './equation-steps/equation-steps.meta.ts';
import {meta as workedSteps} from './worked-steps/worked-steps.meta.ts';

// Component metadata is added here by the pack's owner (one `ComponentMeta` per component, defined in its own `*.meta.ts`).
const meta: PackMeta = {
  id: 'maths',
  title: 'Maths',
  summary: 'Exact maths on screen: typeset expressions with stacked fractions, number lines, fraction models, worked steps. Uses the shared exact-arithmetic core, so a number on screen is a number that was computed.',
  guidance: "Use this pack whenever a number, fraction, equation or worked calculation must be shown correctly; every figure is computed or checked by exact arithmetic, so give real values, never rounded ones. maths.typeset: one expression or a few aligned lines (fractions, mixed numbers, powers, roots, brackets, rupee amounts, units in backticks); use it for any maths that is the subject of a beat, with colour and highlights on cue. Do not use it for sentences of ordinary words (use plain text) or for graphs. maths.number_line: where numbers sit, jumps for add/subtract, distances, intervals, and zooming between whole numbers to show fractions or decimals; a stated jump label must be the true difference. Not for graphing functions or for data axes (use the diagrams pack). maths.fraction_model: a fraction as a bar, circle or grid, or two fractions compared or shown equivalent; one concept per scene. Not for arithmetic (use fraction_operation). maths.fraction_operation: adding or subtracting two fractions or mixed numbers through the full method (common denominator, combine, simplify, mixed form), with bar models when the sum is small and positive. It does not multiply or divide fractions; show those with typeset rows or worked_steps. maths.equation_steps: solving a linear equation in one variable (brackets, fractions, variable on both sides) one operation at a time, with a check by substitution and an optional balance scale for small whole numbers; supply steps only when the teacher's own route differs, and they are checked for equivalence. Not for quadratics, systems or inequalities. maths.worked_steps: any other worked solution as lines revealed on cue (percentages, areas, word problems, chains of equal expressions starting a line with =), each with an optional because note; use it when the working is a short story rather than one equation. Labels follow the scene language (English, Hindi, Gujarati); override the wording through labels when the narration uses different words. Keep one idea per scene and let the narration drive timing through at references.",
  components: [typeset, fractionModel, fractionOperation, numberLine, equationSteps, workedSteps],
};
export default meta;
