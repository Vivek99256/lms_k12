// Hand-written types for the parts of edu-core/math that the maths pack uses (the core itself is untyped JSDoc .mjs). Keep in step with edu-core/SPEC.md.
export class Rational {
  readonly num: bigint;
  readonly den: bigint;
  static of(n: bigint | number | string | Rational, d?: bigint | number | string | Rational): Rational;
  static parse(s: string): Rational;
  static tryParse(s: string): Rational | null;
  static from(v: unknown): Rational;
  add(o: Rational): Rational;
  sub(o: Rational): Rational;
  mul(o: Rational): Rational;
  div(o: Rational): Rational;
  neg(): Rational;
  abs(): Rational;
  reciprocal(): Rational;
  pow(e: number | bigint): Rational;
  cmp(o: Rational): -1 | 0 | 1;
  eq(o: Rational): boolean;
  lt(o: Rational): boolean;
  lte(o: Rational): boolean;
  gt(o: Rational): boolean;
  gte(o: Rational): boolean;
  isInteger(): boolean;
  isZero(): boolean;
  sign(): -1 | 0 | 1;
  toString(): string;
  toDecimal(maxDigits?: number): string;
  toJSON(): {num: string; den: string};
}
/** A parsed maths tree node: `type` selects the other fields (see edu-core/math/ast.mjs). Narrowed by maths-core.ts. */
export type RawMathNode = {type: string; start: number; end: number; [k: string]: unknown};
export type MathError = {code: string; message: string; pos: number};
export type VerifyStatus = 'verified' | 'refuted' | 'unknown';
export type VerifyResult = {status: VerifyStatus; reason: string; detail?: Record<string, unknown>};
export function parseMath(source: string, opts?: Record<string, unknown>): {ok: true; node: RawMathNode; warnings: MathError[]} | {ok: false; errors: MathError[]};
export function evaluate(node: RawMathNode, env?: Record<string, Rational>): {ok: true; value: Rational} | {ok: false; code: string; message: string};
export function analyseMath(source: string): {valid: boolean; errors: MathError[]; kind: string; variables: string[]; evaluable: boolean; hasDivisionByZero: boolean; value?: {num: string; den: string}};
export function verifyEquals(a: unknown, b: unknown): VerifyResult;
export function verifySteps(steps: unknown[], opts?: {kind?: 'expression' | 'equation' | 'inequality' | 'auto'; variable?: string}): {status: VerifyStatus; kind: string | null; steps: (VerifyResult & {index: number; source: string})[]; firstRefuted: number | null};
export function solveLinear(equation: unknown, variable?: string): Rational | {status: 'unknown'; reason: string; detail?: Record<string, unknown>};
export function solveEquation(equation: unknown, variable?: string): {status: 'ok'; kind: 'unique' | 'multiple' | 'none' | 'all'; roots: Rational[]; degree: number; variable: string | null} | {status: 'unknown'; reason: string};
export function equationStep(before: RawMathNode, after: RawMathNode): VerifyResult;
export function findMathSpans(text: string, opts?: {lang?: string}): {start: number; end: number; source: string; display: string; explicit: boolean; kind: string}[];
export function speakMath(spanOrSource: unknown, lang: string, opts?: Record<string, unknown>): {ok: boolean; spoken: string; pieces: {from: number; to: number; text: string}[]};
export function verifyClaim(input: unknown, opts?: {variablesAre?: 'identity' | 'equation'}): VerifyResult;
export function printMath(node: RawMathNode): string;
export function collectVariables(node: RawMathNode, includePi?: boolean): string[];
export class Poly { [k: string]: unknown }
export function polyFromNode(node: RawMathNode): {ok: true; poly: Poly} | {ok: false; reason: string};
