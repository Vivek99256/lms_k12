import test from 'node:test';
import assert from 'node:assert/strict';
import {compileChapter, compileScene} from './compile.ts';
import {estimateTimings, type ConceptIn, type SceneIn} from './input.ts';
import {buildEvidence, verifySpec} from './evidence.ts';
import {motion} from './measure.ts';
import {propFor, simFor} from './lexicon.ts';
import {Builder} from './builder.ts';

// Inline fixtures for three different subjects: the compiler reads content, so none of this is chapter-specific code.
const mk = (id: string, template: string, params: Record<string, unknown>, sentences: string[], concepts: ConceptIn[] = [], extra: Partial<SceneIn> = {}): SceneIn => {
  const ss = estimateTimings(sentences, []);
  return {id, title: extra.title ?? sentences[0].slice(0, 40), template, params, description: '', actions: [], onScreenText: [], sentences: ss, emphasis: [], pauses: [], durationSec: ss[ss.length - 1].end + 0.9, concepts, sourceQuotes: [], keyPoints: [], timingEstimated: true, ...extra};
};
const C = (name: string, definition: string): ConceptIn => ({id: name, name, definition, evidence: [definition], examples: []});
const SENT = (n: number, topic: string) => Array.from({length: n}, (_, i) => `Sentence ${i + 1} explains ${topic} in simple words so every student can follow the idea clearly and calmly.`);

const science: SceneIn[] = [
  mk('a1', 'concept_intro', {question: 'Why does a cricket ball fly for a six?', hook: 'Science explains it.'}, ['Why does a cricket ball fly so far when the batter hits a six?', 'The ball is thrown into the air and gravity pulls it down.', 'Let us find out how science explains this.']),
  mk('a2', 'process_flow', {steps: ['Seed absorbs water', 'Root grows downward', 'Shoot grows upward', 'Leaves open to light']}, ['First the seed absorbs water and swells.', 'Then the root grows downward into the soil.', 'Next the shoot grows upward towards the sun.', 'Finally the leaves open to catch light.'], [C('Germination', 'A seed absorbs water and grows a root and a shoot.')]),
  mk('a3', 'comparison', {left: {heading: 'Plant cell', items: ['Has a cell wall', 'Has chloroplasts']}, right: {heading: 'Animal cell', items: ['No cell wall', 'No chloroplasts']}}, ['A plant cell has a cell wall.', 'It also has chloroplasts for making food.', 'An animal cell has no cell wall.', 'It has no chloroplasts either.'], [C('Cell types', 'Plant and animal cells differ in their structure.')]),
  mk('a4', 'knowledge_check', {question: 'Which one is a source of light?', options: ['The sun', 'The moon'], answer_index: 0}, ['Which one is a source of light?', 'Think about the sun and the moon.', 'The sun makes its own light, so the sun is the answer.']),
  mk('a5', 'graph_trend', {x_label: 'Days ahead', y_label: 'Uncertainty', shape: 'Low and flat at first, then a steep rise'}, ['A weather forecast is good for a few days.', 'After that the uncertainty grows very fast.', 'Tiny changes lead to very different results.']),
];
const maths: SceneIn[] = [
  mk('m1', 'equation_walkthrough', {expression: 'area = length × width', terms: [{label: 'area', note: 'space inside a rectangle'}, {label: 'length', note: 'the longer side'}, {label: 'width', note: 'the shorter side'}]}, ['The area of a rectangle is found by a simple rule.', 'Area is the space inside the rectangle.', 'Length is the longer side of the rectangle.', 'Width is the shorter side, and area equals length times width.'], [C('Area of a rectangle', 'Area equals length multiplied by width.')]),
  mk('m2', 'timeline', {events: [{label: 'Counting', note: 'early numbers'}, {label: 'Zero', note: 'a new idea'}, {label: 'Algebra', note: 'symbols for numbers'}]}, ['People first used counting to track things.', 'Later the idea of zero changed how we write numbers.', 'Then algebra used symbols to stand for numbers.'], [C('History of number', 'Number ideas grew step by step.')]),
  mk('m3', 'whiteboard_sort', {question: 'Which facts help find the area?', keep: ['Length of the side', 'Width of the side'], ignore: ['Colour of the paper', 'Name of the student']}, ['We want the area of a rectangle.', 'The length of the side matters.', 'The width of the side also matters.', 'The colour of the paper does not matter.', 'The name of the student does not matter either.']),
];
const social: SceneIn[] = [
  mk('h1', 'timeline', {events: [{label: 'Village settlements', note: 'farming begins'}, {label: 'Trade routes', note: 'goods travel far'}, {label: 'Great kingdoms', note: 'rulers build forts'}]}, ['First people settled in villages and began farming.', 'Later trade routes carried goods across the land.', 'Then great kingdoms rose and rulers built forts.'], [C('Early settlements', 'People settled in villages to farm.')]),
  mk('h2', 'cause_effect', {cause: 'Heavy monsoon rain', effects: ['Rivers overflow', 'Crops are damaged', 'Villages face floods']}, ['Heavy monsoon rain falls over the river basin.', 'Rivers overflow their banks.', 'Crops are damaged in the fields.', 'Villages face floods and need help.'], [C('Floods', 'Heavy rain can cause rivers to overflow.')]),
  mk('h3', 'misconception_fix', {wrong: 'Rivers only matter to farmers', why_tempting: 'Farms are near rivers', right: 'Rivers support cities, trade and daily life'}, ['Many people think rivers only matter to farmers.', 'It seems true because farms are near rivers.', 'But rivers support cities, trade and daily life too.']),
];
const all = [...science, ...maths, ...social];

