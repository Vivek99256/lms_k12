// diagrams.labeled_diagram: metadata (no React). A drawing built from simple shapes, with its parts named by callouts or a numbered legend.
import type {ComponentMeta, Issue, At} from '../../../types.ts';
import {p} from '../../../params.ts';
import {atOpt, colorIdx, titleOpt} from '../lib/schema.ts';
import {err, warn} from '../lib/issue.ts';
import {safePath} from '../lib/svg-path.ts';

export type LShape = {
  id?: string; kind: 'path' | 'rect' | 'circle' | 'ellipse' | 'line' | 'polygon'; d?: string; x?: number; y?: number; w?: number; h?: number; r?: number; rx?: number; ry?: number;
  x1?: number; y1?: number; x2?: number; y2?: number; points?: [number, number][];
  color?: number; fill?: 'soft' | 'solid' | 'none'; stroke?: 'accent' | 'ink' | 'none'; width?: number; at?: At;
};
export type LPart = {label: string; detail?: string; id?: string; x?: number; y?: number; side?: 'left' | 'right'; color?: number; at?: At};
export type LabeledDiagramParams = {
  title?: string; viewBox: [number, number]; shapes: LShape[]; parts: LPart[]; style?: 'auto' | 'callouts' | 'legend';
};

export const meta: ComponentMeta<LabeledDiagramParams> = {
  id: 'diagrams.labeled_diagram', version: 1, title: 'Labelled diagram',
  summary: 'A drawing made of simple shapes (rectangles, circles, ellipses, lines, polygons or a drawn path) whose parts are named. On a wide panel the names sit in two columns with leader lines; on a narrow panel the parts carry numbered badges and a legend lists them. Each name can appear on its own cue. The drawing comes entirely from parameters, in its own coordinate system.',
  intents: ['define', 'represent', 'classify', 'locate', 'relate'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({
    title: titleOpt,
    viewBox: p.arr(p.num({min: 10, max: 4000}), {minItems: 2, maxItems: 2}),
    shapes: p.arr(p.obj({
      id: p.optional(p.str({maxLength: 24})),
      kind: p.str({oneOf: ['path', 'rect', 'circle', 'ellipse', 'line', 'polygon']}),
      d: p.optional(p.str({maxLength: 6000, description: 'SVG path data (commands M L H V C S Q T A Z and numbers only).'})),
      x: p.optional(p.num()), y: p.optional(p.num()), w: p.optional(p.num({min: 0})), h: p.optional(p.num({min: 0})), r: p.optional(p.num({min: 0})), rx: p.optional(p.num({min: 0})), ry: p.optional(p.num({min: 0})),
      x1: p.optional(p.num()), y1: p.optional(p.num()), x2: p.optional(p.num()), y2: p.optional(p.num()),
      points: p.optional(p.arr(p.arr(p.num(), {minItems: 2, maxItems: 2}), {minItems: 3, maxItems: 60})),
      color: colorIdx, fill: p.optional(p.str({oneOf: ['soft', 'solid', 'none']})), stroke: p.optional(p.str({oneOf: ['accent', 'ink', 'none']})), width: p.optional(p.num({min: 0, max: 40})), at: atOpt,
    }), {minItems: 1, maxItems: 40}),
    parts: p.arr(p.obj({
      label: p.str({maxLength: 40}), detail: p.optional(p.str({maxLength: 90, description: 'Shown under the label in callout layouts only.'})),
      id: p.optional(p.str({maxLength: 24, description: 'Id of the shape this part points at (its centre).'})),
      x: p.optional(p.num()), y: p.optional(p.num()), side: p.optional(p.str({oneOf: ['left', 'right']})), color: colorIdx, at: atOpt,
    }), {minItems: 1, maxItems: 10}),
    style: p.optional(p.str({oneOf: ['auto', 'callouts', 'legend']})),
  }),
  examples: [
    {name: 'callouts', ms: 9000, params: {viewBox: [200, 140], shapes: [
      {id: 'body', kind: 'rect', x: 40, y: 50, w: 120, h: 70, color: 0}, {id: 'top', kind: 'circle', x: 100, y: 34, r: 20, color: 2},
      {id: 'left', kind: 'polygon', points: [[40, 60], [14, 85], [40, 110]], color: 1}, {id: 'right', kind: 'polygon', points: [[160, 60], [186, 85], [160, 110]], color: 1},
      {id: 'core', kind: 'ellipse', x: 100, y: 85, rx: 26, ry: 18, color: 3},
    ], parts: [{label: 'Part A', detail: 'First supporting line', id: 'top'}, {label: 'Part B', id: 'left'}, {label: 'Part C', detail: 'Second supporting line', id: 'right'}, {label: 'Part D', id: 'core'}, {label: 'Part E', id: 'body', x: 70, y: 112}]}},
    {name: 'legend', ms: 9000, params: {style: 'legend', viewBox: [200, 140], shapes: [
      {id: 'body', kind: 'rect', x: 40, y: 50, w: 120, h: 70, color: 0}, {id: 'top', kind: 'circle', x: 100, y: 34, r: 20, color: 2},
      {id: 'left', kind: 'polygon', points: [[40, 60], [14, 85], [40, 110]], color: 1}, {id: 'right', kind: 'polygon', points: [[160, 60], [186, 85], [160, 110]], color: 1},
    ], parts: [{label: 'First part', id: 'top'}, {label: 'Second part', id: 'left'}, {label: 'Third part', id: 'right'}, {label: 'Fourth part', id: 'body'}]}},
  ],
  verify: (params): Issue[] => {
    const out: Issue[] = [];
    const ids = new Set<string>();
    params.shapes.forEach((s, i) => {
      if (s.id) { if (ids.has(s.id)) out.push(err(`shapes[${i}].id`, `duplicate id "${s.id}"`)); ids.add(s.id); }
      const need = (keys: (keyof LShape)[]) => { for (const k of keys) if (s[k] === undefined) out.push(err(`shapes[${i}].${k}`, `a ${s.kind} needs ${k}`)); };
      if (s.kind === 'path') { if (!s.d) out.push(err(`shapes[${i}].d`, 'a path needs d')); else if (!safePath(s.d)) out.push(err(`shapes[${i}].d`, 'path data is not valid or contains anything other than path commands and numbers')); }
      if (s.kind === 'rect') need(['x', 'y', 'w', 'h']);
      if (s.kind === 'circle') need(['x', 'y', 'r']);
      if (s.kind === 'ellipse') need(['x', 'y', 'rx', 'ry']);
      if (s.kind === 'line') need(['x1', 'y1', 'x2', 'y2']);
      if (s.kind === 'polygon' && !s.points) out.push(err(`shapes[${i}].points`, 'a polygon needs points'));
    });
    const [vw, vh] = params.viewBox;
    params.parts.forEach((pt, i) => {
      if (pt.id && !ids.has(pt.id)) out.push(err(`parts[${i}].id`, `no shape with id "${pt.id}"`));
      if (!pt.id && (pt.x === undefined || pt.y === undefined)) out.push(err(`parts[${i}]`, 'give id or both x and y'));
      if (pt.x !== undefined && pt.y !== undefined && (pt.x < -0.05 * vw || pt.x > 1.05 * vw || pt.y < -0.05 * vh || pt.y > 1.05 * vh)) out.push(warn(`parts[${i}]`, 'anchor lies outside the viewBox'));
    });
    return out;
  },
  naturalMs: (params) => 1600 + 750 * params.parts.length,
};
export default meta;
