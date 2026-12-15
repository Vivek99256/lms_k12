import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {checkClaim, parseExpression} from '../../../maths-core.ts';
import {labelsSchema} from '../common.ts';
import type {LabelOverrides} from '../labels.ts';
import {checkExpressions} from '../typeset/typeset.meta.ts';

export type WorkedLine = {
  /** A line of working as maths. A line that starts with "=" continues the line above ("= 5/4"). */
  math?: string;
  /** A line of plain words instead (a statement, a conclusion). Exactly one of `math` and `text`. */
  text?: string;
  /** Why this line follows from the one above, shown beside (wide) or under (narrow) the line. */
  because?: string;
  at?: At;
  /** Emphasise this line (the answer). */
  result?: boolean;
};
export type WorkedStepsParams = {
  /** The question or heading, shown first in words. */
  title?: string;
  lines: WorkedLine[];
  style?: 'type' | 'hand';
  enter?: At;
  /** Gap between lines when a line has no `at` (ms). */
  lineGapMs?: number;
  labels?: LabelOverrides;
};

const rhsOf = (s: string): string => { const i = s.lastIndexOf('='); return (i >= 0 ? s.slice(i + 1) : s).trim(); };
const startsWithRelation = (s: string): boolean => /^\s*=/.test(s);

export const meta: ComponentMeta<WorkedStepsParams> = {
  id: 'maths.worked_steps',
  version: 1,
  title: 'Worked steps',
  summary: 'A worked solution as a column of lines that appear on cue: maths (typeset, chained on the equals sign) or plain sentences, each with an optional "because" note. The newest line is marked; earlier lines soften. Numeric claims and "= ..." continuations are checked exactly.',
  intents: ['derive', 'transform', 'practice'],
  modes: ['2d', 'whiteboard'],
  scripts: ['latin', 'devanagari', 'gujarati'],
  cost: 1,
  params: p.obj({
    title: p.optional(p.str({maxLength: 160})),
    lines: p.arr(p.obj({
      math: p.optional(p.math()),
      text: p.optional(p.str({maxLength: 200})),
      because: p.optional(p.str({maxLength: 160})),
      at: p.optional(p.at()),
      result: p.optional(p.bool()),
    }), {minItems: 1, maxItems: 10}),
    style: p.optional(p.str({oneOf: ['type', 'hand'], default: 'type'})),
    enter: p.optional(p.at()),
    lineGapMs: p.optional(p.num({min: 800, max: 8000, default: 2400})),
    labels: labelsSchema(),
  }),
  examples: [
    {name: 'fraction_chain', params: {title: 'Add 3/4 and 1/6', lines: [
      {math: '3/4 + 1/6', because: 'The denominators are different'},
      {math: '= 9/12 + 2/12', because: 'Both become twelfths: 3/4 = 9/12 and 1/6 = 2/12'},
      {math: '= 11/12', because: 'Add the numerators, keep the denominator', result: true},
    ]}, ms: 11000},
    {name: 'percent_problem', params: {title: 'A shirt costs ₹800. It is sold at 15% off.', lines: [
      {text: 'The discount is 15% of ₹800'},
      {math: '15/100 × 800 = 120', because: 'A percentage is a fraction out of 100'},
      {math: '800 − 120 = 680', because: 'Take the discount off the price'},
      {text: 'The sale price is ₹680', result: true},
    ]}, ms: 13000},
    {name: 'handwritten', params: {style: 'hand', lines: [
      {math: '2(3 + 4)'}, {math: '= 2 × 7', because: 'Brackets first'}, {math: '= 14', result: true},
    ]}, ms: 9000},
  ],
  verify: (pr) => {
    const out: Issue[] = [];
    pr.lines.forEach((l, i) => {
      const where = `lines[${i}]`;
      if (!!l.math === !!l.text) { out.push({path: where, message: 'give exactly one of `math` and `text`', level: 'error'}); return; }
      if (l.math) out.push(...checkExpressions([l.math], `${where}.math`));
    });
    // A line that begins with "=" must equal the right-hand side of the maths line above it.
    let prev: string | null = null;
    pr.lines.forEach((l, i) => {
      if (!l.math) return;
      if (startsWithRelation(l.math)) {
        if (prev === null) out.push({path: `lines[${i}].math`, message: 'a line starting with "=" needs a maths line above it', level: 'error'});
        else {
          const rest = l.math.replace(/^\s*=\s*/, '');
          if (parseExpression(rest).ok && parseExpression(prev).ok) {
            const c = checkClaim(`${prev} = ${rest}`);
            if (c.status === 'refuted') out.push({path: `lines[${i}].math`, message: `"= ${rest}" is not equal to "${prev}": ${c.reason}`, level: 'error'});
          }
        }
      }
      prev = rhsOf(l.math);
    });
    return out;
  },
  naturalMs: (pr) => (pr.lines.length + (pr.title ? 1 : 0)) * (pr.lineGapMs ?? 2400),
};
