import test from 'node:test';
import assert from 'node:assert/strict';

import { buildAiStackScopeHref, parseAiStackScope } from './ai-stack-scope';

const parse = (href: string) => parseAiStackScope(new URLSearchParams(href.split('?')[1]));

test('picked content travels with the chapter scope', () => {
  const href = buildAiStackScopeHref({ standardId: 9, subjectId: 4, chapterId: 100, resources: ['Revision Notes', 'Assessment'] });
  assert.deepEqual(parse(href), { standardId: 9, subjectId: 4, chapterId: 100, resources: ['Revision Notes', 'Assessment'] });
});

test('the normal link carries no content choice, and unknown names are ignored', () => {
  assert.equal(parse(buildAiStackScopeHref({ chapterId: 1 })).resources, null);
  assert.equal(parseAiStackScope(new URLSearchParams('resources=Video,,x')).resources, null);
  assert.deepEqual(parseAiStackScope(new URLSearchParams('resources=Video,Remedial Class')).resources, ['Remedial Class']);
});
