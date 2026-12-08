// Quality measurements computed from the compiled specs with the SAME pure solvers the renderer uses (no rendering needed).
import {solveCamera, solveGuide, solveObjects} from '../solve.ts';
import type {SceneSpec2, V3} from '../types.ts';
import {radiusOf, timeOf} from '../validate2.ts';

const q = (v: number, k: number) => Math.round(v * k);

/** Signature of everything that can visibly change at time t (objects, camera, guide); equal signatures = a frozen picture. */
function signature(spec: SceneSpec2, t: number, starts: number[], dur: number, withCamera: boolean): string {
  const sol = solveObjects(spec, t, starts);
  const parts: (string | number)[] = [];
  for (const o of spec.objects) {
    const s = sol.objs.get(o.id)!;
    parts.push(q(s.opacity, 20), q(s.pos[0], 12), q(s.pos[1], 12), q(s.pos[2], 12), q(s.scale, 25), q(s.spin, 12), q(s.glow, 12), q(s.hop, 12), q(s.shake, 12), o.type === 'sim' && s.opacity > 0.05 ? q(s.simT, 3) : 0, o.type === 'chart' ? q(s.drawP, 12) : 0, s.color);
  }
  if (!withCamera) { const g0 = solveGuide(spec, t, starts, dur, sol); parts.push(g0.key ? `${g0.key.pose}/${g0.key.emote ?? ''}/${g0.key.slot ?? ''}` : '', g0.keyT < 0.9 ? 'blend' : ''); return parts.join('|'); }
  const c = solveCamera(spec, t, starts, dur);
  parts.push(q(c.pos[0], 8), q(c.pos[1], 8), q(c.pos[2], 8), q(c.look[0], 8), q(c.look[1], 8), q(c.fov, 4));
  const g = solveGuide(spec, t, starts, dur, sol);
  parts.push(g.key ? `${g.key.pose}/${g.key.emote ?? ''}` : '', q(g.pos[0], 8), q(g.pos[2], 8), g.keyT < 0.9 ? 'blend' : '');
  return parts.join('|');
}

export type Motion = {samples: number; staticPct: number; staticContentPct: number;  longestStill: number; events: number; cameraKeys: number; guideKeys: number};
export function motion(spec: SceneSpec2, starts: number[], dur: number): Motion {
  const run = (withCamera: boolean) => {
    const sigs: string[] = [];
    for (let t = 0.25; t < dur; t += 0.5) sigs.push(signature(spec, t, starts, dur, withCamera));
    let still = 0, r = 0, longest = 0;
    for (let i = 1; i < sigs.length; i++) { if (sigs[i] === sigs[i - 1]) { still++; r++; longest = Math.max(longest, r); } else r = 0; }
    return {n: sigs.length, pct: sigs.length > 1 ? (100 * still) / (sigs.length - 1) : 0, longest: longest * 0.5};
  };
  const all = run(true), content = run(false);
  // staticContentPct ignores the camera: the share of 0.5 s steps where nothing in the scene itself (objects, simulations, charts, guide pose) changes
  return {samples: all.n, staticPct: all.pct, staticContentPct: content.pct, longestStill: content.longest, events: spec.events.length, cameraKeys: spec.camera.length, guideKeys: spec.guide.length};
}

export function variety(specs: SceneSpec2[]) {
  const sig = (sp: SceneSpec2) => {
    const s = new Set<string>([`env:${sp.env}`]);
    for (const o of sp.objects) { s.add(`t:${o.type}`); if (o.prop) s.add(`p:${o.prop}`); if (o.shape) s.add(`s:${o.shape}`); if (o.sim) s.add(`sim:${o.sim}`); if (o.chart) s.add(`ch:${o.chart}`); }
    for (const c of sp.camera) { s.add(`ca:${c.angle}`); s.add(`cd:${c.dist}`); }
    for (const g of sp.guide) s.add(`g:${g.pose}`);
    for (const e of sp.events) s.add(`e:${e.do}`);
    return s;
  };
  const sigs = specs.map(sig);
  let tot = 0, n = 0, max = 0;
  for (let i = 0; i < sigs.length; i++) for (let j = i + 1; j < sigs.length; j++) {
    let inter = 0; for (const x of sigs[i]) if (sigs[j].has(x)) inter++;
    const jac = inter / (sigs[i].size + sigs[j].size - inter); tot += jac; n++; max = Math.max(max, jac);
  }
  const count = (xs: (string | undefined)[]) => Object.fromEntries([...new Set(xs)].map((k) => [k ?? '-', xs.filter((x) => x === k).length]));
  return {
    meanPairwiseSimilarity: n ? +(tot / n).toFixed(3) : 0, mostSimilar: +max.toFixed(2),
    environments: count(specs.map((s) => s.env)),
    distinctProps: new Set(specs.flatMap((s) => s.objects.map((o) => o.prop).filter(Boolean))).size,
    distinctShapes: new Set(specs.flatMap((s) => s.objects.map((o) => o.shape).filter(Boolean))).size,
    sims: count(specs.flatMap((s) => s.objects.filter((o) => o.type === 'sim').map((o) => o.sim))),
    charts: specs.flatMap((s) => s.objects.filter((o) => o.type === 'chart')).length,
    cameraAngles: Object.keys(count(specs.flatMap((s) => s.camera.map((c) => c.angle)))).length,
    guidePoses: Object.keys(count(specs.flatMap((s) => s.guide.map((g) => g.pose)))).length,
  };
}

