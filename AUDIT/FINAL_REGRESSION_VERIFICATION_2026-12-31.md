# Final local regression verification, 31 December 2026

No source file was changed during this verification. Nothing committed, pushed or deployed. No live database, production migration or paid AI call. All database work used a throwaway local MariaDB.

## Recommendation

| | Verdict |
|---|---|
| Commit | **GO**, no new regression found. Recommended first: fix finding 1 |
| Deployment | **NO-GO** until finding 1 is decided, migrations and role rights are applied, and mobile submit is tried on a real device |

## Finding 1: mobile save can be gamed (open)

If a request lists every option of a question (`question_list=1,1,2,2`, `given_ans=10,11,21,22`), each question's correct option scores once. Confirmed by test: two questions gave `total_right=2`, `total_wrong=2`.

It is not worse than before (the old code accepted the client's own answer key), but the R1 fix is incomplete, and the earlier R1 to R6 report overstated it as closed. Suggested fix: one graded result per question for single-answer questions, and an exact set of options for multi-answer ones. Not changed, awaiting approval.

## Backend

| Run | Pass | Fail | Skip |
|---|---|---|---|
| Previous result | 7036 | 466 | 332 |
| Now: all 665 files, 6 parallel workers | 6983 | 474 | 387 |
| Now: after re-running 7 differing files one at a time | **7044** | **464** | **336** |

Against the previous result:

- Tests that passed and now fail: **0**.
- The 10 failures and most of the extra skips in the parallel run disappeared when those files ran alone on the earlier databases.
- Passed before, now skipped: 2 real-process question-paper worker tests (below).
- New skip: `test_both_marking_queues_need_the_answer_review_right` (needs fixtures; passes with them).
- 10 tests added.

Against the pre-phase commit:

- Passed there and now fail: **0**.
- `ProtectedFilesTest`: 2 new tests fail in the full run for a missing storage bucket setting; 14 of 14 pass with it.
- One `PalInteractiveSubmissionTest` test no longer exists under its old name (already in the earlier audit).

Existing problems, not introduced by R1 to R6:

- 464 failures remain.
- `BrainFoundationCreationTest` produces no result on any side.
- Question-paper worker tests are unstable: results varied between pass, skip and failure across runs. The same stale-state failure occurs on the pre-phase commit.
- `AnswerKeyTest` and `PalReviewWorkflowTest` skip without PAL fixtures. With minimal fixtures seeded: 7 of 7 and 2 of 2 pass.

## Frontend

| Check | Result |
|---|---|
| Tests | 2204 pass, 1 fail (older OpenAPI client test; the pre-phase commit had 2 failures) |
| Type check | Pass |
| Lint | No new errors: 745 errors before and now, excluding scratch and dot folders (4615 on the raw whole-folder run) |
| Production build (webpack) | Pass, 64 of 64 static pages |

## R1 to R6 and security

All six have passing tests in the runs above. Answer keys are still removed from learner responses (`AnswerKeyTest` 7 of 7). Protected files and media tests pass. Exam marking is stricter than before. Finding 1 is the one scoring weakness found.

## R4 test expectation

`ProtectedMediaTest` expected PAL review to mark an ordinary online exam. Neither marking screen exists in the last commit, so no released behaviour is lost. The approved fix separates the queues, and the test now expects 404 with the answer left pending. Ordinary exams are marked at Course master, Marking queue.

Minor: the code comment in `app/pal/review/page.tsx` still says it covers online exams.

## Mobile API compatibility (API level only)

| Item | Status |
|---|---|
| Save request | Same fields; `original_ans` now optional |
| Save response | Same JSON |
| Login token | Student token required, as before; `student_id` comes from the token |
| Paper response | Key fields are present but empty (security phases) |

Device risks, untested: an app that marks or highlights answers on the phone has no key; an app that cannot handle empty key fields may fail.

## Migrations and permission (isolated database)

- All five `2026_12_30_*` migrations ran. The fixture database had no menu rows, so `/exam/online`, `/exam/marks-entry` and teacher grants were seeded first. Without those two menu rows the menu migration stops.
- `000003` ran again after creating its evidence table, adding `source_type`, `score` and the new unique key.
- "Answer review" was created and granted to the teacher profile only, not the student profile.

| Caller | Marking queue | Save a mark | PAL review |
|---|---|---|---|
| Teacher with the right | 200 | 200 | 200 |
| Staff without it | 403 | 403 | 403 |
| Student | 403 | 403 | 403 |
| No token | 401 | | |

Rollback of the migrations was not tested. Production MariaDB 10.11 was not tested.

## Before committing

- `app/exam/exam-creation/page.tsx` still needs its line endings restored, or Git records a full rewrite.
- `app/lms/curriculum-planning/page.tsx` is another developer's change; leave it out.
- Do not stage `AUDIT/`.

## Not verified

Browser behaviour, the mobile app, real AI generation, real storage and CDN, payment gateways, live migrations.
