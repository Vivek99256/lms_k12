// diagrams.timeline: metadata (no React). Events along an axis, evenly spaced or proportional to a position, horizontal or vertical.
import type {ComponentMeta, Issue, At} from '../../../types.ts';
import {p} from '../../../params.ts';
import {atOpt, colorIdx, titleOpt} from '../lib/schema.ts';
import {err, warn} from '../lib/issue.ts';

export type TimelineEvent = {label: string; date?: string; detail?: string; pos?: number; to?: number; at?: At; color?: number};
export type TimelineParams = {
  title?: string; orientation?: 'auto' | 'horizontal' | 'vertical';
  events: TimelineEvent[];
  scale?: {min?: number; max?: number; ticks?: boolean};
  focus?: {index: number; at?: At};
};

export const meta: ComponentMeta<TimelineParams> = {
  id: 'diagrams.timeline', version: 1, title: 'Timeline',
  summary: 'Events or stages along a line, in order. Evenly spaced steps, or placed in proportion to a number (a year, a distance, a temperature) so gaps are honest; an event may cover a span; one event can be singled out. Horizontal on a wide panel, vertical on a narrow one.',
  intents: ['sequence', 'locate', 'compare', 'measure', 'define'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({
    title: titleOpt,
    orientation: p.optional(p.str({oneOf: ['auto', 'horizontal', 'vertical'], description: 'auto picks by panel shape.'})),
    events: p.arr(p.obj({
      label: p.str({maxLength: 60}), date: p.optional(p.str({maxLength: 24, description: 'Short date or value shown above the label.'})),
      detail: p.optional(p.str({maxLength: 100, description: 'One short supporting line; dropped automatically when space is tight.'})),
      pos: p.optional(p.num({description: 'Position on the scale. Give it for every event or for none.'})),
      to: p.optional(p.num({description: 'End position: the event covers a span from pos to here.'})),
      at: atOpt, color: colorIdx,
    }), {minItems: 2, maxItems: 12}),
    scale: p.optional(p.obj({min: p.optional(p.num()), max: p.optional(p.num()), ticks: p.optional(p.bool({description: 'Draw numeric tick labels along the axis (needs pos).'}))})),
    focus: p.optional(p.obj({index: p.int({min: 0, max: 11}), at: atOpt})),
  }),
  examples: [
    {name: 'steps', ms: 9000, params: {events: [{label: 'First step', date: '1', detail: 'Short supporting line'}, {label: 'Second step', date: '2'}, {label: 'Third step', date: '3', detail: 'Another supporting line'}, {label: 'Fourth step', date: '4'}, {label: 'Final step', date: '5'}], focus: {index: 3, at: {ms: 6000}}}},
    {name: 'proportional', ms: 9000, params: {title: 'Spacing follows the numbers', events: [{label: 'Event A', date: '1750', pos: 1750}, {label: 'Event B', date: '1780', pos: 1780}, {label: 'Event C', date: '1850', pos: 1850}, {label: 'Event D', date: '1870', pos: 1870}, {label: 'Event E', date: '1950', pos: 1950}], scale: {min: 1700, max: 2000, ticks: true}}},
    {name: 'spans', ms: 9000, params: {events: [{label: 'Phase one', date: '0 to 40', pos: 0, to: 40}, {label: 'Phase two', date: '40 to 55', pos: 40, to: 55, color: 1}, {label: 'Phase three', date: '55 to 100', pos: 55, to: 100, color: 2}], scale: {min: 0, max: 100, ticks: true}}},
  ],
  verify: (params): Issue[] => {
    const out: Issue[] = [];
    const ev = params.events ?? [];
    const withPos = ev.filter((e) => e.pos !== undefined).length;
    if (withPos !== 0 && withPos !== ev.length) out.push(err('events', 'give pos for every event or for none'));
    ev.forEach((e, i) => {
      if (e.to !== undefined && e.pos === undefined) out.push(err(`events[${i}].to`, 'a span needs pos as its start'));
      if (e.to !== undefined && e.pos !== undefined && e.to <= e.pos) out.push(err(`events[${i}].to`, 'must be greater than pos'));
    });
    if (params.scale?.min !== undefined && params.scale.max !== undefined && params.scale.min >= params.scale.max) out.push(err('scale', 'min must be smaller than max'));
    if (params.scale?.ticks && withPos === 0) out.push(warn('scale.ticks', 'ticks need pos on the events'));
    if (params.focus && params.focus.index >= ev.length) out.push(err('focus.index', `there are only ${ev.length} events`));
    const sorted = ev.every((e, i) => i === 0 || e.pos === undefined || ev[i - 1].pos === undefined || e.pos >= ev[i - 1].pos!);
    if (!sorted) out.push(warn('events', 'pos is not in increasing order; events will be drawn in position order'));
    if (ev.length > 7 && ev.some((e) => e.detail)) out.push(warn('events', 'many events with detail lines: details are dropped when they do not fit'));
    return out;
  },
  naturalMs: (params) => 1800 + 650 * (params.events?.length ?? 0),
};
export default meta;
