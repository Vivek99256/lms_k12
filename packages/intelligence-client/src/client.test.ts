import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { IntelligenceClient, OPERATION_METHODS, createIntelligenceClient } from './client';
import { IntelligenceError } from './errors';
import type { IntelligenceClientConfig } from './transport';
import type { UserContext } from './types';

const here = dirname(fileURLToPath(import.meta.url));
const TOKEN = 'tok_SECRET_value_123';
const ORIGIN = 'https://api.example.test';
const JOB = 'job_0123456789abcdef01234567';
const USER: UserContext = { user_id: '1207', role: 'staff', locale: 'en' };

interface Captured {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

type Reply = { status?: number; body?: unknown; raw?: string; headers?: Record<string, string> } | Error;

function fakeFetch(replies: Reply[]): { fetch: typeof fetch; calls: Captured[] } {
  const calls: Captured[] = [];
  let index = 0;
  const impl = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: new URL(String(input)),
      method: init?.method ?? 'GET',
      headers: { ...(init?.headers as Record<string, string>) },
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const reply = replies[Math.min(index, replies.length - 1)];
    index += 1;
    if (reply instanceof Error) throw reply;
    const text = reply.raw ?? JSON.stringify(reply.body ?? {});
    return new Response(text, { status: reply.status ?? 200, headers: reply.headers });
  };
  return { fetch: impl as typeof fetch, calls };
}

function build(replies: Reply[], extra: Partial<IntelligenceClientConfig> = {}) {
  const { fetch, calls } = fakeFetch(replies);
  const client = createIntelligenceClient({
    baseUrl: ORIGIN,
    product: 'k12',
    tenantId: 41,
    token: TOKEN,
    fetch,
    newTraceId: () => 'trace-generated',
    ...extra,
  });
  return { client, calls };
}

const ok = (data: unknown, traceId = 'trace-generated') => ({
  status: 200,
  body: { success: true, message: 'OK', data, errors: null, trace_id: traceId },
});

const failure = (status: number, code: string, message: string, errors: unknown = null) => ({
  status,
  body: { success: false, message, code, data: null, errors, trace_id: 'trace-server' },
});

async function rejection(promise: Promise<unknown>): Promise<IntelligenceError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof IntelligenceError, `expected IntelligenceError, got ${String(error)}`);
    return error;
  }
  throw new assert.AssertionError({ message: 'expected the call to reject' });
}

