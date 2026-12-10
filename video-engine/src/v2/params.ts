// A small, dependency-free parameter schema: enough to validate component parameters before a render, to document them in the catalogue and to
// describe them to a planner as JSON Schema. Erasable TypeScript only (importable by plain Node).
import type {Issue} from './types.ts';

type Base = {description?: string; optional?: boolean};
export type ParamSchema =
  | (Base & {kind: 'string'; minLength?: number; maxLength?: number; oneOf?: string[]; default?: string})
  | (Base & {kind: 'number'; min?: number; max?: number; integer?: boolean; default?: number})
  | (Base & {kind: 'boolean'; default?: boolean})
  | (Base & {kind: 'array'; item: ParamSchema; minItems?: number; maxItems?: number})
  | (Base & {kind: 'object'; shape: Record<string, ParamSchema>; allowExtra?: boolean})
  | (Base & {kind: 'any'})
  /** A maths expression written in plain text (`3/4 + 2/3`, `2x + 3 = 11`). Checked for syntax by the maths panels, not here. */
  | (Base & {kind: 'math'})
  /** A time reference (see `At` in types.ts). */
  | (Base & {kind: 'at'});

const opt = <T extends ParamSchema>(s: T, o?: Partial<Base>): T => ({...s, ...o});

export const p = {
  str: (o: Omit<Extract<ParamSchema, {kind: 'string'}>, 'kind'> = {}): ParamSchema => ({kind: 'string', ...o}),
  num: (o: Omit<Extract<ParamSchema, {kind: 'number'}>, 'kind'> = {}): ParamSchema => ({kind: 'number', ...o}),
  int: (o: Omit<Extract<ParamSchema, {kind: 'number'}>, 'kind' | 'integer'> = {}): ParamSchema => ({kind: 'number', integer: true, ...o}),
  bool: (o: Omit<Extract<ParamSchema, {kind: 'boolean'}>, 'kind'> = {}): ParamSchema => ({kind: 'boolean', ...o}),
  arr: (item: ParamSchema, o: Omit<Extract<ParamSchema, {kind: 'array'}>, 'kind' | 'item'> = {}): ParamSchema => ({kind: 'array', item, ...o}),
  obj: (shape: Record<string, ParamSchema>, o: Omit<Extract<ParamSchema, {kind: 'object'}>, 'kind' | 'shape'> = {}): ParamSchema => ({kind: 'object', shape, ...o}),
  any: (o: Base = {}): ParamSchema => ({kind: 'any', ...o}),
  math: (o: Base = {}): ParamSchema => ({kind: 'math', ...o}),
  at: (o: Base = {}): ParamSchema => ({kind: 'at', ...o}),
  /** Mark any schema optional. */
  optional: <T extends ParamSchema>(s: T, o?: Partial<Base>): T => opt(s, {...o, optional: true}),
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const AT_KEYS = ['cue', 'sentence', 'beat', 'ms', 'fraction', 'after'];

/** Validate `value` against `schema`. Returns every problem found (empty = valid). Never throws. */
export function validateParams(schema: ParamSchema, value: unknown, path = ''): Issue[] {
  const at = path || '(params)';
  const err = (message: string): Issue[] => [{path: at, message, level: 'error'}];
  if (value === undefined || value === null) return schema.optional || ('default' in schema && schema.default !== undefined) ? [] : err('is required');
  switch (schema.kind) {
    case 'any': return [];
    case 'string': {
      if (typeof value !== 'string') return err('must be text');
      if (schema.minLength !== undefined && value.length < schema.minLength) return err(`must be at least ${schema.minLength} characters`);
      if (schema.maxLength !== undefined && value.length > schema.maxLength) return err(`must be at most ${schema.maxLength} characters`);
      if (schema.oneOf && !schema.oneOf.includes(value)) return err(`must be one of: ${schema.oneOf.join(', ')}`);
      return [];
    }
    case 'math': return typeof value === 'string' && value.trim() !== '' ? [] : err('must be a maths expression written as text');
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return err('must be a number');
      if (schema.integer && !Number.isInteger(value)) return err('must be a whole number');
      if (schema.min !== undefined && value < schema.min) return err(`must be at least ${schema.min}`);
      if (schema.max !== undefined && value > schema.max) return err(`must be at most ${schema.max}`);
      return [];
    }
    case 'boolean': return typeof value === 'boolean' ? [] : err('must be true or false');
    case 'array': {
      if (!Array.isArray(value)) return err('must be a list');
      const out: Issue[] = [];
      if (schema.minItems !== undefined && value.length < schema.minItems) out.push(...err(`needs at least ${schema.minItems} items`));
      if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(...err(`allows at most ${schema.maxItems} items`));
      value.forEach((v, i) => out.push(...validateParams(schema.item, v, `${path}[${i}]`)));
      return out;
    }
    case 'object': {
      if (!isObj(value)) return err('must be an object');
      const out: Issue[] = [];
      for (const [k, s] of Object.entries(schema.shape)) out.push(...validateParams(s, value[k], path ? `${path}.${k}` : k));
      if (!schema.allowExtra) for (const k of Object.keys(value)) if (!(k in schema.shape)) out.push({path: path ? `${path}.${k}` : k, message: 'is not a known parameter', level: 'error'});
      return out;
    }
    case 'at': {
      if (!isObj(value) || !AT_KEYS.some((k) => k in value)) return err('must be a time reference such as {"cue":"name"} or {"sentence":0}');
      return [];
    }
  }
}

/** The schema as JSON Schema (draft 2020-12 subset), for the catalogue a planner reads. */
export function toJsonSchema(schema: ParamSchema): Record<string, unknown> {
  const d = schema.description ? {description: schema.description} : {};
  switch (schema.kind) {
    case 'any': return {...d};
    case 'string': return {type: 'string', ...d, ...(schema.oneOf ? {enum: schema.oneOf} : {}), ...(schema.minLength !== undefined ? {minLength: schema.minLength} : {}), ...(schema.maxLength !== undefined ? {maxLength: schema.maxLength} : {}), ...(schema.default !== undefined ? {default: schema.default} : {})};
    case 'math': return {type: 'string', ...d, 'x-kind': 'math'};
    case 'number': return {type: schema.integer ? 'integer' : 'number', ...d, ...(schema.min !== undefined ? {minimum: schema.min} : {}), ...(schema.max !== undefined ? {maximum: schema.max} : {}), ...(schema.default !== undefined ? {default: schema.default} : {})};
    case 'boolean': return {type: 'boolean', ...d, ...(schema.default !== undefined ? {default: schema.default} : {})};
    case 'array': return {type: 'array', items: toJsonSchema(schema.item), ...d, ...(schema.minItems !== undefined ? {minItems: schema.minItems} : {}), ...(schema.maxItems !== undefined ? {maxItems: schema.maxItems} : {})};
    case 'object': {
      const required = Object.entries(schema.shape).filter(([, s]) => !s.optional && !('default' in s && s.default !== undefined)).map(([k]) => k);
      return {type: 'object', properties: Object.fromEntries(Object.entries(schema.shape).map(([k, s]) => [k, toJsonSchema(s)])), ...(required.length ? {required} : {}), additionalProperties: !!schema.allowExtra, ...d};
    }
    case 'at': return {type: 'object', 'x-kind': 'at', ...d};
  }
}
