// Parameter schema fragments shared by the diagram components. No React.
import {p, type ParamSchema} from '../../../params.ts';

export const pair: ParamSchema = p.arr(p.num(), {minItems: 2, maxItems: 2});
export const colorIdx: ParamSchema = p.optional(p.int({min: 0, max: 9, description: 'Accent colour index (0-4 are distinct; higher wraps).'}));
export const atOpt: ParamSchema = p.optional(p.at({description: 'When this item appears, as a time reference such as {"cue":"name"} or {"ms":1500}. Without it items appear one after another.'}));
export const titleOpt: ParamSchema = p.optional(p.str({maxLength: 120, description: 'Optional heading drawn above the diagram.'}));
