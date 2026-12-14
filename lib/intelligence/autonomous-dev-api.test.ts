import assert from 'node:assert/strict';
import { test } from 'node:test';

import { autonomousDev as api } from './client';

type Call = { method: string; url: string; body: unknown; headers: Record<string, string> };

/** Every one of the 32 endpoints of the Autonomous Development API reference, called against a fake fetch. Nothing leaves the process. */
async function run(): Promise<Call[]> {
  const calls: Call[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url: String(input), body: init?.body ? JSON.parse(String(init.body)) : undefined, headers: init?.headers as Record<string, string> });
    return new Response(JSON.stringify({ success: true, message: 'ok', data: { items: [], meta: {} }, errors: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  const c = { baseUrl: 'https://erp.test', token: 'jwt', instituteId: 259 } as never;
  try {
    await api.workflow(c); await api.agents(c);
    await api.listProjects(c, { status: 'active', per_page: 100 });
    await api.createProject(c, { project_key: 'calc', name: 'Calculator' });
    await api.getProject(c, 1); await api.updateProject(c, 1, { description: 'd' }); await api.deleteProject(c, 1);
    await api.listRepositories(c, 1); await api.addRepository(c, 1, { name: 'Sample', seed_path: '/srv/x' });
    await api.createRequirement(c, 1, { title: 'T', body: 'Body text' });
    await api.getRepository(c, 2); await api.updateRepository(c, 2, { default_branch: 'develop' });
    await api.listRequirements(c, { project_id: 1, status: 'draft' }); await api.getRequirement(c, 3);
    await api.answerClarifications(c, 3, ['a', 'b']); await api.startRequirement(c, 3); await api.advanceRequirement(c, 3);
    await api.requirementProgress(c, 3); await api.cancelRequirement(c, 3); await api.requirementTasks(c, 3);
    await api.createTask(c, 3, { title: 'T', task_type: 'review' });
    await api.getTask(c, 4); await api.updateTask(c, 4, { estimate: '2h' }); await api.setTaskStatus(c, 4, 'cancelled');
    await api.addDependency(c, 4, 5); await api.removeDependency(c, 4, 5);
    await api.assignAgent(c, 4, { agent_key: 'dev_code_review' }); await api.releaseAgent(c, 4); await api.taskExecutions(c, 4);
    await api.listApprovals(c, { status: 'pending' }); await api.getApproval(c, 6); await api.decideApproval(c, 6, 'approve', 'ok');
  } finally {
    globalThis.fetch = real;
  }
  return calls;
}

test('all 32 endpoints use the documented method and path', async () => {
  const calls = await run();
  const B = 'https://erp.test/api/ai/autonomous-dev';
  const want: Array<[string, string]> = [
    ['GET', '/workflow'], ['GET', '/agents'],
    ['GET', '/projects?status=active&per_page=100'], ['POST', '/projects'], ['GET', '/projects/1'], ['PATCH', '/projects/1'], ['DELETE', '/projects/1'],
    ['GET', '/projects/1/repositories'], ['POST', '/projects/1/repositories'], ['POST', '/projects/1/requirements'],
    ['GET', '/repositories/2'], ['PATCH', '/repositories/2'],
    ['GET', '/requirements?project_id=1&status=draft'], ['GET', '/requirements/3'], ['POST', '/requirements/3/clarifications'],
    ['POST', '/requirements/3/start'], ['POST', '/requirements/3/advance'], ['GET', '/requirements/3/progress'], ['POST', '/requirements/3/cancel'],
    ['GET', '/requirements/3/tasks'], ['POST', '/requirements/3/tasks'],
    ['GET', '/tasks/4'], ['PATCH', '/tasks/4'], ['POST', '/tasks/4/status'], ['POST', '/tasks/4/dependencies'], ['DELETE', '/tasks/4/dependencies/5'],
    ['POST', '/tasks/4/assignment'], ['DELETE', '/tasks/4/assignment'], ['GET', '/tasks/4/executions'],
    ['GET', '/approvals?status=pending'], ['GET', '/approvals/6'], ['POST', '/approvals/6/decision'],
  ];
  assert.equal(want.length, 32);
  assert.deepEqual(calls.map((x) => [x.method, x.url]), want.map(([m, p]) => [m, `${B}${p}`]));
});

test('bodies follow the reference and never carry the institute', async () => {
  const calls = await run();
  const body = (m: string, suffix: string) => calls.find((x) => x.method === m && x.url.endsWith(suffix))?.body as Record<string, unknown> | undefined;
  assert.deepEqual(body('POST', '/requirements/3/clarifications'), { answers: ['a', 'b'] });
  assert.deepEqual(body('POST', '/tasks/4/status'), { status: 'cancelled' });
  assert.deepEqual(body('POST', '/tasks/4/dependencies'), { depends_on_task_id: 5 });
  assert.deepEqual(body('POST', '/approvals/6/decision'), { decision: 'approve', note: 'ok' });
  assert.equal(body('POST', '/requirements/3/start'), undefined);
  assert.equal(body('POST', '/requirements/3/advance'), undefined);
  assert.ok(calls.every((x) => !JSON.stringify(x.body ?? {}).includes('institute')), 'the institute is sent only as the header');
  assert.ok(calls.every((x) => x.headers['X-MCP-Institute-Id'] === '259' && x.headers.Authorization === 'Bearer jwt'));
});
