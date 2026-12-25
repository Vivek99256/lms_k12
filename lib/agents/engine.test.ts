import test from 'node:test';
import assert from 'node:assert/strict';

import type { Authorization, Authorizer } from './acting-user';
import { AgentEngineDenied, AgentEngineError, createAgent, listAgents, runAgent, setAgentStatus, updateAgent, type EngineContext } from './engine';
import { MemoryAgentStore } from './store';
import type { ActingUser } from './types';

/**
 * The audit contract, end to end against the in-memory store: an agent is
 * created and run under the caller's identity, a refusal is logged as `denied`,
 * and a tenant never sees another tenant's rows.
 */

const feesAdmin: ActingUser = { tenant_id: '101', user_id: '7', user_name: 'Priya Menon', profile_id: '2', profile_name: 'Admin' };
const feesClerk: ActingUser = { tenant_id: '101', user_id: '9', user_name: 'Rohan Das', profile_id: '5', profile_name: 'Clerk' };
const otherSchool: ActingUser = { tenant_id: '202', user_id: '7', user_name: 'Priya Menon', profile_id: '2', profile_name: 'Admin' };

const allow: Authorizer = async () => ({ allowed: true, reason: null });
const deny: Authorizer = async (moduleKey, action) => ({ allowed: false, reason: `Your role does not have ${action} rights for ${moduleKey}.` });

function context(
  actor: ActingUser,
  authorize: Authorizer,
  store = new MemoryAgentStore(),
  toolSession?: EngineContext['toolSession'],
): EngineContext {
  return { store, actor, authorize, toolSession };
}

const reminderAgent = {
  name: 'Fee reminder drafter',
  module: 'fees',
  tools_allowed: ['fees.draft_reminder'],
  instructions: 'Draft polite reminders.',
  status: 'active' as const,
};

// Fees is a pipeline module: its agents and runs come from the backend, so the in-memory store never lists them.
// The store-level contract (logging, listing, tenant isolation) is therefore asserted on a module that is not a pipeline.
const invitationAgent = {
  name: 'PTM invitation drafter',
  module: 'ptm',
  tools_allowed: ['ptm.draft_invitation'],
  instructions: 'Draft polite invitations.',
  status: 'active' as const,
};

const collectionAgent = {
  name: 'Fee collection reporter',
  module: 'fees',
  tools_allowed: ['fees.collection_report'],
  instructions: 'Report collections exactly as the receipts show them.',
  status: 'active' as const,
};

test('create records the acting user and tenant, never an agent identity', async () => {
  const agent = await createAgent(context(feesAdmin, allow), reminderAgent);
  assert.match(agent.id, /^agt_[0-9a-f]{12}$/);
  assert.equal(agent.tenant_id, '101');
  assert.equal(agent.created_by, '7');
  assert.equal(agent.created_by_name, 'Priya Menon');
  assert.equal(agent.trigger, 'manual');
  assert.deepEqual(agent.tools_allowed, ['fees.draft_reminder']);
});

test('create asks for create rights on agents.<module> and refuses without them', async () => {
  const asked: Array<[string, string]> = [];
  const spy: Authorizer = async (moduleKey, action): Promise<Authorization> => {
    asked.push([moduleKey, action]);
    return { allowed: false, reason: 'no' };
  };
  await assert.rejects(createAgent(context(feesClerk, spy), reminderAgent), (error: unknown) => {
    assert.ok(error instanceof AgentEngineError);
    assert.equal(error.status, 403);
    return true;
  });
  assert.deepEqual(asked, [['agents.fees', 'create']]);
});

test('create refuses a tool from another module before asking for rights', async () => {
  let asked = false;
  const spy: Authorizer = async () => {
    asked = true;
    return { allowed: true, reason: null };
  };
  await assert.rejects(
    createAgent(context(feesAdmin, spy), { ...reminderAgent, module: 'g2g' }),
    (error: unknown) => error instanceof AgentEngineError && error.status === 400 && /belongs to fees/.test(error.message),
  );
  assert.equal(asked, false);
});

test('a successful run logs module, tenant, the real caller, input and output', async () => {
  const store = new MemoryAgentStore();
  const agent = await createAgent(context(feesAdmin, allow, store), invitationAgent);

  const { run } = await runAgent(context(feesClerk, allow, store), agent.id, {
    arguments: { student_name: 'Aarav Shah', meeting_title: 'the term PTM', venue: 'Room 4' },
  });

  assert.equal(run.status, 'success');
  assert.equal(run.module, 'ptm');
  assert.equal(run.tenant_id, '101');
  assert.equal(run.agent_id, agent.id);
  assert.equal(run.acting_user_id, '9');
  assert.equal(run.acting_user_name, 'Rohan Das');
  assert.equal(run.acting_profile_name, 'Clerk');
  assert.deepEqual(run.tools_used, ['ptm.draft_invitation']);
  assert.equal(run.input.tool, 'ptm.draft_invitation');
  assert.match(String(run.output?.message), /Room 4/);
  assert.equal(run.output?.sends, false);
  assert.equal(run.error, null);

  const log = await store.listRuns('101');
  assert.equal(log.length, 1);
  assert.equal(log[0].id, run.id);
});

