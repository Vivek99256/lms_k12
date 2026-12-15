import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { handleEnvelope } from './requests.mjs';
import { loadVectors } from './helpers.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'math-verify.mjs');
const run = (input) => spawnSync(process.execPath, [CLI], { input, encoding: 'utf8' });
const call = (requests) => {
  const r = run(JSON.stringify({ requests }));
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout).results;
};

test('evaluate', () => {
  const [a, b, c, d] = call([
    { id: 'a', type: 'evaluate', expr: '-3/4 + 2/3' },
    { id: 'b', type: 'evaluate', expr: '1/0' },
    { id: 'c', type: 'evaluate', expr: '2 +' },
    { id: 'd', type: 'evaluate', expr: 'x + 1', env: { x: '1/2' } },
  ]);
  assert.deepEqual(a, { id: 'a', status: 'ok', value: { num: '-1', den: '12', text: '-1/12', decimal: '-0.083333333333...' } });
  assert.equal(b.status, 'error');
  assert.equal(b.error.code, 'div_zero');
  assert.equal(c.error.code, 'unexpected_end');
  assert.equal(typeof c.error.pos, 'number');
  assert.equal(d.value.text, '3/2');
});

test('equals, steps, solve, analyse', () => {
  const r = call([
    { id: 'e', type: 'equals', a: '(a+b)^2', b: 'a^2+b^2' },
    { id: 's', type: 'steps', kind: 'equation', steps: ['2x + 3 = 11', '2x = 8', 'x = 3'] },
    { id: 'v', type: 'solve', equation: '2x + 3 = 11', variable: 'x' },
    { id: 'q', type: 'solve', equation: 'x² − 5x + 6 = 0' },
    { id: 'u', type: 'solve', equation: 'x + y = 1' },
    { id: 'n', type: 'analyse', expr: 'x/0 = 3' },
  ]);
  assert.equal(r[0].status, 'refuted');
  assert.equal(r[1].status, 'refuted');
  assert.equal(r[1].firstRefuted, 2);
  assert.equal(r[1].steps.length, 3);
  assert.deepEqual([r[2].status, r[2].kind, r[2].value.text], ['ok', 'unique', '4']);
  assert.deepEqual(r[3].roots.map((x) => x.text), ['2', '3']);
  assert.equal(r[4].status, 'unknown');
  assert.equal(r[5].hasDivisionByZero, true);
  assert.equal(r[5].valid, true);
});

test('scan_text lists every maths span with a status', () => {
  const [r] = call([{ id: 't', type: 'scan_text', lang: 'en', text: 'Remember 3 + 4 = 8 and also x + 2 = 13, then compute 2 + 2 and finally 5 × 5 = 25.' }]);
  const by = Object.fromEntries(r.claims.map((c) => [c.source, c.status]));
  assert.equal(by['3 + 4 = 8'], 'refuted');
  assert.equal(by['x + 2 = 13'], 'not_a_claim');
  assert.equal(by['2 + 2'], 'not_a_claim');
  assert.equal(by['5 × 5 = 25'], 'verified');
  for (const c of r.claims) {
    assert.ok(Number.isInteger(c.start) && Number.isInteger(c.end) && typeof c.reason === 'string');
  }
});

test('scan_text does not flag a claim that is only the tail of a longer expression', () => {
  const [r] = call([{ id: 't', type: 'scan_text', text: 'The sum 1 + 2 + 3 + ... + 10 = 55 and 20% of 50 = 10.' }]);
  assert.ok(!r.claims.some((c) => c.status === 'refuted'), JSON.stringify(r.claims));
});

test('unknown request types and malformed items are reported per request', () => {
  const r = call([{ id: 'x', type: 'nope' }, null, 5, { id: 'y', type: 'evaluate' }]);
  assert.equal(r[0].error.code, 'unknown_type');
  assert.equal(r[1].status, 'error');
  assert.equal(r[2].status, 'error');
  assert.equal(r[3].status, 'error');
});

test('exit codes: 0 for a well-formed envelope, 2 for malformed JSON or envelope', () => {
  assert.equal(run('{"requests":[]}').status, 0);
  assert.deepEqual(JSON.parse(run('{"requests":[]}').stdout), { results: [] });
  assert.equal(run('{ not json').status, 2);
  assert.equal(run('').status, 2);
  assert.equal(run('{"requests":"x"}').status, 2);
  assert.equal(run('[]').status, 2);
  assert.equal(run('\uFEFF{"requests":[]}').status, 0);
});

test('results keep request order and ids', () => {
  const ids = Array.from({ length: 30 }, (_, i) => `r${i}`);
  const results = call(ids.map((id) => ({ id, type: 'evaluate', expr: '1+1' })));
  assert.deepEqual(results.map((x) => x.id), ids);
});

test('500 mixed requests finish in under 2 seconds (process start included)', () => {
  const V = loadVectors('verify.json');
  const E = loadVectors('evaluate.json').vectors;
  const requests = [];
  for (let i = 0; requests.length < 500; i += 1) {
    const k = i % 5;
    if (k === 0) requests.push({ id: `r${i}`, type: 'evaluate', expr: E[i % E.length].expr });
    else if (k === 1) { const v = V.equals[i % V.equals.length]; requests.push({ id: `r${i}`, type: 'equals', a: v.a, b: v.b }); }
    else if (k === 2) { const v = V.steps[i % V.steps.length]; requests.push({ id: `r${i}`, type: 'steps', kind: v.kind, steps: v.steps }); }
    else if (k === 3) requests.push({ id: `r${i}`, type: 'analyse', expr: 'a(b + c) = ab + ac' });
    else requests.push({ id: `r${i}`, type: 'scan_text', lang: 'en', text: 'Solve x + 2 = 13 and note 3² + 4² = 5² and -3/4 + 2/3 = -1/12 today.' });
  }
  const input = JSON.stringify({ requests });
  const t0 = process.hrtime.bigint();
  const r = run(input);
  const ms = Number((process.hrtime.bigint() - t0) / 1000000n);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).results.length, 500);
  console.log(`# 500 requests through the CLI: ${ms} ms`);
  assert.ok(ms < 2000, `took ${ms} ms`);
});

test('handleEnvelope is a pure function of the request (no shared state between requests)', () => {
  const req = { id: '1', type: 'steps', kind: 'equation', steps: ['x + 2 = 13', 'x = 11'] };
  assert.deepEqual(handleEnvelope({ requests: [req] }), handleEnvelope({ requests: [req] }));
  assert.equal(handleEnvelope({}), null);
  assert.equal(handleEnvelope(null), null);
});
