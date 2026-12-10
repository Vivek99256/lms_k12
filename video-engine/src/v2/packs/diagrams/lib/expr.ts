// A small, safe expression language for plotting y = f(x). No eval, no Function: a hand-written tokenizer and recursive-descent parser produce an
// AST that is evaluated by a closed switch. Grammar:
//   expr   := term (('+' | '-') term)*
//   term   := unary (('*' | '/' | implicit) unary)*        implicit multiplication: 2x, 3(x+1), x(x-1), 2sin(x), (x+1)(x-1)
//   unary  := ('-' | '+') unary | power
//   power  := atom ('^' unary)?                            right associative; -x^2 = -(x^2); 2^-x allowed
//   atom   := number | x | pi | e | name '(' expr ')' | '(' expr ')' | '|' not supported (use abs(...))
// names: sin cos tan sqrt abs ln.   Anything else (other identifiers, brackets, dots, strings, semicolons, ...) is rejected with a message.
// Pure; importable by plain Node.

export type Ast =
  | {t: 'num'; v: number}
  | {t: 'x'}
  | {t: 'neg'; a: Ast}
  | {t: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Ast; b: Ast}
  | {t: 'fn'; name: FnName; a: Ast};

export const FUNCTIONS = ['sin', 'cos', 'tan', 'sqrt', 'abs', 'ln'] as const;
export type FnName = typeof FUNCTIONS[number];
const FN_SET = new Set<string>(FUNCTIONS);

type Tok = {k: 'num'; v: number} | {k: 'id'; v: string} | {k: 'op'; v: string} | {k: 'end'};
export type ParseResult = {ok: true; ast: Ast; fn: (x: number) => number} | {ok: false; error: string};

const MAX_LEN = 200, MAX_DEPTH = 40;

function tokenize(src: string): Tok[] | string {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if ((c >= '0' && c <= '9') || c === '.') {
      let j = i;
      while (j < src.length && ((src[j] >= '0' && src[j] <= '9') || src[j] === '.')) j++;
      const text = src.slice(i, j);
      if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return `bad number "${text}"`;
      toks.push({k: 'num', v: Number(text)});
      i = j; continue;
    }
    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) {
      let j = i;
      while (j < src.length && ((src[j] >= 'a' && src[j] <= 'z') || (src[j] >= 'A' && src[j] <= 'Z'))) j++;
      const id = src.slice(i, j).toLowerCase();
      // split runs like "xsin" or "2xx" is not allowed; but "sinx" is not supported either: names must be separated or followed by '('
      toks.push({k: 'id', v: id});
      i = j; continue;
    }
    if ('+-*/^()'.includes(c)) { toks.push({k: 'op', v: c}); i++; continue; }
    if (c === '×') { toks.push({k: 'op', v: '*'}); i++; continue; }  // ×
    if (c === '÷') { toks.push({k: 'op', v: '/'}); i++; continue; }  // ÷
    if (c === '−') { toks.push({k: 'op', v: '-'}); i++; continue; }  // true minus
    if (c === 'π') { toks.push({k: 'id', v: 'pi'}); i++; continue; } // π
    return `unexpected character "${c}"`;
  }
  toks.push({k: 'end'});
  return toks;
}

