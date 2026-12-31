import { test } from 'node:test';
import assert from 'node:assert/strict';

import { outcomeCoverage } from './outcome-coverage';

test('counts distinct codes in the paper against those available', () => {
  const pool = [
    { id: '1', outcomeCode: 'LO1' },
    { id: '2', outcomeCode: 'LO1' },
    { id: '3', outcomeCode: 'LO2' },
    { id: '4' },
  ];
  assert.deepEqual(outcomeCoverage(pool, ['1', '2', '4']), { covered: 1, available: 2 });
});
