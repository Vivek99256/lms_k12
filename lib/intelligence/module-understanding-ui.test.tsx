import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

import type { ModuleAdvice } from './client';
import { AdvicePanel, ExistingAgentsPanel } from '../../app/ai/autonomous-dev/_components/ModuleUnderstanding';

const advice = (over: Partial<ModuleAdvice> = {}): ModuleAdvice => ({
  module: 'hostel', ai_used: true, summary: 'Staff allocate rooms by hand.',
  screens: { routes: 3, views: 2, changes: 1, controllers: ['HostelController'], sample: [] },
  data: [{ name: 'hostel_rooms', columns: ['id', 'room_no', 'status'], access: 'read', tenant_column: 'sub_institute_id' }, { name: 'hostel_allocations', columns: ['id'], access: 'read_write', tenant_column: null }],
  manual_steps: ['Open rooms', 'Allocate a student'],
  suggestions: [{ title: 'Room use', why: 'See free rooms', prompt: 'Read hostel_rooms and count rooms by status.' }],
  tenant_isolated: false, unresolved_tables: [], existing_agents: [], buildable: true, note: null, ...over,
});

test('a module without agents shows how it works today, its data and AI-written instructions to pick', () => {
  const out = renderToStaticMarkup(createElement(AdvicePanel, { advice: advice(), onPick: () => undefined }));
  assert.match(out, /How this module works today/);
  assert.match(out, /Described by AI/);
  assert.match(out, /Staff allocate rooms by hand\./);
  assert.match(out, /Open rooms/);
  assert.match(out, /hostel_rooms/);
  assert.match(out, /read and written/);
  assert.match(out, /no institute column/);
  assert.match(out, /Use this instruction/);
  assert.match(out, /3 screen routes found \(2 to view, 1 that change data\)/);
});

test('without AI the panel says the description was built by rule, and an unbuildable module offers nothing to pick', () => {
  const out = renderToStaticMarkup(createElement(AdvicePanel, { advice: advice({ ai_used: false, buildable: false, data: [], suggestions: [], note: 'No table used by this module could be found.' }), onPick: () => undefined }));
  assert.match(out, /Built by rule/);
  assert.match(out, /No table used by this module could be found\./);
  assert.doesNotMatch(out, /Use this instruction/);
});

test('a module with agents lists each agent with its purpose, state and last run', () => {
  const card = { key: 'fees', label: 'Fees', agents: [{ state: 'running', stateLabel: 'Running', agent: { agent_key: 'a', name: 'Arrears Finder', purpose: 'Finds overdue fees.', health: 'active' } }, { state: 'on_demand', stateLabel: 'Idle — no schedule recorded; runs when started', agent: { agent_key: 'b', name: 'Reminder Drafter', purpose: '', health: 'idle' } }] } as never;
  const out = renderToStaticMarkup(createElement(ExistingAgentsPanel, { card, label: 'Fees' }));
  assert.match(out, /Fees already has 2 agents/);
  assert.match(out, /Arrears Finder/);
  assert.match(out, /Finds overdue fees\./);
  assert.match(out, /Never run/);
  assert.match(out, /runs when started/);
});
