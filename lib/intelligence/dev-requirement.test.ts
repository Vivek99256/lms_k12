import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DevProgress, DevRow } from './client';
import { mentionedModules, outcomeOf, requirementBody, requirementTitle, stagesOf } from './dev-requirement';
import { menuModulesOf, wizardModules } from './simple-system';

const mod = { module: 'inward-outward', label: 'Inward Outward', group: 'Front Office', href: '/inward-outward' };
const prog = (phase: DevProgress['phase']): DevProgress => ({ requirement: { id: 1, reference: 'REQ-1', title: 't', status: 'x', workflow_run_reference: null, workspace_key: null }, phase, questions: [], tasks: { total: 0, by_status: [] }, pending_approvals: [], startable: [], stuck: [] });
const task = (task_type: string, status: string): DevRow => ({ id: 1, task_type, status } as DevRow);

test('the body carries the module and fits the API limit', () => {
  const body = requirementBody(mod, 'x'.repeat(5000));
  assert.ok(body.length <= 4000);
  assert.match(body, /TARGET MODULE: Inward Outward/);
  assert.match(requirementTitle(mod, 'Add edit'), /^\[Inward Outward\] Add edit/);
});

test('success needs Done and a completed testing task', () => {
  assert.equal(outcomeOf(prog('done'), [task('coding', 'completed'), task('testing', 'completed')], 'X').kind, 'verified');
  assert.equal(outcomeOf(prog('done'), [task('coding', 'completed')], 'X').kind, 'incomplete');
  assert.equal(outcomeOf(prog('executing'), [task('testing', 'failed')], 'X').kind, 'incomplete');
  assert.equal(outcomeOf(prog('executing'), [task('coding', 'running')], 'X').kind, 'working');
});

test('stages follow the server tasks', () => {
  const s = stagesOf(prog('executing'), [task('coding', 'completed'), task('testing', 'running')]);
  assert.equal(s.find((x) => x.key === 'implement')?.state, 'done');
  assert.equal(s.find((x) => x.key === 'test')?.state, 'active');
});

test('the requirement list is the same list as the automation list: every sidebar module, with its screen', () => {
  const menu = menuModulesOf([{ label: 'Front Office', submenus: [{ label: 'Inward Outward', href: '/inward-outward' }, { label: 'Visitor Log', href: '/visitor' }] }]);
  const list = wizardModules(menu, []);
  assert.deepEqual(list.map((m) => m.label), ['Inward Outward', 'Visitor Log']);
  assert.equal(list[0].href, '/inward-outward');
});

test('a source module is carried into the requirement and migrations need approval', () => {
  const inv = { module: 'inventory', label: 'Inventory' };
  const body = requirementBody(inv, 'Add the Received By field from Inward Outward to Inventory add and edit.', mod);
  assert.match(body, /SOURCE MODULE: Inward Outward/);
  assert.match(body, /additive migration file/);
  assert.match(requirementTitle(inv, 'x', mod), /^\[Inventory ← Inward Outward\]/);
});

test('other modules named in the text are found, chosen ones are not', () => {
  const all = [mod, { module: 'inventory', label: 'Inventory' }, { module: 'hr', label: 'HR' }];
  const found = mentionedModules('Copy the field from Inward Outward into Inventory', all, all[1]);
  assert.deepEqual(found.map((m) => m.module), ['inward-outward']);
});

test('the rules plus a full-length description still fit the API limit without cutting the description', () => {
  const body = requirementBody({ module: 'inventory', label: 'Inventory', group: 'Inventory Management', href: '/inventory/x' }, 'y'.repeat(2000), mod);
  assert.ok(body.length <= 4000);
  assert.ok(body.endsWith('y'.repeat(2000)));
});

test('a field name that happens to be a module name is not a source module', () => {
  const all = [{ module: 'student', label: 'Student' }, { module: 'fees', label: 'Fees' }];
  assert.deepEqual(mentionedModules('Student Information: Student name, GR number, parent details.', all, all[1]), []);
  assert.deepEqual(mentionedModules('Student module mathi photo lavo', all, all[1]).map((m) => m.module), ['student']);
});
