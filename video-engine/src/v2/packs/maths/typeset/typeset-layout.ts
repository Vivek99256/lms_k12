// Pure maths typesetting: an expression (text or parse tree) becomes an `InkLayout` (positioned text runs and rules, see ink-types.ts) with stacked fractions,
// mixed numbers, exponents and subscripts, brackets and radicals sized to their content, spaced operators and U+2212 minus. No React, no browser: text is
// measured with the real advance widths of the shipped fonts (font-metrics.ts), so the same layout drives the typed renderer and the handwriting writer.
// Coordinates are y-down; while building, the baseline is y = 0 and things above it are negative.
import {parseExpression} from '../../../maths-core.ts';
import type {MathNode, Slot} from '../../../maths-core.ts';
import type {InkItem, InkLayout} from '../../../ink-types.ts';
import {INTER_METRICS, KALAM_METRICS} from './font-metrics.ts';

export type Role = 'number' | 'variable' | 'operator' | 'relation' | 'numerator' | 'denominator' | 'whole' | 'bracket' | 'exponent' | 'unit' | 'rule' | 'radical';
export const ROLES: Role[] = ['number', 'variable', 'operator', 'relation', 'numerator', 'denominator', 'whole', 'bracket', 'exponent', 'unit', 'rule', 'radical'];
export type TextFont = 'ui' | 'hand';

/** An `InkLayout` plus what a teaching renderer needs: a role per item (for colouring), the term (token) structure and where the first relation sits. */
export type TypesetLayout = InkLayout & {
  /** One role per entry of `items`. */
  roles: Role[];
  /** Number of terms: the operands and operators of the top level, in reading order. `items[i].token` indexes this. */
  tokenCount: number;
  /** Plain text of each term (for tests and highlight tables). */
  tokenText: string[];
  /** Horizontal centre of the first relation sign (= < etc.), or null when there is none. Used to align rows on it. */
  relX: number | null;
  /** The size in px the layout was built at. */
  size: number;
  /** Set when the text could not be read as maths: the layout then shows the text as written. */
  error?: string;
};

export type LayoutOptions = {size: number; font?: TextFont; weight?: number};

// ------------------------------------------------------------------------------------------------ measuring

const FM: Record<TextFont, {m: Record<string, number[]>; axis: number}> = {
  ui: {m: INTER_METRICS, axis: 0.285},
  hand: {m: KALAM_METRICS, axis: 0.33},
};
const weightFactor = (w: number) => 1 + (w - 400) * 0.00018;
const isMark = /\p{M}/u;

/** Width in px of `text` at `size`. Exact for the characters in font-metrics.ts; other scripts use a per-letter estimate (marks take no width). */
export function textWidth(text: string, size: number, font: TextFont = 'ui', weight = 400): number {
  const m = FM[font].m;
  let units = 0;
  for (const ch of text) {
    const g = m[ch];
    if (g) units += g[0];
    else if (isMark.test(ch)) units += 0;
    else units += ch.charCodeAt(0) > 0x0900 ? 640 : 600;
  }
  return (units * size / 1000) * weightFactor(weight);
}

// ------------------------------------------------------------------------------------------------ boxes

type Part = {item: InkItem; role: Role};
type Box = {w: number; asc: number; desc: number; parts: Part[]};

const moved = (b: Box, dx: number, dy: number): Part[] => b.parts.map(({item, role}) => ({
  role,
  item: item.kind === 'text' ? {...item, x: item.x + dx, y: item.y + dy} : {...item, x1: item.x1 + dx, x2: item.x2 + dx, y1: item.y1 + dy, y2: item.y2 + dy},
}));
const retag = (b: Box, role: Role): Box => ({...b, parts: b.parts.map((p) => ({...p, role}))});
const emptyBox = (w = 0): Box => ({w, asc: 0, desc: 0, parts: []});

/** Place boxes left to right on a shared baseline; a number between boxes is a gap in px. */
function cat(seq: (Box | number)[]): Box {
  let x = 0, asc = 0, desc = 0;
  const parts: Part[] = [];
  for (const s of seq) {
    if (typeof s === 'number') { x += s; continue; }
    parts.push(...moved(s, x, 0));
    x += s.w; asc = Math.max(asc, s.asc); desc = Math.max(desc, s.desc);
  }
  return {w: x, asc, desc, parts};
}

