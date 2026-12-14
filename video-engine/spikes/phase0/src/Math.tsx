import React from 'react';
import {FONT_SANS} from './tokens';
import {toString as qs, type Q} from '../shared-sample/rational';

// ---------- expression model ----------
export type Tok =
  | {t: 'frac'; n: Tok[]; d: Tok[]; role?: string}
  | {t: 'int'; v: string; role?: string}
  | {t: 'sign'}                         // a unary minus belonging to the following number
  | {t: 'op'; v: '+' | '\u2212' | '\u00d7' | '\u00f7' | '=' | '\u2260'}
  | {t: 'open' | 'close'; v: '(' | ')' | '{' | '}'};

export type MathTheme = {num: string; den: string; bar: string; sign: string; op: string; int: string; bracket: string; ans: string};
export const MATH_DARK: MathTheme = {num: '#8CCBFF', den: '#FFD45E', bar: '#F4F1E8', sign: '#FF8C73', op: '#B7CEC6', int: '#F4F1E8', bracket: '#B7CEC6', ans: '#6FE3B5'};
export const MATH_LIGHT: MathTheme = {num: '#1D4ED8', den: '#B45309', bar: '#1B2540', sign: '#B91C1C', op: '#667085', int: '#1B2540', bracket: '#667085', ans: '#0F766E'};

/** A rational as tokens: optional sign, then a stacked fraction or a whole number. */
export const tq = (a: Q): Tok[] => {
  const s: Tok[] = a.n < 0n ? [{t: 'sign'}] : [];
  const n = (a.n < 0n ? -a.n : a.n).toString();
  return a.d === 1n ? [...s, {t: 'int', v: n}] : [...s, {t: 'frac', n: [{t: 'int', v: n}], d: [{t: 'int', v: a.d.toString()}]}];
};
export const op = (v: Extract<Tok, {t: 'op'}>['v']): Tok => ({t: 'op', v});
export const par = (inner: Tok[], kind: '(' | '{' = '('): Tok[] => [{t: 'open', v: kind}, ...inner, {t: 'close', v: kind === '(' ? ')' : '}'}];
export const fr = (n: Tok[] | string, d: Tok[] | string, role?: string): Tok => ({t: 'frac', n: typeof n === 'string' ? [{t: 'int', v: n}] : n, d: typeof d === 'string' ? [{t: 'int', v: d}] : d, role});
export const plain = (toks: Tok[]): string => toks.map((t) => (t.t === 'frac' ? `${plain(t.n)}/${plain(t.d)}` : t.t === 'int' ? t.v : t.t === 'sign' ? '\u2212' : t.t === 'op' ? ` ${t.v} ` : t.v)).join('');
export const qplain = qs;

const tab: React.CSSProperties = {fontVariantNumeric: 'tabular-nums lining-nums', fontFeatureSettings: '"tnum" 1, "lnum" 1, "case" 1'};

/** Parenthesis that stretches to the height of its neighbours with a constant stroke width. */
const Bracket: React.FC<{kind: '(' | ')' | '{' | '}'; size: number; color: string; scaleY: number}> = ({kind, size, color, scaleY}) => {
  const w = size * (kind === '{' || kind === '}' ? 0.34 : 0.28);
  const right = kind === ')' || kind === '}';
  const d = kind === '(' || kind === ')'
    ? (right ? 'M3,0 C19,28 19,72 3,100' : 'M17,0 C1,28 1,72 17,100')
    : (right ? 'M3,0 Q13,0 13,16 L13,38 Q13,50 19,50 Q13,50 13,62 L13,84 Q13,100 3,100' : 'M17,0 Q7,0 7,16 L7,38 Q7,50 1,50 Q7,50 7,62 L7,84 Q7,100 17,100');
  return (
    <svg width={w} style={{alignSelf: 'stretch', height: 'auto', margin: `0 ${size * 0.04}px`, transform: `scaleY(1)`, overflow: 'visible', minHeight: size * scaleY}} viewBox="0 0 20 100" preserveAspectRatio="none">
      <path d={d} fill="none" stroke={color} strokeWidth={size * 0.06} vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
};

export const Expr: React.FC<{toks: Tok[]; size: number; th: MathTheme; depth?: number; color?: string}> = ({toks, size, th, depth = 0, color}) => (
  <span style={{display: 'inline-flex', alignItems: 'center', lineHeight: depth > 0 ? 0.84 : 1, fontSize: size, fontFamily: FONT_SANS, fontWeight: 560, ...tab, whiteSpace: 'nowrap', color: color ?? th.int}}>
    {toks.map((t, i) => {
      switch (t.t) {
        case 'int': return <span key={i} style={{color: color ?? th.int}}>{t.v}</span>;
        case 'sign': return <span key={i} style={{color: th.sign, fontWeight: 700, marginRight: size * 0.12}}>{'\u2212'}</span>;
        case 'op': return <span key={i} style={{color: th.op, margin: `0 ${size * 0.3}px`, fontWeight: 500}}>{t.v}</span>;
        case 'open': case 'close': return <Bracket key={i} kind={t.v} size={size} color={th.bracket} scaleY={1.15} />;
        case 'frac': {
          const inner = size * 0.82;
          return (
            <span key={i} style={{display: 'inline-flex', flexDirection: 'column', alignItems: 'center', margin: `0 ${size * 0.04}px`}}>
              <span style={{display: 'flex', justifyContent: 'center', padding: `0 ${size * 0.14}px ${size * 0.1}px`}}><Expr toks={t.n} size={inner} th={th} depth={depth + 1} color={color ?? th.num} /></span>
              <span style={{alignSelf: 'stretch', height: Math.max(3, size * 0.055), background: color ?? th.bar, borderRadius: 3}} />
              <span style={{display: 'flex', justifyContent: 'center', padding: `${size * 0.1}px ${size * 0.14}px 0`}}><Expr toks={t.d} size={inner} th={th} depth={depth + 1} color={color ?? th.den} /></span>
            </span>
          );
        }
      }
    })}
  </span>
);
