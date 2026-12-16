import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getConceptIntelligenceData, type Chapter } from '../app/course-master/data/chapters';

const chapter = (concepts: unknown[]): Chapter =>
  ({
    concepts: [{ id: '1', title: 'Waves', description: '', topicId: null }, { id: '2', title: 'Tides', description: '', topicId: null }],
    semantic: { full_intelegance_json: { concepts } },
  }) as unknown as Chapter;

describe('concept intelligence entry matching', () => {
  const waves = { concept: { concept_id: 1, concept_name: 'Waves' }, knowledge_items: [{ knowledge: 'about waves' }], textbook_source: { document_id: 1 } };

  it('shows an entry under its own concept, ignoring case and spacing', () => {
    assert.deepEqual(getConceptIntelligenceData(chapter([waves]), ' waves ').knowledge, ['about waves']);
  });

  it('never shows a textbook entry under a different concept', () => {
    assert.deepEqual(getConceptIntelligenceData(chapter([waves]), 'Tides').knowledge, []);
  });

  it('keeps the old single-entry fallback for generator-written data', () => {
    const generated = { concept: { concept_name: 'Wave motion' }, knowledge_items: [{ knowledge: 'generated' }] };
    assert.deepEqual(getConceptIntelligenceData(chapter([generated]), 'Waves').knowledge, ['generated']);
  });
});
