// Choreography: camera grammar, guide (character) staging, emphasis sync and secondary motion. Everything is derived from the motif's
// per-sentence focus and the narration's own timing, so the camera, the guide and the objects all follow the same words.
import type {CamKey, GuideKey, Obj} from '../types.ts';
import type {Builder} from './builder.ts';
import {contentWords, tokens} from './input.ts';

const ANGLES = ['three_quarter', 'front', 'right', 'low', 'left', 'high', 'three_quarter', 'right', 'front', 'low'];
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const isBody = (o: Obj | undefined) => !!o && o.type !== 'arrow';
const isActor = (o: Obj | undefined) => !!o && (o.type === 'prop' || o.type === 'shape');
const isAnimatable = (o: Obj | undefined) => isActor(o) || o?.type === 'chart';

/** Sentences with no explicit focus follow what was revealed in them; otherwise the previous focus carries on. */
export function deriveFocus(b: Builder): void {
  let prev: string[] = [];
  for (let s = 1; s <= b.S; s++) {
    const own = (b.focus.get(s) ?? []).filter((id) => isBody(b.get(id)));
    const shown = b.objs.filter((o) => isBody(o) && o.show?.s === s).map((o) => o.id);
    const f = (own.length ? own : shown.length ? shown : prev).slice(0, 3);
    b.focus.set(s, f.length ? f : b.objs.filter(isBody).slice(0, 1).map((o) => o.id));
    prev = b.focus.get(s)!;
  }
}

/** Word-level sync: every phrase the plan marks as emphasised pulses its sentence's main object exactly when the word is spoken. */
export function emphasise(b: Builder): number {
  let n = 0;
  for (const phrase of b.sc.emphasis) {
    const want = tokens(phrase);
    if (!want.length) continue;
    for (let s = 1; s <= b.S; s++) {
      const st = new Set(tokens(b.sc.sentences[s - 1].text));
      if (!want.every((w) => st.has(w))) continue;
      const target = (b.focus.get(s) ?? []).map((id) => b.get(id)).find(isActor);
      const at = b.W(s, phrase);
      if (!target || !at) break;
      b.evs.push({at, target: target.id, do: n % 2 ? 'highlight' : 'pulse', dur: 0.9});
      n++;
      break;
    }
  }
  return n;
}

/** Something must be on stage in the first seconds: the earliest-bound object is brought forward to the opening of the scene. */
export function ensureOpening(b: Builder): void {
  const timed = b.objs.filter((o) => o.type !== 'arrow');
  if (!timed.length) return;
  const first = [...timed].sort((x, y) => (x.show ? b.tOf(x.show) : 0) - (y.show ? b.tOf(y.show) : 0))[0];
  if (first.show && b.tOf(first.show) > 1.2) first.show = b.A(1, 0.15);
}

