import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import {
  bearerToken,
  describeGatewayFailure,
  fieldEditModule,
  generateViaGateway,
  isFieldEditGatewayEnabled,
} from './gateway';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function stubFetch(status: number, payload: unknown, headers: Record<string, string> = {}) {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(input),
      headers: { ...(init?.headers as Record<string, string>) },
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : {},
    });
    return new Response(JSON.stringify(payload), { status, headers });
  }) as typeof fetch;
  return calls;
}

const okPayload = {
  success: true,
  message: 'Generated.',
  trace_id: 'trace-1',
  errors: null,
  data: {
    result: { text: 'A better sentence.', structured: null, needs_review: false, is_generated: true },
    confidence: null,
    sources: [],
    model_used: { provider: 'google', model: 'gemini-x' },
    requires_approval: false,
  },
};

function errorPayload(code: string, message: string) {
  return { success: false, message, code, trace_id: 'trace-9', errors: null, data: null };
}

const input = {
  token: 'jwt-abc',
  instituteId: '41',
  userId: '1207',
  baseUrl: 'https://dev.triz.co.in',
  instruction: 'Make it shorter',
  value: 'A long sentence that goes on.',
  context: { fieldType: 'summary' as const, fieldLabel: 'Summary', module: 'Exam Assessment' },
};

test('the flag is off unless it is explicitly switched on', () => {
  assert.equal(isFieldEditGatewayEnabled({}), false);
  assert.equal(isFieldEditGatewayEnabled({ AI_GATEWAY_FIELD_EDIT: '' }), false);
  assert.equal(isFieldEditGatewayEnabled({ AI_GATEWAY_FIELD_EDIT: '0' }), false);
  assert.equal(isFieldEditGatewayEnabled({ AI_GATEWAY_FIELD_EDIT: 'false' }), false);
  for (const on of ['1', 'true', 'TRUE', ' on ', 'yes']) {
    assert.equal(isFieldEditGatewayEnabled({ AI_GATEWAY_FIELD_EDIT: on }), true, on);
  }
});

test('the module becomes a slug the gateway accepts, with a fallback', () => {
  assert.equal(fieldEditModule('Exam Assessment'), 'exam_assessment');
  assert.equal(fieldEditModule('fees'), 'fees');
  assert.equal(fieldEditModule('  Q&A / Notes! '), 'q_a_notes');
  assert.equal(fieldEditModule(undefined), 'field_edit');
  assert.equal(fieldEditModule('x'), 'field_edit');
  assert.equal(fieldEditModule('???'), 'field_edit');
  assert.equal(fieldEditModule('a'.repeat(100)).length, 64);
});

test('only a Bearer header yields a token', () => {
  assert.equal(bearerToken('Bearer abc.def'), 'abc.def');
  assert.equal(bearerToken('bearer abc'), 'abc');
  assert.equal(bearerToken('Basic abc'), null);
  assert.equal(bearerToken('Bearer'), null);
  assert.equal(bearerToken('Bearer a b'), null);
  assert.equal(bearerToken(null), null);
});

test('a field edit is a template-mode generate call for the k12 product and the selected school', async () => {
  const calls = stubFetch(200, okPayload);

  const result = await generateViaGateway(input);

  assert.deepEqual(result, { text: 'A better sentence.', model: 'gemini-x', traceId: result.traceId });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://dev.triz.co.in/api/intelligence/v1/generate');
  assert.equal(calls[0].headers.Authorization, 'Bearer jwt-abc');

  const body = calls[0].body;
  assert.equal(body.tenant_id, '41');
  assert.equal(body.product, 'k12');
  assert.equal(body.module, 'exam_assessment');
  assert.equal(body.task_type, 'generate_text');
  assert.deepEqual(body.user_context, { user_id: '1207', role: 'staff' });

  const inner = body.input as Record<string, unknown>;
  assert.equal(inner.mode, 'template');
  assert.equal(inner.template_key, 'k12.field_edit');
  assert.equal(inner.purpose, 'field_edit:exam_assessment');
  const variables = JSON.stringify(inner.variables);
  assert.match(variables, /A long sentence that goes on\./);
  assert.match(variables, /Make it shorter/);
});

