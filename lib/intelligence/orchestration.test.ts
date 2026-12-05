import assert from "node:assert/strict";
import { test } from "node:test";

import { askUiChunks } from "./ask-stream";
import {
  applyOrchestrationEvent,
  emptyOrchestration,
  settleOrchestration,
  taskCounts,
  type OrchestrationEvent,
  type OrchestrationView,
} from "./orchestration";
import { orchestrationOf, toPanelMessage, type AskUIMessage } from "./ui-messages";

/** The exact event payloads Laravel's WorkflowOrchestrator / GoalOrchestrator emit. */
const E = {
  planned: { event: "orchestration.goal.planned", run_reference: "R1", intent: "fees and attendance", source: "llm", tasks: [
    { task_id: "t1", agent_key: "fees", depends_on: [], reason: "arrears" },
    { task_id: "t2", agent_key: "attendance", depends_on: ["t1"], reason: "trend" },
  ] },
  started: { event: "orchestration.started", run_reference: "R1", task_count: 2, knowledge_graph_used: false },
  wave1: { event: "orchestration.wave.started", wave: 1, task_ids: ["t1"], parallel: false },
  t1Start: { event: "orchestration.task.started", task_id: "t1", agent_key: "fees", wave: 1 },
  t1Fail1: { event: "orchestration.task.attempt_failed", task_id: "t1", attempt: 1, status: "failed", error: "db down", duration_ms: 5 },
  t1Done: { event: "orchestration.task.completed", task_id: "t1", agent_key: "fees", status: "completed", summary: "3 defaulters" },
  wave1Done: { event: "orchestration.wave.completed", wave: 1, task_ids: ["t1"] },
  handoff: { event: "orchestration.handoff", from_task_id: "t1", from_agent: "fees", to_task_id: "t2", to_agent: "attendance", summary: "3 defaulters" },
  t2Fail: { event: "orchestration.task.failed", task_id: "t2", agent_key: "attendance", status: "failed", error: "boom" },
  completed: { event: "orchestration.completed", run_reference: "R1", status: "partial", summary: "1 of 2 done", duration_ms: 900 },
};

function fold(events: OrchestrationEvent[]): OrchestrationView {
  let at = 1000;

  return events.reduce((view, e) => applyOrchestrationEvent(view, e, (at += 10)), emptyOrchestration());
}

test("a plan creates tasks with their dependencies and reasons", () => {
  const view = fold([E.planned]);

  assert.deepEqual(view.tasks.map((t) => [t.taskId, t.agentKey, t.dependsOn]), [["t1", "fees", []], ["t2", "attendance", ["t1"]]]);
  assert.equal(view.intent, "fees and attendance");
  assert.equal(view.tasks[1].reason, "trend");
});

test("status, retries, handoffs, checkpoints and the final state come only from events", () => {
  const view = fold([E.planned, E.started, E.wave1, E.t1Start, E.t1Fail1, E.t1Done, E.wave1Done, E.handoff, E.t2Fail, E.completed]);
  const t1 = view.tasks[0];

  assert.equal(t1.status, "completed");
  assert.equal(t1.attemptLog.length, 1);
  assert.equal(t1.attemptLog[0].error, "db down");
  assert.ok((t1.durationMs ?? 0) > 0);
  assert.equal(view.tasks[1].status, "failed");
  assert.equal(view.tasks[1].error, "boom");
  assert.deepEqual(view.handoffs.map((h) => [h.from, h.to, h.summary]), [["t1", "t2", "3 defaulters"]]);
  assert.equal(view.checkpoints, 1);
  assert.equal(view.waves[0].done, true);
  assert.equal(view.status, "partial");
  assert.equal(view.resumable, true, "a partial run can be resumed");
  assert.deepEqual(taskCounts(view), { total: 2, done: 1, failed: 1, active: 0, waiting: 0 });
});

test("a failed attempt shows the task as retrying until it settles", () => {
  const mid = fold([E.planned, E.t1Start, E.t1Fail1]);

  assert.equal(mid.tasks[0].status, "retrying");
  assert.equal(mid.timeline.at(-1)?.tone, "warn");
});

test("a parallel wave is reported as parallel", () => {
  const view = fold([{ event: "orchestration.wave.started", wave: 2, task_ids: ["a", "b"], parallel: true }]);

  assert.equal(view.waves[0].parallel, true);
  assert.equal(view.tasks.length, 2);
});

test("a goal that stops to ask a person is awaiting input and resumable", () => {
  const view = fold([E.planned, { event: "orchestration.goal.finished", run_reference: "R1", goal_status: "awaiting_input", answer: "partial", question: "Which class?", iterations: 1 }]);

  assert.equal(view.status, "awaiting_input");
  assert.equal(view.question, "Which class?");
  assert.equal(view.resumable, true);
});

