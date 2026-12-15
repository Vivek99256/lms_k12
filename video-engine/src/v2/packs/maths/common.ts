// Small helpers shared by the maths components (pure; no React).
import type {Surface} from '../../theme.tsx';
import {p} from '../../params.ts';
import type {ParamSchema} from '../../params.ts';
import {LABEL_KEYS} from './labels.ts';

/** Accent colour pair for the n-th item (wraps). */
export const accent = (s: Surface, i: number) => s.accents[((i % s.accents.length) + s.accents.length) % s.accents.length];

/** Shared schema for the optional `labels` override (any subset of the default label keys). */
export const labelsSchema = (): ParamSchema => p.optional(p.obj(Object.fromEntries(LABEL_KEYS.map((k) => [k, p.optional(p.str())])), {description: 'Override any default wording (placeholders such as {x} are filled in). Defaults exist for English, Hindi and Gujarati.'}));

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Progress of a sub-interval [a,b] of a 0..1 timeline, eased out. */
export const slice = (t: number, a: number, b: number) => { const v = clamp01((t - a) / (b - a)); return 1 - Math.pow(1 - v, 3); };
