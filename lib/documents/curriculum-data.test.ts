import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildHierarchy,
  mergeWarningPatches,
  storageState,
  type StoragePlan,
  warningAcceptPatch,
  type ValidationWarning,
  filterOutcomes,
  hoursText,
  linkStatusOf,
  STATUS_LABEL,
  mappingLabel,
  mappingsByOutcome,
  minutesFromHours,
  periodsText,
  recalculate,
  recordStatus,
  requiredPeriods,
  storedMessage,
  undecidedCount,
  validatedKeys,
  type CurriculumData,
  type GoalMapping,
  type LearningOutcome,
  type SourceTheme,
} from './curriculum-data';

const theme = (over: Partial<SourceTheme>): SourceTheme => ({
  key: 't', decision: null, review_status: 'extracted', warnings: [], part: 'Part 1', number: 1, name: 'Theme', original_duration_text: '(4 Hours)',
  original_duration_value: 4, original_duration_unit: 'hours', instructional_hours: 4, teaching_minutes: 240, source_period_count: null,
  required_periods: null, page: 8, pages: [8], goal_refs: [], competency_refs: [], outcome_count: 0, ...over,
});
const outcome = (key: string, themeKey: string, over: Partial<LearningOutcome> = {}): LearningOutcome => ({
  key, theme_key: themeKey, decision: null, review_status: 'extracted', warnings: [], code: key, code_source: 'system', description: `Outcome ${key}`,
  page: 8, goal_refs: [], competency_refs: [], ...over,
});
const map = (goal: string, lo: string, over: Partial<GoalMapping> = {}): GoalMapping => ({
  key: `map:${goal}|${lo}`, goal_code: goal, lo_key: lo, competency_reference: null, mapping_source: 'explicit_cg_reference',
  mapping_status: 'explicitly_mapped', evidence: '', decision: null, ...over,
});

test('required periods round up and match the specification examples at 40 minutes', () => {
  const cases: Array<[number, number, number]> = [[4, 240, 6], [6, 360, 9], [7, 420, 11], [8, 480, 12], [9, 540, 14]];
  for (const [hours, minutes, periods] of cases) {
    assert.equal(minutesFromHours(hours), minutes);
    assert.equal(requiredPeriods(minutes, 40), periods);
  }
});

test('periods are not configured, never guessed, when the period length is missing', () => {
  assert.equal(requiredPeriods(360, null), null);
  assert.equal(requiredPeriods(360, 0), null);
  assert.equal(requiredPeriods(null, 40), null);
  assert.equal(periodsText(null, null), 'Not configured');
  assert.equal(periodsText(9, 40), '9');
  assert.equal(periodsText(192, 40, true), '192+ (partial)');
  assert.equal(minutesFromHours(null), null);
  assert.equal(minutesFromHours(0), null);
});

test('unknown hours show a dash, not zero', () => {
  assert.equal(hoursText(null), '–');
  assert.equal(hoursText(6), '6 h');
  assert.equal(hoursText(4.5), '4.5 h');
});

test('changing the period length recalculates each theme and the total, counting each theme once', () => {
  const themes = [theme({ key: 'a', teaching_minutes: 420 }), theme({ key: 'b', teaching_minutes: 360 }), theme({ key: 'c', teaching_minutes: null, instructional_hours: null })];
  const at40 = recalculate(themes, 40);
  assert.deepEqual(at40.themes.map((t) => t.required_periods), [11, 9, null]);
  assert.equal(at40.total, 20);
  const at45 = recalculate(themes, 45);
  assert.deepEqual(at45.themes.map((t) => t.required_periods), [10, 8, null]);
  assert.equal(at45.total, 18);
  assert.equal(recalculate(themes, null).total, null);
});

test('a decision wins over how the record was read', () => {
  assert.equal(recordStatus({ decision: 'approved', review_status: 'needs_review' }), 'approved');
  assert.equal(recordStatus({ decision: null, review_status: 'needs_review' }), 'needs_review');
  assert.equal(recordStatus({ decision: 'rejected', review_status: 'extracted' }), 'rejected');
});