test('every motif compiles to a valid spec for Science, Mathematics and Social Science content (no chapter-specific code)', () => {
  for (const r of compileChapter(all)) { assert.deepEqual(r.errors, [], r.report.id); assert.ok(r.spec, r.report.id); }
});

test('all 17 plan templates have a dedicated motif (nothing falls back silently)', () => {
  const T = ['concept_intro', 'process_flow', 'cycle', 'comparison', 'labeled_diagram', 'whiteboard_sort', 'model_simplification', 'cause_effect', 'experiment_demo', 'real_life_example', 'timeline', 'equation_walkthrough', 'graph_trend', 'misconception_fix', 'knowledge_check', 'animated_illustration', 'recap'];
  const P: Record<string, Record<string, unknown>> = {
    concept_intro: {question: 'Why do leaves change colour?'}, process_flow: {steps: ['One', 'Two', 'Three']}, cycle: {steps: ['Grow', 'Bloom', 'Seed']},
    comparison: {left: {heading: 'Left', items: ['a b']}, right: {heading: 'Right', items: ['c d']}}, labeled_diagram: {subject: 'A leaf', parts: [{label: 'Blade', note: 'wide'}, {label: 'Stalk', note: 'thin'}]},
    whiteboard_sort: {question: 'What matters?', keep: ['Speed'], ignore: ['Colour']}, model_simplification: {real_thing: 'A moving car', details_removed: ['Windows', 'Doors'], details_kept: ['Position']},
    cause_effect: {cause: 'Heat', effects: ['Ice melts', 'Water warms']}, experiment_demo: {setup: ['Beaker of water'], observe: 'Water heats', conclusion: 'Heat raises temperature'},
    real_life_example: {scenario: 'A bus stops suddenly', connects_to: 'Inertia'}, timeline: {events: [{label: 'Early'}, {label: 'Later'}]}, equation_walkthrough: {expression: 'speed = distance / time', terms: []},
    graph_trend: {x_label: 'Time', y_label: 'Speed', shape: 'rises steadily'}, misconception_fix: {wrong: 'Heavy falls faster', why_tempting: 'It feels heavier', right: 'All fall together'},
    knowledge_check: {question: 'Which is true?', options: ['Alpha', 'Beta'], answer_index: 1}, animated_illustration: {subject: 'The water cycle', items: [{label: 'Sun', note: 'heats'}, {label: 'Cloud', note: 'forms'}]},
    recap: {points: ['First big idea here', 'Second big idea here', 'Third big idea here']},
  };
  for (const t of T) {
    const r = compileScene(mk(`t_${t}`, t, P[t], ['A short sentence about the first idea of this lesson today.', 'Another short sentence about the second idea of this lesson.', 'A last short sentence that closes the lesson with a clear summary.', 'One more sentence to finish.']));
    assert.ok(r.spec, `${t}: ${r.errors.join(' | ')}`);
    assert.deepEqual(r.report.fallbacks, [], `${t} fell back`);
  }
});

