import React, {useMemo} from 'react';
import type {PanelRenderProps} from '../../../types.ts';
import type {GShape, GeometryParams} from './geometry.meta.ts';
import {Canvas, Title, Txt, accentOf, arrowHeadPath, clamp01, lerp, readable, reveal, useBase} from '../lib/kit.tsx';
import {angleAt, applyTransform, arcPathScreen, bboxOf, bearingDeg, ccwSweep, dist, fitBox, type P2, type Transform} from '../lib/geom.ts';
import {placeLabels, polylineBoxes, type Box, type LabelReq} from '../lib/labels.ts';
import {clipPolyline, toPath, truncateByLength, type Pt} from '../lib/curve.ts';
import {textWidth} from '../lib/text.ts';
import {formatNumber} from '../lib/ticks.ts';

const toDeg = (screenDx: number, screenDy: number) => (Math.atan2(-screenDy, screenDx) * 180) / Math.PI; // screen vector -> maths degrees
const screenDirDeg = (mathsDeg: number) => (360 - (((mathsDeg % 360) + 360) % 360)) % 360;                 // maths degrees -> solver degrees (0 right, 90 down)
const degText = (v: number) => `${formatNumber(Number(v.toFixed(1)), Number.isInteger(Number(v.toFixed(1))) ? 0 : 1)}°`;
const circlePoly = (c: P2, r: number, n = 48): [number, number][] => Array.from({length: n + 1}, (_, k) => [c.x + Math.cos((k / n) * 2 * Math.PI) * r, c.y + Math.sin((k / n) * 2 * Math.PI) * r]);

type Scene = ReturnType<typeof buildScene>;

function buildScene(params: GeometryParams, width: number, height: number, fs: number, u: number) {
  const titleH = params.title ? fs * 1.9 : 0;
  const pts = new Map<string, P2>(params.points.map((p) => [p.id, {x: p.x, y: p.y}]));
  const shapes = (params.shapes ?? []).filter((s) => {
    const ok = (id?: string) => !id || pts.has(id);
    return ok(s.a) && ok(s.b) && ok(s.center) && ok(s.through) && ok(s.from) && ok(s.to) && ok(s.vertex) && (s.ids ?? []).every((i) => pts.has(i));
  });
  const tr: Transform | null = (() => {
    const t = params.transform;
    if (!t) return null;
    if (t.kind === 'translate') return {kind: 'translate', dx: t.dx ?? 0, dy: t.dy ?? 0} as Transform;
    if (t.kind === 'reflect' && t.axis) return {kind: 'reflect', a: {x: t.axis[0][0], y: t.axis[0][1]}, b: {x: t.axis[1][0], y: t.axis[1][1]}};
    if (t.kind === 'rotate' && t.center) return {kind: 'rotate', center: {x: t.center[0], y: t.center[1]}, deg: t.deg ?? 0};
    if (t.kind === 'scale' && t.center) return {kind: 'scale', center: {x: t.center[0], y: t.center[1]}, k: t.k ?? 1};
    return null;
  })();
  const of = tr ? (params.transform!.of.filter((id) => pts.has(id))) : [];
  const finals = new Map(of.map((id) => [id, applyTransform(tr!, pts.get(id)!, 1)]));
  // extents: every point, circle extents and the final image
  const ext: P2[] = [...pts.values(), ...finals.values()];
  for (const s of shapes) if (s.kind === 'circle' && s.center) {
    const c = pts.get(s.center)!, r = s.r ?? (s.through ? dist(c, pts.get(s.through)!) : 0);
    ext.push({x: c.x - r, y: c.y - r}, {x: c.x + r, y: c.y + r});
  }
  const margin = Math.max(fs * 1.7, 44);
  const fit = fitBox(bboxOf(ext), width, Math.max(60, height - titleH), margin);
  const S = (q: P2): P2 => { const r = fit.project(q); return {x: r.x, y: r.y + titleH}; };
  const centroid = (() => { const l = [...pts.values()]; return S({x: l.reduce((a, p) => a + p.x, 0) / l.length, y: l.reduce((a, p) => a + p.y, 0) / l.length}); })();
  return {titleH, pts, shapes, tr, of, finals, fit, S, scale: fit.scale, centroid, margin, fs, u};
}

