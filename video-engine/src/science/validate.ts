// Checks a science spec before any render: only known names, sane numbers, limits, and every word anchor actually spoken in its sentence
// (an anchor on a word that is not spoken would silently fall back to the sentence start and break the sync).
import {APPARATUS, ENVS, LIMITS, MEDIA, PROCESSES, type Anchor, type ScienceSpec} from './types.ts';
import type {Spoken} from './timeline.ts';

const tok = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
// sentence case: no shouting words (acronyms of up to 3 letters such as LPG are fine), and no emoji
const caseOk = (s: string) => !/[A-Z]{4,}/.test(s) && !/[\u{1F300}-\u{1FAFF}]/u.test(s);

export function validateSpec(spec: ScienceSpec, sents: Spoken[]): string[] {
  const errs: string[] = [];
  const anchor = (a: Anchor | undefined, where: string) => {
    if (!a) return;
    if (!Number.isInteger(a.s) || a.s < 1 || a.s > sents.length) { errs.push(`${where}: sentence ${a.s} does not exist (scene has ${sents.length})`); return; }
    if (a.w && !sents[a.s - 1].words.some((w) => tok(w.word).startsWith(tok(a.w!)))) errs.push(`${where}: word "${a.w}" is not spoken in sentence ${a.s}`);
    if (a.dt !== undefined && Math.abs(a.dt) > 8) errs.push(`${where}: dt ${a.dt} out of range`);
  };
  if (spec.version !== 1) errs.push('version must be 1');
  if (!spec.shots?.length || spec.shots.length > LIMITS.shots) errs.push(`1..${LIMITS.shots} shots required`);
  spec.shots.forEach((sh, i) => {
    const w = `shot ${sh.id}`;
    if (!(sh.env in ENVS)) errs.push(`${w}: unknown env ${sh.env}`);
    if (i > 0) anchor(sh.start, `${w}.start`);
    if (sh.objects.length > LIMITS.objectsPerShot) errs.push(`${w}: too many objects`);
    if (!sh.camera.length || sh.camera.length > LIMITS.cameraKeys) errs.push(`${w}: 1..${LIMITS.cameraKeys} camera keys`);
    if ((sh.labels ?? []).length > LIMITS.labelsPerShot) errs.push(`${w}: too many labels`);
    if (sh.processes.length > LIMITS.processes) errs.push(`${w}: too many processes`);
    const ids = new Set<string>();
    for (const o of sh.objects) {
      if (ids.has(o.id)) errs.push(`${w}: duplicate id ${o.id}`);
      ids.add(o.id);
      if (!(o.kind in APPARATUS) && o.kind !== 'kid') errs.push(`${w}: unknown apparatus ${o.kind}`);
      if (o.medium && !(o.medium in MEDIA)) errs.push(`${w}: unknown medium ${o.medium}`);
      if (o.kind === 'kid' && !o.look) errs.push(`${w}: kid ${o.id} needs a look`);
      if (o.fill !== undefined && (o.fill < 0 || o.fill > 1)) errs.push(`${w}: ${o.id} fill out of range`);
      if (o.layers && Math.abs(o.layers.reduce((a, l) => a + l.frac, 0) - 1) > 0.02) errs.push(`${w}: ${o.id} layer fractions must add up to 1`);
      for (const k of ['show', 'hide', 'on', 'off', 'labelAt', 'labelUntil'] as const) anchor(o[k], `${w}.${o.id}.${k}`);
    }
    for (const p of sh.processes) {
      if (!(p.process in PROCESSES)) errs.push(`${w}: unknown process ${p.process}`);
      for (const t of p.targets ?? []) if (!ids.has(t)) errs.push(`${w}: process ${p.process} targets unknown object ${t}`);
      anchor(p.from, `${w}.${p.process}.from`); anchor(p.to, `${w}.${p.process}.to`);
      if (p.process === 'beam' && (p.targets ?? []).length < 2) errs.push(`${w}: beam needs a laser and at least one vessel`);
      if (p.process === 'pair_spin' && (p.targets ?? []).length !== 2) errs.push(`${w}: pair_spin needs exactly two kids`);
      for (const [k, v] of Object.entries(p.params ?? {})) if (k.endsWith('Word')) anchor({s: Number(p.params?.[k.replace('Word', 'Sentence')] ?? 1), w: String(v)}, `${w}.${p.process}.${k}`);
    }
    sh.camera.forEach((c, j) => { anchor(c.at, `${w}.camera[${j}]`); if (c.fov !== undefined && (c.fov < 12 || c.fov > 75)) errs.push(`${w}: camera fov out of range`); });
    (sh.labels ?? []).forEach((l, j) => {
      anchor(l.at, `${w}.label[${j}]`); anchor(l.until, `${w}.label[${j}].until`);
      if (l.text.length > LIMITS.labelChars) errs.push(`${w}: label "${l.text}" longer than ${LIMITS.labelChars} characters`);
      if (!caseOk(l.text)) errs.push(`${w}: label "${l.text}" must be sentence case without emoji`);
    });
    const b = sh.board;
    if (b) {
      anchor(b.at, `${w}.board.at`); anchor(b.until, `${w}.board.until`); anchor(b.optionsAt, `${w}.board.optionsAt`); anchor(b.revealAt, `${w}.board.revealAt`);
      const texts: string[] = [b.title ?? '', b.question ?? '', ...(b.options ?? [])];
      const rows = [...(b.items ?? []), ...(b.columns ?? []).flatMap((col) => { texts.push(col.title); return col.items; })];
      rows.forEach((r, j) => { anchor(r.at, `${w}.board.item[${j}]`); texts.push(r.text); });
      (b.series ?? []).forEach((s, j) => { anchor(s.from, `${w}.board.series[${j}]`); anchor(s.to, `${w}.board.series[${j}].to`); });
      (b.marks ?? []).forEach((m, j) => { anchor(m.at, `${w}.board.mark[${j}]`); texts.push(m.text); });
      (b.bands ?? []).forEach((m, j) => { anchor(m.at, `${w}.board.band[${j}]`); texts.push(m.text); });
      for (const tx of texts) {
        if (tx.length > 70) errs.push(`${w}: board text "${tx}" longer than 70 characters`);
        if (!caseOk(tx)) errs.push(`${w}: board text "${tx}" must be sentence case without emoji`);
      }
      if (b.kind === 'quiz' && (b.answer === undefined || !b.options?.[b.answer])) errs.push(`${w}: quiz needs options and a valid answer`);
    }
  });
  return errs;
}
