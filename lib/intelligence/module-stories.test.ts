import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MODULE_STORIES, controlSentence, orderEntries, storyFor } from './module-stories';

const ref = (k: string) => ({ agent_key: k, name: k });

test('an entry comes after the entries it depends on, whatever order it arrives in', () => {
  const out = orderEntries([
    { agent_key: 'c', depends_on: [ref('b')] },
    { agent_key: 'a', depends_on: [] },
    { agent_key: 'b', depends_on: [ref('a')] },
  ]);
  assert.deepEqual(out.map((e) => e.agent_key), ['a', 'b', 'c']);
});

test('dependencies outside the module are ignored, and a cycle does not hang', () => {
  assert.deepEqual(orderEntries([{ agent_key: 'x', depends_on: [ref('elsewhere')] }]).map((e) => e.agent_key), ['x']);
  const cyc = orderEntries([
    { agent_key: 'p', depends_on: [ref('q')] },
    { agent_key: 'q', depends_on: [ref('p')] },
  ]);
  assert.equal(cyc.length, 2);
});

test('ties keep their original order', () => {
  assert.deepEqual(orderEntries([{ agent_key: 'z', depends_on: [] }, { agent_key: 'y', depends_on: [] }]).map((e) => e.agent_key), ['z', 'y']);
});

test('every written story says what is not done automatically, and gives steps', () => {
  for (const [k, s] of Object.entries(MODULE_STORIES)) {
    assert.ok(s.who && s.why && s.outcome && s.never && s.tryIt.length >= 2, k);
  }
});

test('no story promises that something is sent or changed without approval', () => {
  for (const s of Object.values(MODULE_STORIES)) assert.ok(!/sends? .* automatically|without (a )?(review|approval)\b(?!.*not)/i.test(s.outcome), s.outcome);
});

test('a module without a written story still gets one, built from its agents', () => {
  const s = storyFor('brand_new_module', [{ name: 'A', responsibility: 'Watches the widgets.' }]);
  assert.equal(s.why, 'Watches the widgets.');
  assert.match(s.never, /waits for a person/);
});

test('each kind of agent is described in words', () => {
  assert.match(controlSentence('module_automation'), /Start/);
  assert.match(controlSentence('governed_agent'), /asks|someone/);
  assert.match(controlSentence('analytics'), /never changes/);
});