test('the role sent is always staff, whatever the browser claimed', async () => {
  const calls = stubFetch(200, okPayload);
  // The browser can name only institute and user; the type does not even accept a role.
  await generateViaGateway({ ...input, userId: 'admin' });
  assert.equal((calls[0].body.user_context as Record<string, unknown>).role, 'staff');
});

test('an answer without text is a failure, not an empty suggestion', async () => {
  stubFetch(200, { ...okPayload, data: { ...okPayload.data, result: { text: '   ' } } });
  await assert.rejects(generateViaGateway(input), /no content/);

  stubFetch(200, { ...okPayload, data: { ...okPayload.data, result: {} } });
  await assert.rejects(generateViaGateway(input), /no content/);
});

test('a missing model name is null, not a guess', async () => {
  stubFetch(200, { ...okPayload, data: { ...okPayload.data, model_used: null } });
  assert.equal((await generateViaGateway(input)).model, null);
});

test('a base URL that is not trusted never receives the token', async () => {
  const calls = stubFetch(200, okPayload);
  await assert.rejects(generateViaGateway({ ...input, baseUrl: 'https://attacker.example.net' }));
  assert.equal(calls.length, 0);
});

async function failureFor(status: number, code: string, message: string, headers: Record<string, string> = {}) {
  stubFetch(status, errorPayload(code, message), headers);
  const error = await generateViaGateway(input).then(
    () => null,
    (caught: unknown) => caught,
  );
  return describeGatewayFailure(error);
}

test('a quota answer keeps the browser contract: 429, the old code and Retry-After', async () => {
  const failure = await failureFor(429, 'quota_exceeded', 'The usage quota for this tenant has been reached.', { 'Retry-After': '42' });

  assert.ok(failure);
  assert.equal(failure.status, 429);
  assert.equal(failure.body.code, 'AI_QUOTA_EXCEEDED');
  assert.equal(failure.body.retryAfterSeconds, 42);
  assert.equal(failure.headers?.['Retry-After'], '42');
  assert.equal(failure.body.traceId, 'trace-9');
});

test('a school policy refusal reaches the person with the policy\'s own words', async () => {
  const failure = await failureFor(403, 'forbidden', 'AI generation is paused for this school.');

  assert.ok(failure);
  assert.equal(failure.status, 403);
  assert.equal(failure.body.error, 'AI generation is paused for this school.');
  assert.equal(failure.body.code, 'AI_FIELD_EDIT_FORBIDDEN');
});

test('an expired session is a 401 with the old unauthenticated code', async () => {
  const failure = await failureFor(401, 'unauthenticated', 'Sign in.');

  assert.ok(failure);
  assert.equal(failure.status, 401);
  assert.equal(failure.body.code, 'AI_FIELD_EDIT_UNAUTHENTICATED');
});

test('a validation answer is a 422 carrying the gateway\'s safe sentence', async () => {
  const failure = await failureFor(422, 'validation_failed', 'This request could not be generated safely.');

  assert.ok(failure);
  assert.equal(failure.status, 422);
  assert.equal(failure.body.error, 'This request could not be generated safely.');
});

test('an unavailable provider or engine is a 502 and never echoes provider text', async () => {
  for (const [status, code] of [[502, 'provider_unavailable'], [502, 'engine_unavailable'], [503, 'engine_unavailable']] as const) {
    const failure = await failureFor(status, code, 'The AI provider could not answer.');
    assert.ok(failure, code);
    assert.equal(failure.status, 502, code);
    assert.equal(failure.body.code, 'AI_FIELD_EDIT_FAILED');
    assert.equal('detail' in failure.body, false, 'the old route echoed the provider message in detail; the gateway path does not');
  }
});

test('a tenant mismatch is refused, not retried', async () => {
  const failure = await failureFor(403, 'tenant_mismatch', 'This request is not allowed for the selected school.');

  assert.ok(failure);
  assert.equal(failure.status, 403);
});

test('an error that is not the gateway\'s is left for the route to handle', () => {
  assert.equal(describeGatewayFailure(new Error('The AI runtime returned no content.')), null);
  assert.equal(describeGatewayFailure('boom'), null);
  assert.equal(describeGatewayFailure(undefined), null);
});
