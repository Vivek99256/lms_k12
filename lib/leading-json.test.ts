import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseLeadingJson } from './leading-json';

describe('parseLeadingJson', () => {
  it('parses a clean object with no trailing text', () => {
    const result = parseLeadingJson('{"status":1,"data":[{"id":10}]}');
    assert.deepEqual(result, { value: { status: 1, data: [{ id: 10 }] }, trailing: '' });
  });

  it('ignores a PHP notice printed after the JSON', () => {
    const body = '{"status":1,"data":[]}\n<br />\n<b>Deprecated</b>:  something in <b>/var/www/x.php</b>';
    const result = parseLeadingJson(body);
    assert.deepEqual(result?.value, { status: 1, data: [] });
    assert.ok(result?.trailing.includes('Deprecated'));
  });

  it('handles braces and escaped quotes inside strings', () => {
    const result = parseLeadingJson('{"title":"a } b \\" {","n":[1,[2]]}junk');
    assert.deepEqual(result?.value, { title: 'a } b " {', n: [1, [2]] });
    assert.equal(result?.trailing, 'junk');
  });

  it('skips leading whitespace and a BOM', () => {
    assert.deepEqual(parseLeadingJson('\n﻿[1,2]')?.value, [1, 2]);
  });

  it('returns null when the body does not start with JSON', () => {
    assert.equal(parseLeadingJson('<html>error</html>'), null);
    assert.equal(parseLeadingJson('Warning: x {"status":1}'), null);
    assert.equal(parseLeadingJson(''), null);
  });

  it('returns null for a truncated body', () => {
    assert.equal(parseLeadingJson('{"status":1,"data":[{"id":10'), null);
  });
});