/** Secondary motion: no stretch longer than ~2.6 s without something changing, using only the sentence's own focus objects. */
export function rhythm(b: Builder, maxGap = 2.2): number {
  const dur = b.sc.durationSec;
  const marks = () => [0, ...b.objs.map((o) => (o.show ? b.tOf(o.show) : 0)), ...b.evs.map((e) => b.tOf(e.at)), dur].sort((a, c) => a - c);
  const acts = ['pulse', 'bounce', 'highlight', 'spin', 'scale'];
  let added = 0;
  const skip = new Set<number>();
  for (let guard = 0; guard < 80 && b.evs.length < 84; guard++) {
    const m = marks();
    let gi = -1;
    for (let i = 1; i < m.length; i++) if (m[i] - m[i - 1] > maxGap && !skip.has(Math.round(m[i - 1] * 100))) { gi = i; break; }
    if (gi < 0) break;
    const t = m[gi - 1] + Math.min(1.3, (m[gi] - m[gi - 1]) / 2);
    let s = 0;
    for (let i = 0; i < b.S; i++) if (b.starts[i] <= t) s = i + 1;
    const vis = (o: Obj) => isAnimatable(o) && (!o.show || b.tOf(o.show) <= t) && (!o.hide || b.tOf(o.hide) > t);
    const pool = [...(b.focus.get(s) ?? []).map((id) => b.get(id)).filter((o): o is Obj => !!o && vis(o)), ...b.objs.filter(vis)];
    const target = pool[added % Math.min(pool.length || 1, 3)];
    if (!target) { skip.add(Math.round(m[gi - 1] * 100)); b.notes.push('rhythm: nothing to animate in a quiet stretch'); continue; }
    const a = target.type === 'chart' ? (added % 2 ? 'highlight' : 'pulse') : acts[(added + s) % acts.length];
    const base = s === 0 ? 0 : b.starts[s - 1];
    b.evs.push({at: {s, dt: Math.round(Math.max(0, t - base) * 100) / 100}, target: target.id, do: a, ...(a === 'spin' ? {value: 0.5, dur: 2.6} : a === 'scale' ? {value: 1.2, dur: 1.4} : a === 'bounce' ? {value: 0.45} : {dur: 1.4})});
    added++;
  }
  return added;
}

export function buildCamera(b: Builder, prevAngle: string | undefined): CamKey[] {
  const dur = b.sc.durationSec;
  const seed = hash(b.sc.id + b.sc.template) % ANGLES.length;
  let ai = seed;
  const nextAngle = (avoid: string | undefined) => { let a = ANGLES[ai++ % ANGLES.length]; if (a === avoid) a = ANGLES[ai++ % ANGLES.length]; return a; };
  const keys: CamKey[] = [{at: b.A(0, 0), focus: ['all'], angle: nextAngle(prevAngle), dist: 'wide', move: 'ease', fov: 44}];
  const bigSim = b.objs.some((o) => o.type === 'sim');
  const stride = b.S > 13 ? 2 : 1;
  for (let s = 1; s <= b.S; s++) {
    if (stride === 2 && s % 2 === 0 && s !== b.S) continue;
    const intent = b.sc.sentences[s - 1].intent;
    const t = b.starts[s - 1];
    if (t - b.tOf(keys[keys.length - 1].at) < 2.2) continue;
    const focus = (b.focus.get(s) ?? []).slice(0, 3);
    const last = s === b.S;
    const wide = last && (intent === 'summary' || b.S > 3) || (bigSim && focus.some((id) => b.get(id)?.type === 'sim'));
    const dist = wide ? 'wide' : intent === 'example' || intent === 'step' ? (focus.length > 1 ? 'medium' : 'close') : focus.length >= 3 ? 'wide' : 'medium';
    const sentDur = b.sc.sentences[s - 1].end - b.sc.sentences[s - 1].start;
    keys.push({at: b.A(s, 0.0), focus: wide && last ? ['all'] : focus, angle: wide && last ? 'high' : nextAngle(keys[keys.length - 1].angle), dist, move: sentDur > 5.5 ? 'orbit' : 'ease', fov: dist === 'close' ? 38 : 44});
  }
  // push in on emphasised words in long sentences (a deliberate camera move, tied to the spoken word)
  for (const phrase of b.sc.emphasis) {
    for (let s = 1; s <= b.S && keys.length < 14; s++) {
      const sent = b.sc.sentences[s - 1];
      if (sent.end - sent.start < 4.2) continue;
      const at = b.W(s, phrase);
      if (!at || (at.dt ?? 0) < 1.4) continue;
      const t = b.tOf(at);
      if (keys.some((k) => Math.abs(b.tOf(k.at) - t) < 1.6)) continue;
      keys.push({at, focus: (b.focus.get(s) ?? []).slice(0, 2), angle: keys.filter((k) => b.tOf(k.at) <= t).pop()?.angle ?? 'front', dist: 'close', move: 'ease', fov: 36});
      break;
    }
  }
  keys.sort((x, y) => b.tOf(x.at) - b.tOf(y.at));
  for (let i = 1; i < keys.length && keys.length < 16; i++) {
    const g = b.tOf(keys[i].at) - b.tOf(keys[i - 1].at);
    if (g > 6.5) { const t = b.tOf(keys[i - 1].at) + g / 2; let s = 0; for (let k = 0; k < b.S; k++) if (b.starts[k] <= t) s = k + 1; keys.splice(i, 0, {at: {s, dt: Math.round((t - (s ? b.starts[s - 1] : 0)) * 100) / 100}, focus: keys[i - 1].focus, angle: nextAngle(keys[i - 1].angle), dist: 'medium', move: 'orbit', fov: 44}); i--; }
  }
  // the last key must still leave time to land; drop a key that would start after the scene ends
  return keys.filter((k) => b.tOf(k.at) <= dur - 0.3).slice(0, 16);
}

