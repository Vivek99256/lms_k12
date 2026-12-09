// Reusable 3D motifs. A motif turns the structured content of an approved plan scene (steps, parts, sides, events...) into objects that MOVE
// with the narration. They read content, never chapter ids; abstract ideas become diagrams, networks, timelines, balances and simulations.
import type {ColorName, Obj, V3} from '../types.ts';
import {Builder, ringPts, rowXs} from './builder.ts';
import {contentWords, flatStrings, keyPhrase, tokens, unitKey, wordCount} from './input.ts';
import {PALETTE, curveFrom, propFor, propsMentioned, shapeFor, simFor} from './lexicon.ts';

type Dict = Record<string, unknown>;
const S = (v: unknown) => (typeof v === 'string' ? v : '');
const label = (x: unknown): string => (typeof x === 'string' ? x : S((x as Dict)?.label) || S((x as Dict)?.name) || S((x as Dict)?.heading));
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(label).filter(Boolean) : []);
const pairs = (v: unknown): {label: string; note: string}[] => (Array.isArray(v) ? v.map((x) => ({label: label(x), note: S((x as Dict)?.note)})).filter((x) => x.label) : []);
const P = (b: Builder) => b.sc.params as Dict;
const R = (n: number) => Math.round(n * 100) / 100;

/** First word of `text` that is actually spoken in sentence s, so a reveal can land on the word. */
function spoken(b: Builder, s: number, text: string): string | undefined {
  const ws = new Set((b.sc.sentences[s - 1]?.words ?? []).map((w) => tokens(w.word)[0]).filter(Boolean));
  return [...contentWords(text)].sort((a, c) => c.length - a.length).find((w) => ws.has(tokens(w)[0] ?? ''));
}

function node(b: Builder, text: string, i: number, pos: V3, o: {size?: number; color?: ColorName; shape?: string; id?: string; props?: boolean} = {}): Obj {
  const pick = o.props === false ? null : b.pickProp(text);
  const id = b.id(o.id ?? contentWords(text)[0] ?? 'n');
  let out: Obj;
  if (pick && (pick.hinted || !b.usedProps.has(pick.prop) || pick.score >= 2)) {
    b.usedProps.add(pick.prop);
    out = b.add({id, type: 'prop', prop: pick.prop, variant: pick.variant, pos, size: o.size ?? 1.1});
  } else {
    out = b.add({id, type: 'shape', shape: o.shape ?? shapeFor(text, i), pos, size: o.size ?? 1.1, color: o.color ?? PALETTE[i % PALETTE.length]});
  }
  if (o.props !== false) b.unit(text, out, !!pick?.hinted && out.type === 'prop');
  return out;
}
const arrow = (b: Builder, from: V3, to: V3, color: ColorName = 'grey'): Obj => b.add({id: b.id('link'), type: 'arrow', from, to, color});
/** Arrow between two ground-level points, trimmed so it does not run into the nodes. */
function link(b: Builder, a: V3, c: V3, trim = 0.95, y = 0.7, color: ColorName = 'grey'): Obj {
  const d = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1;
  const k = Math.min(0.45, trim / d);
  return arrow(b, [R(a[0] + (c[0] - a[0]) * k), y, R(a[2] + (c[2] - a[2]) * k)], [R(c[0] - (c[0] - a[0]) * k), y, R(c[2] - (c[2] - a[2]) * k)], color);
}
const top = (p: V3, h = 1.2): V3 => [p[0], h, p[2]];

// ---------------------------------------------------------------------------------------------------------------------------------------------
/** Hub and spokes: one idea with named things connected to it (animated_illustration, labeled_diagram, generic relations). */
export function radial(b: Builder, o: {hub: string; hubText: string; items: {label: string; note: string}[]; hubSize?: number; itemSize?: number; rMin?: number; spin?: boolean; src: string}): void {
  const items = o.items.slice(0, 7);
  b.planLabels(items.length + 1);
  const hub = node(b, o.hubText, 0, [0, 0, 0], {size: o.hubSize ?? 1.7, color: 'indigo', shape: 'sphere', id: 'hub'});
  b.lbl(hub, o.hub, `${o.src}.subject`);
  b.show(hub, 1, undefined, 0.12);
  if (o.spin) b.ev(1, hub.id, 'spin', {value: 1, dur: 6}, 0.4);
  const {pts} = ringPts(items.length, 2.7, 0, 0, o.rMin ?? 3.1);
  const sent = b.bind(items.map((x) => `${x.label} ${x.note}`));
  items.forEach((it, i) => {
    const p: V3 = [pts[i][0], 0, pts[i][1]];
    const n = node(b, `${it.label} ${it.note}`, i + 1, p, {size: o.itemSize ?? 1.15});
    b.lbl(n, it.label, `${o.src}[${i}].label`);
    const w = spoken(b, sent[i], it.label);
    b.show(n, sent[i], w);
    const a = link(b, [0, 0, 0], p, 1.1, 0.8, 'sky');
    a.show = n.show;
    b.ev(sent[i], n.id, 'bounce', {value: 0.7}, 0.9);
    b.ev(sent[i], hub.id, 'pulse', {dur: 0.8}, 0.15);
    b.focusOn(sent[i], n.id, hub.id);
    b.claim(sent[i], `${it.label} is drawn as a part linked to the main idea`, [n.id, a.id]);
  });
  b.claim(1, `The main idea is shown as a central object`, [hub.id]);
}

