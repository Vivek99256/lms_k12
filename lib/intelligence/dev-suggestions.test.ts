import assert from 'node:assert/strict';
import { test } from 'node:test';

import { suggestRequirements } from './dev-suggestions';

test('no project, no suggestions', () => {
  assert.deepEqual(suggestRequirements(null), []);
});

test('a project named for a module leads with that module’s suggestions', () => {
  const s = suggestRequirements({ name: 'Inventory improvements', project_key: 'inventory-x' });
  assert.match(s[0].title, /Low-stock/);
  assert.ok(s.length <= 4);
});

test('any project gets general suggestions that use its own name', () => {
  const s = suggestRequirements({ name: 'Library', project_key: 'lib' });
  assert.ok(s.length >= 3);
  assert.ok(s.every((x) => x.title && x.body.length >= 5));
  assert.ok(s.some((x) => x.title.includes('Library')));
});

test('titles are unique and every body is long enough for the form', () => {
  const s = suggestRequirements({ name: 'Fees and attendance', project_key: 'fa' });
  assert.equal(new Set(s.map((x) => x.title)).size, s.length);
  assert.ok(s.every((x) => x.body.length >= 5 && x.title.length <= 200 && x.body.length <= 4000));
});

test('no suggestion promises to change data on its own', () => {
  for (const x of suggestRequirements({ name: 'Anything', project_key: 'any' })) assert.ok(!/delete|drop|remove all/i.test(x.body));
});
