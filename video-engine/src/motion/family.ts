// The scene families of a taught concept (a labelled place, two viewpoints, a number line, a simplified model, a cause with its effects, a sorting board).
// Each is chosen by its template and only when the scene's own words carry what the drawing needs; otherwise null, so nothing is drawn wrong. Pure; no chapter is named.
import type {MotionPlan, MotionSceneInput, SideSpec} from './derive.ts';

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter((x) => x.trim() !== '') : []);
const num = (v: string) => Number(v.replace(',', '.'));
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const VEHICLE = /\b(truck|car|bus|train|bike|bicycle|cycle|van|vehicle|tempo|scooter)\b/i;

const labelled = (v: unknown): {label: string; note: string}[] =>
  (Array.isArray(v) ? v : []).map((t) => (t && typeof t === 'object' ? {label: str((t as Record<string, unknown>).label), note: str((t as Record<string, unknown>).note)} : {label: str(t), note: ''})).filter((t) => t.label !== '');

const side = (v: unknown): SideSpec | null => {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  if (!o) return null;
  const items = list(o.items);
  return str(o.heading).trim() !== '' && items.length > 0 ? {heading: str(o.heading).trim(), items} : null;
};

const afterColon = (beats: string[], re: RegExp): string | null => {
  const b = beats.find((x) => re.test(x));
  const m = b ? /:\s*(.+)$/.exec(b) : null;
  return m ? m[1].trim() : null;
};

export function deriveFamily(s: MotionSceneInput): MotionPlan | null {
  const text = [s.title, ...s.beats, ...s.texts, ...Object.values(s.params).map((v) => (v && typeof v === 'object' ? JSON.stringify(v) : str(v)))].join(' ; ');
  if (s.template === 'labeled_diagram') {
    const parts = labelled(s.params.parts);
    const dist = /(\d+(?:[.,]\d+)?)\s*(km|kilomet(?:re|er)s?|cm|m|met(?:re|er)s?)\b/i.exec(text);
    const dir = /\b(north|south|east|west)\b/i.exec(text);
    if (parts.length >= 2 && dist) return {kind: 'labeled', subject: str(s.params.subject), parts, direction: dir ? cap(dir[1]) : '', distance: num(dist[1]), unit: /^k/i.test(dist[2]) ? 'km' : /^c/i.test(dist[2]) ? 'cm' : 'm'};
    return null;
  }
  if (s.template === 'comparison' && /\btrain\b/i.test(text)) {
    const left = side(s.params.left), right = side(s.params.right);
    if (left && right) return {kind: 'comparison', left, right};
    return null;
  }
  if (s.template === 'animated_illustration' && /\borigin\b/i.test(text) && /\bpositive\b|\(\+\)/i.test(text) && /\bnegative\b|\(-\)/i.test(text)) {
    const range = /from\s+(\d+(?:[.,]\d+)?)\s*(?:to|until)\s+(\d+(?:[.,]\d+)?)\s*(?:s\b|sec)/i.exec(text) ?? /\b(\d+(?:[.,]\d+)?)\s*(?:s\b|seconds?)\s*(?:to|until)\s*(\d+(?:[.,]\d+)?)\s*(?:s\b|seconds?)/i.exec(text);
    const mk = /\b(positive|negative)\s+(\d+(?:[.,]\d+)?)\s*(met(?:re|er)s?|m)\b/i.exec(text);
    return {kind: 'numberline', items: labelled(s.params.items), clock: /\bclock\b/i.test(text) && range ? {from: num(range[1]), to: num(range[2])} : null, marker: mk ? {value: (/^n/i.test(mk[1]) ? -1 : 1) * num(mk[2]), unit: 'm'} : null};
  }
  if (s.template === 'model_simplification' && /\b(vehicle|car|truck|bus)\b/i.test(str(s.params.real_thing))) {
    const kept = list(s.params.details_kept);
    const fText = s.texts.find((t) => /=/.test(t) && /\//.test(t)) ?? null;
    const fm = fText ? /^(.+?)\s*=\s*(.+?)\s*\/\s*(.+)$/.exec(fText) : null;
    const jetB = s.beats.find((b) => /\bjet\b/i.test(b));
    const jetT = jetB ? /text:\s*(.+)$/i.exec(jetB) : null;
    if (kept.length === 0) return null;
    return {
      kind: 'model', real: str(s.params.real_thing), removed: list(s.params.details_removed), kept, overlay: afterColon(s.beats, /text overlay/i),
      jet: jetT ? jetT[1].split(',').map((x) => x.trim()).filter(Boolean) : [], formula: fm ? {lhs: fm[1].trim(), num: fm[2].trim(), den: fm[3].trim()} : null,
      unit: /m\s*s⁻²|m\/s²/.test(text) ? 'm s⁻²' : null, note: s.texts.find((t) => t !== fText && /=/.test(t)) ?? null,
    };
  }
  if (s.template === 'cause_effect' && VEHICLE.test(text) && /accelerat/i.test(text)) {
    const effects = list(s.params.effects);
    if (str(s.params.cause).trim() !== '' && effects.length >= 2) return {kind: 'cause', cause: str(s.params.cause).trim(), effects, overlay: afterColon(s.beats, /text overlay/i), graphNote: s.texts.find((t) => /^constant/i.test(t)) ?? null};
    return null;
  }
  if (s.template === 'whiteboard_sort' && /\bbrak\w*|\bstopping/i.test(text) && VEHICLE.test(text)) {
    const keep = list(s.params.keep), ignore = list(s.params.ignore);
    if (keep.length > 0 && ignore.length > 0) return {kind: 'sort', question: str(s.params.question), keep, ignore, equation: s.texts.find((t) => /=/.test(t) && /²|\^2/.test(t)) ?? null, proportion: s.texts.find((t) => /∝/.test(t)) ?? null, stopLabel: s.texts.find((t) => /^v\s*=\s*0/i.test(t)) ?? null};
  }
  return null;
}