/** Ordered chain or loop: process_flow, cycle, timeline. A token travels node to node, one step per spoken sentence. */
export function chain(b: Builder, o: {steps: {label: string; note: string}[]; ring: boolean; traveller: 'token' | 'person'; src: string; progress?: boolean}): void {
  const steps = o.steps.slice(0, 7);
  const n = steps.length;
  b.planLabels(n);
  let pts: V3[];
  if (o.ring) pts = ringPts(n, 3.0, 0, 0, 3.2).pts.map(([x, z]) => [x, 0, z] as V3);
  else if (n <= 4 || o.traveller === 'person') pts = rowXs(n, o.traveller === 'person' ? 14 : 11, 2.5).map((x) => [x, 0, 0] as V3);
  else {
    const per = Math.ceil(n / 2), r1 = rowXs(per, 10, 2.8), r2 = rowXs(n - per, 10, 2.8).reverse();
    pts = [...r1.map((x) => [x, 0, -1.9] as V3), ...r2.map((x) => [x, 0, 1.9] as V3)];
    if (n - per < per) pts.forEach((p, i) => { if (i >= per) p[0] = R(p[0] + 0); });
  }
  const sent = b.bind(steps.map((s) => `${s.label} ${s.note}`));
  const nodes: Obj[] = [];
  steps.forEach((st, i) => {
    const x = node(b, `${st.label} ${st.note}`, i, pts[i], {size: o.traveller === 'person' ? 0.95 : 1.1, shape: o.ring ? 'sphere' : o.traveller === 'person' ? 'cylinder' : 'cube', color: PALETTE[[1, 4, 0, 5, 3, 2, 6][i % 7]]});
    b.lbl(x, st.label, `${o.src}[${i}].label`);
    b.show(x, sent[i], spoken(b, sent[i], st.label));
    nodes.push(x);
    if (i > 0) { const a = link(b, pts[i - 1], pts[i]); a.show = x.show; }
    b.claim(sent[i], `${st.label} is step ${i + 1} of ${n}`, [x.id]);
  });
  if (o.ring && n > 2) { const a = link(b, pts[n - 1], pts[0]); a.show = nodes[n - 1].show; b.claim(sent[n - 1], 'The last stage leads back to the first', [a.id]); }
  const tok = o.traveller === 'person'
    ? b.add({id: b.id('walker'), type: 'prop', prop: 'person', variant: 'kid', pos: [pts[0][0], 0, pts[0][2] + 2.1], size: 0.85})
    : b.add({id: b.id('token'), type: 'shape', shape: 'sphere', pos: top(pts[0], 2.1), size: 0.5, color: 'gold'});
  tok.show = nodes[0].show;
  nodes.forEach((x, i) => {
    const dest: V3 = o.traveller === 'person' ? [pts[i][0], 0, pts[i][2] + 2.1] : top(pts[i], 2.1);
    if (i > 0) b.ev(sent[i], tok.id, 'move', {to: dest, dur: 1.1}, 0.05);
    b.ev(sent[i], x.id, 'bounce', {value: 0.6}, 0.7);
    if (i > 0) b.ev(sent[i], nodes[i - 1].id, 'color', {color: 'green'}, 0.6);
    b.focusOn(sent[i], x.id, tok.id);
  });
  if (o.ring) b.ev(sent[n - 1], tok.id, 'move', {to: top(pts[0], 2.1), dur: 1.4}, 2.0);
}

