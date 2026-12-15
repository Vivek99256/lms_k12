// diagrams.flow: metadata (no React). Process maps, chains, trees and cycles with automatic layout.
import type {ComponentMeta, Issue, At} from '../../../types.ts';
import {p} from '../../../params.ts';
import {atOpt, colorIdx, titleOpt} from '../lib/schema.ts';
import {err, warn} from '../lib/issue.ts';

export type FlowNodeP = {id: string; label: string; shape?: 'rect' | 'pill' | 'circle' | 'diamond'; color?: number; at?: At};
export type FlowEdgeP = {from: string; to: string; label?: string; at?: At};
export type FlowParams = {
  title?: string; kind: 'process' | 'chain' | 'tree' | 'cycle'; dir?: 'lr' | 'tb' | 'auto';
  nodes: FlowNodeP[]; edges?: FlowEdgeP[];
  /** nodes that become the active one, in order */
  focus?: {node: string; at?: At}[];
};

export const meta: ComponentMeta<FlowParams> = {
  id: 'diagrams.flow', version: 1, title: 'Process, tree and cycle diagrams',
  summary: 'Boxes joined by arrows, laid out automatically so nothing overlaps: a process or chain of steps (with optional branches and a decision diamond), a tree or hierarchy, or a closed cycle. Steps and arrows appear one after another; a focus list highlights the active step in turn.',
  intents: ['sequence', 'relate', 'classify', 'transform', 'partition', 'define'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({
    title: titleOpt,
    kind: p.str({oneOf: ['process', 'chain', 'tree', 'cycle']}),
    dir: p.optional(p.str({oneOf: ['lr', 'tb', 'auto'], description: 'Reading direction for process, chain and tree; auto chooses by panel shape.'})),
    nodes: p.arr(p.obj({
      id: p.str({maxLength: 24}), label: p.str({maxLength: 60}),
      shape: p.optional(p.str({oneOf: ['rect', 'pill', 'circle', 'diamond']})), color: colorIdx, at: atOpt,
    }), {minItems: 2, maxItems: 14}),
    edges: p.optional(p.arr(p.obj({from: p.str({maxLength: 24}), to: p.str({maxLength: 24}), label: p.optional(p.str({maxLength: 24})), at: atOpt}), {maxItems: 30})),
    focus: p.optional(p.arr(p.obj({node: p.str({maxLength: 24}), at: atOpt}), {maxItems: 14})),
  }),
  examples: [
    {name: 'process', ms: 10000, params: {kind: 'process', nodes: [{id: 'a', label: 'Collect'}, {id: 'b', label: 'Sort'}, {id: 'c', label: 'Count'}, {id: 'd', label: 'Compare'}, {id: 'e', label: 'Conclude'}], focus: [{node: 'c', at: {ms: 5000}}, {node: 'd', at: {ms: 7000}}]}},
    {name: 'decision', ms: 10000, params: {kind: 'process', dir: 'lr', nodes: [{id: 'a', label: 'Start', shape: 'pill'}, {id: 'b', label: 'Check the condition', shape: 'diamond'}, {id: 'c', label: 'Do the first task'}, {id: 'd', label: 'Do the other task'}, {id: 'e', label: 'Finish', shape: 'pill'}], edges: [{from: 'a', to: 'b'}, {from: 'b', to: 'c', label: 'yes'}, {from: 'b', to: 'd', label: 'no'}, {from: 'c', to: 'e'}, {from: 'd', to: 'e'}]}},
    {name: 'tree', ms: 10000, params: {kind: 'tree', nodes: [{id: 'r', label: 'Whole'}, {id: 'a', label: 'Part A'}, {id: 'b', label: 'Part B'}, {id: 'c', label: 'Part C'}, {id: 'a1', label: 'Item 1'}, {id: 'a2', label: 'Item 2'}, {id: 'b1', label: 'Item 3'}], edges: [{from: 'r', to: 'a'}, {from: 'r', to: 'b'}, {from: 'r', to: 'c'}, {from: 'a', to: 'a1'}, {from: 'a', to: 'a2'}, {from: 'b', to: 'b1'}]}},
    {name: 'cycle', ms: 10000, params: {kind: 'cycle', nodes: [{id: 'a', label: 'Stage one'}, {id: 'b', label: 'Stage two'}, {id: 'c', label: 'Stage three'}, {id: 'd', label: 'Stage four'}], focus: [{node: 'a', at: {ms: 5500}}, {node: 'b', at: {ms: 6800}}, {node: 'c', at: {ms: 8100}}]}},
  ],
  verify: (params): Issue[] => {
    const out: Issue[] = [];
    const ids = new Set<string>();
    params.nodes.forEach((n, i) => { if (ids.has(n.id)) out.push(err(`nodes[${i}].id`, `duplicate id "${n.id}"`)); ids.add(n.id); });
    (params.edges ?? []).forEach((e, i) => {
      if (!ids.has(e.from)) out.push(err(`edges[${i}].from`, `unknown node "${e.from}"`));
      if (!ids.has(e.to)) out.push(err(`edges[${i}].to`, `unknown node "${e.to}"`));
      if (e.from === e.to) out.push(err(`edges[${i}]`, 'an edge cannot join a node to itself'));
    });
    (params.focus ?? []).forEach((f, i) => { if (!ids.has(f.node)) out.push(err(`focus[${i}].node`, `unknown node "${f.node}"`)); });
    if (params.kind === 'tree') {
      if (!params.edges?.length) out.push(err('edges', 'a tree needs edges (parent to child)'));
      else {
        const parents = new Map<string, number>();
        for (const e of params.edges) parents.set(e.to, (parents.get(e.to) ?? 0) + 1);
        for (const [id, c] of parents) if (c > 1) out.push(warn('edges', `node "${id}" has ${c} parents; a tree has one`));
      }
    }
    if (params.kind === 'cycle' && params.nodes.length < 3) out.push(err('nodes', 'a cycle needs at least 3 nodes'));
    if (params.kind === 'cycle' && params.nodes.length > 8) out.push(warn('nodes', 'a cycle with more than 8 nodes gets crowded'));
    if (params.kind !== 'tree' && !params.edges?.length && params.nodes.length < 2) out.push(err('nodes', 'needs at least two nodes'));
    params.nodes.forEach((n, i) => { if (n.label.length > 36) out.push(warn(`nodes[${i}].label`, 'long labels make the boxes large; keep it to a few words')); });
    return out;
  },
  naturalMs: (params) => 1500 + 450 * params.nodes.length + (params.focus?.length ?? 0) * 1400,
};
export default meta;
