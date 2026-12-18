import assert from 'node:assert/strict';
import test from 'node:test';

import { groupConceptsByTopic } from '../app/course-master/data/chapterTopics';

test('preserves empty textbook topics, source order, and subtopic hierarchy', () => {
  const groups = groupConceptsByTopic(
    [
      { id: '10', title: 'Ocean Relief', description: '', sourceDocumentId: '76', sortOrder: 1 },
      { id: '11', title: 'Movement of Ocean Water', description: '', sourceDocumentId: '76', sortOrder: 2 },
      { id: '12', title: 'Waves', description: '', parentId: '11', sourceDocumentId: '76', sortOrder: 3 },
    ],
    [{ title: 'Tides', topicId: '11' }, { title: 'Wave formation', topicId: '12' }],
    (concept) => concept.topicId
  );

  assert.deepEqual(groups.map((group) => group.title), ['Ocean Relief', 'Movement of Ocean Water']);
  assert.equal(groups[0].totalConcepts, 0);
  assert.equal(groups[1].totalConcepts, 2);
  assert.deepEqual(groups[1].concepts.map((concept) => concept.title), ['Tides']);
  assert.deepEqual(groups[1].children.map((child) => child.title), ['Waves']);
  assert.deepEqual(groups[1].children[0].concepts.map((concept) => concept.title), ['Wave formation']);
});

test('does not merge duplicate concept names from different topic ids', () => {
  const groups = groupConceptsByTopic(
    [
      { id: '1', title: 'First topic', description: '' },
      { id: '2', title: 'Second topic', description: '' },
    ],
    [{ title: 'Same name', topicId: '1' }, { title: 'Same name', topicId: '2' }],
    (concept) => concept.topicId
  );

  assert.deepEqual(groups.map((group) => group.concepts.length), [1, 1]);
});