const DESCENDERS = /[gjpqy,;()[\]{}|/√]/;

class Setter {
  readonly font: TextFont;
  readonly weight: number;
  readonly slots: Record<string, Slot>;
  tok = 0;
  relX: number | null = null;
  constructor(opts: LayoutOptions, slots: Record<string, Slot>) { this.font = opts.font ?? 'ui'; this.weight = opts.weight ?? 400; this.slots = slots; }

  get axis() { return FM[this.font].axis; }

  text(str: string, S: number, role: Role, o: {italic?: boolean; weight?: number} = {}): Box {
    const weight = o.weight ?? this.weight;
    const w = textWidth(str, S, this.font, weight);
    const item: InkItem = {kind: 'text', text: str, x: 0, y: 0, size: S, font: this.font, weight, ...(o.italic && this.font === 'ui' ? {italic: true} : {}), token: this.tok};
    return {w, asc: 0.74 * S, desc: DESCENDERS.test(str) ? 0.21 * S : 0, parts: [{item, role}]};
  }

  rule(x1: number, x2: number, y: number, width: number, role: Role = 'rule'): Part {
    return {role, item: {kind: 'rule', x1, y1: y, x2, y2: y, width, token: this.tok}};
  }
  ruleW(S: number) { return Math.max(2, S * 0.055); }

  // ---- glyph that grows with its content (brackets, bars): a scaled glyph, thinner when large so strokes stay even
  stretch(ch: string, S: number, content: Box, role: Role): Box {
    const g = FM[this.font].m[ch] ?? [400, 100, -130, 300, 770];
    const [adv, , yMin, , yMax] = g;
    const need = content.asc + content.desc;
    const natural = (yMax - yMin) / 1000 * S;
    const target = Math.max(natural, need + 0.16 * S);
    const size = target / ((yMax - yMin) / 1000);
    const k = size / S;
    const weight = this.font === 'ui' ? Math.round(Math.min(this.weight, Math.max(120, 400 / Math.pow(k, 1.1)))) : this.weight;
    const centre = (-content.asc + content.desc) / 2;
    const y = centre + ((yMin + yMax) / 2) * size / 1000;
    const item: InkItem = {kind: 'text', text: ch, x: 0, y, size, font: this.font, weight, token: this.tok};
    const w = adv * size / 1000 * weightFactor(weight);
    return {w, asc: Math.max(content.asc, -(y - yMax * size / 1000)), desc: Math.max(content.desc, y - yMin * size / 1000), parts: [{item, role}]};
  }

  brackets(content: Box, kind: '(' | '[' | '{', S: number): Box {
    const close = kind === '(' ? ')' : kind === '[' ? ']' : '}';
    const l = this.stretch(kind, S, content, 'bracket'), r = this.stretch(close, S, content, 'bracket');
    const pad = 0.03 * S;
    return cat([l, pad, content, pad, r]);
  }

  frac(num: Box, den: Box, S: number): Box {
    const pad = 0.14 * S, t = this.ruleW(S), gap = 0.16 * S;
    const w = Math.max(num.w, den.w) + 2 * pad;
    const ruleY = -this.axis * S;
    const nY = ruleY - t / 2 - gap - num.desc;
    const dY = ruleY + t / 2 + gap + den.asc;
    const parts = [...moved(retag(num, 'numerator'), (w - num.w) / 2, nY), this.rule(0.04 * S, w - 0.04 * S, ruleY, t), ...moved(retag(den, 'denominator'), (w - den.w) / 2, dY)];
    return {w, asc: -nY + num.asc, desc: dY + den.desc, parts};
  }

  supBox(base: Box, exp: Box, S: number): Box {
    const raise = 0.4 * S + Math.max(0, base.asc - 0.76 * S) * 0.85;
    const gap = 0.02 * S;
    const b = cat([base, gap]);
    const parts = [...b.parts, ...moved(retag(exp, 'exponent'), b.w, -raise)];
    return {w: b.w + exp.w, asc: Math.max(base.asc, raise + exp.asc), desc: base.desc, parts};
  }

  subBox(base: Box, sub: Box, S: number): Box {
    const drop = 0.16 * S;
    const parts = [...base.parts, ...moved(retag(sub, 'exponent'), base.w + 0.02 * S, drop)];
    return {w: base.w + 0.02 * S + sub.w, asc: base.asc, desc: Math.max(base.desc, drop + sub.desc), parts};
  }

