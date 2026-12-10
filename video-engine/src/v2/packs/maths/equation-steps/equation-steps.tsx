import React, {useMemo} from 'react';
import type {PanelRenderProps, At} from '../../../types.ts';
import {STACKS} from '../../../fonts.ts';
import {useSurface} from '../../../theme.tsx';
import {accent, clamp01} from '../common.ts';
import {label} from '../labels.ts';
import {MathInk} from '../typeset/ink-view.tsx';
import type {Plate} from '../typeset/ink-view.tsx';
import {alignOnRelation, layoutExpression, layoutText, type TypesetLayout} from '../typeset/typeset-layout.ts';
import {balanceChain} from './balance-model.ts';
import {BalanceScale} from './balance-scale.tsx';
import {opLabel, solveEquationSteps} from './equation-solver.ts';
import type {EquationStepsParams} from './equation-steps.meta.ts';

type Row = {kind: 'eq' | 'check' | 'result'; eq: string; badge: string | null; answer?: boolean};

/** Terms of `now` that were not in `prev` on the same side of the relation (what the step changed). */
export function changedTokens(prev: TypesetLayout | null, now: TypesetLayout): number[] {
  if (!prev) return [];
  const sideOf = (l: TypesetLayout) => { const rel = l.roles.findIndex((r) => r === 'relation'); const relTok = rel >= 0 ? (l.items[rel].token ?? 0) : l.tokenCount; return (t: number) => (t < relTok ? 0 : t === relTok ? -1 : 1); };
  const bag = (l: TypesetLayout) => { const side = sideOf(l); const m = new Map<string, number>(); l.tokenText.forEach((t, i) => { const sd = side(i); if (sd < 0) return; const k = sd + '|' + t; m.set(k, (m.get(k) ?? 0) + 1); }); return m; };
  const before = bag(prev);
  const side = sideOf(now);
  const out: number[] = [];
  now.tokenText.forEach((t, i) => {
    const sd = side(i);
    if (sd < 0 || /^[+−×÷]$/.test(t)) return;
    const k = sd + '|' + t;
    const n = before.get(k) ?? 0;
    if (n > 0) before.set(k, n - 1); else out.push(i);
  });
  return out;
}