test("delegation and goal decisions are recorded", () => {
  const view = fold([
    E.planned,
    { event: "orchestration.delegation", from_task_id: "t1", task_id: "deleg_1_x", agent_key: "x", reason: "need trend" },
    { event: "orchestration.goal.decision", iteration: 1, decision: "replan", reason: "gap", source: "llm", new_tasks: ["x"] },
  ]);

  assert.equal(view.tasks.find((t) => t.taskId === "deleg_1_x")?.origin, "delegation");
  assert.deepEqual(view.decisions, [{ iteration: 1, decision: "replan", reason: "gap" }]);
});

test("an unknown event changes nothing", () => {
  const before = fold([E.planned]);

  assert.equal(applyOrchestrationEvent(before, { event: "orchestration.something_new" }), before);
});

test("the persisted record wins over the stream, and carries usage", () => {
  const streamed = fold([E.planned, E.t1Start]);
  const settled = settleOrchestration(streamed, {
    mode: "run", run_reference: "R1", status: "completed", resumable: false, duration_ms: 500,
    tasks: [{ task_id: "t1", agent_key: "fees", status: "completed", attempts: 2, duration_ms: 40 }],
    usage: { input_tokens: 10, output_tokens: 5, estimated_cost_usd: null, calls: 2 },
  });

  assert.equal(settled?.tasks[0].status, "completed");
  assert.equal(settled?.tasks[0].attempts, 2);
  assert.equal(settled?.status, "completed");
  assert.deepEqual(settled?.usage, { inputTokens: 10, outputTokens: 5, costUsd: null, calls: 2 });
  assert.equal(settled?.settled, true);
});

test("a ticket-mode payload has no live view and is left alone", () => {
  assert.equal(settleOrchestration(null, { mode: "ticket" }), null);
});

// ----------------------------------------------------------------------------------------------- transport

function sse(events: Array<[string, unknown]>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();

  return new ReadableStream({
    start(c) {
      for (const [n, d] of events) c.enqueue(enc.encode(`event: ${n}\ndata: ${JSON.stringify(d)}\n\n`));
      c.close();
    },
  });
}

test("orchestration SSE frames become one live data part, settled by the final record", async () => {
  const done = {
    conversation: { id: 1, reference: "C", turn_id: 1, turn: 1 }, question: "q", intent: { key: "k", label: "l", confidence: 1, slots: {} },
    answer: { headline: "h", sections: [], actions: [], follow_ups: [] }, trace: [], ladder: [], stage_counts: {}, lifecycle_trace: [], lifecycle_stage_counts: {}, links: {}, duration_ms: 1,
    orchestration: { mode: "run", run_reference: "R1", status: "partial", resumable: true, tasks: [{ task_id: "t1", agent_key: "fees", status: "completed" }] },
  };
  const chunks: Array<Record<string, unknown>> = [];

  for await (const c of askUiChunks(sse([
    ["orchestration", E.planned], ["orchestration", E.t1Start], ["orchestration", E.t1Done], ["done", done],
  ]))) chunks.push(c as unknown as Record<string, unknown>);

  const parts = chunks.filter((c) => c.type === "data-orchestration");

  assert.equal(parts.length, 4, "three events plus the settled record");
  assert.ok(parts.every((p) => p.id === "orchestration"), "one id, so each replaces the last");
  assert.equal((parts[2].data as OrchestrationView).tasks[0].status, "completed");

  const last = parts[3].data as OrchestrationView;

  assert.equal(last.settled, true);
  assert.equal(last.resumable, true);
  assert.ok(chunks.findIndex((c) => c.type === "data-orchestration") < chunks.findIndex((c) => c.type === "data-ask"));
});

test("a malformed or nameless orchestration frame is dropped, the turn survives", async () => {
  const chunks: Array<Record<string, unknown>> = [];

  for await (const c of askUiChunks(sse([["orchestration", { nothing: true }], ["error", { message: "x" }]]))) chunks.push(c as unknown as Record<string, unknown>);

  assert.equal(chunks.filter((c) => c.type === "data-orchestration").length, 0);
  assert.ok(chunks.some((c) => c.type === "error"));
});

test("the panel message carries the orchestration view of its own turn", () => {
  const view = fold([E.planned]);
  const message = { id: "m", role: "assistant", parts: [{ type: "data-orchestration", id: "orchestration", data: view }] } as unknown as AskUIMessage;

  assert.equal(orchestrationOf(message), view);
  assert.equal(toPanelMessage(message).orchestration, view);
  assert.equal(toPanelMessage({ id: "n", role: "assistant", parts: [] } as unknown as AskUIMessage).orchestration, null);
});