  sqrt(arg: Box, S: number): Box {
    const g = FM[this.font].m['√'] ?? [629, 37, 0, 599, 728];
    const [adv, , yMin, xMax, yMax] = g;
    const gap = 0.1 * S;
    const need = arg.asc + gap + arg.desc + 0.04 * S;
    const size = Math.max(S, need / ((yMax - yMin) / 1000));
    const k = size / S;
    const weight = this.font === 'ui' ? Math.round(Math.min(this.weight, Math.max(120, 400 / Math.pow(k, 1.1)))) : this.weight;
    const t = Math.max(2, this.ruleW(S) * 0.9);
    const glyphBaseline = arg.desc + 0.02 * S - (yMin * size) / 1000;
    const top = glyphBaseline - (yMax * size) / 1000;
    const gw = adv * size / 1000 * weightFactor(weight);
    const gItem: InkItem = {kind: 'text', text: '√', x: 0, y: glyphBaseline, size, font: this.font, weight, token: this.tok};
    const barStart = xMax * size / 1000 * weightFactor(weight) - 0.6;
    const pad = 0.12 * S;
    const w = gw + arg.w + pad;
    return {
      w, asc: Math.max(arg.asc + gap, -top + t / 2), desc: Math.max(arg.desc, glyphBaseline + (yMin * size) / 1000),
      parts: [{item: gItem, role: 'radical'}, this.rule(barStart, w, top + t / 2, t, 'radical'), ...moved(arg, gw + 0.04 * S, 0)],
    };
  }

  // ---- tree walk -------------------------------------------------------------------------------

  strip(n: MathNode): MathNode { return n.type === 'group' && n.bracket === '(' ? this.strip(n.arg) : n; }

  sym(ch: string, S: number, role: Role): Box { return this.text(ch, S, role); }

  node(n: MathNode, S: number): Box {
    switch (n.type) {
      case 'num': {
        if (n.form === 'vulgar') return this.frac(this.text(n.value.num.toString(), S * 0.86, 'number'), this.text(n.value.den.toString(), S * 0.86, 'number'), S);
        return this.text(n.raw, S, 'number');
      }
      case 'var': {
        const slot = this.slots[n.name];
        if (slot) {
          if (slot.kind === 'currency' && slot.text.length > 1) return cat([this.text('₹', S, 'unit'), 0.03 * S, this.text(slot.text.slice(1), S, 'number')]);
          return this.text(slot.text, S, 'unit');
        }
        const base = this.text(n.name, S, 'variable', {italic: true});
        return n.sub ? this.subBox(base, this.text(n.sub, S * 0.62, 'variable'), S) : base;
      }
      case 'const': return this.text('π', S, 'variable');
      case 'neg': return cat([this.sym('−', S, 'operator'), 0.03 * S, this.node(n.arg, S)]);
      case 'pos': return cat([this.sym('+', S, 'operator'), 0.03 * S, this.node(n.arg, S)]);
      case 'percent': return cat([this.node(n.arg, S), this.text('%', S, 'unit')]);
      case 'group': return this.brackets(this.node(n.arg, S), n.bracket, S);
      case 'abs': {
        const inner = this.node(n.arg, S);
        return cat([this.stretch('|', S, inner, 'bracket'), 0.04 * S, inner, 0.04 * S, this.stretch('|', S, inner, 'bracket')]);
      }
      case 'sqrt': return this.sqrt(this.node(this.strip(n.arg), S), S);
      case 'pow': return this.supBox(this.node(n.left, S), this.node(this.strip(n.right), S * 0.62), S);
      case 'mixed': {
        const whole = retag(this.text(n.whole.num.toString(), S, 'number'), 'whole');
        const f = this.frac(this.text(n.numer.num.toString(), S * 0.86, 'number'), this.text(n.denom.num.toString(), S * 0.86, 'number'), S);
        return cat([whole, 0.1 * S, f]);
      }
      case 'div': {
        if (n.style === 'slash') {
          if (n.left.type === 'neg' || n.left.type === 'pos') {
            const inner = this.frac(this.node(this.strip(n.left.arg), S * 0.86), this.node(this.strip(n.right), S * 0.86), S);
            return cat([this.sym(n.left.type === 'neg' ? '−' : '+', S, 'operator'), 0.04 * S, inner]);
          }
          return this.frac(this.node(this.strip(n.left), S * 0.86), this.node(this.strip(n.right), S * 0.86), S);
        }
        return this.ops(this.flatten(n), S, false);
      }
      case 'mul': {
        if (!n.implicit) return this.ops(this.flatten(n), S, false);
        const l = this.node(n.left, S), r = this.node(n.right, S);
        const leftSlot = n.left.type === 'var' && this.slots[n.left.name]?.kind === 'currency';
        const rightSlot = n.right.type === 'var' ? this.slots[n.right.name] : undefined;
        const gap = leftSlot ? 0.02 * S : rightSlot ? (rightSlot.text === '°' ? 0 : rightSlot.kind === 'tuple' ? 0.03 * S : 0.2 * S) : n.right.type === 'group' ? 0.05 * S : n.right.type === 'var' ? 0.03 * S : 0.06 * S;
        return cat([l, gap, r]);
      }
      case 'add': case 'sub': case 'rel': case 'chain': return this.ops(this.flatten(n), S, false);
    }
  }

