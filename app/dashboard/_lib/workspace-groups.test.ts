import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAZY_GROUPS, WORKSPACE_GROUPS, type WidgetGroup } from './workspace-groups';

test('a widget belongs to exactly one group', () => {
  const seen = new Map<string, WidgetGroup>();
  for (const [group, keys] of Object.entries(WORKSPACE_GROUPS) as Array<[WidgetGroup, readonly string[]]>) {
    for (const key of keys) {
      assert.equal(seen.get(key), undefined, `${key} is in both ${seen.get(key)} and ${group}`);
      seen.set(key, group);
    }
  }
});

test('the first screen is not left empty and the lazy groups exist', () => {
  assert.ok(WORKSPACE_GROUPS.top.length > 0);
  assert.ok(WORKSPACE_GROUPS.focus.length > 0);
  for (const g of LAZY_GROUPS) assert.ok(WORKSPACE_GROUPS[g].length > 0, `${g} is empty`);
});