type Placed = Map<string, {cx: number; cy: number}>;
function planLabels(sc: Scene, params: GeometryParams, width: number, height: number): {placed: Placed; text: Map<string, string>; angleGeom: Map<number, {r: number; start: number; sweep: number; deg: number}>} {
  const {fs, u, S, pts, shapes, tr, of, finals, scale} = sc;
  const reqs: LabelReq[] = [];
  const text = new Map<string, string>();
  const obstacles: Box[] = [];
  const angleGeom = new Map<number, {r: number; start: number; sweep: number; deg: number}>();
  const dotR = 7 * u + 3;
  const add = (id: string, t: string, ax: number, ay: number, prefer: number[], r = dotR + 2, strict = false) => { text.set(id, t); reqs.push({id, ax, ay, w: textWidth(t, fs, 700) + 10, h: fs * 1.3, r, prefer, strict}); };
  const away = (q: P2) => { const dx = q.x - sc.centroid.x, dy = q.y - sc.centroid.y; return ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360; };

  params.points.forEach((pt) => {
    const q = S(pts.get(pt.id)!);
    obstacles.push({x: q.x - dotR - 2, y: q.y - dotR - 2, w: 2 * dotR + 4, h: 2 * dotR + 4});
    if (pt.label) { const a = away(q); add('v:' + pt.id, pt.label, q.x, q.y, [a, (a + 25) % 360, (a + 335) % 360]); }
  });
  of.forEach((id) => {
    const q = S(finals.get(id)!);
    obstacles.push({x: q.x - dotR - 2, y: q.y - dotR - 2, w: 2 * dotR + 4, h: 2 * dotR + 4});
    const lab = params.points.find((p) => p.id === id)?.label;
    if (lab) { const a = away(q); add('i:' + id, lab + (params.transform?.suffix ?? '′'), q.x, q.y, [a, (a + 25) % 360, (a + 335) % 360]); }
  });
  const edge = (a: P2, b: P2) => obstacles.push(...polylineBoxes([[a.x, a.y], [b.x, b.y]], 16, 4));
  shapes.forEach((s, i) => {
    if ((s.kind === 'segment' || s.kind === 'line') && s.a && s.b) {
      const A = S(pts.get(s.a)!), B = S(pts.get(s.b)!);
      edge(A, B);
      if (s.label) {
        const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
        let nx = -(B.y - A.y) / len, ny = (B.x - A.x) / len;
        if (nx * (mx - sc.centroid.x) + ny * (my - sc.centroid.y) < 0) { nx = -nx; ny = -ny; }
        const a = (Math.atan2(ny, nx) * 180) / Math.PI;
        add('s:' + i, s.label, mx, my, [(a + 360) % 360, (a + 20 + 360) % 360, (a - 20 + 360) % 360], 8 * u + 4);
      }
    } else if (s.kind === 'polygon' && s.ids) {
      const ps = s.ids.map((id) => S(pts.get(id)!));
      ps.forEach((q, k) => { if (k + 1 < ps.length || s.closed !== false) edge(q, ps[(k + 1) % ps.length]); });
    } else if (s.kind === 'circle' && s.center) {
      const c = pts.get(s.center)!, r = (s.r ?? (s.through ? dist(c, pts.get(s.through)!) : 0)) * scale;
      obstacles.push(...polylineBoxes(circlePoly(S(c), r), 16, 4));
    } else if (s.kind === 'arc' && s.center && s.from) {
      const c = S(pts.get(s.center)!), r = dist(pts.get(s.center)!, pts.get(s.from)!) * scale;
      obstacles.push(...polylineBoxes(circlePoly(c, r, 36), 16, 3));
    } else if (s.kind === 'angle' && s.vertex && s.a && s.b) {
      const V = S(pts.get(s.vertex)!), A = S(pts.get(s.a)!), B = S(pts.get(s.b)!);
      const la = Math.hypot(A.x - V.x, A.y - V.y), lb = Math.hypot(B.x - V.x, B.y - V.y);
      const r = Math.max(30 * u + 6, Math.min(0.3 * Math.min(la, lb), 76 * u + 6));
      const tA = toDeg(A.x - V.x, A.y - V.y), tB = toDeg(B.x - V.x, B.y - V.y);
      const ccw = ccwSweep(tA, tB);
      const start = ccw <= 180 ? tA : tB, sweep = ccw <= 180 ? ccw : 360 - ccw;
      const deg = angleAt(pts.get(s.a)!, pts.get(s.vertex)!, pts.get(s.b)!);
      angleGeom.set(i, {r, start, sweep, deg});
      if (s.right) obstacles.push({x: V.x - 2, y: V.y - 2, w: 0, h: 0});
      const label = s.label === 'auto' ? degText(deg) : s.label;
      if (label) { const bis = start + sweep / 2; add('a:' + i, label, V.x + Math.cos((bis * Math.PI) / 180) * r, V.y - Math.sin((bis * Math.PI) / 180) * r, [screenDirDeg(bis), screenDirDeg(bis + 12), screenDirDeg(bis - 12), screenDirDeg(bis + 25), screenDirDeg(bis - 25)], 4, true); }
    }
  });
  if (tr && tr.kind === 'reflect') edge(S(tr.a), S(tr.b));
  if (tr && params.transform) {
    // the image figure (polygons/segments built only from moved points)
    shapes.forEach((s) => {
      const ids = s.kind === 'polygon' ? s.ids : s.kind === 'segment' ? [s.a, s.b] : null;
      if (!ids || !ids.every((id) => id && of.includes(id))) return;
      const ps = ids.map((id) => S(finals.get(id!)!));
      ps.forEach((q, k) => { if (k + 1 < ps.length || (s.kind === 'polygon' && s.closed !== false)) edge(q, ps[(k + 1) % ps.length]); });
    });
  }
  const bounds: Box = {x: 6, y: sc.titleH + 6, w: width - 12, h: height - sc.titleH - 12};
  const placed = placeLabels(reqs, {bounds, obstacles, gap: 6});
  return {placed: new Map(placed.map((p) => [p.id, {cx: p.cx, cy: p.cy}])), text, angleGeom};
}

