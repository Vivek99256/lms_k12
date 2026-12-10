// The component registry: packs register components once; scenes refer to them by id. Plain TypeScript (no React values), so tests and tools can use it.
// Phase 2 deliverable "universal visual component registry". A new subject or visualisation is a new pack or component, never a change here.
//
// Two sources feed the read-side services (query, describe, catalogue, validation):
//   - packs registered with `registerPack` (components WITH their React renderer: the render path, `registerBuiltins()`), and
//   - the metadata of every built-in pack from `meta-index.ts` (no React, no Remotion): so plain Node (tests, the catalogue generator, the render gate)
//     can validate a scene without loading a single renderer. A pack registered with `registerPack` replaces that pack's metadata.
import type {ComponentDef, ComponentMeta, Cost, Intent, Mode, Pack, PackMeta, Script} from './types.ts';
import {BASE_INTENTS} from './types.ts';
import {toJsonSchema} from './params.ts';
import {PACK_METAS} from './meta-index.ts';

const components = new Map<string, ComponentDef<any>>();
const packs = new Map<string, Pack>();
const intents = new Set<string>(BASE_INTENTS);

export function registerIntent(name: string) { intents.add(name); }
export const knownIntents = (): string[] => [...intents];

/** Register a pack and its components. Re-registering the same pack id replaces it (hot reload, tests). Throws on a malformed component. */
export function registerPack(pack: Pack) {
  const seen = new Set<string>();
  for (const c of pack.components) {
    if (!c.id.startsWith(pack.id + '.')) throw new Error(`Component "${c.id}" must start with its pack id "${pack.id}."`);
    if (seen.has(c.id)) throw new Error(`Component "${c.id}" is listed twice in pack "${pack.id}".`);
    seen.add(c.id);
    for (const i of c.intents) if (!intents.has(i)) throw new Error(`Component "${c.id}" uses unknown intent "${i}". Register it with registerIntent first.`);
  }
  for (const id of [...components.keys()]) if (id.startsWith(pack.id + '.')) components.delete(id);
  for (const c of pack.components) components.set(c.id, c);
  packs.set(pack.id, pack);
}

export const getComponent = (id: string): ComponentDef<any> | undefined => components.get(id);
export const listComponents = (): ComponentDef<any>[] => [...components.values()];
export const listPacks = (): Pack[] => [...packs.values()];
export const hasComponent = (id: string) => components.has(id);
export type {Intent};

// ------------------------------------------------------------------------------------------------ metadata view (no renderers needed)

const stripRender = (p: Pack): PackMeta => ({id: p.id, title: p.title, summary: p.summary, guidance: p.guidance, components: p.components.map(({render: _render, ...m}) => m)});

/** Every pack's metadata: the built-in packs from `meta-index.ts`, with registered packs replacing the built-in pack of the same id and adding new ones. */
export function packMetas(): PackMeta[] {
  const out: PackMeta[] = [];
  for (const m of PACK_METAS) out.push(packs.has(m.id) ? stripRender(packs.get(m.id)!) : m);
  for (const p of packs.values()) if (!PACK_METAS.some((m) => m.id === p.id)) out.push(stripRender(p));
  return out;
}
export const listMetas = (): ComponentMeta<any>[] => packMetas().flatMap((p) => p.components);
export const getMeta = (id: string): ComponentMeta<any> | undefined => listMetas().find((c) => c.id === id);
export const packOf = (id: string): string => id.split('.')[0];

// ------------------------------------------------------------------------------------------------ query

export type ComponentQuery = {
  /** One teaching intent (`compare`) ... */
  intent?: Intent;
  /** ... or several (any overlap counts; more overlap ranks higher). */
  intents?: Intent[];
  /** Only components that can be drawn in this mode. */
  mode?: Mode;
  /** Only components that can set this writing system (a component with `any` always qualifies). */
  script?: Script;
  /** Only components at most this expensive (1 cheap .. 3 WebGL). */
  maxCost?: Cost | number;
  /** Free text (a concept in the planner's words): matched against title, summary, id and intents. */
  text?: string;
  /** Return at most this many (default all). */
  limit?: number;
};
export type ComponentMatch = {
  id: string; pack: string; title: string; summary: string;
  intents: Intent[]; modes: Mode[]; scripts: Script[]; cost: Cost;
  /** Higher is a better fit. Comparable only within one query. */
  score: number;
  /** Plain-language reasons, so a planner (or a person) can see why a component was suggested. */
  reasons: string[];
};

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'was', 'how', 'what', 'why', 'show', 'about', 'using', 'use', 'its', 'their', 'then', 'than', 'each', 'one', 'two']);
/** Lower-case word stems of a text (any script): plural `s` removed so "fractions" finds "fraction". */
const stems = (text: string): string[] => (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => w.length >= 2 && !STOP.has(w)).map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));
const hasStem = (words: string[], term: string) => words.some((w) => w === term || (term.length >= 4 && (w.startsWith(term) || term.startsWith(w)) && w.length >= 4));

/**
 * Rank registered components for what a scene needs. Mode, script and cost are hard limits; intent and text are what ranks. With neither intent nor
 * text, every component that passes the limits is returned (cheapest first). Deterministic: ties break by cost, then id.
 */
