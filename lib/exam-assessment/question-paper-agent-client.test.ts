import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
  PaperAgentError,
  createQuestionPaper,
  getQuestionPaperPool,
  getQuestionPaperRuns,
  previewQuestionPaper,
} from './question-paper-agent-client';

const realFetch = globalThis.fetch;
const context = { token: 'abc.def.ghi', instituteId: 61 };

type Call = { url: string; init: RequestInit };
function stubFetch(respond: (call: Call) => { status?: number; body: unknown }): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const call = { url: String(url), init };
    calls.push(call);
    const { status = 200, body } = respond(call);
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('question paper agent client', () => {
  it('refuses to send anything when no school is selected (never falls back to a default school)', async () => {
    const calls = stubFetch(() => ({ body: {} }));

    await assert.rejects(getQuestionPaperPool({ token: 'abc', instituteId: null }, 1), PaperAgentError);
    await assert.rejects(getQuestionPaperPool({ token: 'abc', instituteId: '  ' }, 1), /No school is selected/);
    assert.equal(calls.length, 0);
  });

  it('refuses to send anything without a session token', async () => {
    const calls = stubFetch(() => ({ body: {} }));

    await assert.rejects(previewQuestionPaper({ token: null, instituteId: 1 }, { chapter_id: 1, question_ids: [1] }), /Sign in again/);
    assert.equal(calls.length, 0);
  });

  it('reads the pool for the chapter with the school header and the bearer token', async () => {
    const calls = stubFetch(() => ({ body: { success: true, data: { pool: { ready: true, valid_questions: 100, questions: [] } } } }));

    const pool = await getQuestionPaperPool(context, 8610);

    assert.equal(pool.valid_questions, 100);
    assert.match(calls[0].url, /action=question-paper-pool&chapter_id=8610$/);
    const headers = calls[0].init.headers as Record<string, string>;
    assert.equal(headers['X-MCP-Institute-Id'], '61');
    assert.equal(headers.Authorization, 'Bearer abc.def.ghi');
  });

  it('sends a preview with mode preview, and a create with mode create and the confirmation token', async () => {
    const calls = stubFetch(() => ({ body: { success: true, data: { report: { pipeline_status: 'x' } } } }));
    const selection = { chapter_id: 8610, question_ids: [3, 1, 2], paper_name: 'Unit test' };

    await previewQuestionPaper(context, selection);
    await createQuestionPaper(context, selection, 'tok-123');

    const preview = JSON.parse(String(calls[0].init.body));
    const create = JSON.parse(String(calls[1].init.body));
    assert.equal(preview.mode, 'preview');
    assert.equal(preview.confirmation_token, undefined);
    assert.equal(create.mode, 'create');
    assert.equal(create.confirmation_token, 'tok-123');
    assert.deepEqual(create.question_ids, [3, 1, 2]);
  });

  it("raises the gate's own reason and number when the agents refuse a selection", async () => {
    stubFetch(() => ({
      status: 422,
      body: {
        success: false,
        message: 'The question paper pipeline failed at a validation gate.',
        errors: { failed_at_gate: 2, error: '1 selected question(s) are not valid questions of this chapter and school, so nothing was created.' },
      },
    }));

    await assert.rejects(previewQuestionPaper(context, { chapter_id: 8610, question_ids: [999] }), (err: unknown) => {
      assert.ok(err instanceof PaperAgentError);
      assert.equal(err.failedAtGate, 2);
      assert.match(err.message, /not valid questions of this chapter/);
      return true;
    });
  });

  it('falls back to the envelope message when the refusal carries no gate', async () => {
    stubFetch(() => ({ status: 403, body: { success: false, message: 'Question papers are made by staff, and your login is a student login.', errors: null } }));

    await assert.rejects(getQuestionPaperPool(context, 1), (err: unknown) => {
      assert.ok(err instanceof PaperAgentError);
      assert.equal(err.failedAtGate, null);
      assert.match(err.message, /made by staff/);
      return true;
    });
  });
  it('sends the run id of the preview with the create, so both belong to one tracked request', async () => {
    const calls = stubFetch(() => ({ body: { success: true, data: { report: { run_id: 'qp_01ABCDEFGHJKMNPQ' } } } }));

    await createQuestionPaper(context, { chapter_id: 8610, question_ids: [1] }, 'tok', 'qp_01ABCDEFGHJKMNPQ');
    await createQuestionPaper(context, { chapter_id: 8610, question_ids: [1] }, 'tok');

    assert.equal(JSON.parse(String(calls[0].init.body)).run_id, 'qp_01ABCDEFGHJKMNPQ');
    assert.equal('run_id' in JSON.parse(String(calls[1].init.body)), false);
  });

  it('reads the question paper runs, optionally one run with its selected questions', async () => {
    const calls = stubFetch(() => ({ body: { success: true, data: { runs: [{ run_id: 'qp_01ABCDEFGHJKMNPQ', state: 'awaiting_confirmation' }], server_time: '2026-12-02T12:00:00+05:30' } } }));

    const all = await getQuestionPaperRuns(context, { limit: 5 });
    await getQuestionPaperRuns(context, { runId: 'qp_01ABCDEFGHJKMNPQ' });

    assert.equal(all.runs[0].state, 'awaiting_confirmation');
    assert.match(calls[0].url, /action=question-paper-runs&limit=5$/);
    assert.match(calls[1].url, /limit=15&run_id=qp_01ABCDEFGHJKMNPQ$/);
    assert.equal((calls[0].init.headers as Record<string, string>)['X-MCP-Institute-Id'], '61');
  });

  it('will not read the runs without a school either', async () => {
    const calls = stubFetch(() => ({ body: {} }));

    await assert.rejects(getQuestionPaperRuns({ token: 'abc', instituteId: undefined }), /No school is selected/);
    assert.equal(calls.length, 0);
  });
});