/** Two sides compared: differences appear pair by pair, in the order the narration speaks them. */
export function compare(b: Builder, left: {heading: string; items: string[]}, right: {heading: string; items: string[]}, src: string): void {
  const nL = Math.min(4, left.items.length), nR = Math.min(4, right.items.length), m = Math.max(nL, nR);
  b.planLabels(2 + nL + nR);
  const units: string[] = []; const slot: {side: 0 | 1; i: number}[] = [];
  for (let i = 0; i < m; i++) { if (i < nL) { units.push(left.items[i]); slot.push({side: 0, i}); } if (i < nR) { units.push(right.items[i]); slot.push({side: 1, i}); } }
  const sent = b.bind(units);
  const heads: Obj[] = [];
  [left, right].forEach((side, k) => {
    const cx = k === 0 ? -5.2 : 5.2;
    const h = b.add({id: b.id(k ? 'right_head' : 'left_head'), type: 'shape', shape: 'cylinder', pos: [cx, 0, -1.2], size: 1.5, color: k ? 'amber' : 'indigo'});
    b.lbl(h, side.heading, `${src}.${k ? 'right' : 'left'}.heading`);
    const first = sent[slot.findIndex((x) => x.side === k)] ?? 1;
    b.show(h, k === 0 ? 1 : Math.max(1, first), undefined, 0.12);
    heads.push(h);
  });
  units.forEach((u, idx) => {
    const {side, i} = slot[idx];
    const cx = side === 0 ? -5.2 : 5.2;
    const x = node(b, u, i + side * 3, [R(cx + (i % 2 ? 1.2 : -1.2)), 0, R(0.9 + i * 1.35)], {size: 0.95, color: side ? PALETTE[[2, 7, 5, 3][i % 4]] : PALETTE[[0, 1, 4, 6][i % 4]]});
    b.lbl(x, u, `${src}.${side ? 'right' : 'left'}.items[${i}]`, 'label', {maxWords: 4});
    b.show(x, sent[idx], spoken(b, sent[idx], u));
    b.ev(sent[idx], x.id, 'bounce', {value: 0.6}, 0.8);
    b.ev(sent[idx], heads[side].id, 'pulse', {dur: 0.7}, 0.1);
    b.focusOn(sent[idx], x.id, heads[side].id);
    b.claim(sent[idx], `${u} belongs to ${side ? right.heading : left.heading}`, [x.id, heads[side].id]);
  });
  const lastS = sent[sent.length - 1] ?? b.S;
  b.ev(lastS, heads[0].id, 'spin', {value: 1, dur: 2}, 1.4);
  b.ev(lastS, heads[1].id, 'spin', {value: -1, dur: 2}, 1.4);
}

/** Keep / ignore: details fly into the right bin as the narration decides what matters. */
export function sort(b: Builder, keep: string[], ignore: string[], question: string, src: string): void {
  const k = keep.slice(0, 4), g = ignore.slice(0, 4);
  b.planLabels(k.length + g.length + 2);
  const binK = b.add({id: b.id('keep_bin'), type: 'shape', shape: 'cube', pos: [-5.2, 0, 0], size: 2.2, color: 'green'});
  const binG = b.add({id: b.id('ignore_bin'), type: 'shape', shape: 'cube', pos: [5.2, 0, 0], size: 2.2, color: 'red'});
  b.lbl(binK, 'Keep', 'structural'); b.lbl(binG, 'Ignore', 'structural');
  b.show(binK, 1, undefined, 0.12); b.show(binG, 1, undefined, 0.2);
  const units = [...k.map((x) => ({t: x, keep: true})), ...g.map((x) => ({t: x, keep: false}))];
  const order = units.map((u, i) => ({u, i})).sort((a, c) => (a.u.keep === c.u.keep ? a.i - c.i : a.i % 2 - c.i % 2));
  const sent = b.bind(order.map((x) => x.u.t));
  order.forEach(({u}, idx) => {
    const s = sent[idx];
    const nIdx = u.keep ? k.indexOf(u.t) : g.indexOf(u.t);
    const bx = u.keep ? -5.2 : 5.2;
    const n = node(b, u.t, idx, [0, 0, 3.2], {size: 0.85, color: u.keep ? 'green' : 'red'});
    b.lbl(n, u.t, `${src}.${u.keep ? 'keep' : 'ignore'}[${nIdx}]`, 'label', {maxWords: 3});
    b.show(n, s, spoken(b, s, u.t));
    b.ev(s, n.id, 'move', {to: [R(bx + (nIdx % 2 ? 1.15 : -1.15)), 2.5, R(0.2 + Math.floor(nIdx / 2) * 1.7)], dur: 1.4}, 1.0);
    if (!u.keep) b.ev(s, n.id, 'shake', {}, 0.5);
    else b.ev(s, n.id, 'bounce', {value: 0.5}, 2.3);
    b.ev(s, (u.keep ? binK : binG).id, 'pulse', {dur: 0.7}, 2.2);
    b.focusOn(s, n.id, (u.keep ? binK : binG).id);
    b.claim(s, `${u.t} is ${u.keep ? 'kept' : 'ignored'} for the question: ${question}`, [n.id]);
  });
}