test('recommend sends the contract envelope and returns the data with the trace id', async () => {
  const data = { result: { available: true, recommendations: [{ id: 'recommendation:9', action: 'Call the parent', priority: 1 }] } };
  const { client, calls } = build([ok(data)]);

  const result = await client.recommend({
    module: 'fees',
    user: USER,
    input: { subject: { entity: 'student', id: '88231' }, syear: '2026' },
  });

  assert.equal(result.data.result?.recommendations?.[0]?.action, 'Call the parent');
  assert.equal(result.traceId, 'trace-generated');
  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.equal(call.method, 'POST');
  assert.equal(call.url.href, `${ORIGIN}/api/intelligence/v1/recommend`);
  assert.equal(call.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(call.headers['X-Trace-Id'], 'trace-generated');
  assert.equal(call.headers['Content-Type'], 'application/json');
  assert.deepEqual(call.body, {
    tenant_id: '41',
    product: 'k12',
    module: 'fees',
    user_context: USER,
    task_type: 'next_best_action',
    trace_id: 'trace-generated',
    input: { subject: { entity: 'student', id: '88231' }, syear: '2026' },
  });
});

test('a per-call tenant, task type, options and trace id override the defaults', async () => {
  const { client, calls } = build([ok({ result: { text: 'hi' } })]);
  await client.generate({
    module: 'exam_assessment',
    user: USER,
    tenantId: '77',
    taskType: 'generate_questions',
    traceId: 'my-trace',
    options: { language: 'gu' },
    input: { mode: 'completion', messages: [{ role: 'user', content: 'Hello' }] },
  });
  const body = calls[0].body as Record<string, unknown>;
  assert.equal(body.tenant_id, '77');
  assert.equal(body.task_type, 'generate_questions');
  assert.equal(body.trace_id, 'my-trace');
  assert.equal(calls[0].headers['X-Trace-Id'], 'my-trace');
  assert.deepEqual(body.options, { language: 'gu' });
  assert.equal(calls[0].url.pathname, '/api/intelligence/v1/generate');
});

test('an enveloped call without any tenant is refused before anything is sent', async () => {
  const { client, calls } = build([ok({})], { tenantId: undefined });
  const error = await rejection(client.signals({ module: 'engagement', user: USER, input: {} }));
  assert.equal(error.code, 'not_configured');
  assert.equal(calls.length, 0);
});

test('models is a body-less GET that names the tenant and puts filters in the query', async () => {
  const { client, calls } = build([ok({ models: [], capability: 'assessment_ai' })]);
  const result = await client.models({ taskType: 'generate_questions' });
  assert.equal(result.data.capability, 'assessment_ai');
  const call = calls[0];
  assert.equal(call.method, 'GET');
  assert.equal(call.url.pathname, '/api/intelligence/v1/models');
  assert.equal(call.url.searchParams.get('task_type'), 'generate_questions');
  assert.equal(call.url.searchParams.has('capability'), false);
  assert.equal(call.headers['X-Tenant-Id'], '41');
  assert.equal(call.headers['Content-Type'], undefined);
  assert.equal(call.body, undefined);
});

test('the token may be resolved lazily and is re-read on every call', async () => {
  let current = 'first';
  const { client, calls } = build([ok({ models: [] })], { token: async () => current });
  await client.models();
  current = 'second';
  await client.models();
  assert.equal(calls[0].headers.Authorization, 'Bearer first');
  assert.equal(calls[1].headers.Authorization, 'Bearer second');
});

test('no token means no Authorization header, not an empty bearer', async () => {
  const { client, calls } = build([ok({ models: [] })], { token: null });
  await client.models();
  assert.equal('Authorization' in calls[0].headers, false);
});

test('a gateway error keeps its code, safe message, field errors and trace id', async () => {
  const { client } = build([failure(422, 'validation_failed', 'Some details are not valid.', { 'input.limit': ['Must be positive.'] })]);
  const error = await rejection(client.recommend({ module: 'fees', user: USER, input: { limit: -1 } }));
  assert.equal(error.code, 'validation_failed');
  assert.equal(error.status, 422);
  assert.equal(error.message, 'Some details are not valid.');
  assert.equal(error.traceId, 'trace-server');
  assert.deepEqual(error.fieldErrors, { 'input.limit': ['Must be positive.'] });
  assert.equal(error.retryable, false);
});

test('throttling carries Retry-After and is retryable', async () => {
  const { client } = build([{ ...failure(429, 'rate_limited', 'Slow down.'), headers: { 'Retry-After': '7' } }]);
  const error = await rejection(client.models());
  assert.equal(error.code, 'rate_limited');
  assert.equal(error.retryAfterSeconds, 7);
  assert.equal(error.retryable, true);
});

test('a code the SDK does not know falls back to the one for the HTTP status', async () => {
  const { client } = build([failure(403, 'brand_new_code', 'Not allowed.')]);
  const error = await rejection(client.models());
  assert.equal(error.code, 'forbidden');
  assert.equal(error.message, 'Not allowed.');
});

test('with no usable code in the body, the HTTP status decides the error code', async () => {
  const expected: Record<number, string> = {
    400: 'invalid_request',
    401: 'unauthenticated',
    403: 'forbidden',
    404: 'not_found',
    409: 'conflict',
    422: 'validation_failed',
    429: 'rate_limited',
    502: 'engine_unavailable',
    503: 'engine_unavailable',
    500: 'internal_error',
  };
  for (const [status, code] of Object.entries(expected)) {
    const { client } = build([{ status: Number(status), body: { success: false, message: '' } }]);
    const error = await rejection(client.models());
    assert.equal(error.code, code, `status ${status}`);
    assert.notEqual(error.message, '', 'an empty gateway message is replaced by a fixed sentence');
  }
});

test('an error status is an error even if the body claims success', async () => {
  const { client } = build([{ status: 500, body: { success: true, message: 'OK', data: { models: [] } } }]);
  const error = await rejection(client.models());
  assert.equal(error.code, 'internal_error');
  assert.equal(error.status, 500);
});

test('an HTML error page becomes a safe sentence and is never echoed', async () => {
  const page = '<html><body>Fatal error in /var/www/app/Secret.php line 42</body></html>';
  const { client } = build([{ status: 502, raw: page }]);
  const error = await rejection(client.models());
  assert.equal(error.code, 'engine_unavailable');
  assert.equal(error.status, 502);
  assert.doesNotMatch(error.message, /Fatal|Secret|var\/www/);
});

test('a 200 that is not the envelope, or has no data, is an invalid response', async () => {
  const notJson = build([{ status: 200, raw: 'ok' }]);
  assert.equal((await rejection(notJson.client.models())).code, 'invalid_response');

  const noData = build([{ status: 200, body: { success: true, message: 'OK', trace_id: 't' } }]);
  assert.equal((await rejection(noData.client.models())).code, 'invalid_response');
});

test('a dropped connection is a network error that names neither the URL nor the token', async () => {
  const { client } = build([new TypeError(`fetch failed for ${ORIGIN}/api with ${TOKEN}`)]);
  const error = await rejection(client.models());
  assert.equal(error.code, 'network_error');
  assert.equal(error.retryable, true);
  assert.ok(!error.message.includes(TOKEN) && !error.message.includes('example.test'));
});

test('a slow answer times out, and a caller abort is reported as aborted', async () => {
  const hang = (async (_input: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      // Like the real fetch: an already-aborted signal rejects at once.
      if (init?.signal?.aborted) reject(new DOMException('aborted', 'AbortError'));
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })) as typeof fetch;

  const slow = createIntelligenceClient({ baseUrl: ORIGIN, product: 'k12', tenantId: 1, token: TOKEN, fetch: hang, timeoutMs: 20 });
  assert.equal((await rejection(slow.models())).code, 'timeout');

  const controller = new AbortController();
  const patient = createIntelligenceClient({ baseUrl: ORIGIN, product: 'k12', tenantId: 1, token: TOKEN, fetch: hang, timeoutMs: 0 });
  const pending = rejection(patient.models({ signal: controller.signal }));
  controller.abort();
  assert.equal((await pending).code, 'aborted');
});

