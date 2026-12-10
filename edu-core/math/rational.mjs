// @ts-check
// Exact rational numbers on BigInt. No floating point anywhere in this file.

/** @param {bigint} a @param {bigint} b */
function gcd(a, b) {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b !== 0n) {
    const t = a % b;
    a = b;
    b = t;
  }
  return a;
}

/** Largest bit length helper (cheap upper bound, no floats). @param {bigint} n */
export function bitLength(n) {
  if (n < 0n) n = -n;
  return n === 0n ? 0 : n.toString(2).length;
}

/**
 * Integer k-th root when exact, else null. n >= 0, k >= 1.
 * @param {bigint} n @param {number} k
 * @returns {bigint | null}
 */
export function exactIntRoot(n, k) {
  if (n < 0n) return null;
  if (n < 2n || k === 1) return n;
  // Binary search on [1, 2^(bits/k + 1)]
  let lo = 1n;
  let hi = 1n << BigInt(Math.floor(bitLength(n) / k) + 1);
  const K = BigInt(k);
  while (lo <= hi) {
    const mid = (lo + hi) >> 1n;
    const p = mid ** K;
    if (p === n) return mid;
    if (p < n) lo = mid + 1n;
    else hi = mid - 1n;
  }
  return null;
}

/** @param {unknown} v @returns {bigint} */
function toBigInt(v) {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) throw new TypeError('Rational: expected an integer, got a non-integer number');
    return BigInt(v);
  }
  if (typeof v === 'string' && /^[+-]?\d+$/.test(v.trim())) return BigInt(v.trim());
  throw new TypeError('Rational: expected an integer');
}

const DECIMAL = /^([+\-−])?(\d*)(?:\.(\d*))?$/;

export class Rational {
  /**
   * Internal: prefer Rational.of. Arguments must already be reduced with den > 0.
   * @param {bigint} num @param {bigint} den
   */
  constructor(num, den) {
    /** @type {bigint} */ this.num = num;
    /** @type {bigint} */ this.den = den;
    Object.freeze(this);
  }

  /**
   * @param {bigint | number | string | Rational} n
   * @param {bigint | number | string | Rational} [d]
   */
  static of(n, d = 1n) {
    const a = n instanceof Rational ? n : new Rational(toBigInt(n), 1n);
    const b = d instanceof Rational ? d : new Rational(toBigInt(d), 1n);
    if (b.num === 0n) throw new RangeError('Rational: division by zero');
    let num = a.num * b.den;
    let den = a.den * b.num;
    if (den < 0n) {
      num = -num;
      den = -den;
    }
    const g = gcd(num, den);
    return g > 1n ? new Rational(num / g, den / g) : new Rational(num, den);
  }

  /**
   * Exact parse of '5', '-3/4', '2.75', '.5', '0.125', '+7', '-0.5/2'.
   * Throws SyntaxError on bad input; use tryParse for a null result.
   * @param {string} s
   */
  static parse(s) {
    const r = Rational.tryParse(s);
    if (!r) throw new SyntaxError(`Rational: cannot parse "${String(s).slice(0, 40)}"`);
    return r;
  }

  /** @param {string} s @returns {Rational | null} */
  static tryParse(s) {
    if (typeof s !== 'string') return null;
    const t = s.trim();
    if (!t || t.length > 2000) return null;
    const slash = t.indexOf('/');
    if (slash >= 0) {
      const a = Rational.#parseDecimal(t.slice(0, slash).trim());
      const b = Rational.#parseDecimal(t.slice(slash + 1).trim());
      if (!a || !b || b.num === 0n) return null;
      return a.div(b);
    }
    return Rational.#parseDecimal(t);
  }

