import assert from "node:assert/strict";
import { test } from "node:test";

import { approvalWaits, awaitingApproval, kindLabel, pendingApprovals, pilotPhase, type DevApproval } from "./dev-pilot";

const ID = "commit-0123456789abcdef";
const WAIT = `Awaiting human approval [${ID}] (commit): Commit 1 file to dev-pilot/x`;

const approval = (over: Partial<DevApproval> = {}): DevApproval => ({
  id: ID, kind: "commit", summary: "s", details: {}, status: "pending", requested_at: null, decided_by: null, decided_at: null, note: null, ...over,
});

const run = (status: string, tasks: Array<Record<string, unknown>>) => ({ status, tasks });

test("awaitingApproval reads the backend's approval-wait message, and nothing else", () => {
  assert.deepEqual(awaitingApproval(WAIT), { id: ID, kind: "commit", summary: "Commit 1 file to dev-pilot/x" });
  assert.equal(awaitingApproval("The agent run failed (reference 6)."), null);
  assert.equal(awaitingApproval("Awaiting human approval [bad id] (commit): x"), null);
  assert.equal(awaitingApproval(undefined), null);
  assert.equal(awaitingApproval(null), null);
});

test("approvalWaits finds only failed tasks that are waiting for a person", () => {
  const waits = approvalWaits(run("partial", [
    { task_id: "code", status: "completed", error: null },
    { task_id: "github", status: "failed", error: WAIT },
    { task_id: "test", status: "failed", error: "Tests crashed" },
  ]));
  assert.deepEqual(waits.map((w) => [w.taskId, w.id]), [["github", ID]]);
  assert.deepEqual(approvalWaits(null), []);
});

test("approvalWaits accepts the backend's tasks-keyed-by-id shape", () => {
  const waits = approvalWaits({ status: "partial", tasks: { github: { task_id: "github", status: "failed", error: WAIT }, code: { task_id: "code", status: "completed" } } });
  assert.deepEqual(waits.map((w) => w.taskId), ["github"]);
});

test("pendingApprovals and kindLabel", () => {
  assert.equal(pendingApprovals([approval(), approval({ id: "x", status: "approved" })]).length, 1);
  assert.deepEqual(pendingApprovals(undefined), []);
  assert.equal(kindLabel("pull_request"), "Open a pull request");
  assert.equal(kindLabel("odd_kind"), "odd kind");
});

test("pilotPhase: a pending approval means a person must decide", () => {
  const r = run("partial", [{ task_id: "github", status: "failed", error: WAIT }]);
  assert.equal(pilotPhase(r, [approval()]), "needs_approval");
});

test("pilotPhase: once approved, the run is ready to resume; after rejection it is a plain failure", () => {
  const r = run("partial", [{ task_id: "github", status: "failed", error: WAIT }]);
  assert.equal(pilotPhase(r, [approval({ status: "approved" })]), "ready_to_resume");
  // A rejection is a decision too: continuing lets the run end, with the backend's own "a person rejected this" message.
  assert.equal(pilotPhase(r, [approval({ status: "rejected" })]), "ready_to_resume");
  const real = run("failed", [{ task_id: "test", status: "failed", error: "boom" }]);
  assert.equal(pilotPhase(real, []), "failed");
});

test("pilotPhase: idle, running, done", () => {
  assert.equal(pilotPhase(null, []), "idle");
  assert.equal(pilotPhase(run("running", []), []), "running");
  assert.equal(pilotPhase(run("completed", []), [approval({ status: "approved" })]), "done");
});

import { applyOrchestrationEvent, emptyOrchestration, orchestrationFromRun, taskCounts } from "./orchestration";

test("a task paused on an approval is drawn as waiting for a person, not as a failure", () => {
  const view = orchestrationFromRun({
    run_reference: "R", status: "partial",
    tasks: {
      code: { task_id: "code", agent_key: "dev_code_development", status: "completed" },
      github: { task_id: "github", agent_key: "dev_github_integration", status: "failed", error: WAIT },
      test: { task_id: "test", agent_key: "dev_testing", status: "failed", error: "Tests crashed" },
    },
  });
  const byId = Object.fromEntries(view.tasks.map((t) => [t.taskId, t]));
  assert.equal(byId.github.approval?.id, ID);
  assert.equal(byId.test.approval, null);
  assert.equal(byId.code.approval, null);
  assert.equal(taskCounts(view).failed, 1, "only the real failure counts as failed");
});

test("the backend's awaiting_approval status is a pause everywhere: tasks, run, counts and phase", () => {
  const r = { status: "awaiting_approval", run_reference: "R", tasks: {
    code: { task_id: "code", agent_key: "dev_code_development", status: "completed" },
    github: { task_id: "github", agent_key: "dev_github_integration", status: "awaiting_approval", error: WAIT },
  } };
  const view = orchestrationFromRun(r);
  assert.equal(view.status, "awaiting_approval");
  assert.equal(view.tasks.find((t) => t.taskId === "github")?.status, "awaiting_approval");
  assert.equal(view.tasks.find((t) => t.taskId === "github")?.approval?.id, ID);
  assert.equal(taskCounts(view).failed, 0, "a pause is not a failure");
  assert.deepEqual(approvalWaits(r).map((w) => w.id), [ID]);
  assert.equal(pilotPhase(r, [approval()]), "needs_approval");
  assert.equal(pilotPhase(r, [approval({ status: "approved" })]), "ready_to_resume");
});

test("the streamed awaiting_approval event marks the task as a pause", () => {
  const next = applyOrchestrationEvent(emptyOrchestration(), { event: "orchestration.task.awaiting_approval", task_id: "github", agent_key: "dev_github_integration", status: "awaiting_approval", message: WAIT }, 5);
  const t = next.tasks.find((x) => x.taskId === "github")!;
  assert.equal(t.status, "awaiting_approval");
  assert.equal(t.approval?.kind, "commit");
  assert.equal(taskCounts(next).failed, 0);
});
