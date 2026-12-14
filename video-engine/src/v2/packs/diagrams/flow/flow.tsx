import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {FlowParams} from './flow.meta.ts';
import {Canvas, Title, Txt, accentOf, arrowHeadPath, clamp01, contrastRatio, lerp, readable, reveal, titleHeight, useBase} from '../lib/kit.tsx';
import {defaultEdges, layoutFlow, type FlowSpec, type PlacedNode} from '../lib/flow-layout.ts';
import {placeLabels, type Box, type LabelReq} from '../lib/labels.ts';
import {textWidth} from '../lib/text.ts';

const shapePath = (n: PlacedNode, grow = 0): React.ReactNode => {
  const x = n.cx - n.w / 2 - grow, y = n.cy - n.h / 2 - grow, w = n.w + 2 * grow, h = n.h + 2 * grow;
  if (n.shape === 'diamond') return <polygon points={`${n.cx},${y} ${x + w},${n.cy} ${n.cx},${y + h} ${x},${n.cy}`} strokeLinejoin="round" />;
  if (n.shape === 'circle') return <ellipse cx={n.cx} cy={n.cy} rx={w / 2} ry={h / 2} />;
  return <rect x={x} y={y} width={w} height={h} rx={n.shape === 'pill' ? h / 2 : Math.min(14, h * 0.22)} />;
};