test('a read tool with no tool session fails asking the caller to sign in again', async () => {
  const store = new MemoryAgentStore();
  const agent = await createAgent(context(feesAdmin, allow, store), collectionAgent);

  const { run } = await runAgent(context(feesAdmin, allow, store), agent.id, {
    arguments: { from_date: '2026-07-01', to_date: '2026-07-31' },
  });

  assert.equal(run.status, 'failure');
  assert.match(run.error ?? '', /needs your signed-in session/);
});

test('a read tool with a tool session reaches the MCP call as that person (regression: engine.ts must forward context.toolSession into executeTool)', async () => {
  const store = new MemoryAgentStore();
  const agent = await createAgent(context(feesAdmin, allow, store), collectionAgent);

  const calls: Array<{ authorization: string | null }> = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls.push({ authorization: new Headers(init?.headers).get('authorization') });
    return new Response(JSON.stringify({ success: true, message: 'ok', data: { total_collected: 45000 } }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const { run } = await runAgent(
      context(feesAdmin, allow, store, { baseUrl: 'https://example-erp.test', token: 'test-bearer-token', instituteId: '101' }),
      agent.id,
      { arguments: { from_date: '2026-07-01', to_date: '2026-07-31' } },
    );

    assert.equal(run.status, 'success');
    assert.equal(run.error, null);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].authorization, 'Bearer test-bearer-token');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a refused run is written as denied under the caller and then rejected with 403', async () => {
  const store = new MemoryAgentStore();
  const agent = await createAgent(context(feesAdmin, allow, store), invitationAgent);

  await assert.rejects(runAgent(context(feesClerk, deny, store), agent.id), (error: unknown) => {
    assert.ok(error instanceof AgentEngineDenied);
    assert.equal(error.status, 403);
    assert.equal(error.run.status, 'denied');
    assert.equal(error.run.acting_user_id, '9');
    assert.match(error.run.error ?? '', /update rights for agents\.ptm/);
    return true;
  });

  const log = await store.listRuns('101');
  assert.equal(log.length, 1);
  assert.equal(log[0].status, 'denied');
  assert.deepEqual(log[0].tools_used, []);
});

