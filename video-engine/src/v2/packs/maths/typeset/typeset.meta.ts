import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {checkClaim, checkTupleEquality, parseExpression, splitOutsideBrackets} from '../../../maths-core.ts';
import {ROLES, layoutExpression, type Role} from './typeset-layout.ts';

export type Highlight = {tokens: number[]; at: At; /** which row of `rows` (default 0) */ row?: number; /** accent index 0..4 */ color?: number};
export type TypesetParams = {
  /** One expression or equation written as text: `3/4 + 2/3 = 17/12`, `2x + 3 = 11`, `2 1/3`, `√(x + 1)`, `₹42,500`, ``5 `kg` ``. */
  expr?: string;
  /** Several lines aligned on their first relation sign (alternative to `expr`). */
  rows?: string[];
  style?: 'type' | 'hand';
  /** Font size in px; default fits the panel. */
  size?: number;
  align?: 'center' | 'left';
  /** Colour parts by role for teaching: accent index per role (0 indigo, 1 teal, 2 amber, 3 green, 4 red). */
  colorBy?: Partial<Record<Role, number>>;
  highlight?: Highlight[];
  enter?: At;
  reveal?: 'tokens' | 'together' | 'none';
  tokenGapMs?: number;
  /** Explicit time for each term (narration-synced), overriding `tokenGapMs`. */
  tokenAt?: At[];
  rowGapMs?: number;
};

export const rowsOf = (pr: {expr?: string; rows?: string[]}): string[] => (pr.rows && pr.rows.length ? pr.rows : pr.expr ? [pr.expr] : []);

/** The statements of a line that joins several with commas or semicolons outside brackets (a decimal or Indian-grouped number such as 1,00,000 is not split); one element when it is a single statement. */
export function statementsOf(text: string): string[] {
  const parts = splitOutsideBrackets(text, true);
  return parts.length > 1 && parts.every((x) => /[=<>≈≠≤≥]/.test(x)) ? parts : [text.trim()];
}

/** Shared checks for any parameter that holds maths text: syntax, and exact falsity of numeric claims. */
export function checkExpressions(exprs: string[], path: string): Issue[] {
  const out: Issue[] = [];
  exprs.forEach((e, i) => {
    const where = exprs.length > 1 || path.endsWith('rows') ? `${path}[${i}]` : path;
    // a row may continue the one above with a leading relation ("= 17/12"), which the layout supports
    const body = e.replace(/^\s*(=|≈|≠|≤|≥|<|>)\s*/, '');
    const parsed = parseExpression(body);
    if (!parsed.ok) {
      const parts = statementsOf(body);
      // Several statements joined by commas ("dx = 6, dy = 8") are the commonest unreadable line: say how to fix it, never guess a split for the author.
      const hint = parts.length > 1 ? ` This looks like ${parts.length} separate statements; give each its own line ("${parts.join('", "')}") instead of joining them with commas.` : '';
      out.push({path: where, message: `cannot read "${e}" as maths: ${parsed.message}.${hint}`.replace(/\.\./g, '.'), level: 'error'});
      return;
    }
    const c = e === body ? checkClaim(e) : {status: 'unknown' as const, reason: ''};
    if (c.status === 'refuted') out.push({path: where, message: `"${e}" is false: ${c.reason}`, level: 'error'});
    const t = e === body ? checkTupleEquality(e) : null;
    if (t) out.push({path: where, message: `"${e}" is false: ${t}`, level: 'error'});
  });
  return out;
}

const COLOR = p.optional(p.int({min: 0, max: 4}));
export const meta: ComponentMeta<TypesetParams> = {
  id: 'maths.typeset',
  version: 1,
  title: 'Typeset maths',
  summary: 'Typesets an expression or equation properly: stacked fractions, mixed numbers, exponents, roots, brackets sized to content, real minus signs. Terms appear one by one with the narration, can be coloured by role (numerator, denominator, operator) and highlighted on cue; rows align on the equals sign. Typed or handwritten.',
  intents: ['represent', 'define', 'emphasise', 'transform'],
  modes: ['2d', 'whiteboard'],
  scripts: ['any'],
  cost: 1,
  params: p.obj({
    expr: p.optional(p.math({description: 'Expression or equation as text. Use ₹ for rupees, `unit` in backticks for units.'})),
    rows: p.optional(p.arr(p.math(), {minItems: 1, maxItems: 8, description: 'Several lines aligned on the first = sign.'})),
    style: p.optional(p.str({oneOf: ['type', 'hand'], default: 'type'})),
    size: p.optional(p.num({min: 24, max: 400})),
    align: p.optional(p.str({oneOf: ['center', 'left'], default: 'center'})),
    colorBy: p.optional(p.obj(Object.fromEntries(ROLES.map((r) => [r, COLOR]))), {description: 'Accent index (0-4) per role.'}),
    highlight: p.optional(p.arr(p.obj({tokens: p.arr(p.int({min: 0}), {minItems: 1}), at: p.at(), row: p.optional(p.int({min: 0})), color: COLOR}))),
    enter: p.optional(p.at()),
    reveal: p.optional(p.str({oneOf: ['tokens', 'together', 'none'], default: 'tokens'})),
    tokenGapMs: p.optional(p.num({min: 0, max: 3000, default: 260})),
    tokenAt: p.optional(p.arr(p.at())),
    rowGapMs: p.optional(p.num({min: 0, max: 6000, default: 700})),
  }),
  examples: [
    {name: 'fraction_sum', params: {expr: '3/4 + 2/3 = 17/12', colorBy: {denominator: 1, numerator: 0}, highlight: [{tokens: [4], at: {ms: 3000}, color: 2}]}, ms: 6000},
    {name: 'aligned_rows', params: {rows: ['2x + 3 = 11', '2x = 11 - 3', '2x = 8', 'x = 4'], colorBy: {variable: 0}}, ms: 7000},
    {name: 'many_forms', params: {rows: ['2 1/3 - 1/2 = 11/6', '√(x + 1)^2 = (x₁ - 3)/(2y)', '₹42,500 + ₹1,500 = ₹44,000', '(1/2 + 1/3)/(1 - 1/6) = 1']}, ms: 8000},
    {name: 'handwritten', params: {expr: '(3x - 1)/2 = 5', style: 'hand'}, ms: 5000},
  ],
  verify: (pr) => {
    const rows = rowsOf(pr);
    if (!rows.length) return [{path: 'expr', message: 'give `expr` or `rows`', level: 'error'}];
    const out = checkExpressions(rows, pr.rows && pr.rows.length ? 'rows' : 'expr');
    rows.forEach((r, i) => {
      const l = layoutExpression(r, {size: 100});
      for (const h of pr.highlight ?? []) {
        if ((h.row ?? 0) !== i) continue;
        for (const t of h.tokens) if (t >= l.tokenCount) out.push({path: `highlight`, message: `term ${t} does not exist in "${r}" (it has ${l.tokenCount} terms, numbered from 0)`, level: 'error'});
      }
    });
    for (const h of pr.highlight ?? []) if ((h.row ?? 0) >= rows.length) out.push({path: 'highlight', message: `row ${h.row} does not exist`, level: 'error'});
    return out;
  },
  naturalMs: (pr) => {
    const rows = rowsOf(pr);
    const per = pr.tokenGapMs ?? 260;
    return rows.reduce((t, r, i) => t + (i === rows.length - 1 ? 0 : pr.rowGapMs ?? 700) + layoutExpression(r, {size: 100}).tokenCount * per, 0) + 600;
  },
};