/** A real thing reduced to a model: details float away, the essentials stay. */
export function simplify(b: Builder, real: string, removed: string[], kept: string[], src: string): void {
  const rm = removed.slice(0, 4), kp = kept.slice(0, 3);
  b.planLabels(rm.length + kp.length + 2);
  const pick = b.pickProp(real);
  const A: V3 = [-4.2, 0, 0], M: V3 = [4.6, 0, 0];
  const realO = pick ? b.add({id: 'real', type: 'prop', prop: pick.prop, variant: pick.variant, pos: A, size: 1.7}) : b.add({id: 'real', type: 'shape', shape: 'cube', pos: A, size: 1.6, color: 'indigo'});
  b.unit(real, realO, !!pick?.hinted);
  b.usedProps.add(pick?.prop ?? '');
  b.lbl(realO, real, `${src}.real_thing`);
  b.show(realO, 1, undefined, 0.12);
  const model = pick?.prop === 'car' ? b.add({id: 'model', type: 'prop', prop: 'car', variant: 'point', pos: M, size: 1.4}) : b.add({id: 'model', type: 'shape', shape: 'sphere', pos: M, size: 0.9, color: 'gold'});
  const sentR = b.bind(rm.map((x) => x)); const sentK = b.bind(kp);
  const {pts} = ringPts(rm.length, 2.4, A[0], A[2], 2.7, 0.8);
  rm.forEach((d, i) => {
    const o = b.add({id: b.id(`d_${contentWords(d)[0] ?? i}`), type: 'shape', shape: shapeFor(d, i + 2), pos: [pts[i][0], 0, pts[i][1]], size: 0.6, color: PALETTE[(i + 3) % 8]});
    b.lbl(o, d, `${src}.details_removed[${i}]`, 'label', {maxWords: 2});
    o.show = b.A(1, 0.4 + i * 0.1);
    const s = sentR[i];
    b.ev(s, o.id, 'move', {to: [o.pos![0], 6.5, o.pos![2]], dur: 1.6}, 0.9, spoken(b, s, d));
    o.hide = b.A(s, 2.8);
    b.focusOn(s, realO.id, o.id);
    b.claim(s, `${d} is removed from the model of ${real}`, [o.id]);
  });
  const mShow = Math.max(sentK[0] ?? 2, 2);
  b.show(model, mShow, spoken(b, mShow, 'model') ?? undefined);
  link(b, A, M, 1.6, 1.0, 'amber').show = model.show;
  kp.forEach((d, i) => {
    const o = b.add({id: b.id(`k_${contentWords(d)[0] ?? i}`), type: 'shape', shape: 'torus', pos: [R(M[0] - 1.6 + i * 1.6), 0, 2.4], size: 0.6, color: 'green'});
    b.lbl(o, d, `${src}.details_kept[${i}]`, 'label', {maxWords: 2});
    b.show(o, sentK[i] ?? mShow, spoken(b, sentK[i] ?? mShow, d));
    b.ev(sentK[i] ?? mShow, o.id, 'bounce', {value: 0.6}, 0.8);
    b.focusOn(sentK[i] ?? mShow, model.id, o.id);
    b.claim(sentK[i] ?? mShow, `${d} is kept in the model`, [o.id]);
  });
  b.ev(mShow, model.id, 'pulse', {dur: 1}, 0.4);
}

/** Wrong idea shaken and replaced by the correct one. */
export function misconception(b: Builder, wrong: string, why: string, right: string, src: string): void {
  b.planLabels(3);
  const sent = b.bind([wrong, why, right]);
  const w = node(b, wrong, 3, [-4.6, 0, 0], {size: 1.5, color: 'grey', shape: 'cube', props: false});
  b.lbl(w, wrong, `${src}.wrong`, 'label', {maxWords: 5});
  b.show(w, sent[0], spoken(b, sent[0], wrong));
  const t = b.add({id: b.id('tempting'), type: 'shape', shape: 'sphere', pos: [-4.6, 3.2, 0], size: 0.7, color: 'gold'});
  b.lbl(t, why, `${src}.why_tempting`, 'label', {maxWords: 4});
  b.show(t, Math.max(sent[1], sent[0]), spoken(b, sent[1], why));
  const r = node(b, right, 4, [4.6, 0, 0], {size: 1.6, color: 'green', shape: 'sphere', props: false});
  b.lbl(r, right, `${src}.right`, 'label', {maxWords: 5});
  const rs = Math.max(sent[2], sent[1]);
  b.show(r, rs, spoken(b, rs, right));
  b.ev(sent[0], w.id, 'pulse', {dur: 1}, 1.2);
  b.ev(rs, w.id, 'shake', {dur: 1.2}, 0.1);
  b.ev(rs, w.id, 'color', {color: 'red'}, 0.2);
  b.ev(rs, w.id, 'move', {to: [-9.4, 0, 0.5], dur: 2.2}, 1.3);
  link(b, [-4.6, 0, 0], [4.6, 0, 0], 2.2, 0.9, 'green').show = r.show;
  b.ev(rs, r.id, 'bounce', {value: 0.9}, 0.9);
  b.ev(rs, r.id, 'highlight', {dur: 1.5}, 1.1);
  b.focusOn(sent[0], w.id); b.focusOn(sent[1], t.id, w.id); b.focusOn(rs, r.id, w.id);
  b.claim(sent[0], `The common wrong idea: ${wrong}`, [w.id]); b.claim(sent[1], `Why it is tempting: ${why}`, [t.id]); b.claim(rs, `The correct idea: ${right}`, [r.id]);
}

