import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DraftDetail, Issue, Validation } from './types';
import { dashboardCards, fieldId, filterIssues, isCurrent, NO_FILTER, openWarnings } from './validation';

const issue = (change: Partial<Issue>): Issue => ({
  key: 'a', code: 'x', severity: 'warning', category: 'language', scene_id: 's1', scene_number: 1, field: 'narration', concept: null, message: 'm',
  detail: null, recommendation: 'r', source: null, evidence: null, acknowledgeable: true, human_review: false, acknowledgement: null, ...change,
});

const validation = (issues: Issue[], change: Partial<Validation> = {}): Validation => ({
  id: 1, version: 1, at: 'now', validator_version: 'v', status: 'passed', stale: null, truncated: false, issues, fixed: [issue({ key: 'gone', scene_id: 's2' })], coverage: [],
  counts: { error: issues.filter((i) => i.severity === 'error').length, warning: issues.filter((i) => i.severity === 'warning').length, info: 0, passed: 4 },
  summary: { scenes: { total: 3, enabled: 2 }, estimated_seconds: 90, concepts: { total: 5, explained: 2 }, source_data: { class: 'NOT_READY', missing: [] } },
  ...change,
});

const issues = [
  issue({ key: 'e', severity: 'error', category: 'asset', scene_id: 's2' }),
  issue({ key: 'w', concept: { id: 7, name: 'Light' } }),
  issue({ key: 'k', acknowledgement: { reason: 'because', user_id: 1, at: 'now' } }),
];
const keys = (found: Issue[]) => found.map((item) => item.key);

test('findings are narrowed by severity, category, scene, concept and state', () => {
  const all = validation(issues);
  assert.deepEqual(keys(filterIssues(all, NO_FILTER)), ['e', 'w', 'k']);
  assert.deepEqual(keys(filterIssues(all, { ...NO_FILTER, severity: 'error' })), ['e']);
  assert.deepEqual(keys(filterIssues(all, { ...NO_FILTER, category: 'language' })), ['w', 'k']);
  assert.deepEqual(keys(filterIssues(all, { ...NO_FILTER, scene: 's2' })), ['e']);
  assert.deepEqual(keys(filterIssues(all, { ...NO_FILTER, concept: '7' })), ['w']);
  assert.deepEqual(keys(filterIssues(all, { ...NO_FILTER, state: 'acknowledged' })), ['k']);
  assert.deepEqual(keys(filterIssues(all, { ...NO_FILTER, state: 'open' })), ['e', 'w']);
  assert.deepEqual(keys(filterIssues(all, { ...NO_FILTER, state: 'fixed' })), ['gone']);
});

test('only unacknowledged warnings are open, and a stale result is not current', () => {
  assert.deepEqual(keys(openWarnings(validation(issues))), ['w']);
  assert.deepEqual(openWarnings(null), []);
  assert.equal(isCurrent(validation([])), true);
  assert.equal(isCurrent(validation([], { stale: 'content' })), false);
  assert.equal(isCurrent(null), false);
});

test('the dashboard states counts and never a score', () => {
  const detail = { draft: { status: 'validation_failed' }, validation: validation(issues) } as unknown as DraftDetail;
  const cards = Object.fromEntries(dashboardCards(detail, (seconds) => `${seconds}s`).map((card) => [card.label, card.value]));
  assert.equal(cards['Blocking errors'], '1');
  assert.equal(cards.Warnings, '2 (1 acknowledged)');
  assert.equal(cards['Concept coverage'], '2 of 5');
  assert.equal(cards['Chapter source data'], 'Not ready');
  assert.equal(cards.Pictures, '1 to fix');
  assert.equal(cards['Review readiness'], 'Blocked by errors');
  assert.equal(Object.keys(cards).some((label) => /score|accuracy|quality/i.test(label)), false);
});

test('a finding leads to the control that holds its field', () => {
  assert.equal(fieldId('narration'), 'scene-narration');
  assert.equal(fieldId('duration_seconds'), 'scene-duration');
  assert.equal(fieldId('asset'), 'scene-picture');
  assert.equal(fieldId('concept_ids'), 'scene-concepts');
  assert.equal(fieldId('visual.template'), 'scene-template');
  assert.equal(fieldId('visual.points'), 'visual-points');
  assert.equal(fieldId(null), null);
});
