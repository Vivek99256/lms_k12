import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { ModuleCard } from './orchestrator-view';
import { moduleHealth } from './simple-system';

const card = (key: string, ...states: string[]) => ({ key, label: key, agents: states.map((state) => ({ state, cause: null, agent: {} })) }) as unknown as ModuleCard;

test('the worst agent decides a module, and problems come first', () => {
  const list = moduleHealth([card('lms', 'on_demand'), card('fees', 'scheduled', 'worker_stopped'), card('exam', 'running', 'failed'), card('attendance', 'scheduled', 'on_demand')]);
  assert.deepEqual(list.map((m) => [m.key, m.kind]), [['exam', 'error'], ['fees', 'stopped'], ['attendance', 'automatic'], ['lms', 'manual']]);
  assert.equal(list[2].automatic, 1);
});
