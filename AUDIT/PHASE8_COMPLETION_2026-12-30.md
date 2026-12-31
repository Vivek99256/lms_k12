# Phase 8 completion: questions, exams and marking

Date: 30 December 2026. Nothing is committed, deployed or applied to the live database. No AI calls were made.

## Done

| Item | What changed | How it was checked |
|---|---|---|
| Q1 DoK and Bloom filters | `lms-questions` now honours `dok_id[]`, `bloom_id[]`, `question_type_id[]` and returns only `status = 1` questions. The paper builder fills a shortfall from the requested DoK levels first and still lists the gap | `QuestionLevelFilterTest` (3 pass) |
| Q3 Blueprints | Optional blueprint on the exam creation screen: sections, question forms, marks and chapter weightage come from it; what the bank cannot supply is listed, never substituted | `lib/exam/blueprint-paper.test.ts` (3 pass) |
| Q4 Written answers | New marking queue (`/course-master/marking-queue`). Marking updates the attempt total; marking again replaces the earlier marks | `ExamMarkingTest` (3 pass) |
| Q5 Scan results to report card | Published batches can be sent to a report-card exam: scaled, checked first, typed marks kept unless the teacher ticks the student, sending twice changes nothing, locked exams refused | `ScanReportCardTest` (3 pass) |
| N-4 Question format tests | The 39 failures came from the test not handling Windows line endings. No app code changed | 0 failures left in `tests/Unit/QuestionGeneration` |

Frontend: typecheck passes. `npm test` 2197 of 2198 (the one failure is older, in `packages/intelligence-client`).

## Decisions applied

- Validated AI questions keep publishing automatically. No teacher approval step was added (replaces the Q2 proposal).
- Rows that fail validation are not published, as before.

## Not done, with reasons

| Item | Reason |
|---|---|
| Holding failed rows for correction (P1-C) | Putting invalid rows in `lms_question_master` is unsafe: many readers of that table do not filter `status`. It needs a separate holding store, which is a new table and so needs your approval |
| Grounding and independent answer checks (P1-A, P1-B) | Both need extra AI calls and a design; paid calls were not allowed |
| Bloom and DoK checks on generated questions (P1-E) | Left on the existing strict quota option |
| AI suggested marks in the marking queue | Optional in the roadmap and needs paid calls |
| 252 errors in `tests/Unit/QuestionGeneration` | Missing `Support` test classes (N-3), handled in Phase 10 |

## Limits

- Marks in the marking queue are whole numbers, because the attempt total column is an integer.
- Blueprint question forms are mapped to the bank's types (short and long answers are both "narrative", told apart by marks).
- The question type labels on the exam creation screen do not match `question_type_master` (older issue, not changed).
- No screen was checked in a browser.

## Needs your approval before it works on the server

1. Migration `2026_12_30_000001_add_marking_to_lms_online_exam_answer.php`.
2. Migration `2026_12_30_000002_add_report_card_link_to_exam_evaluation.php`.
3. Deploy of backend and frontend.

Until the migrations run, the marking queue and report-card panel answer "not set up on this server yet".

Rollback: hide the routes, or revert the files. Both migrations have a `down()`.
