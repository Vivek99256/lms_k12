import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildBlueprintPaper, type BlueprintShape, type PoolQuestion } from './blueprint-paper';

const q = (id: string, questionTypeId: string, points: number, chapterId = '1'): PoolQuestion => ({
  id,
  title: id,
  points,
  questionTypeId,
  chapterId,
});

const blueprint = (rows: BlueprintShape['sections'][number]['rows'], weight: BlueprintShape['content_weightage'] = []) => ({
  sections: [{ name: 'A', rows }],
  content_weightage: weight,
});

test('section counts and marks match the blueprint', () => {
  const paper = buildBlueprintPaper(
    blueprint([
      { question_type: 'mcq', label: '', count: 2, total_marks: 2 },
      { question_type: 'la', label: '', count: 1, total_marks: 5 },
    ]),
    [q('a', '1', 1), q('b', '1', 1), q('c', '1', 1), q('d', '2', 5), q('e', '2', 3)]
  );
  assert.equal(paper.questionIds.length, 3);
  assert.equal(paper.totalMarks, 7);
  assert.deepEqual(paper.gaps, []);
});

test('a shortfall is listed, not filled with another mark value', () => {
  const paper = buildBlueprintPaper(
    blueprint([{ question_type: 'sa', label: 'Short answer', count: 2, total_marks: 6 }]),
    [q('a', '2', 3), q('b', '2', 2), q('c', '1', 3)]
  );
  assert.deepEqual(paper.questionIds, ['a']);
  assert.match(paper.gaps[0], /needs 2, the bank has 1/);
});

test('chapter weightage is followed and reported when it cannot be met', () => {
  const rows = [{ question_type: 'mcq', label: '', count: 2, total_marks: 2 }];
  const weight = [{ name: 'Waves', chapter_id: 2, marks: 2, weight_pct: 0 }];

  const met = buildBlueprintPaper(blueprint(rows, weight), [q('a', '1', 1), q('b', '1', 1, '2'), q('c', '1', 1, '2')]);
  assert.deepEqual([...met.questionIds].sort(), ['b', 'c']);
  assert.deepEqual(met.gaps, []);

  const short = buildBlueprintPaper(blueprint(rows, weight), [q('a', '1', 1), q('b', '1', 1, '2')]);
  assert.match(short.gaps[0], /asks for 2 marks, the paper has 1/);
});