test('the base URL is never defaulted, and an origin outside the allow list never receives the token', async () => {
  const missing = build([ok({})], { baseUrl: '' });
  assert.equal((await rejection(missing.client.models())).code, 'not_configured');
  assert.equal(missing.calls.length, 0);

  const bad = build([ok({})], { baseUrl: 'ftp://files.example.test' });
  assert.equal((await rejection(bad.client.models())).code, 'not_configured');

  const foreign = build([ok({})], { baseUrl: 'https://evil.example.test', allowedOrigins: [ORIGIN] });
  assert.equal((await rejection(foreign.client.models())).code, 'not_configured');
  assert.equal(foreign.calls.length, 0);

  const refused = build([ok({})], { isTrustedOrigin: () => false });
  assert.equal((await rejection(refused.client.models())).code, 'not_configured');
  assert.equal(refused.calls.length, 0);

  const allowed = build([ok({ models: [] })], { baseUrl: `${ORIGIN}/`, allowedOrigins: [`${ORIGIN}/`] });
  await allowed.client.models();
  assert.equal(allowed.calls.length, 1);
});

test('a base URL may be a function, so an environment can decide it per call', async () => {
  let origin = 'https://one.example.test';
  const { client, calls } = build([ok({ models: [] })], { baseUrl: () => origin });
  await client.models();
  origin = 'https://two.example.test';
  await client.models();
  assert.equal(calls[0].url.origin, 'https://one.example.test');
  assert.equal(calls[1].url.origin, 'https://two.example.test');
});

test('startWorkflow sends the Idempotency-Key and reports a replay', async () => {
  const job = { job_id: JOB, kind: 'workflow', status: 'queued', created_at: '2026-12-08T10:00:00Z', updated_at: '2026-12-08T10:00:00Z' };
  const { client, calls } = build([
    { ...ok(job), status: 202 },
    { ...ok(job), status: 202, headers: { 'Idempotent-Replay': 'true' } },
  ]);
  const call = { module: 'engagement', user: USER, idempotencyKey: 'start-2026-12-08-a', input: { workflow_key: 'fee_reminder' } };

  const first = await client.startWorkflow(call);
  const second = await client.startWorkflow(call);

  assert.equal(first.replayed, false);
  assert.equal(second.replayed, true);
  assert.equal(first.data.job_id, JOB);
  assert.equal(calls[0].headers['Idempotency-Key'], 'start-2026-12-08-a');
  assert.equal((calls[0].body as Record<string, unknown>).task_type, 'start_workflow');
});

test('a malformed idempotency key is refused before anything is sent', async () => {
  const { client, calls } = build([ok({})]);
  for (const key of ['short', 'has space in it', 'x'.repeat(129)]) {
    const error = await rejection(client.startWorkflow({ module: 'engagement', user: USER, idempotencyKey: key, input: { goal: 'g' } }));
    assert.equal(error.code, 'validation_failed');
  }
  assert.equal(calls.length, 0);
});

test('job calls refuse a malformed id so nothing odd reaches the URL path', async () => {
  const { client, calls } = build([ok({})]);
  for (const id of ['', 'job_short', '../models', `${JOB}/cancel`, 'JOB_0123456789ABCDEF01234567']) {
    const error = await rejection(client.getJob(id));
    assert.equal(error.code, 'not_found');
  }
  assert.equal(calls.length, 0);
});

