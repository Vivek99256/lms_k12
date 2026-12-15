import assert from 'node:assert/strict';
import test from 'node:test';
import {deriveIntroConcept, phaseStarts, toneName} from './concept.ts';

// The four sample chapters are written here as plain text; the classifier never sees a chapter or project id.
const cricket = {subject: 'Science', chapter: 'Exploration: Entering the World of Secondary Science', title: 'Why does a cricket ball fly for a six?', question: 'Why does a cricket ball fly for a six?', hook: 'How can science help us understand this?',
  beats: ['Batsman hits ball, ball flies high', 'Ball arcs over boundary rope', 'Zoom out to simplified diagram', 'Highlight ball, bat, rope only']};
const tissues = {subject: 'Science', chapter: 'Tissues in Action', title: 'Curiosity Hook: The Miracle of Multicellular Life', question: 'How does a single cell build a complex organism?',
  texts: ['Single Cell to Multicellular Life', 'Hierarchy: Cell -> Tissue -> Organ -> System'], beats: ['Single cell splits continuously', 'Cells cluster into distinct colorful tissue layers']};
const braking = {subject: 'Science', chapter: 'Describing Motion Around Us', title: 'The Mystery of Braking Distance', question: "Why can't a moving car stop instantly?",
  texts: ['Braking Distance', 'Reaction Time'], beats: ['Car drives steadily on a road', 'Yellow cone appears and brake lights flash', 'Car skids forward leaving tire marks']};
const mixtures = {subject: 'Science', chapter: 'Is Matter Around Us Pure?', title: 'The Mystery of Mud and Milk', question: 'Why do some substances disappear while others settle?',
  sentences: ['A spoonful of sugar seems to vanish in water.', 'But a handful of sand just sits at the bottom.'], texts: ['Sugar in Water', 'Sand in Water', 'Uniform vs Non-uniform']};

test('each sample chapter gets its own concept family from its own words', () => {
  assert.equal(deriveIntroConcept(cricket).family, 'projectile');
  assert.equal(deriveIntroConcept(tissues).family, 'tissue');
  assert.equal(deriveIntroConcept(braking).family, 'vehicle');
  assert.equal(deriveIntroConcept(mixtures).family, 'mixture');
});

test('organelle words choose the cell picture, falling words the falling picture, circles the circular picture', () => {
  assert.equal(deriveIntroConcept({question: 'What is inside a cell?', beats: ['Zoom into the nucleus and mitochondria of the cell']}).family, 'cell');
  assert.equal(deriveIntroConcept({question: 'Why do a feather and a hammer fall together?', beats: ['Both objects drop from the same height']}).family, 'falling');
  assert.equal(deriveIntroConcept({question: 'Why does the satellite keep orbiting?', beats: ['The satellite moves in a circle around the planet']}).family, 'circular');
});

test('a topic no family names gets the concept map, not a wrong picture', () => {
  assert.equal(deriveIntroConcept({subject: 'English', title: 'The beginning of a story', question: 'What makes a good opening line?'}).family, 'concept_map');
  assert.equal(deriveIntroConcept({}).family, 'concept_map');
});

test('classification is deterministic', () => {
  assert.deepEqual(deriveIntroConcept(braking), deriveIntroConcept(structuredClone(braking)));
});

test('phase starts follow the beats and stay increasing, spaced and inside the scene', () => {
  assert.deepEqual(phaseStarts([12, 223, 359, 505, 648], [], 1021), [12, 223, 359, 505, 648]);
  const few = phaseStarts([10, 12], [0, 300, 600], 1000);
  assert.equal(few.length, 5);
  for (let i = 1; i < few.length; i++) assert.ok(few[i] - few[i - 1] >= 24, few.join(','));
  assert.ok(few[4] < 1000 * 0.92 + 1);
  const none = phaseStarts([], [], 900);
  assert.ok(none.every((f, i) => i === 0 || f > none[i - 1]));
});

test('subject picks the accent', () => {
  assert.equal(toneName('Science'), 'teal');
  assert.equal(toneName('Mathematics'), 'amber');
  assert.equal(toneName('Social Studies'), 'red');
  assert.equal(toneName(''), 'green');
});