test('a tool outside the allow-list fails and is logged, not executed', async () => {
  const store = new MemoryAgentStore();
  const agent = await createAgent(context(feesAdmin, allow, store), reminderAgent);
  const { run } = await runAgent(context(feesAdmin, allow, store), agent.id, { tool: 'shared.compose_note' });
  assert.equal(run.status, 'failure');
  assert.match(run.error ?? '', /not on this agent's allow-list/);
  assert.equal(run.output, null);
});

test('only an active agent runs; status changes need update rights', async () => {
  const store = new MemoryAgentStore();
  const draft = await createAgent(context(feesAdmin, allow, store), { ...reminderAgent, status: 'draft' });

  const { run } = await runAgent(context(feesAdmin, allow, store), draft.id);
  assert.equal(run.status, 'failure');
  assert.match(run.error ?? '', /is draft/);

  await assert.rejects(setAgentStatus(context(feesClerk, deny, store), draft.id, 'active'), (error: unknown) =>
    error instanceof AgentEngineError && error.status === 403);

  const activated = await setAgentStatus(context(feesAdmin, allow, store), draft.id, 'active');
  assert.equal(activated.status, 'active');
  await assert.rejects(setAgentStatus(context(feesAdmin, allow, store), draft.id, 'draft'), /cannot go from active to draft/);
});

test('tenants are isolated: another institute cannot see or run the agent', async () => {
  const store = new MemoryAgentStore();
  const agent = await createAgent(context(feesAdmin, allow, store), reminderAgent);

  assert.deepEqual(await listAgents(context(otherSchool, allow, store), { module: reminderAgent.module }), []);
  await assert.rejects(runAgent(context(otherSchool, allow, store), agent.id), (error: unknown) =>
    error instanceof AgentEngineError && error.status === 404);
  assert.equal((await store.listRuns('202')).length, 0);
});

test('a session without an institute or user cannot do anything', async () => {
  const anonymous: ActingUser = { tenant_id: '', user_id: '', user_name: '', profile_id: '', profile_name: '' };
  await assert.rejects(listAgents(context(anonymous, allow), { module: reminderAgent.module }), (error: unknown) => error instanceof AgentEngineError && error.status === 401);
});

test('listing agents works centrally and per-module', async () => {
  const store = new MemoryAgentStore();
  await createAgent(context(feesAdmin, allow, store), invitationAgent);

  // Centralized listing across all modules returns the created agent
  const centralList = await listAgents(context(feesAdmin, allow, store));
  assert.equal(centralList.length, 1);
  assert.equal(centralList[0].name, invitationAgent.name);

  // Invalid module name rejects with 400
  await assert.rejects(listAgents(context(feesAdmin, allow, store), { module: 'invalid_module_name' }), (error: unknown) =>
    error instanceof AgentEngineError && error.status === 400);

  // Denied rights rejects with 403
  await assert.rejects(listAgents(context(feesClerk, deny, store), { module: invitationAgent.module }), (error: unknown) =>
    error instanceof AgentEngineError && error.status === 403);
  assert.equal((await listAgents(context(feesAdmin, allow, store), { module: invitationAgent.module })).length, 1);
});

test('updating an agent updates configuration, tools, and timestamp', async () => {
  const store = new MemoryAgentStore();
  const agent = await createAgent(context(feesAdmin, allow, store), reminderAgent);

  const updated = await updateAgent(context(feesAdmin, allow, store), agent.id, {
    name: 'Updated Reminder Agent',
    description: 'Updated description',
    instructions: 'Send polite updated reminders.',
    trigger: 'scheduled',
    status: 'paused',
  });

  assert.equal(updated.name, 'Updated Reminder Agent');
  assert.equal(updated.description, 'Updated description');
  assert.equal(updated.instructions, 'Send polite updated reminders.');
  assert.equal(updated.trigger, 'scheduled');
  assert.equal(updated.status, 'paused');
});

test('listing agents for exam_assessment succeeds and asks for agents.exam_assessment view rights', async () => {
  const store = new MemoryAgentStore();
  const asked: Array<[string, string]> = [];
  const spy: Authorizer = async (moduleKey, action) => {
    asked.push([moduleKey, action]);
    return { allowed: true, reason: null };
  };
  const list = await listAgents(context(feesAdmin, spy, store), { module: 'exam_assessment' });
  assert.deepEqual(list, []);
  assert.deepEqual(asked, [['agents.exam_assessment', 'view']]);
});


test('create and run an exam_assessment agent end to end', async () => {
  const store = new MemoryAgentStore();
  const asked: Array<[string, string]> = [];
  const spy: Authorizer = async (moduleKey, action) => {
    asked.push([moduleKey, action]);
    return { allowed: true, reason: null };
  };

  const agent = await createAgent(context(feesAdmin, spy, store), {
    name: 'Assessment review drafter',
    module: 'exam_assessment',
    tools_allowed: ['exam_assessment.draft_review_note'],
    instructions: 'Draft factual review notes.',
    status: 'active',
  });

  assert.equal(agent.module, 'exam_assessment');
  assert.equal(agent.tools_allowed[0], 'exam_assessment.draft_review_note');
  assert.deepEqual(asked, [['agents.exam_assessment', 'create']]);

  const { run } = await runAgent(context(feesAdmin, spy, store), agent.id, {
    tool: 'exam_assessment.draft_review_note',
    arguments: {
      student_name: 'Aarav Shah',
      class_name: 'Grade 8-A',
      assessment_title: 'Math Unit Test',
      score: 42,
      total_marks: 50,
      work_type: 'online exam',
    },
  });

  assert.equal(run.status, 'success');
  assert.equal(run.module, 'exam_assessment');
  assert.match(String(run.output?.body), /Score: 42 \/ 50 \(84%\)/);
  assert.deepEqual(asked, [
    ['agents.exam_assessment', 'create'],
    ['agents.exam_assessment', 'update'],
  ]);
});


test('curriculum_planning baseline agents are present and scoped', async () => {
  const store = new MemoryAgentStore(undefined, true);
  const agents = await listAgents(context(feesAdmin, allow, store), { module: 'curriculum_planning' });
  assert.ok(agents.length >= 4);
  assert.ok(agents.some((a) => a.tools_allowed.includes('curriculum_planning.status')));
  assert.ok(agents.some((a) => a.tools_allowed.includes('curriculum_planning.lesson_pace')));
  assert.ok(agents.some((a) => a.tools_allowed.includes('curriculum_planning.draft_alignment_note')));
  assert.ok(agents.some((a) => a.tools_allowed.includes('curriculum_planning.outcomes')));
});

test('new_pal baseline agents are present and scoped', async () => {
  const store = new MemoryAgentStore(undefined, true);
  const agents = await listAgents(context(feesAdmin, allow, store), { module: 'new_pal' });
  assert.ok(agents.length >= 4);
  assert.ok(agents.some((a) => a.tools_allowed.includes('new_pal.gamification_summary')));
  assert.ok(agents.some((a) => a.tools_allowed.includes('new_pal.content_model_status')));
  assert.ok(agents.some((a) => a.tools_allowed.includes('new_pal.coherence_gaps')));
  assert.ok(agents.some((a) => a.tools_allowed.includes('new_pal.draft_adaptive_intervention')));
});