class Parser {
  toks: Tok[]; pos = 0; depth = 0;
  constructor(toks: Tok[]) { this.toks = toks; }
  peek(): Tok { return this.toks[this.pos]; }
  next(): Tok { return this.toks[this.pos++]; }
  isOp(v: string) { const t = this.peek(); return t.k === 'op' && t.v === v; }
  guard() { if (++this.depth > MAX_DEPTH) throw new Error('expression is nested too deeply'); }
  expr(): Ast {
    this.guard();
    let a = this.term();
    while (this.isOp('+') || this.isOp('-')) { const op = (this.next() as {v: string}).v as '+' | '-'; a = {t: 'bin', op, a, b: this.term()}; }
    this.depth--;
    return a;
  }
  startsAtom(): boolean {
    const t = this.peek();
    return t.k === 'num' || t.k === 'id' || (t.k === 'op' && t.v === '(');
  }
  term(): Ast {
    let a = this.unary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/')) { const op = (this.next() as {v: string}).v as '*' | '/'; a = {t: 'bin', op, a, b: this.unary()}; }
      else if (this.startsAtom()) a = {t: 'bin', op: '*', a, b: this.power()};  // implicit multiplication binds like a product of powers
      else return a;
    }
  }
  unary(): Ast {
    if (this.isOp('-')) { this.next(); this.guard(); const a = this.unary(); this.depth--; return {t: 'neg', a}; }
    if (this.isOp('+')) { this.next(); return this.unary(); }
    return this.power();
  }
  power(): Ast {
    const base = this.atom();
    if (this.isOp('^')) { this.next(); this.guard(); const e = this.unary(); this.depth--; return {t: 'bin', op: '^', a: base, b: e}; }
    return base;
  }
  atom(): Ast {
    const t = this.next();
    if (t.k === 'num') return {t: 'num', v: t.v};
    if (t.k === 'id') {
      if (t.v === 'x') return {t: 'x'};
      if (t.v === 'pi') return {t: 'num', v: Math.PI};
      if (t.v === 'e') return {t: 'num', v: Math.E};
      if (FN_SET.has(t.v)) {
        if (!this.isOp('(')) throw new Error(`${t.v} needs parentheses, for example ${t.v}(x)`);
        this.next(); this.guard();
        const a = this.expr();
        this.depth--;
        if (!this.isOp(')')) throw new Error('missing )');
        this.next();
        return {t: 'fn', name: t.v as FnName, a};
      }
      throw new Error(`unknown name "${t.v}" (allowed: x, pi, e, ${FUNCTIONS.join(', ')})`);
    }
    if (t.k === 'op' && t.v === '(') {
      this.guard();
      const a = this.expr();
      this.depth--;
      if (!this.isOp(')')) throw new Error('missing )');
      this.next();
      return a;
    }
    throw new Error(t.k === 'end' ? 'expression ends unexpectedly' : `unexpected "${t.v}"`);
  }
}

export function evalAst(a: Ast, x: number): number {
  switch (a.t) {
    case 'num': return a.v;
    case 'x': return x;
    case 'neg': return -evalAst(a.a, x);
    case 'bin': {
      const l = evalAst(a.a, x), r = evalAst(a.b, x);
      switch (a.op) {
        case '+': return l + r;
        case '-': return l - r;
        case '*': return l * r;
        case '/': return r === 0 ? NaN : l / r;
        case '^': {
          if (l < 0 && !Number.isInteger(r)) {
            // odd roots of negative numbers (x^(1/3)) are real; other fractional powers are not
            const inv = 1 / r;
            if (Number.isInteger(inv) && Math.abs(inv) % 2 === 1) return -Math.pow(-l, r);
            return NaN;
          }
          return Math.pow(l, r);
        }
      }
      return NaN;
    }
    case 'fn': {
      const v = evalAst(a.a, x);
      switch (a.name) {
        case 'sin': return Math.sin(v);
        case 'cos': return Math.cos(v);
        case 'tan': return Math.abs(Math.cos(v)) < 1e-12 ? NaN : Math.tan(v);
        case 'sqrt': return v < 0 ? NaN : Math.sqrt(v);
        case 'abs': return Math.abs(v);
        case 'ln': return v <= 0 ? NaN : Math.log(v);
      }
    }
  }
  return NaN;
}

/** Parse `src`. Never throws. The returned function gives NaN where the expression is undefined (division by zero, sqrt of a negative, ...). */
export function parseExpression(src: string): ParseResult {
  if (typeof src !== 'string' || !src.trim()) return {ok: false, error: 'empty expression'};
  if (src.length > MAX_LEN) return {ok: false, error: `expression is longer than ${MAX_LEN} characters`};
  const toks = tokenize(src);
  if (typeof toks === 'string') return {ok: false, error: toks};
  try {
    const p = new Parser(toks);
    const ast = p.expr();
    if (p.peek().k !== 'end') {
      const t = p.peek();
      return {ok: false, error: t.k === 'op' && t.v === ')' ? 'unmatched )' : `unexpected "${'v' in t ? t.v : ''}"`};
    }
    return {ok: true, ast, fn: (x: number) => evalAst(ast, x)};
  } catch (e) {
    return {ok: false, error: e instanceof Error ? e.message : 'invalid expression'};
  }
}
