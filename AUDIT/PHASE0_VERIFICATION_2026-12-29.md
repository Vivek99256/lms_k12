# Phase 0: pre-execution verification

29 December 2026, about 17:43 (database time). Internal. Read-only checks only; nothing has been changed.

## 1. Current status

| Measure (school 195, last hour) | Value |
|---|---|
| Assessment AI calls | about 430 |
| Input / output tokens | 1.55 million / 150,000 |
| Questions saved | **0** |
| Runs completed | 0 |
| Chapters being restarted | 140 |

- School 195 is the **only** school with assessment runs in the last hour.
- The other 58 schools have an active agent but started no assessment runs. 57 are in the "unchanged" state, school 1 is "completed".
- School 1 made about 60 content generation calls in the hour. Those are not assessment and are not touched by this proposal.

## 2. Jobs (shared database)

| Queue | Job | Held | Waiting | Since |
|---|---|---|---|---|
| ai-docs | Chapter assessment | 140 | 0 | today 16:58; none picked up after 17:19 |
| ai-decks | Course presentation | 6 | 0 | 25 December |
| default | Course presentation | 1 | 5 | 28 October |
| default | Homework, assignment, document, activity, evidence | 0 | 14 | October to December |
| pdf-extraction-vivek-server | Textbook structure | 0 | 15 | 25 December |

Assessment run records from the last day: about 15,000 marked queued and 85 running. These records are not queue jobs (see below).

## 3. Installations

The job table does not record which machine holds a job, so this is partly inferred.

| Installation | What could be seen |
|---|---|
| `C:\vivek work` (this machine) | No scheduler or worker for this backend is running. Its setting is `QUEUE_CONNECTION=database`, so it is not producing the current runs. |
| `D:\Vivek Work` | Not accessible. Its worker wrote "attempted too many times" failures at 16:58 today. |
| `/var/www/html/triz_erp` | Not accessible. |

Database connections now: 89 from `202.47.117.61` (longest 668 seconds), 8 from `202.47.112.20` and `.21` (this office). **The loop is probably running on `202.47.117.61`; please confirm which server that is.** The current runs are recorded as run inside the process (`request`), which happens only where `QUEUE_CONNECTION=sync`.

## 4. Why it repeats

1. The scheduler starts the catalogue agent for each active school every minute.
2. School 195 has no saved options, so `generate_assessment` defaults to true.
3. Every chapter below 100 questions counts as missing.
4. `ChapterAssessmentRunner::start()` erases the previous failure and starts again.
5. On the looping host there is no queue, so up to 140 runs are held until the process ends, then run one by one. Scheduler processes pile up.
6. They compete for Gemini. Recent failed runs report "Gemini: at its concurrency limit" (some also "no valid rows"), and are recorded as permanent.
7. Nothing checks that record before the next minute starts them again.

Not explained: what happens to the successful calls, given that nothing was saved. That is the first task of Phase 1.

## 5. Can assessment be paused on its own?

**Yes.** The saved option `generate_assessment: false` stops the assessment step only. Presentation, revision notes, classroom activity and remedial class stay targeted.

One weakness: when a school's data is "unchanged", the validator rewrites `summary_counts` and drops saved options. School 195 is not in that state now. For the same reason, setting the option for the other 57 schools would be erased within a minute, so it is not proposed.

## 6. Options compared

| Option | Stops the loop? | Effect on other work |
|---|---|---|
| A, all schools (`auto_generate_content = 0`) | New runs, yes | Stops **all** automatic content for 59 schools. Not recommended. |
| B, stop `ai-docs` workers | **No.** Current runs use no queue. | Also stops revision notes, remedial class, activities and other document jobs. Not recommended. |
| **C, assessment off for school 195 (recommended)** | New runs, yes | None on other content types or schools. Automatic assessment for school 195 pauses. |
| D, fallback: `auto_generate_content = 0` for 195 only | New runs, yes; setting is durable | Also stops school 195's other automatic content. |

Video, presentations, branching scenarios, teacher training, PDF extraction, marking jobs and the other agents are not read from this setting.

## 7. Exact change (Option C)

One table, one row, one school. No file or environment change.

Backup (save the output to a file first):

```sql
SELECT * FROM lms_catalogue_agent_state WHERE sub_institute_id = 195;
```

Apply (expect 1 row changed):

```sql
UPDATE lms_catalogue_agent_state
SET summary_counts = JSON_MERGE_PATCH(COALESCE(summary_counts, '{}'),
      '{"pipeline_options":{"generate_assessment":false}}'),
    updated_at = NOW()
WHERE sub_institute_id = 195;
```

Rollback (school 195 had no saved options before):

```sql
UPDATE lms_catalogue_agent_state
SET summary_counts = JSON_REMOVE(summary_counts, '$.pipeline_options'), updated_at = NOW()
WHERE sub_institute_id = 195;
```

Fallback D, only with separate approval:

```sql
UPDATE lms_catalogue_agent_state
SET auto_generate_content = 0, content_agent_status = 'paused', updated_at = NOW()
WHERE sub_institute_id = 195;
-- rollback: auto_generate_content = 1, content_agent_status = 'active'
```

## 8. Runs already started

The change stops new starts. Processes already running hold their own list of runs and do not re-read the option, so calls can continue while they drain. I cannot estimate how long.

If calls for school 195 are still being made 30 minutes after the change, the `schedule:run` PHP processes on the looping server need restarting. That interrupts other scheduled tasks in flight, so it needs separate approval and someone with access to that server.

The 140 held jobs are left alone. When their hold expires they should fail without AI calls.

Do not run the AI Stack workflow for school 195 with "Assessment" selected while paused: it turns the option back on.

## 9. Verification after applying

| When | Check | Pass |
|---|---|---|
| Immediately | Row for school 195 | `generate_assessment` is false |
| 2, 10 and 30 minutes | Same row | Option still present |
| 10 and 30 minutes | New assessment rows in `ai_generation_runs` for 195 | No new `queued_at` after the change |
| 30 minutes | `ai_usage_events`, `assessment_ai`, school 195 | No calls in the last 10 minutes |
| 30 minutes | Other schools and content types | Activity as before |
| Next day | All of the above, plus other schools' assessment runs | Still zero; no new school looping |

Phase 1 starts only after this passes and you approve it.

## 10. Applied and checked (29 December)

- Option C applied at 18:52:40 after approval: one row (school 195). Pre-change row: `AUDIT/phase0_backup_school195_before_apply.json`.
- At 19:01 and 19:23: option still saved; no new assessment runs and no assessment AI calls for school 195 since the change.
- Limit: agent rows stopped updating at 19:05:39, so the scheduler was observed running for only about 13 minutes after the change. Why it stopped is not known.
- AI calls had already slowed before the change (one call between 18:36 and 18:52).
- Not yet verified: behaviour once the scheduler runs again, other schools' AI activity, next-day check.

## 11. Next-day check (30 December, 09:21)

- Scheduler running again: 57 of 59 agent rows updated within five minutes. The other 2 are inactive, last updated 29 December 17:52 (before the change).
- School 195: option still saved; no assessment runs or calls since the change.
- No generation runs of any kind for any school since 29 December 18:52:40, so no other school is looping.
- One AI call since the change (23:51, no school or module recorded, succeeded).
- Not shown by live activity: that other content types still generate, as none has run since. This rests on the code, where the option gates the assessment step only.
