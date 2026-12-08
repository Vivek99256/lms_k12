// Deterministic repair of a compiled spec: the validator's messages say exactly what is wrong, so most problems are fixed in code with no
// model call. Returns what was changed so the report can show it.
import type {Anchor, Obj, SceneSpec2} from '../types.ts';
import {LIMITS} from '../types.ts';
import {radiusOf, timeOf, type Ctx} from '../validate2.ts';

const isActor = (o: Obj) => o.type === 'prop' || o.type === 'shape';
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function autofix(spec0: SceneSpec2, ctx: Ctx, errors: string[]): {spec: SceneSpec2; fixes: string[]} {
  const spec: SceneSpec2 = JSON.parse(JSON.stringify(spec0));
  const fixes: string[] = [];
  const dur = ctx.durationSeconds;
  const anchors = (): Anchor[] => [
    ...spec.objects.flatMap((o) => [o.show, o.hide].filter(Boolean) as Anchor[]), ...spec.events.map((e) => e.at), ...spec.camera.map((c) => c.at), ...spec.guide.map((g) => g.at), ...spec.covers.map((c) => c.at),
  ];
  for (const e of errors) {
    let m: RegExpMatchArray | null;
    if ((m = e.match(/objects "(\w+)" and "(\w+)" overlap/))) {
      const A = spec.objects.find((o) => o.id === m![1]), B = spec.objects.find((o) => o.id === m![2]);
      if (A?.pos && B?.pos) {
        const need = (radiusOf(A) + radiusOf(B)) * 0.55 * 1.5;
        const dir = B.pos[0] >= A.pos[0] ? 1 : -1;
        B.pos = [clamp(B.pos[0] + dir * need, -LIMITS.x, LIMITS.x), B.pos[1], B.pos[2]];
        fixes.push(`moved ${B.id} apart from ${A.id}`);
      }
    } else if (/the stage is empty until/.test(e)) {
      const first = [...spec.objects].filter((o) => o.show).sort((a, b) => timeOf(a.show!, ctx.sentenceStarts) - timeOf(b.show!, ctx.sentenceStarts))[0];
      if (first) { first.show = {s: 0, dt: 0.3}; fixes.push(`showed ${first.id} at the start`); }
    } else if (/too many on-screen labels/.test(e)) {
      const labelled = spec.objects.filter((o) => o.label);
      for (const o of labelled.reverse()) { if (spec.objects.filter((x) => x.label).length <= LIMITS.labels) break; if (o.type !== 'sim') { delete o.label; fixes.push(`dropped label of ${o.id}`); } }
    } else if (/on-screen text is \d+ words/.test(e)) {
      for (let guard = 0; guard < 20; guard++) {
        const ws = spec.objects.flatMap((o) => [o.label, o.xLabel, o.yLabel]).filter(Boolean).join(' ').split(/\s+/).filter(Boolean).length;
        if (ws <= 26) break;
        const longest = [...spec.objects].filter((o) => o.label && o.label.split(/\s+/).length > 1).sort((a, b) => b.label!.split(/\s+/).length - a.label!.split(/\s+/).length)[0];
        if (!longest) break;
        longest.label = longest.label!.split(/\s+/).slice(0, -1).join(' '); fixes.push(`shortened label of ${longest.id}`);
      }
    } else if (/nothing changes for more than 9 s/.test(e)) {
      const re = /at (\{"s":\d+,"dt":-?[\d.]+\})/g; let k: RegExpExecArray | null;
      while ((k = re.exec(e))) {
        const at = JSON.parse(k[1]) as Anchor; const t = timeOf(at, ctx.sentenceStarts);
        const target = spec.objects.find((o) => isActor(o) && (!o.show || timeOf(o.show, ctx.sentenceStarts) <= t));
        if (target) { spec.events.push({at, target: target.id, do: 'pulse', dur: 0.9}); fixes.push(`added a pulse on ${target.id} at ${t.toFixed(1)} s`); }
      }
    } else if (/camera is static for/.test(e)) {
      const k = e.match(/add a camera key at (\{"s":\d+,"dt":-?[\d.]+\})/);
      if (k) { spec.camera.push({at: JSON.parse(k[1]) as Anchor, focus: ['all'], angle: 'three_quarter', dist: 'medium', move: 'orbit'}); spec.camera.sort((a, b) => timeOf(a.at, ctx.sentenceStarts) - timeOf(b.at, ctx.sentenceStarts)); fixes.push('added a camera key'); }
    } else if (/outside the stage/.test(e)) {
      for (const o of spec.objects) { if (o.pos) o.pos = [clamp(o.pos[0], -LIMITS.x, LIMITS.x), clamp(o.pos[1], 0, LIMITS.yMax), clamp(o.pos[2], LIMITS.zMin, LIMITS.zMax)]; }
      fixes.push('moved objects back on stage');
    } else if (/camera\[0\] must start/.test(e)) { spec.camera[0].at = {s: 0, dt: 0}; fixes.push('camera starts at 0'); }
    else if ((m = e.match(/concept "(.+)" is not covered/))) {
      spec.covers.push({concept: m[1], objects: spec.objects.filter(isActor).slice(0, 2).map((o) => o.id), at: {s: 1, dt: 0.3}}); fixes.push(`covered concept ${m[1]}`);
    }
  }
  // times must stay inside the scene whatever else changed
  for (const a of anchors()) {
    const t = timeOf(a, ctx.sentenceStarts);
    if (t > dur - 0.3) { a.dt = Math.round(((a.dt ?? 0) - (t - (dur - 0.35))) * 100) / 100; fixes.push('pulled a late anchor inside the scene'); }
  }
  return {spec, fixes};
}
