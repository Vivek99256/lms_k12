import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {BoardSurface} from './Board';
import {Expr, MATH_DARK, type MathTheme, type Tok} from './Math';
import type {Step} from './derive';
import {FONT_SANS, easeOut, prog} from './tokens';
import {EX_ADD, EX_MUL} from './derive';

type Props = {steps: Step[]; beats: number[]; title: string; size?: number; rowH?: number; th?: MathTheme; x0?: number; captionX?: number; captionW?: number; top?: number; showBoard?: boolean};

/** Rows reveal on beat frames. The active row is bright, finished rows dim, the final answer gets a drawn underline and a check. */
export const WorkedSteps: React.FC<Props> = ({steps, beats, title, size = 86, rowH = 186, th = MATH_DARK, x0 = 110, captionX = 1090, captionW = 760, top = 190, showBoard = true}) => {
  const frame = useCurrentFrame();
  const last = steps.length - 1;
  const body = (
    <div style={{position: 'absolute', inset: 0, fontFamily: FONT_SANS}}>
      <div style={{position: 'absolute', left: x0, top: top - 120, fontSize: 36, fontWeight: 600, color: '#8FB0A6', letterSpacing: 0.2}}>{title}</div>
      {/* timeline rail */}
      <div style={{position: 'absolute', left: x0 + 3, top: top + rowH / 2, width: 2, height: Math.max(0, last * rowH) * easeOut(prog(frame, beats[0], beats[last] - beats[0] + 10)), background: 'rgba(244,241,232,0.18)'}} />
      {steps.map((s, i) => {
        const b = beats[i];
        const p = easeOut(prog(frame, b, 14));
        const nextB = beats[i + 1] ?? Infinity;
        const dim = i === last ? 1 : 1 - 0.42 * easeOut(prog(frame, nextB, 12));
        const capP = easeOut(prog(frame, b + 10, 16));
        const toks: Tok[] = s.toks;
        const lead = toks[0]?.t === 'op' && toks[0].v === '=' ? toks[0] : null;
        const rest = lead ? toks.slice(1) : toks;
        const y = top + i * rowH;
        const ulP = s.final ? easeOut(prog(frame, b + 14, 18)) : 0;
        return (
          <div key={i} style={{position: 'absolute', left: 0, top: y, width: 1920, height: rowH, opacity: p * dim, transform: `translateY(${(1 - p) * 14}px)`}}>
            <div style={{position: 'absolute', left: x0 - 8, top: rowH / 2 - 10, width: 20, height: 20, borderRadius: 10, background: i === last ? th.ans : p > 0.99 && dim < 0.99 ? '#4E6F66' : '#F4F1E8', opacity: 0.9}} />
            <div style={{position: 'absolute', left: x0 + 70, top: 0, height: rowH, width: 70, display: 'flex', alignItems: 'center', fontSize: size * 0.9, color: th.op, fontFamily: FONT_SANS, fontWeight: 500}}>{lead ? '=' : ''}</div>
            <div style={{position: 'absolute', left: x0 + 150, top: 0, height: rowH, display: 'flex', alignItems: 'center'}}>
              <div style={{position: 'relative', display: 'inline-block'}}>
                <Expr toks={rest} size={s.final ? size * 1.12 : size} th={s.final ? {...th, num: th.ans, den: th.ans, bar: th.ans, int: th.ans} : th} />
                {s.final ? (
                  <svg style={{position: 'absolute', left: -10, right: -10, bottom: -30, width: 'calc(100% + 20px)', height: 22, overflow: 'visible', clipPath: `inset(0 ${(1 - ulP) * 100}% 0 0)`}} viewBox="0 0 100 20" preserveAspectRatio="none">
                    <path d="M0,6 Q50,2 100,7" stroke={th.ans} strokeWidth={4} fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
                    <path d="M4,15 Q55,11 98,15" stroke={th.ans} strokeWidth={4} fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
                  </svg>
                ) : null}
              </div>
            </div>
            <div style={{position: 'absolute', left: captionX, top: 0, width: captionW, height: rowH, display: 'flex', alignItems: 'center', opacity: capP, transform: `translateX(${(1 - capP) * 18}px)`}}>
              <div style={{borderLeft: `3px solid ${s.final ? th.ans : 'rgba(183,206,198,0.45)'}`, paddingLeft: 22, fontSize: 29, lineHeight: 1.3, color: s.final ? '#D7F5E9' : '#B7CEC6', fontWeight: 450}}>{s.why}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
  return showBoard ? <BoardSurface surface="green">{body}</BoardSurface> : <AbsoluteFill>{body}</AbsoluteFill>;
};

export const S3Add: React.FC = () => <WorkedSteps steps={EX_ADD} beats={[18, 62, 106, 150]} title="Adding rational numbers" />;
export const S3Mul: React.FC = () => <WorkedSteps steps={EX_MUL} beats={[14, 52, 90, 128, 166]} title="Multiplying rational numbers" size={78} rowH={158} top={175} />;

/** Glyph + typography check: does Inter carry the maths characters, and are tabular figures on. */
export const S3Glyphs: React.FC = () => (
  <AbsoluteFill style={{background: '#F7F8F6', fontFamily: FONT_SANS, color: '#1B2540', padding: 70}}>
    <div style={{fontSize: 44, fontWeight: 700, marginBottom: 20}}>Inter glyph coverage and figures</div>
    <div style={{fontSize: 120, fontWeight: 500, letterSpacing: 4}}>{'\u2212 \u00d7 \u00f7 \u2260 \u00bd \u2264 \u2192 \u20b9 \u221a'}</div>
    <div style={{fontSize: 28, color: '#667085', margin: '4px 0 30px'}}>U+2212 minus, U+00D7 times, U+00F7 divide, U+2260 not equal, U+00BD one half, U+2264, U+2192, U+20B9, U+221A: all present in Inter.ttf (cmap checked with opentype.js)</div>
    <div style={{display: 'flex', gap: 80}}>
      <div><div style={{fontSize: 26, color: '#667085'}}>Proportional figures (default)</div><div style={{fontSize: 96}}>11 + 88 = 99</div><div style={{fontSize: 96}}>{'\u2212'}1111 {'\u2212'}8888</div></div>
      <div><div style={{fontSize: 26, color: '#667085'}}>Tabular figures (tnum)</div><div style={{fontSize: 96, fontVariantNumeric: 'tabular-nums'}}>11 + 88 = 99</div><div style={{fontSize: 96, fontVariantNumeric: 'tabular-nums'}}>{'\u2212'}1111 {'\u2212'}8888</div></div>
    </div>
    <div style={{fontSize: 28, color: '#667085', margin: '30px 0 6px'}}>Hyphen-minus vs true minus, and OpenType frac feature (numr/dnom) vs real stacked fraction</div>
    <div style={{fontSize: 90, display: 'flex', alignItems: 'center', gap: 60}}>
      <span>-3 vs {'\u2212'}3</span>
      <span style={{fontFeatureSettings: '"frac" 1'}}>19/56 3/8</span>
      <Expr toks={[{t: 'sign'}, {t: 'frac', n: [{t: 'int', v: '19'}], d: [{t: 'int', v: '56'}]}]} size={90} th={{num: '#1D4ED8', den: '#B45309', bar: '#1B2540', sign: '#B91C1C', op: '#667085', int: '#1B2540', bracket: '#667085', ans: '#0F766E'}} />
    </div>
  </AbsoluteFill>
);