/** An everyday situation, a person and the idea it connects to; a real simulation when the text is about physical motion. */
export function scenario(b: Builder, scenarioText: string, connects: string, src: string): void {
  b.planLabels(2);
  const sim = simFor(`${scenarioText} ${connects}`);
  const sent = b.bind([scenarioText, connects]);
  const hero = sim ? null : node(b, scenarioText, 0, [-1.4, 0, 0], {size: 1.7, color: 'amber', shape: 'cube'});
  if (hero) { b.lbl(hero, scenarioText, `${src}.scenario`, 'label', {maxWords: 4}); b.show(hero, 1, undefined, 0.12); }
  const per = b.add({id: b.id('person'), type: 'prop', prop: 'person', variant: 'adult', pos: [-5.6, 0, 1.0], size: 1.1}); b.show(per, 1, undefined, 0.2);
  if (sim) {
    const so = b.add({id: b.id('sim'), type: 'sim', sim: sim.sim, params: sim.params, body: sim.body, pos: [1.5, 0, 0], show: b.A(1, 0.2)});
    b.ev(1, so.id, 'start', {}, 0.5); b.focusOn(1, so.id, per.id); b.claim(1, `${scenarioText} is shown with a computed ${sim.sim} simulation`, [so.id]);
  }
  const tgt = node(b, connects, 1, [5.4, 0, -0.5], {size: 1.5, color: 'teal', shape: 'cylinder'});
  b.lbl(tgt, connects, `${src}.connects_to`, 'label', {maxWords: 5});
  const ts = Math.max(sent[1], 2);
  b.show(tgt, ts, spoken(b, ts, connects));
  link(b, [hero?.pos?.[0] ?? 0, 0, 0], [5.4, 0, -0.5], 2.0, 1.0, 'green').show = tgt.show;
  if (hero) { b.ev(1, hero.id, /error|mistake|wrong|fail|crash|mix/i.test(scenarioText) ? 'shake' : 'bounce', {value: 0.7}, 1.2); b.focusOn(1, hero.id, per.id); b.claim(1, scenarioText, [hero.id]); }
  b.ev(ts, tgt.id, 'bounce', {value: 0.8}, 0.8); b.ev(ts, per.id, 'bounce', {value: 0.4}, 0.4);
  b.focusOn(ts, tgt.id, hero?.id ?? per.id);
  b.claim(ts, `The situation connects to: ${connects}`, [tgt.id]);
}

/** Formula built term by term: each symbol appears when it is explained. */
export function equation(b: Builder, expr: string, terms: {label: string; note: string}[], src: string): void {
  const parts = expr.split(/\s*([=+×÷*/−-])\s*/).map((x) => x.trim()).filter(Boolean);
  const els = parts.slice(0, 9);
  const termIdx = els.map((e, i) => (/^[=+×÷*/−-]$/.test(e) ? -1 : i)).filter((i) => i >= 0);
  b.planLabels(els.length);
  const sent = b.bind(termIdx.map((i) => `${els[i]} ${terms.find((t) => tokens(t.label)[0] === tokens(els[i])[0])?.note ?? ''}`));
  const xs = rowXs(els.length, 15, 2.5);
  let ti = 0, lastShow = 1;
  els.forEach((e, i) => {
    const isOp = /^[=+×÷*/−-]$/.test(e);
    const sym = e === '*' ? '×' : e === '/' ? '÷' : e;
    let s = lastShow;
    if (!isOp) { s = sent[ti++]; lastShow = s; }
    const o = isOp
      ? b.add({id: b.id('op'), type: 'shape', shape: 'disc', pos: [xs[i], 0, 0], size: 0.7, color: 'gold'})
      : b.add({id: b.id(contentWords(e)[0] ?? 'term'), type: 'shape', shape: 'cube', pos: [xs[i], 0, 0], size: 1.25, color: PALETTE[(ti - 1) % 4]});
    if (isOp) o.label = sym; else b.lbl(o, e, `${src}.expression`, 'label', {maxWords: 3});
    if (isOp) b.trace.push({object: o.id, field: 'label', text: sym, source: 'structural'});
    b.show(o, s, isOp ? undefined : spoken(b, s, e));
    if (!isOp) { b.ev(s, o.id, 'scale', {value: 1.35, dur: 0.8}, 0.7); b.ev(s, o.id, 'highlight', {dur: 1.4}, 0.9); b.focusOn(s, o.id); b.claim(s, `${e} is a term of the relationship ${expr}`, [o.id]); }
  });
  const lastTerm = b.objs.filter((o) => o.type === 'shape' && o.shape === 'cube');
  const fin = Math.max(...b.objs.map((o) => o.show?.s ?? 1), 1);
  lastTerm.forEach((o, i) => b.ev(fin, o.id, 'bounce', {value: 0.5}, 2.0 + i * 0.25));
}

