import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {COLOR_NAMES} from '../colors.ts';
import {MARK_KINDS} from '../../../text/hand-shapes.ts';

export type MarkItem = {
  kind: string;
  /** Region to annotate. Units follow `units`. */
  rect?: {x: number; y: number; w: number; h: number};
  /** Arrow: start and end. */
  from?: {x: number; y: number};
  to?: {x: number; y: number};
  side?: 'left' | 'right' | 'top' | 'bottom';
  at?: At;
  color?: string;
  width?: number;
  seed?: number;
  /** Time to draw it. Default depends on its length. */
  ms?: number;
};
export type MarkParams = {
  marks: MarkItem[];
  /** `norm`: coordinates are fractions (0..1) of the panel; `px`: pixels of the panel. Default `norm`. */
  units?: 'norm' | 'px';
  pen?: boolean;
  wobble?: number;
};

const REGION = p.obj({x: p.num(), y: p.num(), w: p.num(), h: p.num()});
const POINT = p.obj({x: p.num(), y: p.num()});

export const meta: ComponentMeta<MarkParams> = {
  id: 'board.mark',
  version: 1,
  title: 'Hand-drawn marks',
  summary: 'Annotation strokes drawn like a pen on cue over other content: underline, double underline, circle, arrow, bracket, brace, tick, cross and box. Give each a region in panel coordinates (or from/to for an arrow). Seeded wobble, pen pressure, a marker tip follows.',
  intents: ['emphasise', 'relate', 'classify', 'compare'],
  modes: ['whiteboard', '2d'],
  scripts: ['any'],
  cost: 1,
  params: p.obj({
    marks: p.arr(p.obj({
      kind: p.str({oneOf: [...MARK_KINDS]}),
      rect: p.optional(REGION),
      from: p.optional(POINT),
      to: p.optional(POINT),
      side: p.optional(p.str({oneOf: ['left', 'right', 'top', 'bottom']})),
      at: p.optional(p.at()),
      color: p.optional(p.str({oneOf: [...COLOR_NAMES]})),
      width: p.optional(p.num({min: 2, max: 20})),
      seed: p.optional(p.int({min: 0, max: 9999})),
      ms: p.optional(p.num({min: 150, max: 6000})),
    }), {minItems: 1, maxItems: 16}),
    units: p.optional(p.str({oneOf: ['norm', 'px'], default: 'norm'})),
    pen: p.optional(p.bool({default: true})),
    wobble: p.optional(p.num({min: 0, max: 2, default: 1})),
  }),
  examples: [
    {
      name: 'annotate',
      params: {
        marks: [
          {kind: 'underline', rect: {x: 0.1, y: 0.2, w: 0.45, h: 0.12}, color: 'blue', at: {ms: 600}},
          {kind: 'circle', rect: {x: 0.62, y: 0.18, w: 0.2, h: 0.14}, color: 'red', at: {ms: 1800}},
          {kind: 'arrow', from: {x: 0.3, y: 0.7}, to: {x: 0.62, y: 0.42}, color: 'green', at: {ms: 3000}},
          {kind: 'box', rect: {x: 0.66, y: 0.55, w: 0.22, h: 0.16}, color: 'teal', at: {ms: 4200}},
          {kind: 'tick', rect: {x: 0.08, y: 0.55, w: 0.1, h: 0.14}, color: 'green', at: {ms: 5200}},
          {kind: 'brace', rect: {x: 0.2, y: 0.5, w: 0.04, h: 0.3}, side: 'left', color: 'ink', at: {ms: 6000}},
        ],
      },
      ms: 8000,
    },
  ],
  verify: (pr): Issue[] => {
    const out: Issue[] = [];
    (pr.marks ?? []).forEach((m, i) => {
      if (m.kind === 'arrow') { if (!m.from || !m.to) out.push({path: `marks[${i}]`, message: 'an arrow needs `from` and `to`', level: 'error'}); }
      else if (!m.rect) out.push({path: `marks[${i}].rect`, message: `a ${m.kind} needs a \`rect\``, level: 'error'});
      if (m.rect && (m.rect.w <= 0 || m.rect.h <= 0)) out.push({path: `marks[${i}].rect`, message: 'must have a positive width and height', level: 'error'});
      const norm = (pr.units ?? 'norm') === 'norm';
      const vals = [m.rect?.x, m.rect?.y, m.rect?.w, m.rect?.h, m.from?.x, m.from?.y, m.to?.x, m.to?.y].filter((v): v is number => v !== undefined);
      if (norm && vals.some((v) => v < -0.2 || v > 1.2)) out.push({path: `marks[${i}]`, message: 'coordinates are far outside 0..1 for units "norm"; did you mean units "px"?', level: 'warning'});
    });
    return out;
  },
  naturalMs: (pr) => 600 + (pr.marks ?? []).length * 900,
};
