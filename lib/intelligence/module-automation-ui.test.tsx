import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { ProposalView } from '../../app/ai/autonomous-dev/_components/ModuleAutomationWizard';
import type { ModuleAutomationProposal } from './client';

const agent = (key: string, role: string, name: string, extra: Record<string, unknown> = {}) => ({
  key, role, name, responsibility: `${name} does its part.`, reads: [], writes: [], requires: [], produces: ['x'], depends_on: [], approval: false, on_failure: 'retry_then_ask', status: 'proposed', ...extra,
});
const proposal = (o: Partial<ModuleAutomationProposal> = {}): ModuleAutomationProposal => ({
  id: 'MA-ABC', module: 'hostel', status: 'tested', created_at: '2026-12-11T00:00:00Z',
  blueprint: {
    mode: 'generate', instruction: 'Summarise', notes: [], reused_agents: [], output_target: { table: 'hostel_reports' },
    agents: [agent('gen_hostel_reader', 'reader', 'Hostel Data Reader', { reads: ['hostel_rooms'] }), agent('gen_hostel_approval', 'approval', 'Hostel Draft Approval', { approval: true }), agent('gen_hostel_writer', 'writer', 'Hostel Output Writer', { writes: ['hostel_reports'] })] as never,
  },
  validation: { valid: true, errors: [], checks: [{ check: 'tenant_isolated', passed: true, detail: 'Every table has a tenant column.' }] },
  analysis: { routes_found: 12, controllers: ['A'], tenant_isolated: true, unresolved_tables: ['gone'], tables: [{ name: 'hostel_rooms', access: 'read', tenant_column: 'sub_institute_id' }], manual_workflow: { views: 8, mutations: 4 }, existing_agents: [] },
  test: { passed: true, scenarios: [{ scenario: 'tenant_isolation', passed: true, detail: 'ok' }], isolation: 'A private in-memory SQLite database was used.', tested_at: 'now' },
  ...o,
});
const view = (p: ModuleAutomationProposal, started: string | null = null) =>
  renderToStaticMarkup(createElement(ProposalView, { proposal: p, busy: null, started, onTest: () => undefined, onApprove: () => undefined, onActivate: () => undefined, onStart: () => undefined }));

test('a proposed agent is labelled proposed and not active, and the approval stage says it waits for a person', () => {
  const out = view(proposal());
  assert.match(out, /Proposed · not active/);
  assert.doesNotMatch(out, /Active \(registered\)/);
  assert.match(out, /Waits for your approval/);
  assert.match(out, /1\. Hostel Data Reader/);
  assert.match(out, /Reads: <b[^>]*>hostel_rooms/);
  assert.match(out, /Mentioned in code but not in the database \(ignored\): gone/);
});

test('only the server saying "active" shows agents as active, and then the Start button appears', () => {
  const tested = view(proposal({ status: 'tested' }));
  assert.match(tested, /Approve this exact proposal/);
  assert.doesNotMatch(tested, /Start the automation/);
  const active = view(proposal({ status: 'active' }));
  assert.match(active, /Active \(registered\)/);
  assert.match(active, /Start the automation/);
  assert.doesNotMatch(active, /Approve this exact proposal/);
});

test('approve is offered only after the isolated tests passed, and a failed test blocks it', () => {
  assert.doesNotMatch(view(proposal({ status: 'proposed', test: null })), /Approve this exact proposal/);
  assert.match(view(proposal({ status: 'proposed', test: null })), /Run isolated tests/);
  const failed = view(proposal({ status: 'proposed', test: { passed: false, scenarios: [{ scenario: 'tenant_isolation', passed: false, detail: 'leak' }], isolation: 'x', tested_at: 'n' } }));
  assert.match(failed, /some failed/);
  assert.doesNotMatch(failed, /Approve this exact proposal/);
});

test('a module whose automation already exists shows reuse, generates nothing and offers no start', () => {
  const out = view(proposal({ status: 'rejected', blueprint: { mode: 'reuse_existing', instruction: 'x', notes: [], agents: [], output_target: null, reused_agents: [{ agent_key: 'k12_fees', name: 'Fees Agent', covers: ['fees'], status: 'existing' }] }, validation: { valid: false, errors: ['has_agents'], checks: [{ check: 'has_agents', passed: false, detail: 'No agent is proposed.' }] }, test: null }));
  assert.match(out, /nothing new was generated: Fees Agent \(k12_fees\)/);
  assert.doesNotMatch(out, /Run isolated tests|Approve this exact proposal|Start the automation/);
});

test('a module with nothing usable is blocked with the reason, not guessed at', () => {
  const out = view(proposal({ status: 'rejected', blueprint: { mode: 'blocked', instruction: 'x', notes: ['None of the module\'s tables carries a tenant column.'], agents: [], output_target: null, reused_agents: [] }, validation: { valid: false, errors: ['e'], checks: [] }, test: null }));
  assert.match(out, /tenant column/);
  assert.doesNotMatch(out, /Run isolated tests/);
});

test('after a start, the run status is shown with a link to the live execution view', () => {
  const out = view(proposal({ status: 'active' }), 'awaiting_approval');
  assert.match(out, /awaiting approval/);
  assert.match(out, /href="\/ai\/system\?tab=live"/);
});