/** One cause fans out to its effects, which grow one by one. */
export function causeEffect(b: Builder, cause: string, effects: string[], src: string): void {
  const ef = effects.slice(0, 4);
  b.planLabels(ef.length + 1);
  const c = node(b, cause, 0, [-5.0, 0, 0], {size: 2.0, color: 'amber', shape: 'cone'});
  b.lbl(c, cause, `${src}.cause`, 'label', {maxWords: 5});
  b.show(c, 1, undefined, 0.12);
  b.ev(1, c.id, 'pulse', {dur: 1.2}, 1.0);
  const zs = ef.length === 1 ? [0] : ef.map((_, i) => R(-2.4 + (i * 4.8) / (ef.length - 1)));
  const sent = b.bind(ef);
  ef.forEach((e, i) => {
    const p: V3 = [4.8, 0, zs[i]];
    const x = node(b, e, i + 2, p, {size: 1.15, color: PALETTE[[3, 1, 4, 5][i]], shape: 'sphere'});
    b.lbl(x, e, `${src}.effects[${i}]`, 'label', {maxWords: 5});
    b.show(x, sent[i], spoken(b, sent[i], e));
    const a = link(b, [-5.0, 0, 0], p, 1.6, 0.9, 'amber'); a.show = x.show;
    b.ev(sent[i], x.id, 'scale', {value: 1.3, dur: 0.9}, 0.9); b.ev(sent[i], x.id, 'bounce', {value: 0.6}, 0.3); b.ev(sent[i], c.id, 'pulse', {dur: 0.7}, 0.1);
    b.focusOn(sent[i], x.id, c.id);
    b.claim(sent[i], `${e} follows from the cause: ${cause}`, [x.id, a.id]);
  });
}

