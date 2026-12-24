import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGenerationStatus } from './lesson-plan-generation';
import {
  buildEditPayload,
  canApprovePlan,
  changedDays,
  classifyRevisionError,
  describeSummary,
  parseRevisionDetail,
  parseRevisionList,
  protectionLabel,
  revisionErrorMessage,
  type DayDiff,
} from './lesson-plan-revision';

test('generation status carries protection and pending revisions', () => {
  const parsed = parseGenerationStatus({ state: 'completed', protection: 'edited', pending_revisions: 2 });
  assert.equal(parsed?.protection, 'edited');
  assert.equal(parsed?.pending_revisions, 2);
  const bad = parseGenerationStatus({ state: 'completed', protection: 'nonsense', pending_revisions: -3 });
  assert.equal(bad?.protection, null);
  assert.equal(bad?.pending_revisions, 0);
});

test('labels for protection and approval rule', () => {
  assert.equal(protectionLabel('untouched'), 'Generated draft');
  assert.equal(protectionLabel('edited'), 'Edited by a teacher');
  assert.equal(protectionLabel('approved'), 'Approved');
  assert.equal(protectionLabel('manual'), 'Written by hand');
  assert.equal(canApprovePlan('untouched'), true);
  assert.equal(canApprovePlan('edited'), true);
  assert.equal(canApprovePlan('approved'), false);
  assert.equal(canApprovePlan('manual'), false);
});

test('errors map to calm messages', () => {
  assert.equal(classifyRevisionError(503, null), 'unavailable');
  assert.equal(classifyRevisionError(409, 'conflict'), 'conflict');
  assert.equal(classifyRevisionError(409, 'not_pending'), 'not_pending');
  assert.equal(classifyRevisionError(500, null), 'failed');
  assert.match(revisionErrorMessage('unavailable', 'SQLSTATE boom'), /not available yet/);
  assert.match(revisionErrorMessage('conflict', null), /new suggestion/);
  assert.equal(revisionErrorMessage('failed', null), 'Something went wrong. Please try again.');
});

test('list parsing drops malformed rows', () => {
  const list = parseRevisionList({
    revisions: [
      { id: 3, status: 'pending', revision_no: 2, reason: 'New textbook', summary: { changed: true, days_changed: 2 } },
      { id: 'x', status: 'pending' },
      { id: 4, status: 'weird' },
    ],
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].summary?.days_changed, 2);
  assert.deepEqual(parseRevisionList(null), []);
});

test('detail parsing reads diff, periods and history', () => {
  const detail = parseRevisionDetail({
    id: 9,
    status: 'pending',
    revision_no: 1,
    protection: 'edited',
    previous_plan: { days: [{ day: 1, topicname: 'Old' }] },
    proposed_plan: { days: [{ day: 1, topicname: 'New' }], concepts: ['Wave'], outcome_codes: ['LO1'] },
    edited_plan: null,
    diff: {
      days: [{ day: 1, status: 'changed', fields: { topicname: { before: 'Old', after: 'New' } } }, { day: 2, status: 'bogus' }],
      concepts: { added: ['Wave'], removed: [] },
      outcomes: { added: [], removed: ['LO0'] },
      periods: { before: { periods: 4 }, after: { periods: 5, curriculum_hours: 6 }, changed: true },
    },
    history: [{ event: 'created', note: '' }],
    plan_changed_since: true,
  });
  assert.ok(detail);
  assert.equal(detail.days.length, 1);
  assert.equal(detail.days[0].fields.topicname.after, 'New');
  assert.equal(detail.proposed.days[0].topicname, 'New');
  assert.equal(detail.periods_after.periods, 5);
  assert.equal(detail.periods_changed, true);
  assert.deepEqual(detail.outcomes_removed, ['LO0']);
  assert.equal(detail.edited, null);
  assert.equal(detail.plan_changed_since, true);
  assert.equal(parseRevisionDetail({ id: 1, status: 'nope' }), null);
});

test('summary wording', () => {
  assert.equal(describeSummary(null), 'No visible changes');
  assert.equal(
    describeSummary({ changed: true, days_changed: 1, concepts_added: 2, concepts_removed: 0, outcomes_added: 0, outcomes_removed: 1 }),
    '1 day changed, 2 concepts added, 1 outcome removed'
  );
});

test('changedDays hides unchanged days and sorts', () => {
  const days: DayDiff[] = [
    { day: 3, status: 'added', fields: {} },
    { day: 1, status: 'unchanged', fields: {} },
    { day: 2, status: 'changed', fields: {} },
  ];
  assert.deepEqual(changedDays(days).map((d) => d.day), [2, 3]);
});

test('edit payload carries only fields that differ', () => {
  const base = { 1: { day: '1', topicname: 'A', closure: 'x' }, 2: { day: '2', topicname: 'B' } };
  const current = { 1: { day: '1', topicname: 'A2', closure: 'x' }, 2: { day: '2', topicname: 'B' } };
  assert.deepEqual(buildEditPayload(base, current), { '1': { topicname: 'A2' } });
  assert.deepEqual(buildEditPayload(base, base), {});
});
