// Reads what a chapter introduction is ABOUT from its own text (opening narration, hook question, beats, on-screen text, chapter title, concepts,
// objectives) and names the picture family that can teach it. Pure and deterministic; nothing here names a chapter or a project, so a new chapter
// or subject only needs words in a family's rule list (or a new family) and never a code path of its own.
export type IntroInput = {
  subject?: string; standard?: string; chapter?: string; title?: string; question?: string; hook?: string;
  texts?: string[]; beats?: string[]; sentences?: string[]; concepts?: string[]; objectives?: string[];
};

export type IntroFamily = 'vehicle' | 'projectile' | 'falling' | 'circular' | 'tissue' | 'cell' | 'mixture' | 'concept_map';

type Rule = {re: RegExp; w: number};
const r = (src: string, w: number): Rule => ({re: new RegExp(`\\b(?:${src})`, 'i'), w});

export const FAMILY_RULES: Record<Exclude<IntroFamily, 'concept_map'>, Rule[]> = {
  vehicle: [r('cars?\\b|vehicles?|bus\\b|trucks?|trains?\\b|bikes?\\b|scooter', 3), r('brak\\w*|skid\\w*|stopping distance', 3), r('road|driv\\w*|speed\\w*|accelerat\\w*|decelerat\\w*|motorway|traffic', 1.5)],
  projectile: [r('cricket|batsman|bats?\\b|bowler|football|throws?\\b|thrown|kick\\w*|javelin|catapult', 3), r('projectile|trajectory|arc\\w*|parabol\\w*|boundary|rope|six\\b|fl(?:y|ies|ew|ight)', 2), r('ball', 2)],
  falling: [r('fall\\w*|drop\\w*|dropped|gravity|gravitational|free fall|feather|hammer', 3), r('height|ground|weight', 1)],
  circular: [r('circular|circles?\\b|orbit\\w*|rotat\\w*|revolv\\w*|spin\\w*|wheel|merry|satellite|pendulum', 3), r('centripetal|angular|radius', 2)],
  tissue: [r('tissues?\\b|organs?\\b|organisms?\\b|multicellular|organ systems?|epitheli\\w*|muscle|nerve|xylem|phloem|meristem|connective', 3), r('hierarchy|division of labou?r|specialis\\w*|specializ\\w*', 2)],
  cell: [r('organelles?|nucleus|nuclei|membrane|mitochondri\\w*|cytoplasm|vacuole|chloroplast|ribosome|golgi', 3), r('cells?\\b|cellular|microscop\\w*', 2)],
  mixture: [r('mixtures?|solutions?|dissolv\\w*|solute|solvent|suspension|colloid\\w*|filtrat\\w*|filter\\w*|separat\\w*|evaporat\\w*|distill\\w*|chromatograph\\w*', 3), r('sugar|salt|sand|mud|milk|particles?|cloudy|settle\\w*|sieve|sieving', 2), r('water|liquid|pure\\b|matter', 1)],
};

// Where the words come from, strongest first: what the narrator says and what is shown beat by beat beats the chapter's general title.
const WEIGHTS = {spoken: 3, onScreen: 2, chapter: 1.5} as const;
const MIN_SCORE = 5; // below this the text names no family clearly: use the concept map rather than guess

export type IntroConcept = {family: IntroFamily; scores: Record<string, number>; matched: string[]};

export function deriveIntroConcept(input: IntroInput): IntroConcept {
  const groups: {w: number; text: string}[] = [
    {w: WEIGHTS.spoken, text: [...(input.sentences ?? []), ...(input.beats ?? []), input.question ?? '', input.hook ?? ''].join(' . ')},
    {w: WEIGHTS.onScreen, text: [input.title ?? '', ...(input.texts ?? [])].join(' . ')},
    {w: WEIGHTS.chapter, text: [input.chapter ?? '', ...(input.concepts ?? []), ...(input.objectives ?? [])].join(' . ')},
  ];
  const scores: Record<string, number> = {};
  const matched: string[] = [];
  for (const [family, rules] of Object.entries(FAMILY_RULES)) {
    let s = 0;
    for (const g of groups) for (const rule of rules) {
      const m = g.text.match(new RegExp(rule.re.source, 'gi'));
      if (m) { s += rule.w * g.w * Math.min(2, 1 + (new Set(m.map((x) => x.toLowerCase())).size - 1) * 0.5); m.forEach((x) => matched.push(`${family}:${x.toLowerCase()}`)); }
    }
    scores[family] = Math.round(s * 10) / 10;
  }
  // A chapter about tissues also says "cell": tissues win unless organelles are named.
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return {family: best && best[1] >= MIN_SCORE ? (best[0] as IntroFamily) : 'concept_map', scores, matched: Array.from(new Set(matched))};
}

/**
 * Start frames of the n animation phases of an introduction. They follow the plan's beats (each tied to the sentence being spoken); when the
 * plan has fewer beats than phases the sentence starts fill in, and failing that the scene is split evenly. Always increasing, at least `gap`
 * frames apart and inside the scene, so a picture can rely on `st[k+1] > st[k]`.
 */
export function phaseStarts(beatFrames: number[], sentenceFrames: number[], dur: number, n = 5, gap = 24): number[] {
  const src = beatFrames.length >= n ? beatFrames : [...beatFrames, ...sentenceFrames.filter((f) => !beatFrames.some((b) => Math.abs(b - f) < gap))];
  const sorted = Array.from(new Set(src.map((f) => Math.max(0, Math.round(f))))).sort((a, b) => a - b);
  const last = Math.max(gap * n, Math.round(dur * 0.92));
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const want = sorted[k] ?? Math.round((last * k) / n);
    const lo = k === 0 ? 6 : out[k - 1] + gap;
    out.push(Math.max(lo, Math.min(want, last - (n - 1 - k) * gap)));
  }
  return out;
}

export type Tone = {main: string; soft: string};
/** Subject decides the accent colour of tags and the fallback map (theme tokens by name, resolved in the scene). */
export function toneName(subject = ''): 'teal' | 'amber' | 'red' | 'indigo' | 'green' {
  const s = subject.toLowerCase();
  if (/math|arith|algebra|geometry/.test(s)) return 'amber';
  if (/social|history|geograph|civics|econom/.test(s)) return 'red';
  if (/science|physics|chemistry|biology|evs|environment/.test(s)) return 'teal';
  if (/english|hindi|gujarati|language|literature/.test(s)) return 'indigo';
  return 'green';
}