export const onScreenWords = (spec: SceneSpec2) => spec.objects.flatMap((o) => [o.label, o.xLabel, o.yLabel]).filter(Boolean).join(' ').split(/\s+/).filter(Boolean).length;

/**
 * Geometric framing check without rendering: projects visible objects through the same camera the renderer uses. A cheap proxy for
 * "is it readable" (the camera chooser below uses it too), not a replacement for looking at frames.
 */
export function screenStats(spec: SceneSpec2, starts: number[], dur: number, t: number): {seen: number; off: number; clash: boolean} {
  const sol = solveObjects(spec, t, starts);
  const cam = solveCamera(spec, t, starts, dur);
  const d0: V3 = [cam.look[0] - cam.pos[0], cam.look[1] - cam.pos[1], cam.look[2] - cam.pos[2]];
  const n0 = Math.hypot(...d0);
  const f: V3 = [d0[0] / n0, d0[1] / n0, d0[2] / n0];
  const rn = Math.hypot(f[2], f[0]) || 1;
  const rx: V3 = [f[2] / rn, 0, -f[0] / rn];
  const up: V3 = [rx[1] * f[2] - rx[2] * f[1], rx[2] * f[0] - rx[0] * f[2], rx[0] * f[1] - rx[1] * f[0]];
  const tanV = Math.tan((cam.fov * Math.PI) / 360), asp = 16 / 9;
  const key = [...spec.camera].filter((k) => timeOf(k.at, starts) <= t).pop();
  const focus = key && !key.focus.includes('all') ? key.focus.filter((x) => x !== 'guide') : null;
  const vis: {x: number; y: number; r: number}[] = [];
  let seen = 0, off = 0;
  for (const o of spec.objects) {
    if (o.type === 'arrow' || o.type === 'chart' || o.type === 'sim') continue;
    const st = sol.objs.get(o.id)!;
    if (st.opacity < 0.6) continue;
    const r = radiusOf(o) * 0.8 * st.scale;
    const p: V3 = [st.pos[0], st.pos[1] + r, st.pos[2]];
    const dd: V3 = [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
    const z = dd[0] * f[0] + dd[1] * f[1] + dd[2] * f[2];
    const sx = z > 0.2 ? (dd[0] * rx[0] + dd[2] * rx[2]) / (z * tanV * asp) : 9, sy = z > 0.2 ? (dd[0] * up[0] + dd[1] * up[1] + dd[2] * up[2]) / (z * tanV) : 9;
    const isFocus = !focus || focus.includes(o.id);
    if (isFocus) { seen++; if (Math.abs(sx) > 0.96 || Math.abs(sy) > 0.92) { off++; continue; } }
    if (Math.abs(sx) <= 1 && Math.abs(sy) <= 1) vis.push({x: sx, y: sy, r: r / (z * tanV)});
  }
  let clash = false;
  for (let i = 0; i < vis.length && !clash; i++) for (let j = i + 1; j < vis.length; j++) if (Math.hypot((vis[i].x - vis[j].x) * asp, vis[i].y - vis[j].y) < (vis[i].r + vis[j].r) * 0.6) { clash = true; break; }
  return {seen, off, clash};
}

export function framing(spec: SceneSpec2, starts: number[], dur: number) {
  let seen = 0, off = 0, steps = 0, overlapSteps = 0;
  for (let t = 1; t < dur - 0.5; t += 1) { const s = screenStats(spec, starts, dur, t); seen += s.seen; off += s.off; steps++; if (s.clash) overlapSteps++; }
  return {outOfFramePct: seen ? (100 * off) / seen : 0, overlapPct: steps ? (100 * overlapSteps) / steps : 0};
}
