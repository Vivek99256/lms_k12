import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';

import { DevWorkflowPanel } from '../../app/ai/autonomous-dev/_components/DevWorkflowPanel';

test('the panel renders the project form and its empty state without calling anything on the server render', () => {
  const out = renderToStaticMarkup(createElement(DevWorkflowPanel));
  assert.match(out, /Development requirements/);
  assert.match(out, /1 · Projects/);
  assert.match(out, /No project yet\./);
  assert.match(out, /Create project/);
  assert.doesNotMatch(out, /2 · Repositories/); // appears only after a project is chosen
});
