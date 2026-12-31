# Phase 1 completion report: assessment retry and AI cost

30 December 2026. Internal. Nothing is committed, pushed or deployed. No live database write, configuration change or paid AI call.

## 1. Implementation summary

| Cause | Fix |
|---|---|
| Every scheduler tick could start another run for the same chapter | A queued or running chapter is not restarted. After a failure it waits 15 minutes, doubling to 6 hours, with 5 attempts in 24 hours. At most 3 automatic runs per school. |
| Simultaneous processes or servers could all start the same run | Starting is serialised by a database lock. Found during verification. |
| A paused provider was treated as a failed concept | The run stops, the school's automatic starts wait at least 10 minutes, and queued runs end without a call. |
| A failed batch discarded the earlier paid batches | Accepted batches are saved and the result says why it stopped. |
| Rejected replies left no reason | The run record carries the reasons. |
| The agent erased a school's saved options | Options are kept. |
| A save made during the agent's update could be overwritten | All four writers lock the row. Found during verification. |
| Multiple choice could be stored unanswerable | Options need text, must differ, and exactly one is correct and matches the key. |

A person pressing Start or Retry is not held back by the retry limits.

## 2. Files

Backend (`next_lms_erp`):

- Changed: `QuestionGenerationService`, `ChapterAssessmentRunner`, `ChapterQuestionBankFiller`, `ContentAgentService`, `CourseCatalogueHierarchyValidator`, `TeachLearnAgentPipelineService`, `TeachLearnCatalogueAgentController`, `GenerateChapterAssessmentJob`, `config/assessment_bank.php`.
- New: `AssessmentRetryPolicy`, `AssessmentIncompleteException`, `tests/Unit/Lms/AssessmentRetryAndCostTest.php`, `tests/Feature/Lms/AssessmentFlowMysqlTest.php`.

Frontend: no change.

## 3. Database changes and migrations

No migration and no schema change. At run time the code takes a named database lock and row locks on `lms_catalogue_agent_state`.

Optional settings, all with defaults: `ASSESSMENT_RETRY_BASE_SECONDS`, `ASSESSMENT_RETRY_MAX_SECONDS`, `ASSESSMENT_RETRY_MAX_ATTEMPTS`, `ASSESSMENT_RETRY_WINDOW_SECONDS`, `ASSESSMENT_ACTIVE_WINDOW_SECONDS`, `ASSESSMENT_MAX_ACTIVE_PER_SCHOOL`, `ASSESSMENT_PROVIDER_HOLD_SECONDS`.

## 4. Test results

| Check | Result |
|---|---|
| New unit tests (temporary SQLite, scripted generator) | 17 pass |
| Full flow on a throwaway MariaDB 10.4 with copied table structures: fill and save, complete run, pipeline, controller, scheduled ticks | 5 pass |
| 8 simultaneous processes, one chapter (3 rounds) | Before the lock 8 runs, after 1 |
| 8 simultaneous processes, eight chapters (3 rounds) | Before 8 runs, after 3 |
| Option saves during agent updates | Before 971 of 1,338 lost, after 0 of 1,213 |
| Generator against the committed version, 11 scripted cases | Prompts and successful results identical; differences only in two rejection messages and the kept first batch |
| Related existing tests (generation, LMS, queue) | 500 run; the same 265 fail before and after, none newly failing |
| School 195, read-only, 30 December 10:31 | Still paused; no runs or calls since the change |

The MariaDB tests skip unless a throwaway server is supplied.

## 5. Remaining issues and limitations

- **Whole backend suite not run.** Auto mode blocked it as potentially destructive. Only the related test folders were run.
- 265 related tests already fail. 223 errors name classes from `tests/Unit/QuestionGeneration/Support`, which is not in the repository, so the generator's output-pinning tests do not run. 39 failures are formats without an example row.
- MariaDB 10.4 was tested; the live server is 10.11.
- No real AI provider, no browser run.
- Why successful calls saved nothing is still not established.
- Answer verification against the textbook, independent answer checking and a review queue are not built (moved to Phase 8).
- The all-standards sweep, which the scheduler uses, does not report held-back or failed chapters.
- The provider hold is stored in each machine's cache. Run limits and locks are shared through the database.

## 6. Traceability matrix

Updated in `LMS_IMPROVEMENT_ROADMAP_2026-12-29.md` section 3: F1 marked fixed in code, items P1-A to P1-E and N-1 to N-4 added.

## 7. Impact on existing functionality

- Automatic assessment generation now waits after failures and is capped per school.
- A generation request whose later batch fails now saves the earlier questions and reports success with a shortfall, where it used to report failure. This affects the question bank's Generate as well as the agent.
- Some multiple choice rows that were accepted before are now rejected.
- A manual Start can now be declined while the same chapter is already running.
- Other content types are not gated by the new limits.

## 8. Status and readiness

Coded and verified on this machine within the limits above. Not live: school 195 stays paused and no server has the fix. Ready to begin Phase 2 on your approval.

Deployment, when you approve it: deploy, restart the scheduler and workers on the scheduling server, try one small chapter, then lift school 195's pause. Rollback: revert the code; there is no data change.
