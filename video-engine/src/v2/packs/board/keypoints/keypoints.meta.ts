import type {At, ComponentMeta, Issue} from '../../../types.ts';
import {p} from '../../../params.ts';
import {COLOR_NAMES} from '../colors.ts';

export type KeyPointsParams = {
  title?: string;
  /** Two to six points, revealed one after another. */
  points: {text: string; at?: At; color?: string}[];
  /** `hand`: written with a marker. `type`: typeset, words appear in turn. Default `hand`. */
  style?: 'hand' | 'type';
  /** The mark drawn before each point. Default `dot`. */
  marker?: 'dot' | 'tick' | 'arrow' | 'number';
  /** Opacity of the points already shown once the next one starts. Default 0.55. */
  dim?: number;
  /** Largest text size in px at 1080p; shrinks to fit. Default 64. */
  maxSize?: number;
  /** Pause between points when they have no cue, in ms. Default 700. */
  gapMs?: number;
  start?: At;
  cps?: number;
};

export const meta: ComponentMeta<KeyPointsParams> = {
  id: 'board.keypoints',
  version: 1,
  title: 'Key points',
  summary: 'A list of two to six points that build up with the narration: each is introduced by a hand-drawn marker (dot, tick, arrow or number) and then written by hand or typeset; points already shown dim slightly so attention stays on the newest. Not a static card.',
  intents: ['sequence', 'classify', 'define', 'derive', 'emphasise'],
  modes: ['whiteboard', '2d'],
  scripts: ['latin', 'devanagari', 'gujarati'],
  cost: 1,
  params: p.obj({
    title: p.optional(p.str({maxLength: 120})),
    points: p.arr(p.obj({
      text: p.str({minLength: 1, maxLength: 260}),
      at: p.optional(p.at({description: 'When this point starts, e.g. the cue where the narration reaches it.'})),
      color: p.optional(p.str({oneOf: [...COLOR_NAMES]})),
    }), {minItems: 2, maxItems: 6}),
    style: p.optional(p.str({oneOf: ['hand', 'type'], default: 'hand'})),
    marker: p.optional(p.str({oneOf: ['dot', 'tick', 'arrow', 'number'], default: 'dot'})),
    dim: p.optional(p.num({min: 0.2, max: 1, default: 0.55})),
    maxSize: p.optional(p.num({min: 32, max: 120, default: 64})),
    gapMs: p.optional(p.num({min: 0, max: 5000, default: 700})),
    start: p.optional(p.at()),
    cps: p.optional(p.num({min: 1, max: 20, default: 7})),
  }),
  examples: [
    {name: 'english', params: {title: 'Properties of rational numbers', points: [{text: 'Closure under addition and multiplication', at: {ms: 600}}, {text: 'Addition is commutative and associative', at: {ms: 3200}}, {text: 'Zero is the additive identity', at: {ms: 5600}}, {text: 'Every rational has an additive inverse', at: {ms: 7800}}]}, ms: 11000},
    {name: 'gujarati_type', params: {title: 'મુખ્ય મુદ્દા', style: 'type', marker: 'tick', points: [{text: 'ક્ષેત્રફળ બે પરિમાણનું માપ છે', at: {ms: 600}}, {text: 'જ્ઞાન અને શ્રમ બંને શબ્દોમાં સંયુક્તાક્ષર છે', at: {ms: 2600}}, {text: 'ત્રિકોણના ત્રણ ખૂણા હોય છે', at: {ms: 4800}}]}, ms: 8000},
    {name: 'hindi_numbered', params: {title: 'मुख्य बिंदु', marker: 'number', points: [{text: 'परिमेय संख्या p/q के रूप में लिखी जाती है'}, {text: 'हर कभी शून्य नहीं होता'}, {text: 'क्षेत्रफल, ज्ञान और श्रम में संयुक्ताक्षर'}]}, ms: 12000},
  ],
  verify: (pr): Issue[] => {
    const out: Issue[] = [];
    const n = (pr.points ?? []).length;
    if (n < 2 || n > 6) out.push({path: 'points', message: `needs 2 to 6 points, has ${n}`, level: 'error'});
    (pr.points ?? []).forEach((pt, i) => { if (pt.text.length > 140) out.push({path: `points[${i}].text`, message: 'is long for a key point; keep each point to one short sentence', level: 'warning'}); });
    return out;
  },
  naturalMs: (pr) => {
    const per = (pr.points ?? []).map((pt) => Math.round((pt.text.replace(/\s/g, '').length / (pr.cps ?? 7)) * 1000) + 400);
    return per.reduce((a, b) => a + b, 0) + (pr.gapMs ?? 700) * Math.max(0, per.length - 1) + (pr.title ? 1200 : 0) + 600;
  },
};
