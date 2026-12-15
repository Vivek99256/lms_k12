import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {PanelTime} from '../../../panel-time.ts';
import {useSurface} from '../../../theme.tsx';
import type {Surface} from '../../../theme.tsx';
import {accent} from '../common.ts';
import {MathInk} from './ink-view.tsx';
import type {InkColor, Plate} from './ink-view.tsx';
import {alignOnRelation, layoutExpression, type TypesetLayout} from './typeset-layout.ts';
import {rowsOf, type TypesetParams} from './typeset.meta.ts';

/** Build the rows of a typeset block at a given size, aligned on their relation sign. Shared by components that show several maths lines. */
export function useRows(exprs: string[], size: number, style: 'type' | 'hand'): {rows: TypesetLayout[]; width: number} {
  const key = exprs.join('\u0001');
  return useMemo(() => {
    const ls = exprs.map((e) => layoutExpression(e, {size, font: style === 'hand' ? 'hand' : 'ui'}));
    return alignOnRelation(ls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size, style]);
}

/** Size that lets the rows fill the panel without clipping: measured once at a reference size, since a layout scales linearly with size. */
export function fitSize(exprs: string[], style: 'type' | 'hand', width: number, height: number, rowGap: number): number {
  const REF = 100;
  const {rows, width: w} = alignOnRelation(exprs.map((e) => layoutExpression(e, {size: REF, font: style === 'hand' ? 'hand' : 'ui'})));
  const h = rows.reduce((t, r) => t + r.height, 0) + (rows.length - 1) * rowGap * REF;
  const scale = Math.min((width * 0.92) / Math.max(1, w), (height * 0.86) / Math.max(1, h));
  const cap = Math.min(height * (rows.length > 1 ? 0.2 : 0.3), 190);
  return Math.max(24, Math.min(REF * scale, cap));
}

/** Per-term reveal progress for row `r`, following `tokenAt` when given and a stagger otherwise. */
export function termProgress(time: PanelTime, p: Pick<TypesetParams, 'enter' | 'reveal' | 'tokenGapMs' | 'tokenAt' | 'rowGapMs'>, row: number, token: number): number {
  if (p.reveal === 'none') return 1;
  const rowDelay = row * (p.rowGapMs ?? 700);
  if (p.reveal === 'together') return time.progress(p.enter, 500, {fallbackMs: rowDelay});
  const explicit = p.tokenAt?.[token];
  if (explicit && row === 0) return time.progress(explicit, 420);
  return time.stagger(p.enter, token, p.tokenGapMs ?? 260, 420, {fallbackMs: rowDelay});
}

export function colorPicker(s: Surface, colorBy: TypesetParams['colorBy'], lit: Set<number>, litColor: string): InkColor {
  return (role, token) => {
    if (lit.has(token)) return litColor;
    const c = colorBy?.[role];
    return c === undefined ? undefined : accent(s, c).solid;
  };
}

export const Typeset: React.FC<PanelRenderProps<TypesetParams>> = ({params, time, width, height}) => {
  const s = useSurface();
  const exprs = rowsOf(params);
  const style = params.style ?? 'type';
  const rowGap = 0.45;
  const size = params.size ?? fitSize(exprs, style, width, height, rowGap);
  const {rows, width: blockW} = useRows(exprs, size, style);
  const gap = rowGap * size;
  const totalH = rows.reduce((t, r) => t + r.height, 0) + (rows.length - 1) * gap;
  const left = params.align === 'left' ? Math.min(width * 0.04, 40) : (width - blockW) / 2;
  let y = (height - totalH) / 2;
  return (
    <div style={{position: 'relative', width, height}}>
      {rows.map((layout, r) => {
        const top = y;
        y += layout.height + gap;
        const plates: Plate[] = [];
        const lit = new Set<number>();
        let litColor = accent(s, 2).solid;
        for (const h of params.highlight ?? []) {
          if ((h.row ?? 0) !== r) continue;
          const a = accent(s, h.color ?? 2);
          const prog = time.progress(h.at, 350);
          for (const t of h.tokens) { plates.push({token: t, color: a.soft, opacity: prog}); if (prog > 0.5) { lit.add(t); litColor = a.solid; } }
        }
        return (
          <div key={r} style={{position: 'absolute', left, top}}>
            <MathInk layout={layout} style={style} ink={s.ink} plates={plates} color={colorPicker(s, params.colorBy, lit, litColor)} reveal={(t) => termProgress(time, params, r, t)} />
          </div>
        );
      })}
    </div>
  );
};