test('the compiler is deterministic: same input, identical spec', () => {
  const a = JSON.stringify(compileChapter(all).map((r) => r.spec)), b = JSON.stringify(compileChapter(all).map((r) => r.spec));
  assert.equal(a, b);
});

test('different content gives different pictures from the same template (labels come from the chapter, not from the code)', () => {
  const [a, b] = [compileScene(social[0]), compileScene(maths[1])];
  const la = a.spec!.objects.map((o) => o.label).filter(Boolean).join('|'), lb = b.spec!.objects.map((o) => o.label).filter(Boolean).join('|');
  assert.notEqual(la, lb);
  assert.match(la, /Village|Trade|kingdoms/i);
});

test('evidence: every label is a shortened piece of the approved sources, and a foreign label is caught', () => {
  for (const [sc, r] of all.map((s) => [s, compileScene(s)] as const)) { assert.deepEqual(r.report.violations, [], sc.id); assert.ok(r.trace.length > 0 || r.spec!.objects.every((o) => !o.label), sc.id); }
  const sc = science[1], r = compileScene(sc), spec = JSON.parse(JSON.stringify(r.spec));
  spec.objects[0].label = 'Photosynthesis happens at 450 nm';
  const v = verifySpec(spec, buildEvidence(sc));
  assert.equal(v.length, 1);
  assert.match(v[0].reason, /not in the chapter sources/);
});

test('sync: steps appear in spoken order, each inside its own sentence, and the token follows', () => {
  const sc = science[1], r = compileScene(sc);
  const nodes = r.spec!.objects.filter((o) => o.type === 'shape' && o.shape === 'cube' || o.type === 'prop');
  const shows = nodes.map((o) => o.show!.s);
  assert.deepEqual([...shows].sort((x, y) => x - y), shows, 'monotone reveal order');
  assert.ok(new Set(shows).size >= 3, 'steps spread over several sentences');
  const moves = r.spec!.events.filter((e) => e.do === 'move');
  assert.ok(moves.length >= 3);
  for (const m of moves) assert.ok(m.at.s >= 1 && m.at.s <= sc.sentences.length);
});

test('quiz: the verdict is drawn only when the narration itself states the answer', () => {
  const stated = compileScene(science[3]);
  assert.ok(stated.spec!.events.some((e) => e.do === 'color' && e.color === 'green'), 'answer stated -> correct option turns green');
  const silent = compileScene(mk('q2', 'knowledge_check', {question: 'Which one is cold?', options: ['Ice', 'Fire'], answer_index: 0}, ['Which one is cold?', 'Think about it for a moment.', 'Take your time before you decide.']));
  assert.ok(!silent.spec!.events.some((e) => e.do === 'color' && e.color === 'green'));
  assert.ok(silent.report.notes.some((n) => n.includes('does not state the answer')));
});

test('quiz: an option written as a number matches the answer when it is spoken in words', () => {
  const r = compileScene(mk('q3', 'knowledge_check', {question: 'Which of these is a rational number?', options: ['7/0', '-3/5', 'pi'], answer_index: 1}, ['Which of these is a rational number?', 'Think about it for a moment.', 'The answer is minus three by five.', 'Seven by zero is not allowed.']));
  assert.ok(r.spec!.events.some((e) => e.do === 'color' && e.color === 'green'), 'the spoken answer turns the numeric option green');
});

