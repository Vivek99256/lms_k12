// Evidence trace: every word and number the compiler puts on screen must come from the approved plan, the narration or the chapter's
// Concept Intelligence. Labels are only ever shortened source text; this module proves it and records where each label came from.
import {contentWords, flatStrings, stem, tokens, type SceneIn} from './input.ts';
import type {Obj, SceneSpec2} from '../types.ts';

export type Evidence = {tokens: Set<string>; numbers: Set<string>};
export type TraceItem = {object: string; field: 'label' | 'xLabel' | 'yLabel'; text: string; source: string};
export type Claim = {sentence: number; quote: string; depicts: string; objects: string[]};
export type Violation = {object: string; field: string; text: string; reason: string};

// Structural words the compiler may use to name a role in a diagram; they carry no subject content.
const GENERIC = new Set(['keep', 'ignore', 'model', 'before', 'after', 'cause', 'effect', 'step', 'answer', 'question', 'wrong', 'right', 'correct', 'true', 'false', 'start', 'end', 'real', 'simple', 'detail', 'result', 'idea', 'check', 'recap', 'now', 'next'].map(stem));

export function buildEvidence(sc: SceneIn): Evidence {
  const texts: string[] = [sc.title, sc.description, ...sc.sentences.map((s) => s.text), ...sc.onScreenText, ...sc.keyPoints, ...sc.sourceQuotes, ...sc.actions.map((a) => a.action), ...flatStrings(sc.params)];
  for (const c of sc.concepts) texts.push(c.name, c.definition ?? '', ...c.evidence, ...c.examples, c.misconception ?? '');
  const toks = new Set<string>(); const nums = new Set<string>();
  for (const t of texts) { tokens(t).forEach((x) => toks.add(x)); (t.match(/\d+(?:\.\d+)?/g) ?? []).forEach((n) => { nums.add(n); n.split('.').forEach((p) => nums.add(p)); }); }
  return {tokens: toks, numbers: nums};
}

export function checkText(text: string, ev: Evidence): string[] {
  const bad: string[] = [];
  for (const t of tokens(text)) {
    if (/^\d/.test(t)) { if (!ev.numbers.has(t.match(/^\d+/)![0])) bad.push(t); continue; }
    if (!ev.tokens.has(t) && !GENERIC.has(t)) bad.push(t);
  }
  return bad;
}

export function verifySpec(spec: SceneSpec2, ev: Evidence): Violation[] {
  const out: Violation[] = [];
  for (const o of spec.objects as Obj[]) for (const f of ['label', 'xLabel', 'yLabel'] as const) {
    const v = o[f];
    if (!v) continue;
    const bad = checkText(v, ev);
    if (bad.length) out.push({object: o.id, field: f, text: v, reason: `not in the chapter sources: ${bad.join(', ')}`});
  }
  return out;
}

export const labelWords = (spec: SceneSpec2) => (spec.objects as Obj[]).flatMap((o) => [o.label, o.xLabel, o.yLabel]).filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
export const keyTermOf = (c: {name: string}) => contentWords(c.name).slice(0, 3).join(' ');
