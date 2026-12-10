import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {COLOR_NAMES} from '../colors.ts';
import {MARK_KINDS} from '../../../text/hand-shapes.ts';
import {naturalWriteMsText} from '../../../text/pace.ts';

export type WriteMark = {kind: string; line: number; from?: number; to?: number; at?: At; color?: string; width?: number};
export type WriteParams = {
  /** The lines written on the board, top to bottom. Wrapped to the panel width. */
  lines: {text: string; scale?: number; color?: string; at?: At}[];
  align?: 'start' | 'center';
  valign?: 'top' | 'middle';
  font?: 'hand' | 'ui';
  /** Largest size in px at 1080p; the text is shrunk to fit. Default 96. */
  maxSize?: number;
  minSize?: number;
  /** Characters per second at natural pace. Default 7. */
  cps?: number;
  /** Total writing time in ms (overrides the natural pace). */
  durationMs?: number;
  /** When writing starts. Default shortly after the panel appears. */
  start?: At;
  pen?: boolean;
  marks?: WriteMark[];
  seed?: number;
};

export const writeTexts = (pr: WriteParams) => (pr.lines ?? []).map((l) => l.text);

export const meta: ComponentMeta<WriteParams> = {
  id: 'board.write',
  version: 1,
  title: 'Handwriting',
  summary: 'Writes text on the board by hand, stroke by stroke in teacher order, with a marker tip following the writing. English, Hindi and Gujarati (and mixed lines) shape correctly; the finished text is exactly the typeset glyphs. Lines wrap to the panel, shrink to fit, and can be underlined, circled or boxed by word.',
  intents: ['define', 'derive', 'sequence', 'emphasise', 'practice', 'transform'],
  modes: ['whiteboard'],
  scripts: ['latin', 'devanagari', 'gujarati'],
  cost: 1,
  params: p.obj({
    lines: p.arr(p.obj({
      text: p.str({minLength: 1, maxLength: 400, description: 'What to write. May mix English, Hindi and Gujarati.'}),
      scale: p.optional(p.num({min: 0.5, max: 2, description: 'Size relative to the other lines (a heading is about 1.3).'})),
      color: p.optional(p.str({oneOf: [...COLOR_NAMES]})),
      at: p.optional(p.at({description: 'Start this line (and the lines after it) at this cue instead of straight after the previous line.'})),
    }), {minItems: 1, maxItems: 12}),
    align: p.optional(p.str({oneOf: ['start', 'center'], default: 'start'})),
    valign: p.optional(p.str({oneOf: ['top', 'middle'], default: 'middle'})),
    font: p.optional(p.str({oneOf: ['hand', 'ui'], default: 'hand', description: 'Handwriting face or the clean interface face.'})),
    maxSize: p.optional(p.num({min: 24, max: 200, default: 96})),
    minSize: p.optional(p.num({min: 12, max: 96, default: 32})),
    cps: p.optional(p.num({min: 1, max: 20, default: 7, description: 'Characters per second at natural pace.'})),
    durationMs: p.optional(p.num({min: 300, max: 60000, description: 'Total writing time; use it to finish with a narration cue.'})),
    start: p.optional(p.at()),
    pen: p.optional(p.bool({default: true})),
    marks: p.optional(p.arr(p.obj({
      kind: p.str({oneOf: MARK_KINDS.filter((k) => k !== 'arrow')}),
      line: p.int({min: 0, description: 'Index of the line in `lines`.'}),
      from: p.optional(p.int({min: 0, description: 'First word (0-based) of the line to mark. Default: the whole line.'})),
      to: p.optional(p.int({min: 0})),
      at: p.optional(p.at()),
      color: p.optional(p.str({oneOf: [...COLOR_NAMES]})),
      width: p.optional(p.num({min: 2, max: 20})),
    }), {maxItems: 12})),
    seed: p.optional(p.int({min: 0, max: 9999})),
  }),
  examples: [
    {
      name: 'definition',
      params: {
        lines: [{text: 'Rational numbers', scale: 1.3, color: 'blue'}, {text: 'A number that can be written as p/q'}, {text: 'where q is not zero.'}],
        marks: [{kind: 'underline', line: 0}, {kind: 'circle', line: 1, from: 7, to: 7, color: 'red'}],
      },
      ms: 9000,
    },
    {name: 'hindi', params: {lines: [{text: 'परिमेय संख्याएँ', scale: 1.3, color: 'blue'}, {text: 'क्षेत्रफल, ज्ञान, श्रम और त्रिभुज'}, {text: 'हर शून्य नहीं होना चाहिए।'}], marks: [{kind: 'underline', line: 0}]}, ms: 10000},
    {name: 'gujarati', params: {lines: [{text: 'પરિમેય સંખ્યાઓ', scale: 1.3, color: 'blue'}, {text: 'ક્ષેત્રફળ, જ્ઞાન, શ્રમ અને ત્રિકોણ'}, {text: 'છેદ શૂન્ય ન હોવો જોઈએ.'}], marks: [{kind: 'underline', line: 0}]}, ms: 10000},
    {name: 'mixed_maths', params: {lines: [{text: 'x + 5 = 12'}, {text: 'x = 12 − 5 = 7'}, {text: 'જવાબ: x = 7', color: 'green'}], align: 'start'}, ms: 8000},
  ],
  verify: (pr): Issue[] => {
    const out: Issue[] = [];
    const n = (pr.lines ?? []).length;
    (pr.lines ?? []).forEach((l, i) => { if (!l.text || !l.text.trim()) out.push({path: `lines[${i}].text`, message: 'is empty', level: 'error'}); });
    (pr.marks ?? []).forEach((m, i) => {
      if (m.line >= n) out.push({path: `marks[${i}].line`, message: `refers to line ${m.line} but there are only ${n} lines`, level: 'error'});
      else if (m.from !== undefined || m.to !== undefined) {
        const words = (pr.lines[m.line].text ?? '').split(/\s+/).filter(Boolean).length;
        if ((m.from ?? 0) >= words || (m.to ?? m.from ?? 0) >= words) out.push({path: `marks[${i}]`, message: `word range is outside the ${words} words of line ${m.line}`, level: 'warning'});
        if (m.to !== undefined && m.from !== undefined && m.to < m.from) out.push({path: `marks[${i}]`, message: '`to` is before `from`', level: 'error'});
      }
    });
    const total = writeTexts(pr).join('').length;
    if (total > 600) out.push({path: 'lines', message: `${total} characters is a lot for one board: the text will be small`, level: 'warning'});
    return out;
  },
  naturalMs: (pr) => (pr.durationMs ?? naturalWriteMsText(writeTexts(pr), pr.cps ?? 7)) + 900 + ((pr.marks ?? []).length ? 700 : 0),
};