const DEFAULT_MS: Record<GShape['kind'], number> = {segment: 800, polygon: 1500, circle: 1500, arc: 1000, angle: 900, line: 900};

export const Geometry: React.FC<PanelRenderProps<GeometryParams>> = ({params, time, width, height}) => {
  const base = useBase(width, height);
  const {s, fs, u} = base;
  const key = JSON.stringify(params);
  const sc = useMemo(() => buildScene(params, width, height, fs, u), [key, width, height]);
  const plan = useMemo(() => planLabels(sc, params, width, height), [key, width, height]);
  const {S, pts, shapes, tr, of, scale} = sc;
  const stroke = 4.5 * u + 1;
  const dotR = 7 * u + 3;
  const n = shapes.length;
  const sp = shapes.map((sh, i) => reveal(time, sh.at, i, {baseMs: 600, gapMs: 1000, ms: sh.ms ?? DEFAULT_MS[sh.kind], easing: 'inOut'}));
  const tp = tr ? reveal(time, params.transform!.at, n, {baseMs: 600, gapMs: 1000, ms: params.transform!.ms ?? 2200, easing: 'inOut'}) : 0;
  const ghost = tr ? 1 - 0.55 * clamp01(tp * 3) : 1;
  const imgAccent = accentOf(s, 1);

  // each point appears as soon as a shape touching it starts to draw
  const pointP = new Map<string, number>();
  const touch = (id: string | undefined, p: number) => { if (id) pointP.set(id, Math.max(pointP.get(id) ?? 0, clamp01(p * 4))); };
  shapes.forEach((sh, i) => { [sh.a, sh.b, sh.center, sh.through, sh.from, sh.to, sh.vertex, ...(sh.ids ?? [])].forEach((id) => touch(id, sp[i])); });
  const idle = time.progress(undefined, 500, {fallbackMs: 300});
  const pp = (id: string) => (shapes.some((sh) => [sh.a, sh.b, sh.center, sh.through, sh.from, sh.to, sh.vertex, ...(sh.ids ?? [])].includes(id)) ? pointP.get(id) ?? 0 : idle);

  const lineCol = (sh: GShape, fallback: string) => (sh.color !== undefined ? accentOf(s, sh.color).solid : fallback);
  const dash = (sh: GShape) => (sh.dashed ? `${14 * u} ${11 * u}` : undefined);
  const panelRect = {xmin: 0, xmax: width, ymin: sc.titleH, ymax: height};

  const infinite = (A: P2, B: P2): Pt[] => {
    const dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || 1, big = (width + height) * 2;
    const c = clipPolyline([[A.x - (dx / l) * big, A.y - (dy / l) * big], [A.x + (dx / l) * big, A.y + (dy / l) * big]], panelRect)[0];
    return c ?? [[A.x, A.y], [B.x, B.y]];
  };
  const drawLine = (a: Pt, b: Pt, p: number, col: string, dashed?: string, w = stroke) => {
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    return <line x1={mx + (a[0] - mx) * p} y1={my + (a[1] - my) * p} x2={mx + (b[0] - mx) * p} y2={my + (b[1] - my) * p} stroke={col} strokeWidth={w} strokeLinecap="round" strokeDasharray={dashed} />;
  };

  const renderShape = (sh: GShape, i: number) => {
    const p = sp[i];
    if (p <= 0.001) return null;
    const ink = s.ink;
    if (sh.kind === 'segment' && sh.a && sh.b) {
      const A = S(pts.get(sh.a)!), B = S(pts.get(sh.b)!);
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, ang = Math.atan2(B.y - A.y, B.x - A.x), ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
      const col = lineCol(sh, ink);
      return (
        <g key={'sh' + i} opacity={ghost}>
          <line x1={A.x} y1={A.y} x2={A.x + (B.x - A.x) * p} y2={A.y + (B.y - A.y) * p} stroke={col} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={dash(sh)} />
          {sh.ticks && p > 0.8 && Array.from({length: sh.ticks}, (_, k) => { const o = (k - (sh.ticks! - 1) / 2) * 11 * u; return <line key={k} x1={mx + ux * o + nx * 11 * u} y1={my + uy * o + ny * 11 * u} x2={mx + ux * o - nx * 11 * u} y2={my + uy * o - ny * 11 * u} stroke={col} strokeWidth={3.5 * u} strokeLinecap="round" />; })}
          {sh.parallel && p > 0.8 && Array.from({length: sh.parallel}, (_, k) => { const o = (k - (sh.parallel! - 1) / 2) * 13 * u; const cx = mx + ux * o, cy = my + uy * o; return <path key={k} d={`M${cx - ux * 7 * u + nx * 10 * u} ${cy - uy * 7 * u + ny * 10 * u}L${cx + ux * 7 * u} ${cy + uy * 7 * u}L${cx - ux * 7 * u - nx * 10 * u} ${cy - uy * 7 * u - ny * 10 * u}`} fill="none" stroke={col} strokeWidth={3.5 * u} strokeLinecap="round" strokeLinejoin="round" />; })}
          {sh.arrow && p > 0.95 && <path d={arrowHeadPath(B.x, B.y, ux, uy, 18 * u + 4)} fill={col} />}
        </g>
      );
    }
    if (sh.kind === 'line' && sh.a && sh.b) {
      const [a, b] = infinite(S(pts.get(sh.a)!), S(pts.get(sh.b)!));
      return <g key={'sh' + i} opacity={ghost}>{drawLine(a, b, p, lineCol(sh, ink), dash(sh), stroke * 0.8)}</g>;
    }
    if (sh.kind === 'polygon' && sh.ids) {
      const ps = sh.ids.map((id) => S(pts.get(id)!));
      const closed = sh.closed !== false;
      const path: Pt[] = ps.map((q) => [q.x, q.y] as Pt);
      if (closed) path.push(path[0]);
      const t = truncateByLength([path], p);
      const fill = sh.fill !== undefined ? accentOf(s, sh.fill).soft : s.faint;
      return (
        <g key={'sh' + i} opacity={ghost}>
          {closed && <path d={toPath(path.slice(0, -1)) + 'Z'} fill={fill} fillOpacity={clamp01((p - 0.4) / 0.6) * 0.9} stroke="none" />}
          <g fill="none" stroke={lineCol(sh, ink)} strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={dash(sh)}>{t.pieces.map((pc, k) => <path key={k} d={toPath(pc)} />)}</g>
        </g>
      );
    }
    if (sh.kind === 'circle' && sh.center) {
      const C = S(pts.get(sh.center)!), r = (sh.r ?? (sh.through ? dist(pts.get(sh.center)!, pts.get(sh.through)!) : 0)) * scale;
      const fill = sh.fill !== undefined ? accentOf(s, sh.fill).soft : undefined;
      return (
        <g key={'sh' + i} opacity={ghost}>
          {fill && <circle cx={C.x} cy={C.y} r={r} fill={fill} fillOpacity={clamp01((p - 0.4) / 0.6) * 0.8} />}
          {p >= 0.999 ? <circle cx={C.x} cy={C.y} r={r} fill="none" stroke={lineCol(sh, ink)} strokeWidth={stroke} strokeDasharray={dash(sh)} /> : <path d={arcPathScreen(C, r, 0, 360 * p)} fill="none" stroke={lineCol(sh, ink)} strokeWidth={stroke} strokeLinecap="round" />}
        </g>
      );
    }
    if (sh.kind === 'arc' && sh.center && sh.from && sh.to) {
      const c0 = pts.get(sh.center)!, C = S(c0), r = dist(c0, pts.get(sh.from)!) * scale;
      const a0 = bearingDeg(c0, pts.get(sh.from)!), a1 = bearingDeg(c0, pts.get(sh.to)!), sweep = ccwSweep(a0, a1);
      return <path key={'sh' + i} d={arcPathScreen(C, r, a0, a0 + sweep * p)} fill="none" stroke={lineCol(sh, ink)} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={dash(sh)} opacity={ghost} />;
    }
    if (sh.kind === 'angle' && sh.vertex && sh.a && sh.b) {
      const g = plan.angleGeom.get(i);
      if (!g) return null;
      const V = S(pts.get(sh.vertex)!), A = S(pts.get(sh.a)!), B = S(pts.get(sh.b)!);
      const col = sh.color !== undefined ? accentOf(s, sh.color).solid : accentOf(s, 2 + (i % 3)).solid;
      const lab = plan.placed.get('a:' + i);
      const label = plan.text.get('a:' + i);
      if (sh.right) {
        const la = Math.hypot(A.x - V.x, A.y - V.y) || 1, lb = Math.hypot(B.x - V.x, B.y - V.y) || 1, side = g.r * 0.62 * p;
        const ax = (A.x - V.x) / la, ay = (A.y - V.y) / la, bx = (B.x - V.x) / lb, by = (B.y - V.y) / lb;
        return <g key={'sh' + i} opacity={ghost}><path d={`M${V.x + ax * side} ${V.y + ay * side}L${V.x + (ax + bx) * side} ${V.y + (ay + by) * side}L${V.x + bx * side} ${V.y + by * side}`} fill="none" stroke={col} strokeWidth={stroke * 0.8} strokeLinejoin="miter" />{label && lab && p > 0.7 && <Txt x={lab.cx} y={lab.cy} text={label} fs={fs} fill={readable(s, col)} halo={s.bg} weight={700} opacity={clamp01((p - 0.7) * 3.3)} />}</g>;
      }
      return (
        <g key={'sh' + i} opacity={ghost}>
          <path d={arcPathScreen(V, g.r, g.start, g.start + g.sweep * p)} fill="none" stroke={col} strokeWidth={stroke * 0.8} strokeLinecap="round" />
          {label && lab && p > 0.7 && <Txt x={lab.cx} y={lab.cy} text={label} fs={fs} fill={readable(s, col)} halo={s.bg} weight={700} opacity={clamp01((p - 0.7) * 3.3)} />}
        </g>
      );
    }
    return null;
  };

  // ---- transformation layer
  const transformLayer = (() => {
    if (!tr || of.length === 0 || tp <= 0.001) return null;
    const pos = (id: string, t = tp) => S(applyTransform(tr, pts.get(id)!, t));
    const imgShapes = shapes.map((sh, i) => ({sh, i})).filter(({sh}) => { const ids = sh.kind === 'polygon' ? sh.ids : sh.kind === 'segment' ? [sh.a, sh.b] : null; return ids && ids.every((id) => id && of.includes(id)); });
    const showPath = params.transform!.showPath !== false;
    const dashed = `${9 * u} ${9 * u}`;
    const axisLine = tr.kind === 'reflect' ? infinite(S(tr.a), S(tr.b)) : null;
    return (
      <g>
        {axisLine && <g opacity={clamp01(tp * 5)}>{drawLine(axisLine[0], axisLine[1], 1, s.inkSoft, `${14 * u} ${10 * u}`, 3.5 * u)}</g>}
        {(tr.kind === 'rotate' || tr.kind === 'scale') && (() => { const c = S(tr.center); return <g opacity={clamp01(tp * 5)}><circle cx={c.x} cy={c.y} r={dotR + 4} fill="none" stroke={s.ink} strokeWidth={3 * u} /><circle cx={c.x} cy={c.y} r={dotR * 0.45} fill={s.ink} /></g>; })()}
        {showPath && of.map((id) => {
          const from = S(pts.get(id)!), to = pos(id);
          const col = imgAccent.solid;
          if (tr.kind === 'rotate') {
            const c0 = tr.center, r = dist(c0, pts.get(id)!) * scale, a0 = bearingDeg(c0, pts.get(id)!);
            if (r < 1 || Math.abs(tr.deg * tp) < 0.5) return null;
            const a1 = a0 + tr.deg * tp, lo = Math.min(a0, a1), hi = Math.max(a0, a1);
            return <path key={'pa' + id} d={arcPathScreen(S(c0), r, lo, hi)} fill="none" stroke={col} strokeWidth={3 * u} strokeDasharray={dashed} opacity={0.85} />;
          }
          const origin = tr.kind === 'scale' ? S(tr.center) : from;
          if (Math.hypot(to.x - origin.x, to.y - origin.y) < 2) return null;
          const ux = to.x - from.x, uy = to.y - from.y, ul = Math.hypot(ux, uy);
          return (
            <g key={'pa' + id} opacity={0.9}>
              <line x1={origin.x} y1={origin.y} x2={to.x} y2={to.y} stroke={col} strokeWidth={3 * u} strokeDasharray={dashed} />
              {tr.kind === 'translate' && ul > 24 && <path d={arrowHeadPath(to.x, to.y, ux, uy, 15 * u + 4)} fill={col} />}
            </g>
          );
        })}
        {imgShapes.map(({sh, i}) => {
          const ids = (sh.kind === 'polygon' ? sh.ids! : [sh.a!, sh.b!]);
          const ps = ids.map((id) => pos(id));
          const closed = sh.kind === 'polygon' && sh.closed !== false;
          const path = ps.map((q) => [q.x, q.y] as Pt);
          return (
            <g key={'im' + i} opacity={clamp01(tp * 4)}>
              {closed && <path d={toPath(path) + 'Z'} fill={imgAccent.soft} fillOpacity={0.85} />}
              <path d={toPath(closed ? [...path, path[0]] : path)} fill="none" stroke={imgAccent.solid} strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" />
            </g>
          );
        })}
        {of.map((id) => { const q = pos(id); return <circle key={'id' + id} cx={q.x} cy={q.y} r={dotR} fill={imgAccent.solid} stroke={s.bg} strokeWidth={2.5 * u} opacity={clamp01(tp * 4)} />; })}
        {of.map((id) => { const l = plan.placed.get('i:' + id); const t = plan.text.get('i:' + id); return l && t && tp > 0.85 ? <Txt key={'il' + id} x={l.cx} y={l.cy} text={t} fs={fs} fill={readable(s, imgAccent.solid)} halo={s.bg} weight={700} opacity={clamp01((tp - 0.85) * 6)} /> : null; })}
      </g>
    );
  })();

  return (
    <Canvas width={width} height={height}>
      <Title title={params.title} base={base} opacity={clamp01(idle * 2)} />
      {shapes.map(renderShape)}
      {transformLayer}
      {params.points.map((pt) => {
        const p = pp(pt.id);
        if (p <= 0.01 || pt.dot === false) return null;
        const q = S(pts.get(pt.id)!);
        return <circle key={'pt' + pt.id} cx={q.x} cy={q.y} r={dotR * (0.4 + 0.6 * p)} fill={s.ink} stroke={s.bg} strokeWidth={2.5 * u} opacity={clamp01(p * 2) * ghost} />;
      })}
      {params.points.map((pt) => {
        const l = plan.placed.get('v:' + pt.id);
        const p = pp(pt.id);
        return l && p > 0.3 ? <Txt key={'vl' + pt.id} x={l.cx} y={l.cy} text={pt.label!} fs={fs} fill={s.ink} halo={s.bg} weight={700} opacity={clamp01((p - 0.3) * 2) * lerp(1, 0.55, clamp01(tp * 3))} /> : null;
      })}
      {shapes.map((sh, i) => {
        const l = plan.placed.get('s:' + i);
        return l && sp[i] > 0.7 && sh.label ? <Txt key={'sl' + i} x={l.cx} y={l.cy} text={sh.label} fs={fs} fill={s.ink} halo={s.bg} weight={600} opacity={clamp01((sp[i] - 0.7) * 3.3)} italic /> : null;
      })}
    </Canvas>
  );
};
