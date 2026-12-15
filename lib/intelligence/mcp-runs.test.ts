import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canDecide, canResume, EXAMPLE_ARGUMENTS, isRunLive, newRunId, parseArguments } from './mcp-runs';

test('the arguments box accepts one JSON object and nothing else', () => {
  assert.deepEqual(parseArguments('{"limit": 5}'), { ok: true, value: { limit: 5 } });
  assert.deepEqual(parseArguments('   '), { ok: true, value: {} });
  for (const bad of ['[1]', '"x"', '5', 'null', '{oops', '']) {
    if (bad === '') continue; // empty means "no arguments"
    assert.equal(parseArguments(bad).ok, false, bad);
  }
});

test('only a run that is waiting can be decided, and only an interrupted one resumed', () => {
  assert.ok(canDecide('awaiting_approval') && !canDecide('running') && !canDecide('completed') && !canDecide('failed') && !canDecide('rejected'));
  assert.ok(canResume('interrupted') && !canResume('awaiting_approval'));
  assert.ok(isRunLive('running') && !isRunLive('awaiting_approval'));
});

test('run ids fit the orchestrator pattern and differ between runs', () => {
  const a = newRunId(1_700_000_000_000, () => 0.123);
  const b = newRunId(1_700_000_000_001, () => 0.456);
  assert.match(a, /^[A-Za-z0-9_-]{1,64}$/);
  assert.notEqual(a, b);
});

test('example arguments are objects the box would accept', () => {
  for (const [tool, args] of Object.entries(EXAMPLE_ARGUMENTS)) assert.equal(parseArguments(JSON.stringify(args)).ok, true, tool);
});