test('only unflagged, undecided records count as validated; flagged ones are never approved for the reviewer', () => {
  const data = {
    goals: [],
    themes: [theme({ key: 't1' }), theme({ key: 't2', review_status: 'needs_review' }), theme({ key: 't3', decision: 'approved' })],
    outcomes: [outcome('o1', 't1'), outcome('o2', 't1', { review_status: 'needs_review' })],
  } as unknown as Pick<CurriculumData, 'goals' | 'themes' | 'outcomes'>;
  assert.deepEqual(validatedKeys(data), ['t1', 'o1']);
  assert.equal(undecidedCount(data), 4);
});

test('outcome filters combine goal, theme, part, mapping and review status', () => {
  const data = {
    themes: [theme({ key: 't1', part: 'Part 1' }), theme({ key: 't2', part: 'Part 2' })],
    outcomes: [outcome('o1', 't1'), outcome('o2', 't1'), outcome('o3', 't2', { decision: 'approved' })],
    mappings: [map('CG-4', 'o1'), map('CG-8', 'o3', { mapping_status: 'derived_needs_review', mapping_source: 'competency_prefix' })],
  } as unknown as Pick<CurriculumData, 'outcomes' | 'themes' | 'mappings'>;
  assert.deepEqual(filterOutcomes(data, { goal: 'CG-4' }).map((o) => o.key), ['o1']);
  assert.deepEqual(filterOutcomes(data, { part: 'Part 2' }).map((o) => o.key), ['o3']);
  assert.deepEqual(filterOutcomes(data, { mapping: 'unmapped' }).map((o) => o.key), ['o2']);
  assert.deepEqual(filterOutcomes(data, { mapping: 'needs_review' }).map((o) => o.key), ['o3']);
  assert.deepEqual(filterOutcomes(data, { review: 'approved' }).map((o) => o.key), ['o3']);
  assert.deepEqual(filterOutcomes(data, { review: 'undecided', themeKey: 't1' }).map((o) => o.key), ['o1', 'o2']);
  assert.deepEqual(filterOutcomes(data, { text: 'OUTCOME O2' }).map((o) => o.key), ['o2']);
});

test('a rejected mapping no longer links an outcome to its goal', () => {
  const m = [map('CG-4', 'o1'), map('CG-5', 'o1', { decision: 'rejected' })];
  assert.deepEqual(mappingsByOutcome(m).get('o1')?.map((x) => x.goal_code), ['CG-4']);
});

test('mapping labels distinguish explicit, derived, manual, approved and unmapped', () => {
  assert.equal(mappingLabel(null), 'Unmapped');
  assert.equal(mappingLabel(map('CG-8', 'o')), 'Explicitly mapped');
  assert.equal(mappingLabel(map('CG-4', 'o', { mapping_status: 'derived_needs_review' })), 'Derived – needs review');
  assert.equal(mappingLabel(map('CG-4', 'o', { decision: 'approved' })), 'Approved');
  assert.equal(mappingLabel(map('CG-4', 'o', { mapping_status: 'manually_mapped' })), 'Manually mapped');
});

test('stored message comes from the server counts', () => {
  assert.equal(
    storedMessage({ counts: { goal: { new: 9 }, theme: { new: 15, updated: 1 }, outcome: { new: 95 }, mapping: { new: 64 } }, items: {}, unmapped_outcomes: 31, will_write: 0, can_apply: false }),
    'Stored 9 goals, 16 source themes, 95 learning outcomes and 64 mappings.',
  );
});

const goalRec = (code: string) => ({ key: `cg:${code}`, code, original_code: code, description: code, page: 4, evidence: '', outcome_count: 0, decision: null, review_status: 'extracted' as const, warnings: [] });
const compRec = (code: string, goal: string, over: Record<string, unknown> = {}) => ({
  key: `comp:${code}`, code, original_code: code, goal_code: goal, goal_key: `cg:${goal}`, description: `Desc ${code}`, page: 5, evidence: code, defined: true,
  cited_by_themes: [], outcome_count: 0, decision: null, review_status: 'extracted' as const, warnings: [], ...over,
});
const link = (code: string, lo: string, over: Record<string, unknown> = {}) => ({
  key: `cl:${code}|${lo}`, competency_key: `comp:${code}`, competency_code: code, lo_key: lo, link_source: 'theme_citation' as const,
  link_status: 'explicitly_mapped' as const, evidence: '', decision: null, ...over,
});