export function queryComponents(q: ComponentQuery = {}): ComponentMatch[] {
  const want = [...new Set([...(q.intents ?? []), ...(q.intent ? [q.intent] : [])])];
  const terms = [...new Set(stems(q.text ?? ''))];
  const out: ComponentMatch[] = [];
  for (const c of listMetas()) {
    if (q.mode && !c.modes.includes(q.mode)) continue;
    if (q.script && !(c.scripts.includes(q.script) || c.scripts.includes('any'))) continue;
    if (q.maxCost !== undefined && c.cost > q.maxCost) continue;
    let score = 0;
    const reasons: string[] = [];
    let signal = 0;
    const hit = want.filter((i) => c.intents.includes(i));
    if (hit.length) { score += 4 * hit.length; signal++; reasons.push(`teaches ${hit.map((i) => `"${i}"`).join(', ')}`); if (want.length > 1 && hit.length === want.length) { score += 1; reasons.push('covers every requested intent'); } }
    if (terms.length) {
      const title = stems(c.title), summary = stems(c.summary), idw = stems(c.id.replace(/[._]/g, ' ')), intentWords = c.intents.flatMap((i) => stems(String(i)));
      const t: string[] = [];
      for (const term of terms) {
        if (hasStem(title, term)) { score += 2; t.push(`title mentions "${term}"`); signal++; }
        else if (hasStem(idw, term)) { score += 1; t.push(`id mentions "${term}"`); signal++; }
        if (hasStem(summary, term)) { score += 1; t.push(`summary mentions "${term}"`); signal++; }
        if (hasStem(intentWords, term)) { score += 1.5; t.push(`intent matches "${term}"`); signal++; }
      }
      reasons.push(...t);
    }
    if ((want.length || terms.length) && signal === 0) continue;
    if (q.mode) { score += 1; reasons.push(`draws in ${q.mode} mode`); }
    if (q.script) {
      if (c.scripts.includes(q.script)) { score += 1; reasons.push(`sets ${q.script} text`); } else { score += 0.5; reasons.push('independent of the writing system'); }
    }
    score += (3 - c.cost) * 0.5;
    reasons.push(c.cost === 1 ? 'cheap to render' : c.cost === 2 ? 'moderate render cost' : 'heavy render cost (WebGL)');
    out.push({id: c.id, pack: packOf(c.id), title: c.title, summary: c.summary, intents: [...c.intents], modes: [...c.modes], scripts: [...c.scripts], cost: c.cost, score: Math.round(score * 100) / 100, reasons});
  }
  out.sort((a, b) => b.score - a.score || a.cost - b.cost || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return q.limit && q.limit > 0 ? out.slice(0, q.limit) : out;
}

// ------------------------------------------------------------------------------------------------ describe and catalogue (JSON, no functions)

export type ComponentDescription = {
  id: string; pack: string; version: number; title: string; summary: string;
  intents: Intent[]; modes: Mode[]; scripts: Script[]; cost: Cost;
  /** JSON Schema of the parameters (`toJsonSchema`). */
  params: Record<string, unknown>;
  examples: {name: string; params: unknown; ms?: number; narration?: string}[];
  /** The component checks its content beyond the schema (for example exact arithmetic). */
  hasVerify: boolean;
  /** Natural duration of the first example in ms (null when the component does not say). */
  naturalMs: number | null;
};

function describeMeta(c: ComponentMeta<any>): ComponentDescription {
  let nat: number | null = null;
  try { const v = c.naturalMs && c.examples[0] ? c.naturalMs(c.examples[0].params) : null; nat = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null; } catch { nat = null; }
  return {
    id: c.id, pack: packOf(c.id), version: c.version, title: c.title, summary: c.summary,
    intents: [...c.intents], modes: [...c.modes], scripts: [...c.scripts], cost: c.cost,
    params: toJsonSchema(c.params),
    examples: c.examples.map((e) => ({name: e.name, params: e.params, ...(e.ms !== undefined ? {ms: e.ms} : {}), ...(e.narration !== undefined ? {narration: e.narration} : {})})),
    hasVerify: typeof c.verify === 'function', naturalMs: nat,
  };
}

/** Everything a planner needs to use one component: metadata, the parameter schema as JSON Schema and the runnable examples. Null for an unknown id. */
export function describeComponent(id: string): ComponentDescription | null {
  const c = getMeta(id);
  return c ? describeMeta(c) : null;
}

export type Catalogue = {
  version: 1;
  intents: string[];
  packs: {id: string; title: string; summary: string; guidance: string; components: ComponentDescription[]}[];
};

/** The whole catalogue as plain JSON: packs with their guidance, and every component described. Pass `packs` to build it from explicit metadata (the generator does). */
export function catalogue(from: PackMeta[] = packMetas()): Catalogue {
  return {
    version: 1,
    // pack-defined intents are registered by the packs' renderer modules; list every intent a component uses as well, so Node-only callers see them
    intents: [...new Set([...knownIntents(), ...from.flatMap((p) => p.components.flatMap((c) => c.intents.map(String)))])],
    packs: from.map((p) => ({id: p.id, title: p.title, summary: p.summary, guidance: p.guidance, components: p.components.map(describeMeta)})),
  };
}
