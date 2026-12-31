# Phase 3 completion report: performance and reliability (2026-12-30)

Status: code changes complete and tested locally. Not committed, not deployed. The acceptance targets that need a live server or real AI calls are **not measured**.

## 1. What changed

| Item | Change |
|---|---|
| Stuck assessment jobs | Recovery now recognises chapter assessment jobs, frees the dead worker's run lock and puts the job back. Jobs already queued with a single try are failed with a clear reason instead. |
| Waiting inside a job | A task waiting for its school's turn is put back on its own queue row when another school's task is ready. It keeps its place and uses no attempt, and is woken when the turn is free. With nothing else to do it still waits in place, because on-demand workers exit on an empty queue. Short provider waits (up to 180 s in the question filler, 15 s in the paper writer) are unchanged. |
| All-standards sweep report (N-1) | Failed items and generated, pending and failed counts are now in the report and printed by the command. |
| `generate_assessment: false` (N-2) | An explicit false now wins over a selected "Assessment" resource. |
| Logs | One "Assessment run summary" line per run: run ID, chapter, queue wait, duration, model calls, tokens, questions added, input tokens per question. A warning when Gemini stops for any reason other than a normal finish. |
| Worker configuration | New template `deploy/supervisor-other-queues.conf` for default, orchestration, pdf-extraction, exam-evaluation and ai-video. |

Database changes: none. Migrations: none.

## 2. Findings that differ from the audit

- **Chat fallback already exists in code.** The chat provider chain moves to the next provider on a connection failure (test added). Live configuration has only Gemini keys for chat, so there is no second provider to move to. A second Gemini key would not help when the host cannot reach Google.
- **Fail fast on connection errors needs no code change.** Connect timeout is already 10 seconds and connection errors are not retried. The long "Connection refused" failures (average about 500 s) are raised by PHP's stream transport when no reply arrives. Check that the server running those calls has the PHP curl extension.
- **Database temporary-disk errors:** 73 failed runs on 24 December with "No space left on device" under `/tmp` on the database host. None seen on other days since 20 December. This needs the host administrator.

## 3. Tests

| Test file | Result |
|---|---|
| Queue reliability (2 new) | 28 passed |
| Priority execution and waiting gate (1 new) | 9 passed |
| Queue status report, queued job watch, provider governor | 21, 13, 28 passed |
| Assessment retry and cost; assessment flow (local MariaDB) | 17 and 5 passed |
| Centralised automation sync; single-call checkpoint | 6 and 6 passed |
| Provider chain (1 new) | 38 tests, 9 errors and 8 failures in video-model tests; same counts before the Gemini client change |
| Automation runtime | 69 tests, 8 failures; identical with the original service file |
| Generation run tracker | 11 tests, 3 errors from a test-harness limit in `BackgroundTick`, a file not changed |

No real AI call was made. No live data was written.

## 4. Not done

| Item | Why |
|---|---|
| Halve input tokens per saved question; parallel concept calls | Changes generation quality and needs a real run to measure. The new summary line gives the baseline once deployed. |
| Claude-against-agent comparison | No single-pass path exists, and a real run needs cost approval. |
| Validation and image time in logs | Assessment runs have no images; the document pipeline was not instrumented. |
| Teacher training jobs in recovery | That job writes no heartbeat, so recovery cannot judge it; the queue's own retry limit still applies. |
| Accept checks: no job held past retry time, queued job starts within 2 minutes, 20 of 20 chat questions | Need the deployed server with workers and a second chat provider. |

## 5. Needs your action

1. Add a non-Gemini provider key for Conversational AI in AI Providers, if Gemini-only is not required for chat.
2. On the server: start workers from the templates, set `QUEUE_RETRY_AFTER=1860` for the default worker, keep the scheduler running.
3. Ask the database host administrator about `/tmp` space.
4. Confirm PHP curl is enabled on every installation that runs AI calls.

Rollback: revert the files above; `AI_QUEUE_RECOVERY=false` turns recovery off.