test('the hierarchy counts an outcome linked to two competencies of one goal once', () => {
  const t = buildHierarchy({
    goals: [goalRec('CG-1'), goalRec('CG-2')],
    competencies: [compRec('C1.1', 'CG-1'), compRec('C1.2', 'CG-1'), compRec('C2.1', 'CG-2')],
    competency_links: [link('C1.1', 'a'), link('C1.2', 'a'), link('C1.2', 'b', { decision: 'approved' })],
    outcomes: [outcome('a', 't'), outcome('b', 't'), outcome('c', 't')],
  });
  assert.equal(t.goals[0].competencies.length, 2);
  assert.equal(t.goals[0].uniqueOutcomes, 2);
  assert.equal(t.goals[0].approvedLinks, 1);
  assert.equal(t.goals[0].pendingLinks, 2);
  assert.deepEqual(t.unmappedCompetencies.map((c) => c.code), ['C2.1']);
  assert.deepEqual(t.outcomesWithoutCompetency.map((o) => o.key), ['c']);
});

test('one competency appears under every goal its outcomes are mapped to, without duplicating records', () => {
  const m = (goal: string, lo: string, extra: object = {}) => ({ key: `map:${goal}|${lo}`, goal_code: goal, lo_key: lo, competency_reference: null, mapping_source: 'derived', mapping_status: 'derived_needs_review', evidence: '', decision: null, ...extra }) as never;
  const t = buildHierarchy({
    goals: [goalRec('CG-1'), goalRec('CG-2'), goalRec('CG-3')],
    competencies: [compRec('C1.1', 'CG-1')],
    competency_links: [link('C1.1', 'a'), link('C1.1', 'b'), link('C1.1', 'c')],
    outcomes: [outcome('a', 't'), outcome('b', 't'), outcome('c', 't')],
    mappings: [m('CG-1', 'a'), m('CG-2', 'b'), m('CG-2', 'c', { decision: 'rejected' })],
  });
  assert.deepEqual(t.goals[0].competencies.map((c) => c.outcomes.map((o) => o.key)), [['a', 'c']], 'an outcome with no live mapping stays under its competency parent goal');
  assert.deepEqual(t.goals[1].competencies.map((c) => c.competency.code), ['C1.1'], 'listed under a second goal through its outcome');
  assert.equal(t.goals[1].uniqueOutcomes, 1);
  assert.equal(t.goals[2].competencies.length, 0, 'a goal nothing supports stays empty');
  assert.equal(t.goals[2].uniqueOutcomes, 0);
});

test('rejected links and rejected competencies leave the hierarchy; a competency under an unlisted goal is reported', () => {
  const t = buildHierarchy({
    goals: [goalRec('CG-1')],
    competencies: [compRec('C1.1', 'CG-1'), compRec('C1.2', 'CG-1', { decision: 'rejected' }), compRec('C5.1', 'CG-5')],
    competency_links: [link('C1.1', 'a', { decision: 'rejected' })],
    outcomes: [outcome('a', 't')],
  });
  assert.deepEqual(t.goals[0].competencies.map((c) => c.competency.code), ['C1.1']);
  assert.equal(t.goals[0].uniqueOutcomes, 0);
  assert.deepEqual(t.orphanCompetencies.map((c) => c.code), ['C5.1']);
  assert.deepEqual(t.outcomesWithoutCompetency.map((o) => o.key), ['a']);
});

test('competencies take part in approve-validated and undecided counts, and a cited-but-undefined one is never validated', () => {
  const data = {
    goals: [goalRec('CG-1')], themes: [], outcomes: [],
    competencies: [compRec('C1.1', 'CG-1'), compRec('C1.2', 'CG-1', { defined: false, description: '', review_status: 'needs_review' })],
  };
  assert.deepEqual(validatedKeys(data), ['cg:CG-1', 'comp:C1.1']);
  assert.equal(undecidedCount(data), 3);
});

test('an AI generated link shows as AI generated, needs review until a person decides', () => {
  assert.equal(linkStatusOf({ decision: null, source_type: 'ai_generated', mapping_status: 'derived_needs_review' }), 'ai_needs_review');
  assert.equal(linkStatusOf({ decision: 'approved', source_type: 'ai_generated', mapping_status: 'derived_needs_review' }), 'approved');
  assert.equal(linkStatusOf({ decision: null, source_type: 'derived', mapping_status: 'derived_needs_review' }), 'derived_needs_review');
  assert.equal(STATUS_LABEL.ai_needs_review, 'AI generated – needs review');
});

