import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asText, exportJson, groupConcepts, humanise, linkBasis, viewItem } from './format';
import { imageDetailsSchema, imageFileProblem, sourceDataSchema, MAX_IMAGE_BYTES, type OfflineSourceData } from './types';

/** The smallest payload the server sends for a chapter with nothing stored. */
const empty = {
  schema_version: '1.0',
  generated_at: '2026-12-25T00:00:00Z',
  chapter: { id: 30, name: 'Empty chapter', description: null, standard: { id: 5, name: '10' }, subject: { id: 7, name: 'Science' } },
  section_catalogue: [{ key: 'overview', label: 'Overview' }],
  topics: [],
  concepts: [],
  unmatched_intelligence: [],
  curriculum: { goals: [], competencies: [], learning_outcomes: [], framework_links: [] },
  textbook: { status: 'missing', reason: 'No chapter text is stored for this chapter.', page_reference: 'none', page_range: null, truncated: false, passages: [], pdf: { recorded: false, url: null, file_name: null, note: 'No PDF is recorded for this chapter.' } },
  lesson_plans: { periods: [], chapter_plans: [] },
  images: { library: [], teacher_uploads: [], generated_slides: { count: 0, note: '', references: [] }, textbook_figures: [] },
  section_coverage: [],
  availability: [],
  gaps: [],
};

const concept = (id: number, name: string, topic: number | null) => ({ id, name, topic_id: topic }) as OfflineSourceData['concepts'][number];
const topic = (id: number, name: string, parent: number | null) => ({ id, name, description: null, parent_id: parent });

test('an empty chapter is a valid payload', () => {
  assert.equal(sourceDataSchema.safeParse(empty).success, true);
});

test('an empty section map sent as a list by PHP is read as no sections', () => {
  const withConcept = {
    ...empty,
    concepts: [{ id: 1, name: 'A', definition: null, description: null, topic_id: null, review_status: null, source: { table: 'lms_concept', id: 1 }, intelligence: { matched: false, sections: [] }, linked_outcomes: [] }],
  };
  assert.deepEqual(sourceDataSchema.parse(withConcept).concepts[0].intelligence.sections, {});
});

test('only web addresses are kept as links', () => {
  const link = (url: string) => sourceDataSchema.parse({ ...empty, textbook: { ...empty.textbook, pdf: { recorded: true, url, file_name: 'a.pdf', note: '' } } }).textbook.pdf.url;
  assert.equal(link('https://ncert.nic.in/a.pdf'), 'https://ncert.nic.in/a.pdf');
  assert.equal(link('javascript:alert(1)'), null);
  assert.equal(link('file:///etc/passwd'), null);
});

test('concepts are grouped under topics, subtopics after their parent, loose ones last', () => {
  const data = { topics: [topic(1, 'Nutrition', null), topic(3, 'Transport', null), topic(2, 'Photosynthesis', 1)], concepts: [concept(10, 'Stomata', 2), concept(11, 'Heart', 3), concept(12, 'प्रकाश', null), concept(13, 'Orphan', 99)] };
  const groups = groupConcepts(data);
  assert.deepEqual(groups.map((g) => [g.title, g.depth, g.concepts.map((c) => c.id)]), [
    ['Nutrition', 0, []],
    ['Photosynthesis', 1, [10]],
    ['Transport', 0, [11]],
    ['Not under a topic', 0, [12, 13]],
  ]);
  assert.deepEqual(groupConcepts(data, ' stoma ').map((g) => g.title), ['Photosynthesis']);
  assert.deepEqual(groupConcepts(data, 'प्रकाश').map((g) => g.concepts[0].id), [12]);
});

test('a topic that is its own parent does not loop', () => {
  assert.equal(groupConcepts({ topics: [topic(1, 'Loop', 1)], concepts: [concept(1, 'A', 1)] }).length, 1);
});

test('an intelligence item shows its own words and skips the concept name it sits under', () => {
  const view = viewItem({ knowledge: 'Light is needed', knowledge_type: 'Fact', confidence: 0.9, concept_name: 'Photosynthesis', _parent_concept: 'x', basis: '' }, 'photosynthesis');
  assert.equal(view.headline, 'Light is needed');
  assert.deepEqual(view.fields, [{ label: 'Knowledge type', value: 'Fact' }, { label: 'Confidence', value: '0.9' }]);
});

test('a prerequisite is headed by the other concept it names', () => {
  assert.equal(viewItem({ concept_name: 'Cells', necessity: 'Mandatory' }, 'Photosynthesis').headline, 'Cells');
  assert.equal(viewItem('A plain line', 'x').headline, 'A plain line');
});

test('stored values read as text without inventing anything', () => {
  assert.equal(asText(['a', 'b']), 'a; b');
  assert.equal(asText({ level_1: 'x', empty: '' }), 'Level 1: x');
  assert.equal(asText(false), 'No');
  assert.equal(asText(null), '');
  assert.equal(humanise('real_world_applications'), 'Real world applications');
});

test('an outcome link says how it was made', () => {
  assert.equal(linkBasis('token_overlap'), 'Guessed from shared words');
  assert.equal(linkBasis(null), 'Basis not recorded');
});

test('copied and downloaded JSON carries no temporary signed address', () => {
  const out = exportJson({ a: 'https://bucket.example/x.png?X-Amz-Expires=1200&X-Amz-Signature=abc', b: 'https://cdn.example/public/y.png', c: 'प्रकाश' });
  assert.deepEqual(JSON.parse(out), { a: null, b: 'https://cdn.example/public/y.png', c: 'प्रकाश' });
});

test('a picture needs a title and a rights confirmation', () => {
  assert.equal(imageDetailsSchema.safeParse({ title: 'Leaf', caption: '', credit: '', rightsConfirmed: true }).success, true);
  assert.equal(imageDetailsSchema.safeParse({ title: '  ', caption: '', credit: '', rightsConfirmed: true }).success, false);
  assert.equal(imageDetailsSchema.safeParse({ title: 'Leaf', caption: '', credit: '', rightsConfirmed: false }).success, false);
});

test('a file of the wrong type or size is refused before upload', () => {
  assert.equal(imageFileProblem({ type: 'image/png', size: 100 }), null);
  assert.match(imageFileProblem({ type: 'image/svg+xml', size: 100 }) ?? '', /PNG, JPEG and WebP/);
  assert.match(imageFileProblem({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 }) ?? '', /too large/);
  assert.match(imageFileProblem(null) ?? '', /Choose/);
});