const POSE: Record<string, {pose: string; emote: string; look: string}> = {
  question: {pose: 'lean_in', emote: 'wonder', look: 'camera'}, fact: {pose: 'explain', emote: 'neutral', look: 'object'}, example: {pose: 'point', emote: 'happy', look: 'object'},
  step: {pose: 'count', emote: 'neutral', look: 'object'}, explain: {pose: 'present', emote: 'neutral', look: 'object'}, misconception: {pose: 'shrug', emote: 'worried', look: 'camera'},
  summary: {pose: 'cheer', emote: 'proud', look: 'camera'}, quiz: {pose: 'think', emote: 'think', look: 'camera'}, transition: {pose: 'nod', emote: 'happy', look: 'camera'}, intro: {pose: 'wave', emote: 'happy', look: 'camera'},
};

/** The guide reacts to what each sentence is doing (asks, explains, points, counts, shrugs, cheers) and stands beside the action. */
export function buildGuide(b: Builder, first: boolean): GuideKey[] {
  const keys: GuideKey[] = [];
  const rawSlot = (s: number) => {
    const ids = (b.focus.get(s) ?? []).map((id) => b.get(id)).filter((o): o is Obj => !!o && !!o.pos);
    if (!ids.length) return 'left';
    const cx = ids.reduce((a, o) => a + o.pos![0], 0) / ids.length;
    return cx < -1.8 ? 'right' : cx > 1.8 ? 'left' : s % 2 ? 'left' : 'right';
  };
  let slot = rawSlot(1);
  for (let s = 1; s <= b.S; s++) {
    const sent = b.sc.sentences[s - 1];
    const intent = s === 1 && first ? 'intro' : POSE[sent.intent] ? sent.intent : 'fact';
    const tgt = (b.focus.get(s) ?? []).find((id) => isActor(b.get(id)) || b.get(id)?.type === 'sim' || b.get(id)?.type === 'chart');
    const want = rawSlot(s);
    const next = s < b.S ? rawSlot(s + 1) : want;
    if (want !== slot && (want === next || s === b.S)) slot = want;
    let p = POSE[intent];
    if ((p.pose === 'point' || p.pose === 'present') && !tgt) p = {...p, pose: 'explain'};
    keys.push({at: b.A(s, 0.05), pose: p.pose, emote: p.emote, look: p.look === 'object' && tgt ? 'object' : 'camera', ...(tgt ? {lookAt: tgt} : {}), ...(p.pose === 'point' || p.pose === 'present' ? {target: tgt} : {}), slot});
  }
  keys.unshift({at: b.A(0, 0), pose: 'idle', emote: 'neutral', slot: keys[0]?.slot ?? 'left'});
  if (keys.length > 1 && b.tOf(keys[1].at) - 0 < 0.6) keys.shift();
  return keys.slice(0, 24);
}

export const uniqWords = (t: string) => new Set(contentWords(t).map((w) => w.toLowerCase()));
