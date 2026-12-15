import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import {STACKS} from '../../../fonts.ts';
import {useSurface} from '../../../theme.tsx';
import {accent, clamp01} from '../common.ts';
import {label} from '../labels.ts';
import {MathInk} from '../typeset/ink-view.tsx';
import type {Plate} from '../typeset/ink-view.tsx';
import {alignOnRelation, layoutExpression, type TypesetLayout} from '../typeset/typeset-layout.ts';
import type {WorkedStepsParams} from './worked-steps.meta.ts';

const INDIC = /[\u0900-\u0DFF]/;
/** Rough line count for wrapped words: Indic scripts run wider than Latin. */
const wrapLines = (text: string, fontSize: number, maxW: number): number => Math.max(1, Math.ceil((text.length * fontSize * (INDIC.test(text) ? 0.78 : 0.52)) / Math.max(40, maxW)));

export const WorkedSteps: React.FC<PanelRenderProps<WorkedStepsParams>> = ({params, time, width, height, lang}) => {
  const s = useSurface();
  const style = params.style ?? 'type';
  const wide = width >= height * 1.2;
  const pad = Math.min(width, height) * 0.05;
  const lines = params.lines;
  const gapMs = params.lineGapMs ?? 2400;
  const hasTitle = !!params.title;
  const font = STACKS.ui;
  const noteCol = wide && lines.some((l) => l.because);
  const colW = noteCol ? (width - 2 * pad) * 0.58 : width - 2 * pad;
  const noteW = noteCol ? (width - 2 * pad) * 0.38 : width - 2 * pad;

  const build = (size: number) => {
    const exprs = lines.map((l) => (l.math ? layoutExpression(l.math, {size, font: style === 'hand' ? 'hand' : 'ui'}) : null));
    const aligned = alignOnRelation(exprs.filter((e): e is TypesetLayout => !!e));
    let k = 0;
    const lay = exprs.map((e) => (e ? aligned.rows[k++] : null));
    const textSize = size * 0.5;
    const noteSize = Math.max(24, Math.min(34, size * 0.4));
    const hs = lines.map((l, i) => {
      const main = lay[i] ? lay[i]!.height : wrapLines(l.text ?? '', textSize, colW) * textSize * 1.35;
      const note = l.because && !noteCol ? wrapLines(`${label(lang, 'because', {}, params.labels)} ${l.because}`, noteSize, noteW) * noteSize * 1.35 + 14 : 0;
      return main + note;
    });
    const titleH = hasTitle ? wrapLines(params.title!, size * 0.5, width - 2 * pad) * size * 0.5 * 1.35 + size * 0.45 : 0;
    const total = hs.reduce((t, h) => t + h, 0) + (lines.length - 1) * size * 0.42 + titleH;
    return {lay, hs, textSize, noteSize, titleH, total, w: aligned.width};
  };
  const size = useMemo(() => {
    let sz = Math.min(96, height * 0.12);
    for (let i = 0; i < 14; i++) { const b = build(sz); if (b.total <= (height - 2 * pad) && b.w <= colW * 0.98) break; sz *= 0.92; }
    return Math.max(30, sz);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, params.title, style, width, height, lang]);
  const b = build(size);
  const gap = size * 0.42;
  const startMs = (i: number) => (i + (hasTitle ? 1 : 0)) * gapMs;
  const prog = (i: number, ms = 450) => time.progress(lines[i].at ?? (i === 0 ? params.enter : undefined), ms, {fallbackMs: startMs(i)});
  const titleP = time.progress(params.enter, 450, {fallbackMs: 0});

  let y = pad + Math.max(0, (height - 2 * pad - b.total) / 2);
  const left = pad;
  const els: React.ReactNode[] = [];
  if (hasTitle) {
    els.push(<div key="title" style={{position: 'absolute', left, top: y, width: width - 2 * pad, fontFamily: font, fontSize: size * 0.5, lineHeight: 1.35, color: s.ink, opacity: titleP, fontWeight: 500}}>{params.title}</div>);
    y += b.titleH;
  }
  lines.forEach((l, i) => {
    const p = prog(i);
    const nextP = i + 1 < lines.length ? prog(i + 1) : 0;
    const current = nextP < 0.5;
    const ink = current ? s.ink : s.inkSoft;
    const lay = b.lay[i];
    const h = b.hs[i];
    const mainH = lay ? lay.height : h;
    const a = accent(s, l.result ? 3 : 0);
    const plates: Plate[] = l.result && lay ? Array.from({length: lay.tokenCount}, (_, t) => ({token: t, color: accent(s, 3).soft, opacity: clamp01((p - 0.5) * 2)})) : [];
    els.push(
      <div key={`l${i}`} style={{position: 'absolute', left, top: y, width: width - 2 * pad, height: h, opacity: clamp01(p * 1.4), transform: `translateY(${(1 - p) * 10}px)`}}>
        <div style={{position: 'absolute', left: -pad * 0.55, top: 4, width: 6, height: Math.max(8, mainH - 8), borderRadius: 3, background: a.solid, opacity: current ? 1 : 0}} />
        {lay ? (
          <div style={{position: 'absolute', left: 0, top: 0}}>
            <MathInk layout={lay} style={style} ink={ink} plates={plates} reveal={(t) => time.stagger(lines[i].at ?? (i === 0 ? params.enter : undefined), t, 140, 340, {fallbackMs: startMs(i)})} />
          </div>
        ) : (
          <div style={{position: 'absolute', left: 0, top: 0, width: colW, fontFamily: font, fontSize: b.textSize, lineHeight: 1.35, color: l.result ? accent(s, 3).solid : ink, fontWeight: l.result ? 600 : 400}}>{l.text}</div>
        )}
        {l.because ? (
          <div style={{position: 'absolute', left: noteCol ? Math.min(colW + pad * 0.6, b.w + size * 0.9) : 0, top: noteCol ? Math.max(0, mainH / 2 - b.noteSize * 0.7) : mainH + 14, width: noteW, fontFamily: font, fontSize: b.noteSize, lineHeight: 1.35, color: s.inkSoft, opacity: clamp01((p - 0.35) * 2)}}>
            <span style={{fontWeight: 600, color: accent(s, 1).solid}}>{label(lang, 'because', {}, params.labels)}:</span> {l.because}
          </div>
        ) : null}
      </div>,
    );
    y += h + gap;
  });
  return <div style={{position: 'relative', width, height}}>{els}</div>;
};