export const EquationSteps: React.FC<PanelRenderProps<EquationStepsParams>> = ({params, time, width, height, lang}) => {
  const s = useSurface();
  const style = params.style ?? 'type';
  const solved = useMemo(() => (params.equation && !params.steps ? solveEquationSteps(params.equation, params.variable) : null), [params.equation, params.steps, params.variable]);
  const variable = solved && solved.ok ? solved.variable : params.variable ?? 'x';
  const rows: Row[] = useMemo(() => {
    if (params.steps && params.steps.length) return params.steps.map((st, i) => ({kind: 'eq' as const, eq: st.eq, badge: i === 0 ? null : st.op ?? null}));
    if (!solved || !solved.ok) return [];
    const out: Row[] = solved.steps.map((st, i) => ({kind: 'eq' as const, eq: st.eq, badge: st.op ? (() => { const o = opLabel(st.op); return label(lang, o.key, o.vars, params.labels); })() : null, answer: i === solved.steps.length - 1 && solved.status === 'unique'}));
    if (params.showCheck !== false && solved.check) {
      out.push({kind: 'check', eq: solved.check.substituted, badge: label(lang, 'substitute', {v: solved.value ? solved.value.toString() : ''}, params.labels).replace(/^x/, variable)});
      out.push({kind: 'result', eq: solved.check.result, badge: null});
    }
    return out;
  }, [params.steps, params.showCheck, params.labels, solved, lang, variable]);
  const balance = useMemo(() => (params.balance ? balanceChain(rows.filter((r) => r.kind === 'eq').map((r) => r.eq), variable) : null), [params.balance, rows, variable]);

  const wide = width >= height * 1.2;
  const pad = Math.min(width, height) * 0.04;
  const panel = balance ? (wide ? {x: width * 0.62, y: pad, w: width * 0.36, h: height - 2 * pad} : {x: pad, y: pad, w: width - 2 * pad, h: height * 0.3}) : null;
  const area = !panel ? {x: pad, y: pad, w: width - 2 * pad, h: height - 2 * pad} : wide ? {x: pad, y: pad, w: width * 0.6 - pad, h: height - 2 * pad} : {x: pad, y: height * 0.32, w: width - 2 * pad, h: height * 0.68 - pad};

  const gapMs = params.stepGapMs ?? 2600;
  const startMs = (i: number) => i * gapMs;
  const stepP = (i: number, ms = 500) => time.progress(params.stepAt?.[i] ?? (i === 0 ? params.enter : undefined), ms, {fallbackMs: startMs(i)});

  // size so all rows and badges fit
  const BADGE_H = 54;
  const exprs = rows.map((r) => r.eq);
  const fit = (size: number) => {
    const ls = alignOnRelation(exprs.map((e, i) => layoutExpression(e, {size: rows[i].kind === 'eq' ? size : size * 0.82, font: style === 'hand' ? 'hand' : 'ui'})));
    const gapsH = rows.reduce((t, r, i) => t + (i > 0 ? (r.badge ? BADGE_H + 30 : 26) : 0), 0);
    return {ls, h: ls.rows.reduce((t, r) => t + r.height, 0) + gapsH};
  };
  const size = useMemo(() => {
    if (!rows.length) return 40;
    let sz = Math.min(84, height * 0.11);
    for (let i = 0; i < 12; i++) { const f = fit(sz); if (f.h <= area.h * 0.96 && f.ls.width <= area.w * 0.96) break; sz *= 0.92; }
    return Math.max(34, sz);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, width, height, style, !!panel]);
  if (!rows.length) return null;
  const f = fit(size);
  const lays = f.ls.rows;
  const blockW = f.ls.width;
  const x0 = area.x + Math.max(0, (area.w - blockW) / 2) + (wide ? 0 : 0);
  let y = area.y + Math.max(0, (area.h - f.h) / 2);
  const els: React.ReactNode[] = [];
  const font = STACKS.ui;
  let prevEq: TypesetLayout | null = null;
  rows.forEach((r, i) => {
    const p = stepP(i, 450);
    const lay = lays[i];
    let badgeY = 0;
    if (i > 0) {
      const bh = r.badge ? BADGE_H + 30 : 26;
      badgeY = y;
      y += bh;
    }
    const top = y;
    y += lay.height;
    const kind = r.kind;
    const nextP = i + 1 < rows.length ? stepP(i + 1, 450) : 0;
    const plates: Plate[] = [];
    if (kind === 'eq' && prevEq && i > 0 && !(rows[i - 1].kind !== 'eq')) {
      const a = accent(s, 2);
      for (const t of changedTokens(prevEq, lay)) plates.push({token: t, color: a.soft, opacity: clamp01((p - 0.5) * 2) * (1 - clamp01(nextP * 1.5))});
    }
    if (r.answer) { const a = accent(s, 3); for (let t = 0; t < lay.tokenCount; t++) plates.push({token: t, color: a.soft, opacity: clamp01((p - 0.6) * 2.5)}); }
    if (kind === 'eq') prevEq = lay;
    if (i > 0 && r.badge) {
      const bp = time.progress(params.stepAt?.[i] ? {...params.stepAt[i], ...(('ms' in params.stepAt[i]) ? {} : {offsetMs: -350})} as At : undefined, 400, {fallbackMs: Math.max(0, startMs(i) - 350)});
      els.push(
        <div key={`b${i}`} style={{position: 'absolute', left: x0, top: badgeY + 15, height: BADGE_H, display: 'flex', alignItems: 'center', gap: 12, opacity: bp, transform: `translateY(${(1 - bp) * -8}px)`}}>
          <svg width={28} height={BADGE_H} viewBox="0 0 28 54"><line x1="14" y1="4" x2="14" y2="44" stroke={s.inkSoft} strokeWidth={3} strokeLinecap="round" /><polyline points="6,34 14,46 22,34" fill="none" stroke={s.inkSoft} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" /></svg>
          <div style={{fontFamily: font, fontSize: 34, lineHeight: 1.3, color: s.inkSoft, background: s.faint, borderRadius: 14, padding: '2px 18px', whiteSpace: 'nowrap'}}>{r.badge}</div>
        </div>,
      );
    } else if (kind === 'check' && r.badge) {
      void 0;
    }
    els.push(
      <div key={`r${i}`} style={{position: 'absolute', left: x0, top}}>
        <MathInk layout={lay} style={style} ink={kind === 'check' ? s.inkSoft : s.ink} plates={plates} reveal={(t) => time.stagger(params.stepAt?.[i] ?? (i === 0 ? params.enter : undefined), t, 160, 380, {fallbackMs: startMs(i)})} />
        {r.answer ? (
          <div style={{position: 'absolute', left: lay.width + 24, top: lay.height / 2 - 20, fontFamily: font, fontSize: 32, color: accent(s, 3).solid, opacity: clamp01((p - 0.6) * 2.5), whiteSpace: 'nowrap'}}>{label(lang, 'answer', {}, params.labels)}</div>
        ) : null}
        {kind === 'result' && solved && solved.ok && solved.check?.holds ? (
          <svg width={52} height={52} viewBox="0 0 52 52" style={{position: 'absolute', left: lay.width + 24, top: lay.height / 2 - 26, opacity: clamp01((p - 0.5) * 2)}}><polyline points="8,28 21,40 44,12" fill="none" stroke={accent(s, 3).solid} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" /></svg>
        ) : null}
      </div>,
    );
  });
  // the check starts with its own heading, shown over the substituted row
  const checkIdx = rows.findIndex((r) => r.kind === 'check');
  void checkIdx;
  const eqIndexOf = (i: number) => rows.slice(0, i + 1).filter((r) => r.kind === 'eq').length - 1;
  void eqIndexOf;
  return (
    <div style={{position: 'relative', width, height}}>
      {balance && panel ? (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', left: 0, top: 0}}>
          <BalanceScale states={balance} variable={variable} rect={panel} s={s} stepP={(k) => { const idxs = rows.map((r, i) => (r.kind === 'eq' ? i : -1)).filter((i) => i >= 0); return k < idxs.length ? stepP(idxs[k], 500) : 0; }} />
        </svg>
      ) : null}
      {els}
    </div>
  );
};