  /** @param {string} t */
  static #parseDecimal(t) {
    const m = DECIMAL.exec(t);
    if (!m) return null;
    const [, sign, intPart = '', frac = ''] = m;
    if (intPart === '' && frac === '') return null;
    const digits = (intPart + frac) || '0';
    let num = BigInt(digits);
    const den = 10n ** BigInt(frac.length);
    if (sign === '-' || sign === '−') num = -num;
    return Rational.of(num, den);
  }

  /** Coerce a Rational | bigint | integer number | string. @param {unknown} v */
  static from(v) {
    if (v instanceof Rational) return v;
    if (typeof v === 'string') return Rational.parse(v);
    if (v && typeof v === 'object' && 'num' in v && 'den' in v) {
      const o = /** @type {{num: unknown, den: unknown}} */ (v);
      return Rational.of(toBigInt(o.num), toBigInt(o.den));
    }
    return Rational.of(/** @type {bigint | number} */ (v));
  }

  /** @param {Rational} o */ add(o) { return Rational.of(this.num * o.den + o.num * this.den, this.den * o.den); }
  /** @param {Rational} o */ sub(o) { return Rational.of(this.num * o.den - o.num * this.den, this.den * o.den); }
  /** @param {Rational} o */ mul(o) { return Rational.of(this.num * o.num, this.den * o.den); }
  /** @param {Rational} o */ div(o) {
    if (o.num === 0n) throw new RangeError('Rational: division by zero');
    return Rational.of(this.num * o.den, this.den * o.num);
  }
  neg() { return new Rational(-this.num, this.den); }
  abs() { return this.num < 0n ? new Rational(-this.num, this.den) : this; }
  reciprocal() {
    if (this.num === 0n) throw new RangeError('Rational: division by zero');
    return this.num < 0n ? new Rational(-this.den, -this.num) : new Rational(this.den, this.num);
  }

  /**
   * Integer power. Negative exponents invert (zero base throws RangeError). 0^0 = 1 here;
   * the evaluator reports it as a domain error.
   * @param {number | bigint} e
   */
  pow(e) {
    const E = toBigInt(e);
    if (E > 100000n || E < -100000n) throw new RangeError('Rational: exponent too large');
    if (E === 0n) return ONE;
    const base = E < 0n ? this.reciprocal() : this;
    const k = E < 0n ? -E : E;
    return new Rational(base.num ** k, base.den ** k);
  }

  /** Exact k-th root as a Rational, or null when the result is not rational. @param {number} k */
  root(k) {
    if (this.num < 0n && k % 2 === 0) return null;
    const neg = this.num < 0n;
    const n = exactIntRoot(neg ? -this.num : this.num, k);
    const d = exactIntRoot(this.den, k);
    if (n === null || d === null) return null;
    return new Rational(neg ? -n : n, d);
  }

  /** @param {Rational} o @returns {-1 | 0 | 1} */
  cmp(o) {
    const l = this.num * o.den;
    const r = o.num * this.den;
    return l < r ? -1 : l > r ? 1 : 0;
  }
  /** @param {Rational} o */ eq(o) { return this.num === o.num && this.den === o.den; }
  /** @param {Rational} o */ lt(o) { return this.cmp(o) < 0; }
  /** @param {Rational} o */ lte(o) { return this.cmp(o) <= 0; }
  /** @param {Rational} o */ gt(o) { return this.cmp(o) > 0; }
  /** @param {Rational} o */ gte(o) { return this.cmp(o) >= 0; }
  isInteger() { return this.den === 1n; }
  isZero() { return this.num === 0n; }
  /** @returns {-1 | 0 | 1} */
  sign() { return this.num < 0n ? -1 : this.num > 0n ? 1 : 0; }

  toString() {
    return this.den === 1n ? this.num.toString() : `${this.num}/${this.den}`;
  }

  /**
   * Decimal text, truncated toward zero. A trailing "..." marks a non-terminating (or too long) expansion.
   * @param {number} [maxDigits]
   */
  toDecimal(maxDigits = 12) {
    if (this.den === 1n) return this.num.toString();
    const negative = this.num < 0n;
    const n = negative ? -this.num : this.num;
    let rem = n % this.den;
    let out = (n / this.den).toString();
    out += '.';
    let produced = 0;
    while (rem !== 0n && produced < maxDigits) {
      rem *= 10n;
      out += (rem / this.den).toString();
      rem %= this.den;
      produced += 1;
    }
    if (rem !== 0n) out += '...';
    return (negative ? '-' : '') + out;
  }

  toJSON() {
    return { num: this.num.toString(), den: this.den.toString() };
  }
}

export const ZERO = Rational.of(0);
export const ONE = Rational.of(1);
