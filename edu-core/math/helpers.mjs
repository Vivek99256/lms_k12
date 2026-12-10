// Shared helpers for the maths tests (not a test file).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

/** @param {string} name */
export function loadVectors(name) {
  return JSON.parse(readFileSync(join(here, 'vectors', name), 'utf8'));
}

/** Deterministic integer PRNG (xorshift32), so failures are reproducible. @param {number} seed */
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  const next = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s;
  };
  return {
    /** integer in [0, n) */ int: (n) => next() % n,
    /** @template T @param {T[]} xs @returns {T} */ pick(xs) { return xs[next() % xs.length]; },
    chance: (pct) => next() % 100 < pct,
  };
}

/** Random expression text from a small grammar. @param {ReturnType<typeof rng>} r @param {number} depth @param {boolean} withVars */
export function randomExpr(r, depth, withVars = false) {
  if (depth <= 0 || r.chance(25)) {
    const k = r.int(withVars ? 6 : 5);
    if (k === 0) return String(r.int(20));
    if (k === 1) return `${r.int(10)}.${r.int(100)}`;
    if (k === 2) return `${r.int(9) + 1}/${r.int(9) + 1}`;
    if (k === 3) return r.pick(['½', '¼', '¾', '⅓', '⅔']);
    if (k === 4) return `${r.int(12) + 1}`;
    return r.pick(['x', 'y', 'a', 'b']);
  }
  const a = randomExpr(r, depth - 1, withVars);
  const b = randomExpr(r, depth - 1, withVars);
  switch (r.int(12)) {
    case 0: return `${a} + ${b}`;
    case 1: return `${a} − ${b}`;
    case 2: return `${a} × ${b}`;
    case 3: return `${a} ÷ ${b}`;
    case 4: return `(${a})`;
    case 5: return `[${a} + ${b}]`;
    case 6: return `-(${a})`;
    case 7: return `(${a})^${r.int(4)}`;
    case 8: return `√(${a})`;
    case 9: return `|${a} − ${b}|`;
    case 10: return `(${a})(${b})`;
    default: return `${a} * ${b}`;
  }
}
