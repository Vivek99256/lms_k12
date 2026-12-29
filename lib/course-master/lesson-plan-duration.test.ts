import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chapterStateLabel, formatMinutes, parseDuration } from './lesson-plan-duration';

describe('parseDuration', () => {
  it('returns null for anything that is not an object', () => {
    assert.equal(parseDuration(null), null);
    assert.equal(parseDuration('x'), null);
    assert.equal(parseDuration({}), null);
  });

  it('keeps the unavailable message', () => {
    assert.deepEqual(parseDuration({ available: false, message: 'Not yet.' }), { available: false, message: 'Not yet.' });
  });

  it('reads a full breakdown and keeps estimated and curriculum time apart', () => {
    const v = parseDuration({
      available: true,
      chapter: { id: 5, name: 'Oscillations' },
      counts: { topics: 6, concepts: 11 },
      estimated: { total_minutes: 230, explanation_minutes: 120, demonstration_minutes: 6, numerical_practice_minutes: 40, activity_minutes: 12, revision_minutes: 20, assessment_minutes: 15, grade: 11 },
      curriculum: { unit: 'Waves', unit_minutes: 1260, chapter_allocated_minutes: 300, source: 'curriculum_unit_share', kind: 'recommended', remaining_recommended_minutes: 24 },
      schedule: { period_minutes: 46, required_periods: 5, scheduled_minutes: 230, teaching_days: { teaching_days: 3, periods_per_week: 6, provisional: false } },
      shared_unit: { unit_minutes: 1260, need_minutes: 600, unused_minutes: 660, shortfall_minutes: 0, provisional: true, conflict: false, mandatory: false, chapters: [{ chapter_id: 5, name: 'Oscillations', state: 'this_chapter', need_minutes: 230, share_minutes: 230 }] },
      conflicts: [{ code: 'x', message: 'Short.' }, { code: 'y', message: '' }],
      topics: [{ topic: 'A', concepts: 2, minutes: 40, activity_minutes: 2 }],
      concepts: [{ id: 1, name: 'c', topic: 'A', minutes: 20, reason: 'why' }],
      explanation: ['one', 2],
    });
    assert.ok(v && v.available);
    if (!v || !v.available) return;
    assert.equal(v.estimated.total_minutes, 230);
    assert.equal(v.curriculum.chapter_allocated_minutes, 300);
    assert.equal(v.curriculum.kind, 'recommended');
    assert.equal(v.schedule.required_periods, 5);
    assert.equal(v.schedule.teaching_days, 3);
    assert.equal(v.shared_unit?.chapters[0].fixed_minutes, null);
    assert.equal(v.conflicts.length, 1);
    assert.deepEqual(v.explanation, ['one']);
  });

  it('treats a missing timetable as null days, never zero', () => {
    const v = parseDuration({ available: true, schedule: { teaching_days: { teaching_days: null, provisional: true, note: 'No timetable.' } } });
    assert.ok(v && v.available);
    if (!v || !v.available) return;
    assert.equal(v.schedule.teaching_days, null);
    assert.equal(v.schedule.provisional, true);
    assert.equal(v.shared_unit, null);
  });
});

describe('formatting', () => {
  it('words minutes', () => {
    assert.equal(formatMinutes(45), '45 min');
    assert.equal(formatMinutes(120), '2 h');
    assert.equal(formatMinutes(322), '5 h 22 min');
  });

  it('words a chapter state', () => {
    assert.equal(chapterStateLabel('planned_protected (edited)'), 'Planned, protected');
    assert.equal(chapterStateLabel('unplanned_provisional'), 'Not planned yet (provisional)');
  });
});
