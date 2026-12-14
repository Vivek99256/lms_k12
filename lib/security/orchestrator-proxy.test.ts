import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { isRelayedCall, planRelay } from './orchestrator-proxy';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
// A fixture signed with a throwaway test secret; it is not a credential for anything.
const SECRET = 'unit-test-secret-not-real';
function token(claims: Record<string, unknown>, secret = SECRET) {
  const head = b64({ typ: 'JWT', alg: 'HS256' });
  const body = b64(claims);
  return `${head}.${body}.${createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')}`;
}
const live = { id: 7, sub_institute_id: '259', is_admin: 1, exp: Math.floor(Date.now() / 1000) + 3600 };
const env = { ORCHESTRATOR_URL: 'http://orchestrator.test:8790/', ORCHESTRATOR_BACKEND_ENV: 'local' };
const req = (method: string, headers: Record<string, string> = {}) => new Request('http://app/api/orchestrator/x', { method, headers });
const withSecret = <T,>(fn: () => T): T => {
  const before = process.env.LARAVEL_JWT_SECRET;
  process.env.LARAVEL_JWT_SECRET = SECRET;
  try { return fn(); } finally { if (before === undefined) delete process.env.LARAVEL_JWT_SECRET; else process.env.LARAVEL_JWT_SECRET = before; }
};

test('only the orchestrator calls a browser needs are relayed', () => {
  assert.ok(isRelayedCall('GET', 'tasks') && isRelayedCall('POST', 'tasks') && isRelayedCall('POST', 'tasks/T1/cancel') && isRelayedCall('GET', 'tasks/T1/result'));
  assert.ok(!isRelayedCall('GET', 'health') && !isRelayedCall('POST', 'agents') && !isRelayedCall('GET', 'tasks/../health') && !isRelayedCall('DELETE', 'tasks/T1'));
  assert.ok(!isRelayedCall('GET', 'tasks/T1/cancel') && !isRelayedCall('POST', 'tasks/T 1/cancel'));
});

test('the governed MCP routes are relayed and nothing broader is', () => {
  assert.ok(isRelayedCall('GET', 'mcp/tools') && isRelayedCall('GET', 'mcp/runs') && isRelayedCall('POST', 'mcp/runs') && isRelayedCall('GET', 'mcp/runs/ui-abc_1'));
  assert.ok(isRelayedCall('POST', 'mcp/runs/ui-abc_1/decision') && isRelayedCall('POST', 'mcp/runs/ui-abc_1/resume'));
  assert.ok(!isRelayedCall('DELETE', 'mcp/runs/x') && !isRelayedCall('POST', 'mcp/tools') && !isRelayedCall('GET', 'mcp/runs/x/decision'));
  assert.ok(!isRelayedCall('GET', 'mcp') && !isRelayedCall('GET', 'mcp/runs/../health') && !isRelayedCall('POST', 'mcp/runs/x/cancel') && !isRelayedCall('GET', 'mcp/other'));
});

test('a valid session is relayed with its own token, and nothing the browser supplies can steer the institute or backend', () => {
  withSecret(() => {
    const t = token(live);
    const plan = planRelay(req('POST', { authorization: `Bearer ${t}`, 'x-mcp-institute-id': '1', 'x-backend-environment': 'live', cookie: 'sid=1' }), ['tasks'], '?status=failed', env);
    assert.ok(plan.ok);
    if (!plan.ok) return;
    assert.equal(plan.url, 'http://orchestrator.test:8790/tasks?status=failed');
    assert.equal(plan.headers.Authorization, `Bearer ${t}`);
    assert.equal(plan.headers['X-Backend-Environment'], 'local'); // the server's setting, not the browser's 'live'
    for (const h of Object.keys(plan.headers)) assert.ok(!/institute|cookie/i.test(h), h);
  });
});

test('missing, malformed, expired and forged tokens are refused before anything is relayed', () => {
  withSecret(() => {
    const cases: Array<[string, Request]> = [
      ['none', req('GET')],
      ['garbage', req('GET', { authorization: 'Bearer abc' })],
      ['expired', req('GET', { authorization: `Bearer ${token({ ...live, exp: 1 })}` })],
      ['forged', req('GET', { authorization: `Bearer ${token(live, 'someone-elses-secret')}` })],
    ];
    for (const [name, r] of cases) {
      const plan = planRelay(r, ['tasks'], '', env);
      assert.ok(!plan.ok && plan.status === 401, name);
    }
  });
});

test('an unconfigured orchestrator is a 503, never a guessed URL', () => {
  withSecret(() => {
    const plan = planRelay(req('GET', { authorization: `Bearer ${token(live)}` }), ['tasks'], '', {});
    assert.ok(!plan.ok && plan.status === 503);
  });
});

test('the reference calls are relayed one-to-one, and the workflow-driving calls are not reachable through the backend path', () => {
  const ok: Array<[string, string]> = [
    ['GET', 'backend/projects'], ['POST', 'backend/projects'], ['GET', 'backend/projects/5'], ['PATCH', 'backend/projects/5'], ['DELETE', 'backend/projects/5'],
    ['GET', 'backend/projects/5/repositories'], ['POST', 'backend/projects/5/repositories'], ['GET', 'backend/repositories/9'], ['PATCH', 'backend/repositories/9'],
    ['GET', 'backend/requirements'], ['GET', 'backend/requirements/3'], ['GET', 'backend/requirements/3/progress'], ['GET', 'backend/requirements/3/tasks'],
    ['POST', 'backend/requirements/3/tasks'], ['GET', 'backend/tasks/4'], ['PATCH', 'backend/tasks/4'], ['POST', 'backend/tasks/4/status'],
    ['POST', 'backend/tasks/4/dependencies'], ['DELETE', 'backend/tasks/4/dependencies/2'], ['POST', 'backend/tasks/4/assignment'],
    ['DELETE', 'backend/tasks/4/assignment'], ['GET', 'backend/tasks/4/executions'], ['GET', 'backend/approvals'], ['GET', 'backend/approvals/6'],
  ];
  for (const [m, p] of ok) assert.ok(isRelayedCall(m, p), `${m} ${p}`);
  const no: Array<[string, string]> = [
    ['POST', 'backend/requirements/3/start'], ['POST', 'backend/requirements/3/advance'], ['POST', 'backend/requirements/3/cancel'],
    ['POST', 'backend/approvals/6/decision'], ['POST', 'backend/requirements/3/clarifications'], ['GET', 'backend/workflow'],
    ['DELETE', 'backend/requirements/3'], ['GET', 'backend/projects/abc'], ['GET', 'backend/projects/5/../6'], ['PUT', 'backend/projects/5'],
  ];
  for (const [m, p] of no) assert.ok(!isRelayedCall(m, p), `${m} ${p} must not be relayed`);
});