export const Flow: React.FC<PanelRenderProps<FlowParams>> = ({params, time, width, height}) => {
  const base = useBase(width, height);
  const {fs, u, s} = base;
  const top = titleHeight(params.title, fs);
  const spec: FlowSpec = useMemo(() => ({
    kind: params.kind, dir: params.dir, nodes: params.nodes.map((n) => ({id: n.id, label: n.label, shape: n.shape})),
    edges: params.edges?.length ? params.edges.map((e) => ({from: e.from, to: e.to, label: e.label})) : defaultEdges(params.kind, params.nodes),
  }), [params.kind, params.dir, params.nodes, params.edges]);
  // try larger text first (a short chain should fill the panel); keep the largest size that needs no shrinking
  const lay = useMemo(() => {
    const H = Math.max(80, height - top);
    let pick = layoutFlow(spec, {width, height: H, fs, margin: fs * 0.95});
    for (const k of [1.7, 1.45, 1.25, 1.1]) {
      const l = layoutFlow(spec, {width, height: H, fs: fs * k, margin: fs * 0.95});
      if (!l.overflow && l.fs >= fs * k * 0.9) { pick = l; break; }
    }
    return pick;
  }, [spec, width, height, top, fs]);
  const labelSpots = useMemo(() => {
    const boxes: Box[] = lay.nodes.map((n) => ({x: n.cx - n.w / 2 - 4, y: n.cy - n.h / 2 - 4, w: n.w + 8, h: n.h + 8}));
    for (const e of lay.edges) boxes.push({x: e.tip.x - 16, y: e.tip.y - 16, w: 32, h: 32});
    const anchorOf = (e: (typeof lay.edges)[number]) => { const m = /^Ms*(-?[d.]+)[ ,]+(-?[d.]+)/.exec(e.d); return m ? {x: lerp(Number(m[1]), e.tip.x, 0.38), y: lerp(Number(m[2]), e.tip.y, 0.38)} : e.mid; };
    const reqs: LabelReq[] = lay.edges.map((e, i) => ({id: String(i), ax: anchorOf(e).x, ay: anchorOf(e).y, w: e.label ? textWidth(e.label, lay.fs, 700) + 10 : 0, h: lay.fs * 1.2, r: 4, prefer: [270, 90, 0, 180]})).filter((r, i) => lay.edges[i].label);
    const placed = placeLabels(reqs, {bounds: {x: 0, y: 0, w: width, h: Math.max(80, height - top)}, obstacles: boxes});
    return new Map(placed.map((q) => { const e = lay.edges[Number(q.id)], a = anchorOf(e); return [Number(q.id), Math.hypot(q.cx - a.x, q.cy - a.y) > lay.fs * 2 ? a : {x: q.cx, y: q.cy}] as const; }));
  }, [lay, fs, width, height, top]);

  const order = new Map(params.nodes.map((n, i) => [n.id, i]));
  const nodeP = (id: string) => { const i = order.get(id) ?? 0; return reveal(time, params.nodes[i].at, i, {baseMs: 400, gapMs: 520, ms: 450, easing: 'back'}); };
  // the active node: the last focus entry whose time has come
  let active = -1;
  (params.focus ?? []).forEach((f, j) => { if (time.progress(f.at, 400, {fallbackMs: 4000 + j * 1500}) > 0.5) active = j; });
  const activeId = active >= 0 ? params.focus![active].node : null;
  const dimOthers = activeId ? time.progress(params.focus![active].at, 500, {easing: 'inOut', fallbackMs: 4000 + active * 1500}) : 0;
  const customEdges = params.edges?.length ? params.edges : null;

  return (
    <Canvas width={width} height={height}>
      <Title title={params.title} base={base} opacity={clamp01(time.progress(undefined, 500) * 2)} />
      <g transform={`translate(0 ${top})`}>
        {lay.edges.map((e, i) => {
          const fromI = order.get(e.from) ?? 0, toI = order.get(e.to) ?? 0;
          const spec0 = customEdges?.find((c) => c.from === e.from && c.to === e.to);
          const p = time.progress(spec0?.at, 450, {easing: 'inOut', fallbackMs: 400 + Math.max(fromI, toI) * 520 - 120});
          if (p <= 0.001) return null;
          const isActive = activeId !== null && (e.from === activeId || e.to === activeId);
          const col = isActive ? accentOf(s, 0).solid : s.inkSoft;
          const dim = activeId && !isActive ? 1 - 0.55 * dimOthers : 1;
          const head = 11 * u + fs * 0.2;
          return (
            <g key={i} opacity={dim}>
              <path d={e.d} fill="none" stroke={col} strokeWidth={(isActive ? 4 : 3) * u} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - p} />
              {p > 0.85 && <path d={arrowHeadPath(e.tip.x, e.tip.y, e.tip.dx, e.tip.dy, head)} fill={col} opacity={clamp01((p - 0.85) * 6.7)} />}
              {e.label && p > 0.6 && <Txt x={(labelSpots.get(i) ?? e.mid).x} y={(labelSpots.get(i) ?? e.mid).y} text={e.label} fs={lay.fs} fill={s.ink} halo={s.bg} weight={700} opacity={clamp01((p - 0.6) * 2.5)} />}
            </g>
          );
        })}
        {lay.nodes.map((n) => {
          const def = params.nodes[order.get(n.id) ?? 0];
          const p = nodeP(n.id);
          if (p <= 0.001) return null;
          const col = accentOf(s, def.color ?? 0);
          const isActive = n.id === activeId;
          const dim = activeId && !isActive ? 1 - 0.5 * dimOthers : 1;
          const fill = isActive ? col.solid : col.soft;
          const textCol = isActive ? (contrastRatio(s.bg, col.solid) >= contrastRatio(s.ink, col.solid) ? s.bg : s.ink) : s.ink;
          const sc = p * (isActive ? 1 + 0.03 * dimOthers : 1);
          return (
            <g key={n.id} opacity={dim * clamp01(p * 1.6)} transform={`translate(${n.cx} ${n.cy}) scale(${lerp(0.6, sc, clamp01(p))}) translate(${-n.cx} ${-n.cy})`}>
              <g fill={fill} stroke={col.solid} strokeWidth={(isActive ? 4.5 : 3) * u}>{shapePath(n)}</g>
              <Txt x={n.cx} y={n.cy} text={n.lines} fs={n.fs} fill={isActive ? textCol : readable(s, s.ink)} weight={700} />
            </g>
          );
        })}
      </g>
    </Canvas>
  );
};