test('fallbacks are reported with a reason, never silent, and still animate', () => {
  const r = compileScene(mk('x1', 'something_new', {}, ['An unusual scene about rivers and farms.', 'Rivers carry water to farms.', 'Farms grow food for the village.']));
  assert.ok(r.spec);
  assert.equal(r.report.fallbacks[0].level, 'generic-motif');
  assert.match(r.report.fallbacks[0].reason, /no dedicated motif/);
  assert.ok(r.spec!.events.length > 3);
  const thin = compileScene(mk('x2', 'process_flow', {steps: []}, ['Water evaporates from the sea.', 'Clouds form in the sky.', 'Rain falls on the land.'], [], {keyPoints: ['Evaporation', 'Condensation', 'Rain']}));
  assert.equal(thin.report.fallbacks[0].level, 'derived-units');
});

test('motion: nothing sits still, there are real physics simulations and camera/guide changes', () => {
  for (const r of compileChapter(all)) {
    const m = motion(r.spec!, r.starts, all.find((s) => s.id === r.report.id)!.durationSec);
    assert.ok(m.longestStill <= 4, `${r.report.id} still for ${m.longestStill}s`);
    assert.ok(m.staticContentPct < 35, `${r.report.id} static ${m.staticContentPct}%`);
    assert.ok(r.spec!.camera.length >= 3 && r.spec!.guide.length >= 3, r.report.id);
  }
  assert.ok(compileScene(science[0]).spec!.objects.some((o) => o.type === 'sim' && o.sim === 'projectile'), 'a cricket six is a projectile simulation');
});

test('lexicon: props and simulations come from words, not from ids', () => {
  assert.equal(propFor('a dam holds back water')?.prop, 'dam');
  assert.equal(simFor('a ball is thrown into the air')?.sim, 'projectile');
  assert.equal(simFor('uncertainty in a weather forecast')?.sim, 'ensemble');
  assert.equal(simFor('add the numbers together'), null);
});

test('labels stay inside the text budget on every scene', () => {
  for (const r of compileChapter(all)) {
    const labels = r.spec!.objects.flatMap((o) => [o.label, o.xLabel, o.yLabel]).filter(Boolean) as string[];
    assert.ok(labels.length <= 9, r.report.id);
    assert.ok(labels.join(' ').split(/\s+/).length <= 26, r.report.id);
  }
});

test('builder anchors never leave the scene', () => {
  const sc = science[1];
  const b = new Builder(sc, buildEvidence(sc));
  for (let s = 0; s <= sc.sentences.length; s++) assert.ok(b.tOf(b.A(s, 99)) <= sc.durationSec);
});

test('framing: the camera chooser keeps focused objects in the picture and limits on-screen overlap', async () => {
  const {framing} = await import('./measure.ts');
  for (const r of compileChapter(all)) {
    const f = framing(r.spec!, r.starts, all.find((s) => s.id === r.report.id)!.durationSec);
    assert.ok(f.outOfFramePct < 8, `${r.report.id} out of frame ${f.outOfFramePct.toFixed(0)}%`);
    assert.ok(f.overlapPct < 25, `${r.report.id} overlap ${f.overlapPct.toFixed(0)}%`);
  }
});

test('director hints: a valid prop replaces a plain shape, an unknown name is ignored, "none" keeps the unit abstract, a valid setting is used', () => {
  const sc = science[1]; // process steps the keyword table draws as plain shapes ("Root grows downward" ...)
  const base = compileScene(sc);
  const root = base.report.units.find((u) => u.text.startsWith('Root'))!;
  assert.ok(root, 'the report lists every content unit');
  const seed = base.report.units.find((u) => u.text.startsWith('Seed'))!;
  const hinted = compileScene({...sc, direct: {env: 'daylight', props: {[root.key]: 'tree', [seed.key]: 'not_a_prop', [base.report.units[3].key]: 'none'}}});
  assert.deepEqual(hinted.errors, []);
  const u = (t: string) => hinted.report.units.find((x) => x.text.startsWith(t))!;
  assert.equal(u('Root').became, 'tree'); assert.equal(u('Root').hinted, true);
  assert.equal(u('Seed').became, base.report.units.find((x) => x.text.startsWith('Seed'))!.became, 'an unknown prop name changes nothing');
  assert.match(hinted.report.units[3].became, /^shape:/);
  assert.equal(hinted.report.env, 'daylight');
  assert.equal(compileScene({...sc, direct: {env: 'moon_base'}}).report.env, base.report.env, 'an unknown setting is ignored');
});
