import React, {useMemo} from 'react';
import type {PanelRenderProps, At} from '../../../types.ts';
import {STACKS} from '../../../fonts.ts';
import {useSurface} from '../../../theme.tsx';
import {parseOperand, planFractionOp} from '../../../maths-core.ts';
import {accent} from '../common.ts';
import {label} from '../labels.ts';
import {TypedInk} from '../typeset/ink-view.tsx';
import {fitSize, useRows} from '../typeset/typeset.tsx';
import type {FractionOperationParams} from './fraction-operation.meta.ts';
import {buildOperationScript, modelable} from './fraction-script.ts';
import type {StageId} from './fraction-script.ts';
import {OperationModel} from './operation-model.tsx';

const CAPTION_H = 104;

export const FractionOperation: React.FC<PanelRenderProps<FractionOperationParams>> = ({params, time, width, height, lang}) => {
  const s = useSurface();
  const aOp = parseOperand(params.a), bOp = parseOperand(params.b);
  const plan = useMemo(() => (aOp && bOp ? planFractionOp(aOp, bOp, params.op) : null), [params.a, params.b, params.op]); // eslint-disable-line react-hooks/exhaustive-deps
  const stages = useMemo(() => (plan ? buildOperationScript(plan, {mixedResult: params.mixedResult}) : []), [plan, params.mixedResult]);
  const startMs: Record<string, number> = {};
  let cum = 0;
  for (const st of stages) { startMs[st.id] = cum; cum += st.ms; }
  const atOf = (id: StageId): At | undefined => (id === 'problem' ? params.enter : params.stageAt?.[id]);
  const stageP = (id: StageId, ms = 450) => time.progress(atOf(id), ms, {fallbackMs: startMs[id] ?? 0});

  const wide = width >= height * 1.2;
  const pad = Math.min(width, height) * 0.04;
  const useModel = !!plan && params.showModel !== false && modelable(plan);
  const modelRect = !useModel ? null : wide ? {x: pad, y: pad, w: width * 0.44 - pad, h: height - 2 * pad} : {x: pad, y: pad, w: width - 2 * pad, h: height * 0.4 - pad};
  const work = !useModel ? {x: pad, y: pad, w: width - 2 * pad, h: height - 2 * pad} : wide ? {x: width * 0.46 + pad, y: pad, w: width * 0.54 - 2 * pad, h: height - 2 * pad} : {x: pad, y: height * 0.4 + pad, w: width - 2 * pad, h: height * 0.6 - 2 * pad};
  const rowsArea = {x: work.x, y: work.y, w: work.w, h: work.h - CAPTION_H};
  const exprs = stages.map((st) => st.row);
  const size = Math.min(84, fitSize(exprs.length ? exprs : ['1'], 'type', rowsArea.w, rowsArea.h, 0.3));
  const {rows, width: blockW} = useRows(exprs.length ? exprs : ['1'], size, 'type');
  if (!plan) return null;
  const gap = 0.3 * size;
  const totalH = rows.reduce((t, r) => t + r.height, 0) + (rows.length - 1) * gap;
  const x0 = rowsArea.x + Math.max(0, (rowsArea.w - blockW) / 2);
  let y = rowsArea.y + Math.max(0, (rowsArea.h - totalH) / 2);

  let current = stages[0];
  for (const st of stages) if (stageP(st.id, 1) > 0.001) current = st;
  const capText = current && current.id !== 'problem' ? label(lang, current.caption, current.vars, params.labels) : '';
  const capP = current ? stageP(current.id, 350) : 0;
  const has = (id: string) => stages.some((st) => st.id === id);

  return (
    <div style={{position: 'relative', width, height}}>
      {useModel && modelRect ? (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{position: 'absolute', left: 0, top: 0}}>
          <OperationModel plan={plan} rect={modelRect} s={s} time={time} mixedResult={!!params.mixedResult}
            timing={{at: atOf, start: (id) => startMs[id] ?? 0, has}} />
        </svg>
      ) : null}
      {rows.map((layout, r) => {
        const st = stages[r];
        const top = y;
        y += layout.height + gap;
        const tokens = st.operandTokens;
        const color = (_role: string, token: number) => (tokens && token === tokens[0] ? accent(s, 0).solid : tokens && token === tokens[1] ? accent(s, 1).solid : undefined);
        return (
          <div key={st.id} style={{position: 'absolute', left: x0, top}}>
            <TypedInk layout={layout} ink={s.ink} color={color} reveal={(t) => time.stagger(atOf(st.id), t, 200, 420, {fallbackMs: startMs[st.id] ?? 0})} />
          </div>
        );
      })}
      {capText ? (
        <div style={{position: 'absolute', left: work.x, top: work.y + work.h - CAPTION_H, width: work.w, height: CAPTION_H, display: 'flex', alignItems: 'center', gap: 16, opacity: capP, fontFamily: STACKS.ui, fontSize: 36, lineHeight: 1.35, color: s.inkSoft}}>
          <div style={{width: 8, alignSelf: 'stretch', margin: '14px 0', background: accent(s, 2).solid, borderRadius: 4, flex: 'none'}} />
          <div>{capText}</div>
        </div>
      ) : null}
    </div>
  );
};
