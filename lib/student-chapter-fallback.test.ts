import assert from 'node:assert/strict';
import test from 'node:test';
import { getStudentChapterFallback } from './student-chapter-fallback';

test('uses the enrolled subject chapter records when detailed chapter lookup is empty', () => {
  const chapters = getStudentChapterFallback({
    subject_id: 3975,
    standard_id: 42,
    subject_name: 'Science',
    standard_name: '9',
    display_image: '',
    content_category: '',
    sub_institute_id: 1,
    chapters: [
      {
        chapter_id: 73,
        chapter_name: 'Matter Around Us',
        chapter_desc: null,
        sort_order: 2,
        concepts: [{ concept_id: 91, concept_name: 'Particles', concept_description: 'Matter is particulate.' }],
      },
    ],
  });

  assert.equal(chapters.length, 1);
  assert.equal(chapters[0].id, '73');
  assert.equal(chapters[0].number, 2);
  assert.equal(chapters[0].title, 'Matter Around Us');
  assert.equal(chapters[0].concepts?.[0].title, 'Particles');
});

test('returns no fallback chapters when the subject has no chapter records', () => {
  const chapters = getStudentChapterFallback({
    subject_id: 3975,
    standard_id: 42,
    subject_name: 'Science',
    standard_name: '9',
    display_image: '',
    content_category: '',
    sub_institute_id: 1,
    chapters: [],
  });

  assert.deepEqual(chapters, []);
});
