import type {Pack} from '../../types.ts';
import meta from './meta.ts';
import {Typeset} from './typeset/typeset.tsx';
import {FractionModel} from './fraction-model/fraction-model.tsx';
import {FractionOperation} from './fraction-operation/fraction-operation.tsx';
import {NumberLine} from './number-line/number-line.tsx';
import {EquationSteps} from './equation-steps/equation-steps.tsx';
import {WorkedSteps} from './worked-steps/worked-steps.tsx';

// Pairs each component's metadata (meta.ts) with its React renderer.
const RENDERERS: Record<string, Pack['components'][number]['render']> = {
  'maths.typeset': Typeset,
  'maths.fraction_model': FractionModel,
  'maths.fraction_operation': FractionOperation,
  'maths.number_line': NumberLine,
  'maths.equation_steps': EquationSteps,
  'maths.worked_steps': WorkedSteps,
};
const pack: Pack = {...meta, components: meta.components.map((c) => ({...c, render: RENDERERS[c.id]}))};
export default pack;
