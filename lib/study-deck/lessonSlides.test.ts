import assert from 'node:assert/strict';
import test from 'node:test';
import { lessonSlidesHref, type LessonStudySlides } from '../course-master/lesson-schedule';
import { lessonSlidesOf } from './stage';
import type { StudyDeck } from './types';

const deck = { slides: Array.from({ length: 12 }, (_, i) => ({ n: i + 1 })) } as unknown as Pick<StudyDeck, 'slides'>;
const study: LessonStudySlides = { available: true, message: null, chapter_id: 5, content_id: 9, title: 'Deck', slides: [3, 4, 5, 9], range: '3-5, 9', concepts: [] };

test('a lesson link opens at its first slide, or at the asked one, and can keep to the lesson', () => {
  assert.equal(lessonSlidesHref(study), '/student/study-deck/5?content=9&slide=3');
  assert.equal(lessonSlidesHref(study, { slide: 9, onlyLesson: true }), '/student/study-deck/5?content=9&slide=9&lesson=3-5,9');
});

test('no matching slides means no link at all', () => {
  assert.equal(lessonSlidesHref({ ...study, available: false, content_id: null, slides: [], range: '' }), null);
});

test('the lesson parameter keeps only slides the deck has', () => {
  assert.deepEqual(lessonSlidesOf('3-5,9', deck), [3, 4, 5, 9]);
  assert.deepEqual(lessonSlidesOf('11-40', deck), [11, 12]);
  assert.equal(lessonSlidesOf('40', deck), null);
  assert.equal(lessonSlidesOf('3;drop', deck), null);
  assert.equal(lessonSlidesOf(null, deck), null);
});