{
  const base = { severity: 'warning', record_type: 'outcome', key: 'k', label: 'DLO-1', message: 'm', description: 'd', page: 3, evidence: '', evidence_context: '', unit: 'U' } as const;

  test('accepting a text suggestion only edits the draft description', () => {
    const w = { ...base, id: 'incomplete_statement|k', code: 'incomplete_statement', record_key: 'lo:1',
      suggestion: { kind: 'text', record_key: 'lo:1', field: 'description', original: 'Explain beats', suggested: 'Explain beats in Waves.', changes: [], complete: true, rationale: '', evidence: '', source: 'offline' } } as unknown as ValidationWarning;
    assert.deepEqual(warningAcceptPatch(w), { edits: { 'lo:1': { description: 'Explain beats in Waves.' } } });
    assert.deepEqual(warningAcceptPatch(w, { text: 'Explain beats and echoes.' }), { edits: { 'lo:1': { description: 'Explain beats and echoes.' } } });
    assert.equal(warningAcceptPatch(w, { text: 'Explain beats' }), null);
  });

  test('a mapping correction removes the old mapping and adds the chosen goal, and merges for bulk', () => {
    const w = { ...base, id: 'weak_mapping|k', code: 'weak_mapping', record_key: 'lo:2',
      suggestion: { kind: 'mapping', record_key: 'lo:2', outcome_code: 'DLO-2', outcome: 'x', evidence: '', current_goal: 'DG-2', suggested_goal: null, rationale: '', alternatives: [], remove_mapping: 'DG-2|lo:2', add_mapping: { goal_code: 'DG-4', lo_key: 'lo:2', competency_reference: null }, source: 'offline' } } as unknown as ValidationWarning;
    assert.equal(warningAcceptPatch(w), null);
    const p = warningAcceptPatch(w, { goal: 'DG-4' });
    assert.deepEqual(p?.removed_mappings, ['DG-2|lo:2']);
    assert.equal(p?.added_mappings?.[0].goal_code, 'DG-4');
    const merged = mergeWarningPatches([p, null, { edits: { a: { description: 'b' } } }]);
    assert.equal(merged.added_mappings?.length, 1);
    assert.ok(merged.edits?.a);
  });
}

test('choosing an alternative goal moves the outcome: old mapping removed, new one added, even with no suggested goal', () => {
  const w = { id: 'weak_mapping|map:DG-2|lo:9', code: 'weak_mapping', severity: 'warning', record_type: 'mapping', key: 'map:DG-2|lo:9', record_key: 'lo:9', label: 'DLO-1', message: '', description: '', page: null, evidence: '', evidence_context: '', unit: '',
    suggestion: { kind: 'mapping', record_key: 'lo:9', outcome_code: 'DLO-1', outcome: 'x', evidence: '', current_goal: 'DG-2', suggested_goal: null, rationale: '', alternatives: [], source: 'offline' } } as unknown as ValidationWarning;
  assert.equal(warningAcceptPatch(w), null);
  assert.equal(warningAcceptPatch(w, { goal: 'DG-2' }), null);
  assert.deepEqual(warningAcceptPatch(w, { goal: 'DG-1' }), { added_mappings: [{ goal_code: 'DG-1', lo_key: 'lo:9', competency_reference: null }], removed_mappings: ['map:DG-2|lo:9'] });
});

test('storageState tells apply, saved and waiting apart from the stored comparison', () => {
  const plan = (counts: StoragePlan['counts'], can_apply = false) => ({ counts, items: {}, unmapped_outcomes: 0, will_write: 0, can_apply }) as StoragePlan;
  assert.equal(storageState(plan({ goal: { unchanged: 5 }, mapping: { unchanged: 119, rejected: 1 } })), 'saved');
  assert.equal(storageState(plan({ goal: { new: 1, unchanged: 4 } }, true)), 'apply');
  assert.equal(storageState(plan({ goal: { unchanged: 4, pending: 1 } })), 'waiting');
  assert.equal(storageState(plan({ goal: { unchanged: 4, conflict: 1 } })), 'waiting');
  assert.equal(storageState(plan({})), 'waiting');
  assert.equal(storageState(null), 'waiting');
});