test('cancel is a body-less POST and approval carries the decision', async () => {
  const job = { job_id: JOB, kind: 'workflow', status: 'cancelled', created_at: 'x', updated_at: 'x' };
  const { client, calls } = build([ok(job), ok({ ...job, status: 'running' })]);

  await client.cancelJob(JOB);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url.pathname, `/api/intelligence/v1/jobs/${JOB}/cancel`);
  assert.equal(calls[0].body, undefined);
  assert.equal(calls[0].headers['X-Tenant-Id'], '41');

  await client.decideApproval(JOB, { approvalId: 'appr_1', decision: 'approve', comment: 'Fine' });
  assert.equal(calls[1].url.pathname, `/api/intelligence/v1/jobs/${JOB}/approval`);
  assert.deepEqual(calls[1].body, { approval_id: 'appr_1', decision: 'approve', comment: 'Fine' });
});

const jobAt = (status: string) => ok({ job_id: JOB, kind: 'workflow', status, created_at: 'x', updated_at: 'x' });

test('waitForJob polls until the job is terminal and reports each update', async () => {
  const { client, calls } = build([jobAt('queued'), jobAt('running'), jobAt('completed')]);
  const seen: string[] = [];
  const result = await client.waitForJob(JOB, { intervalMs: 1, onUpdate: (job) => seen.push(job.status) });
  assert.equal(result.data.status, 'completed');
  assert.deepEqual(seen, ['queued', 'running', 'completed']);
  assert.equal(calls.length, 3);
});

test('waitForJob stops at awaiting_approval by default, and keeps going when told to', async () => {
  const stops = build([jobAt('running'), jobAt('awaiting_approval')]);
  assert.equal((await stops.client.waitForJob(JOB, { intervalMs: 1 })).data.status, 'awaiting_approval');

  const goes = build([jobAt('awaiting_approval'), jobAt('completed')]);
  const result = await goes.client.waitForJob(JOB, { intervalMs: 1, until: ['completed'] });
  assert.equal(result.data.status, 'completed');
  assert.equal(goes.calls.length, 2);
});

test('waitForJob rides out a retryable failure but not a permanent one', async () => {
  const flaky = build([failure(503, 'engine_unavailable', 'Try later.'), jobAt('completed')]);
  assert.equal((await flaky.client.waitForJob(JOB, { intervalMs: 1 })).data.status, 'completed');

  const gone = build([failure(404, 'not_found', 'That item was not found.')]);
  assert.equal((await rejection(gone.client.waitForJob(JOB, { intervalMs: 1 }))).code, 'not_found');
  assert.equal(gone.calls.length, 1);
});

test('waitForJob gives up at its deadline without touching the job', async () => {
  const { client, calls } = build([jobAt('running')]);
  const error = await rejection(client.waitForJob(JOB, { intervalMs: 5, timeoutMs: 30 }));
  assert.equal(error.code, 'timeout');
  assert.ok(calls.every((call) => call.method === 'GET'));
});

test('every operation in the OpenAPI file has a method on the client, and no more', () => {
  const schema = readFileSync(resolve(here, 'generated/schema.ts'), 'utf8').replace(/\r\n/g, '\n');
  const block = schema.slice(schema.indexOf('export interface operations {'));
  const operationIds = [...block.matchAll(/^    (\w+): \{$/gm)].map((match) => match[1]).sort();

  assert.ok(operationIds.length >= 9, 'expected the contract operations to be found');
  assert.deepEqual(operationIds, Object.keys(OPERATION_METHODS).sort());

  const prototype = IntelligenceClient.prototype as unknown as Record<string, unknown>;
  for (const method of Object.values(OPERATION_METHODS)) {
    assert.equal(typeof prototype[method], 'function', `IntelligenceClient.${method} is missing`);
  }
});

test('the generated types are built from the OpenAPI copy shipped with the package', () => {
  const spec = readFileSync(resolve(here, '../openapi.yaml'), 'utf8');
  const paths = [...spec.matchAll(/^  (\/[^\s:]*):/gm)].map((match) => match[1]);
  assert.ok(paths.includes('/recommend') && paths.includes('/jobs/{job_id}/approval'));
  const schema = readFileSync(resolve(here, 'generated/schema.ts'), 'utf8');
  for (const path of paths) {
    assert.ok(schema.includes(`"${path}"`), `generated schema lacks ${path}; run npm run intelligence:types`);
  }
});