  flatten(n: MathNode): ({operand: MathNode} | {op: string; relation: boolean})[] {
    switch (n.type) {
      case 'rel': return [...this.flatten(n.left), {op: n.op, relation: true}, ...this.flatten(n.right)];
      case 'chain': {
        const out: ({operand: MathNode} | {op: string; relation: boolean})[] = [];
        n.operands.forEach((o, i) => { if (i > 0) out.push({op: n.ops[i - 1], relation: true}); out.push(...this.flatten(o)); });
        return out;
      }
      case 'add': return [...this.flatten(n.left), {op: '+', relation: false}, ...this.flatten(n.right)];
      case 'sub': return [...this.flatten(n.left), {op: '−', relation: false}, ...this.flatten(n.right)];
      case 'mul': return n.implicit ? [{operand: n}] : [...this.flatten(n.left), {op: '×', relation: false}, ...this.flatten(n.right)];
      case 'div': return n.style === 'obelus' ? [...this.flatten(n.left), {op: '÷', relation: false}, ...this.flatten(n.right)] : [{operand: n}];
      default: return [{operand: n}];
    }
  }

  /** Lay out a flat list of operands and operators. With `tokens` each part gets the next token number (the top level only). */
  ops(parts: ({operand: MathNode} | {op: string; relation: boolean})[], S: number, tokens: boolean): Box {
    const seq: (Box | number)[] = [];
    let x = 0;
    const keep = this.tok;
    for (const p of parts) {
      if ('operand' in p) {
        const b = this.node(p.operand, S);
        seq.push(b); x += b.w;
        if (tokens) this.tok += 1;
      } else {
        const g = (p.relation ? 0.2 : 0.14) * S;
        const b = this.sym(p.op, S, p.relation ? 'relation' : 'operator');
        seq.push(g); x += g;
        if (p.relation && this.relX === null && tokens) this.relX = x + b.w / 2;
        seq.push(b); x += b.w;
        seq.push(g); x += g;
        if (tokens) this.tok += 1;
      }
    }
    if (!tokens) this.tok = keep;
    return cat(seq);
  }
}

// ------------------------------------------------------------------------------------------------ public API

function finish(box: Box, opts: {size: number}, tokenCount: number, relX: number | null, error?: string): TypesetLayout {
  const parts = moved(box, 0, box.asc);
  const items = parts.map((p) => p.item);
  const roles = parts.map((p) => p.role);
  const tokenText: string[] = Array.from({length: tokenCount}, () => '');
  for (const it of items) {
    const t = it.token ?? 0;
    if (t < tokenCount) tokenText[t] += it.kind === 'text' ? it.text : '/';
  }
  return {width: box.w, height: box.asc + box.desc, baseline: box.asc, items, roles, tokenCount, tokenText, relX, size: opts.size, ...(error ? {error} : {})};
}

