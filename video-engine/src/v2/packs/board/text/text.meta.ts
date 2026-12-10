import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {COLOR_NAMES} from '../colors.ts';

export type TextParams = {
  heading?: string;
  /** Paragraphs of body text. */
  body?: string[];
  /** Definition style: the term (large, coloured) and its meaning. Replaces `heading`/`body` when set. */
  term?: string;
  meaning?: string;
  align?: 'start' | 'center';
  valign?: 'top' | 'middle';
  /** Largest body size in px at 1080p. Default 56; text shrinks to fit. */
  maxSize?: number;
  /** Colour of the heading or term. */
  color?: string;
  /** Highlight the word being spoken (needs word timings from the narration). `sentence` limits it to one sentence; `offset` is the display token of the first body word. */
  follow?: {sentence?: number; offset?: number; color?: string};
  /** Highlighter sweeps over body words on cue. `paragraph` is the 0-based body paragraph; `from`/`to` are word indices in it. */
  highlights?: {at: At; from: number; to?: number; paragraph?: number; color?: string; ms?: number}[];
  enter?: At;
  /** Words appear one after another. Default `words`. */
  reveal?: 'words' | 'none';
  revealMs?: number;
};

export const bodyOf = (pr: TextParams): string[] => (pr.term !== undefined ? (pr.meaning ? [pr.meaning] : []) : pr.body ?? []);
export const headOf = (pr: TextParams): string | undefined => (pr.term !== undefined ? pr.term : pr.heading);

export const meta: ComponentMeta<TextParams> = {
  id: 'board.text',
  version: 1,
  title: 'Typeset text',
  summary: 'A clean, large text block: heading plus paragraphs, or a term with its meaning. Correct Hindi and Gujarati shaping, line breaks that never split a letter cluster, auto-fit, words appear in turn, and word highlights follow the narration (the spoken word) or fire on cues.',
  intents: ['define', 'emphasise', 'sequence', 'derive'],
  modes: ['2d', 'whiteboard'],
  scripts: ['latin', 'devanagari', 'gujarati'],
  cost: 1,
  params: p.obj({
    heading: p.optional(p.str({maxLength: 160})),
    body: p.optional(p.arr(p.str({minLength: 1, maxLength: 700}), {maxItems: 6})),
    term: p.optional(p.str({maxLength: 120, description: 'Definition style: the word being defined.'})),
    meaning: p.optional(p.str({maxLength: 700})),
    align: p.optional(p.str({oneOf: ['start', 'center'], default: 'start'})),
    valign: p.optional(p.str({oneOf: ['top', 'middle'], default: 'middle'})),
    maxSize: p.optional(p.num({min: 32, max: 120, default: 56})),
    color: p.optional(p.str({oneOf: [...COLOR_NAMES]})),
    follow: p.optional(p.obj({sentence: p.optional(p.int({min: 0})), offset: p.optional(p.int({min: 0})), color: p.optional(p.str({oneOf: [...COLOR_NAMES]}))})),
    highlights: p.optional(p.arr(p.obj({
      at: p.at(),
      from: p.int({min: 0}),
      to: p.optional(p.int({min: 0})),
      paragraph: p.optional(p.int({min: 0})),
      color: p.optional(p.str({oneOf: [...COLOR_NAMES]})),
      ms: p.optional(p.num({min: 100, max: 4000})),
    }), {maxItems: 16})),
    enter: p.optional(p.at()),
    reveal: p.optional(p.str({oneOf: ['words', 'none'], default: 'words'})),
    revealMs: p.optional(p.num({min: 200, max: 12000})),
  }),
  examples: [
    {
      name: 'definition',
      params: {term: 'Rational number', meaning: 'A number that can be written as p/q, where p and q are integers and q is not zero.', color: 'blue', highlights: [{at: {ms: 3200}, from: 5, to: 7, color: 'amber'}, {at: {ms: 4600}, from: 11, to: 14, color: 'red'}]},
      ms: 8000,
    },
    {
      name: 'hindi',
      params: {heading: 'परिमेय संख्या', body: ['वह संख्या जिसे p/q के रूप में लिखा जा सकता है, जहाँ q शून्य नहीं है।', 'उदाहरण: क्षेत्रफल, ज्ञान और श्रम में संयुक्ताक्षर।'], color: 'blue', highlights: [{at: {ms: 2600}, from: 4, to: 6, color: 'amber'}]},
      ms: 8000,
    },
    {
      name: 'gujarati',
      params: {heading: 'પરિમેય સંખ્યા', body: ['જે સંખ્યાને p/q સ્વરૂપે લખી શકાય, જ્યાં q શૂન્ય ન હોય.', 'ઉદાહરણ: ક્ષેત્રફળ, જ્ઞાન, શ્રમ અને ત્રિકોણ.'], color: 'teal', highlights: [{at: {ms: 2600}, from: 4, to: 6, color: 'amber'}]},
      ms: 8000,
    },
  ],
  verify: (pr): Issue[] => {
    const out: Issue[] = [];
    const body = bodyOf(pr), head = headOf(pr);
    if (!head && !body.length) out.push({path: '(params)', message: 'needs a heading, body text, or a term with its meaning', level: 'error'});
    if (pr.term !== undefined && pr.meaning === undefined) out.push({path: 'meaning', message: 'a term needs its meaning', level: 'error'});
    (pr.highlights ?? []).forEach((h, i) => {
      const par = h.paragraph ?? 0;
      if (par >= body.length) { out.push({path: `highlights[${i}].paragraph`, message: `body has ${body.length} paragraph(s)`, level: 'error'}); return; }
      const n = body[par].split(/\s+/).filter(Boolean).length;
      if (h.from >= n || (h.to ?? h.from) >= n) out.push({path: `highlights[${i}]`, message: `word range is outside the ${n} words of that paragraph`, level: 'warning'});
      if (h.to !== undefined && h.to < h.from) out.push({path: `highlights[${i}]`, message: '`to` is before `from`', level: 'error'});
    });
    const chars = body.join('').length + (head ?? '').length;
    if (chars > 520) out.push({path: 'body', message: `${chars} characters: the text will be small; split it across scenes`, level: 'warning'});
    return out;
  },
  naturalMs: (pr) => {
    const words = [headOf(pr) ?? '', ...bodyOf(pr)].join(' ').split(/\s+/).filter(Boolean).length;
    return pr.revealMs ?? Math.min(6000, 400 + words * 110) + 600;
  },
};