const NUM_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
/** How an option written with digits is SPOKEN ("-3/5" -> "minus three by five"), so a narrated answer matches an option written as a number. */
const spokenForm = (t: string): string =>
  t.replace(/[−–]/g, '-').replace(/\d+/g, (m) => (Number(m) <= 20 ? ` ${NUM_WORDS[Number(m)]} ` : m)).replace(/-(?=\s*[a-z0-9])/g, ' minus ').replace(/\//g, ' by ');

/** Question with options on pedestals; the verdict is shown only if the narration itself gives the answer. */
export function quiz(b: Builder, question: string, options: string[], answer: number, src: string): void {
  const opts = options.slice(0, 4);
  b.planLabels(opts.length + 1);
  const q = b.add({id: b.id('question'), type: 'prop', prop: 'magnifier', pos: [0, 0, -2.4], size: 1.5});
  b.lbl(q, question, `${src}.question`, 'label', {maxWords: 5});
  b.show(q, 1, undefined, 0.12); b.ev(1, q.id, 'bounce', {value: 0.7}, 1.0);
  const xs = rowXs(opts.length, 11, 4.2);
  const sent = b.bind(opts);
  const ped = opts.map((t, i) => {
    const o = b.add({id: b.id(`option${i + 1}`), type: 'shape', shape: 'cube', pos: [xs[i], 0, 1.6], size: 1.6, color: PALETTE[[0, 2, 4, 1][i]]});
    b.lbl(o, t, `${src}.options[${i}]`, 'label', {maxWords: 5});
    b.show(o, Math.max(1, sent[i]), spoken(b, Math.max(1, sent[i]), t));
    b.ev(sent[i], o.id, 'bounce', {value: 0.6}, 0.8);
    b.focusOn(sent[i], o.id, q.id);
    b.claim(sent[i], `Option: ${t}`, [o.id]);
    return o;
  });
  const half = Math.ceil(b.S / 2);
  let vs = 0, bestD = 0;
  for (let j = half; j <= b.S; j++) {
    const st = new Set(tokens(b.sc.sentences[j - 1].text));
    const sc = (t: string) => [...new Set([...tokens(t), ...tokens(spokenForm(t))])].filter((x) => st.has(x)).length;
    const wrong = Math.max(0, ...opts.filter((_, i) => i !== answer).map(sc));
    const d = sc(opts[answer] ?? '') - wrong;
    if (d > bestD) { bestD = d; vs = j; }
  }
  if (vs && ped[answer]) {
    ped.forEach((o, i) => { if (i === answer) { b.ev(vs, o.id, 'color', {color: 'green'}, 0.4); b.ev(vs, o.id, 'bounce', {value: 1}, 0.6); b.ev(vs, o.id, 'spin', {value: 1, dur: 1.6}, 0.8); } else b.ev(vs, o.id, 'color', {color: 'grey'}, 0.4); });
    b.focusOn(vs, ped[answer].id, q.id);
    b.claim(vs, `The narration gives the answer: ${opts[answer]}`, [ped[answer].id]);
  } else b.notes.push('quiz: the narration does not state the answer, so no verdict is drawn');
}

/** A quantity against another: a curve drawn from the described shape, plus a real chaotic simulation when the text is about uncertainty. */
export function graph(b: Builder, x: string, y: string, shape: string, src: string): void {
  const text = `${x} ${y} ${shape} ${b.sc.title} ${b.sc.sentences.map((s) => s.text).join(' ')}`;
  const sim = simFor(text);
  b.planLabels(2);
  const sent = b.bind([shape, y]);
  const ch = b.add({id: b.id('curve'), type: 'chart', chart: 'curve', series: [curveFrom(shape)], seriesColors: ['amber'], pos: [sim ? -4.2 : 0, 0.6, 0], size: sim ? 2.2 : 2.8, show: b.A(1, 0.12)});
  b.lbl(ch, x, `${src}.x_label`, 'xLabel', {max: 20, maxWords: 3}); b.lbl(ch, y, `${src}.y_label`, 'yLabel', {max: 20, maxWords: 3});
  b.ev(Math.min(2, b.S), ch.id, 'start', {}, 0.2);
  b.focusOn(1, ch.id); b.focusOn(Math.min(2, b.S), ch.id);
  // a marker rides the curve sentence by sentence, so the reader's eye follows the quantity as it is described
  const ser = ch.series![0], W = 4.4 * (ch.size ?? 1), H = 2.4 * (ch.size ?? 1), cp = ch.pos as V3;
  const at = (i: number): V3 => [R(cp[0] - W / 2 + (i / (ser.length - 1)) * W), R(cp[1] + (ser[i] / 100) * H), R(cp[2] + 0.12)];
  const mk = b.add({id: b.id('marker'), type: 'shape', shape: 'sphere', pos: at(0), size: 0.32, color: 'gold', show: b.A(Math.min(2, b.S), 0.5)});
  for (let s = Math.min(2, b.S); s <= b.S; s++) {
    const idx = Math.round(((s - Math.min(2, b.S) + 1) / (b.S - Math.min(2, b.S) + 1)) * (ser.length - 1));
    const len = Math.min(11, Math.max(1.5, (b.sc.sentences[s - 1].end - b.sc.sentences[s - 1].start) - 0.4));
    b.ev(s, mk.id, 'move', {to: at(idx), dur: R(len)}, 0.2);
  }
  b.claim(Math.min(2, b.S), `A marker follows the curve of ${y} against ${x}`, [mk.id]);
  b.claim(1, `A curve of ${y} against ${x}: ${shape}`, [ch.id]);
  if (sim && sim.sim === 'ensemble') {
    const so = b.add({id: b.id('ensemble'), type: 'sim', sim: 'ensemble', params: sim.params, pos: [5.0, 0, 0], show: b.A(Math.max(2, sent[0]), 0.2)});
    b.ev(Math.max(2, sent[0]), so.id, 'start', {}, 0.3); b.focusOn(Math.max(2, sent[0]), so.id, ch.id);
    b.claim(Math.max(2, sent[0]), 'Paths that start almost together drift apart (a computed chaotic system)', [so.id]);
  }
}

/** Setup, observation, conclusion. */
export function experiment(b: Builder, setup: string[], observe: string, conclusion: string, src: string): void {
  const su = setup.slice(0, 3);
  b.planLabels(su.length + 2);
  const sim = simFor(`${setup.join(' ')} ${observe} ${conclusion}`);
  const units = [...su, observe, conclusion];
  const sent = b.bind(units);
  const xs = rowXs(su.length, 8, 3.2, -2.2);
  su.forEach((t, i) => {
    // lab apparatus unless the director or the keyword table names a better prop for this setup item
    const plain = b.sc.direct?.props?.[unitKey(t)] === undefined && !propFor(t);
    const flask = plain ? b.add({id: b.id(`setup${i + 1}`), type: 'prop', prop: 'flask', variant: 'liquid', pos: [xs[i], 0, 0], size: 1.3}) : node(b, t, i, [xs[i], 0, 0], {size: 1.3});
    if (plain) b.unit(t, flask);
    b.lbl(flask, t, `${src}.setup[${i}]`, 'label', {maxWords: 4});
    b.show(flask, sent[i], spoken(b, sent[i], t));
    b.ev(sent[i], flask.id, 'bounce', {value: 0.6}, 0.8); b.focusOn(sent[i], flask.id);
    b.claim(sent[i], `Setup: ${t}`, [flask.id]);
  });
  const oS = sent[su.length];
  const mag = b.add({id: b.id('observe'), type: 'prop', prop: 'magnifier', pos: [xs[xs.length - 1] + 2.8, 0, 1.8], size: 1.3});
  b.lbl(mag, observe, `${src}.observe`, 'label', {maxWords: 5});
  b.show(mag, oS, spoken(b, oS, observe)); b.ev(oS, mag.id, 'bounce', {value: 0.8}, 0.8);
  if (sim) { const so = b.add({id: b.id('sim'), type: 'sim', sim: sim.sim, params: sim.params, body: sim.body, pos: [0, 0, -3.2], show: b.A(oS, 0.3)}); b.ev(oS, so.id, 'start', {}, 0.4); b.claim(oS, `${observe} is shown with a computed ${sim.sim} simulation`, [so.id]); }
  b.focusOn(oS, mag.id, b.objs[0].id); b.claim(oS, `Observe: ${observe}`, [mag.id]);
  const cS = Math.max(sent[su.length + 1], oS);
  const book = b.add({id: b.id('conclusion'), type: 'prop', prop: 'book', pos: [xs[0] - 0.4, 0, 3.4], size: 1.2});
  b.lbl(book, conclusion, `${src}.conclusion`, 'label', {maxWords: 5});
  b.show(book, cS, spoken(b, cS, conclusion)); b.ev(cS, book.id, 'bounce', {value: 0.9}, 0.8); b.ev(cS, book.id, 'highlight', {dur: 1.5}, 1.0);
  b.focusOn(cS, book.id, mag.id); b.claim(cS, `Conclusion: ${conclusion}`, [book.id]);
}

/** Summary points light up one by one around a ring. */
export function recap(b: Builder, points: string[], src: string): void {
  const pts = points.slice(0, 9);
  b.planLabels(Math.min(pts.length, 8));
  const {pts: ring} = ringPts(pts.length, 2.5, 0, 0, 3.4, 0.8);
  const sent = b.bind(pts);
  const core = b.add({id: 'core', type: 'shape', shape: 'sphere', pos: [0, 0, 0], size: 1.4, color: 'indigo', show: b.A(1, 0.12)});
  b.ev(1, core.id, 'spin', {value: 1, dur: 5}, 0.4);
  const nodes = pts.map((p, i) => {
    const n = node(b, p, i + 1, [ring[i][0], 0, ring[i][1]], {size: 1.0});
    if (i < 8) b.lbl(n, keyPhrase(p), `${src}.points[${i}]`, 'label', {maxWords: 2});
    b.show(n, sent[i], spoken(b, sent[i], p));
    b.ev(sent[i], n.id, 'bounce', {value: 0.7}, 0.9); b.ev(sent[i], core.id, 'pulse', {dur: 0.7}, 0.2);
    link(b, [0, 0, 0], [ring[i][0], 0, ring[i][1]], 1.0, 0.8, 'sky').show = n.show;
    b.focusOn(sent[i], n.id, core.id);
    b.claim(sent[i], `Recap point: ${p}`, [n.id]);
    return n;
  });
  const lastS = b.S;
  nodes.forEach((n, i) => b.ev(lastS, n.id, 'pulse', {dur: 0.9}, 2.2 + i * 0.18));
}

/** Opening hook: the hero object of the question, with a computed simulation when the question is about motion. */
export function hook(b: Builder, question: string, hookLine: string, src: string): void {
  const text = `${b.sc.title} ${question} ${hookLine}`;
  const sim = simFor(text);
  b.planLabels(2);
  if (sim) {
    const so = b.add({id: b.id('sim'), type: 'sim', sim: sim.sim, params: sim.params, body: sim.body, pos: [1.0, 0, 0], show: b.A(1, 0.2)});
    b.ev(1, so.id, 'start', {}, 0.6); b.focusOn(1, so.id);
    b.claim(1, `${question} is shown with a computed ${sim.sim} simulation`, [so.id]);
  } else {
    const hero = node(b, text, 0, [0, 0, 0], {size: 2.0, color: 'indigo', shape: 'sphere'});
    b.lbl(hero, keyPhrase(question), `${src}.question`, 'label', {maxWords: 3});
    b.show(hero, 1, undefined, 0.12); b.ev(1, hero.id, 'bounce', {value: 0.9}, 0.9); b.ev(1, hero.id, 'spin', {value: 1, dur: 4}, 1.4);
    b.focusOn(1, hero.id); b.claim(1, question, [hero.id]);
  }
}

/** Adds props the narration itself mentions (each at the sentence that names it), on a back row, so the picture follows the words. */
export function enrich(b: Builder, max: number): number {
  let added = 0;
  const shown = new Set(b.objs.filter((o) => o.type === 'prop').map((o) => o.prop));
  const xs = [-7.5, 7.5, -10, 10, -2.5, 2.5];
  for (let s = 1; s <= b.S && added < max; s++) {
    const m = propsMentioned(b.sc.sentences[s - 1].text).find((p) => !shown.has(p.prop) && p.score >= 1);
    if (!m) continue;
    const x = xs[added % xs.length];
    const clash = b.objs.some((o) => o.pos && Math.hypot(o.pos[0] - x, o.pos[2] + 5) < 2.4);
    if (clash) continue;
    shown.add(m.prop);
    const o = b.add({id: b.id(m.prop), type: 'prop', prop: m.prop, variant: m.variant, pos: [x, 0, -5.2], size: 1.2});
    b.show(o, s, m.prop.split('_')[0]);
    b.ev(s, o.id, 'bounce', {value: 0.7}, 0.8);
    b.claim(s, `${m.prop.replace('_', ' ')} is drawn because the narration mentions it`, [o.id]);
    added++;
  }
  return added;
}

export const _helpers = {list, pairs, label, S, P, flatStrings, wordCount};