/** Typeset an expression written as text. Unreadable text is shown as written (with `error` set), so a render never fails. */
export function layoutExpression(source: string, opts: LayoutOptions): TypesetLayout {
  // A line may continue a chain of working with a leading relation: "= 17/12". The sign becomes term 0 and the rest follows.
  const lead = /^\s*(=|≈|≠|≤|≥|<|>)\s*(\S.*)$/s.exec(source);
  if (lead) {
    const rest = parseExpression(lead[2]);
    if (rest.ok) {
      const s = new Setter(opts, rest.slots);
      const sign = s.sym(lead[1], opts.size, 'relation');
      s.tok = 1;
      const body = s.ops(s.flatten(rest.node), opts.size, true);
      const gap = 0.2 * opts.size;
      return finish(cat([sign, gap, body]), opts, Math.max(2, s.tok), sign.w / 2);
    }
  }
  const parsed = parseExpression(source);
  if (!parsed.ok) {
    const s = new Setter(opts, {});
    return finish(s.text(source, opts.size, 'variable'), opts, 1, null, parsed.message);
  }
  return layoutNode(parsed.node, opts, parsed.slots);
}

export function layoutNode(node: MathNode, opts: LayoutOptions, slots: Record<string, Slot> = {}): TypesetLayout {
  const s = new Setter(opts, slots);
  const box = s.ops(s.flatten(node), opts.size, true);
  return finish(box, opts, Math.max(1, s.tok), s.relX);
}

/** One run of plain text (a label or sentence) as a layout, so text lines and maths lines share one renderer. Token 0. */
export function layoutText(text: string, opts: LayoutOptions & {role?: Role}): TypesetLayout {
  const s = new Setter(opts, {});
  const b = s.text(text, opts.size, opts.role ?? 'variable');
  return finish({...b, asc: Math.max(b.asc, 0.74 * opts.size), desc: Math.max(b.desc, 0.21 * opts.size)}, opts, 1, null);
}

/** Shift rows horizontally so their first relation signs line up (rows without one stay flush left). Returns the shifted rows and the common width. */
export function alignOnRelation(rows: TypesetLayout[]): {rows: TypesetLayout[]; width: number} {
  const anchor = Math.max(0, ...rows.map((r) => r.relX ?? 0));
  let width = 0;
  const out = rows.map((r) => {
    const dx = r.relX === null ? 0 : anchor - r.relX;
    width = Math.max(width, r.width + dx);
    if (dx === 0) return r;
    return {...r, width: r.width + dx, relX: r.relX === null ? null : r.relX + dx, items: r.items.map((it) => (it.kind === 'text' ? {...it, x: it.x + dx} : {...it, x1: it.x1 + dx, x2: it.x2 + dx}))};
  });
  return {rows: out.map((r) => ({...r, width})), width};
}

/** Recolour items by a function of (role, token). Returns a new layout. */
export function colorize(layout: TypesetLayout, pick: (role: Role, token: number) => string | undefined): TypesetLayout {
  return {...layout, items: layout.items.map((it, i) => { const c = pick(layout.roles[i], it.token ?? 0); return c ? {...it, color: c} : it; })};
}

/** Bounding box of each term (token), in the layout's own coordinates. Used for highlight plates behind a term. */
export function tokenBoxes(layout: TypesetLayout): {x: number; y: number; w: number; h: number}[] {
  const boxes: {x0: number; y0: number; x1: number; y1: number}[] = Array.from({length: layout.tokenCount}, () => ({x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity}));
  for (const it of layout.items) {
    const b = boxes[Math.min(it.token ?? 0, boxes.length - 1)];
    if (it.kind === 'text') {
      const w = textWidth(it.text, it.size, it.font === 'hand' ? 'hand' : 'ui', it.weight ?? 400);
      const x0 = it.anchor === 'middle' ? it.x - w / 2 : it.x;
      b.x0 = Math.min(b.x0, x0); b.x1 = Math.max(b.x1, x0 + w); b.y0 = Math.min(b.y0, it.y - 0.76 * it.size); b.y1 = Math.max(b.y1, it.y + 0.22 * it.size);
    } else {
      b.x0 = Math.min(b.x0, it.x1, it.x2); b.x1 = Math.max(b.x1, it.x1, it.x2); b.y0 = Math.min(b.y0, it.y1 - it.width / 2); b.y1 = Math.max(b.y1, it.y1 + it.width / 2);
    }
  }
  return boxes.map((b) => (b.x1 < b.x0 ? {x: 0, y: 0, w: 0, h: 0} : {x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0}));
}
