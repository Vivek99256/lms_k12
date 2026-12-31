# R1 to R6 regression fixes, 31 December 2026

Local code only. Nothing committed, pushed or deployed. No live database, production migration or paid AI call.

## 1. Root cause and fix

| | Root cause | Fix |
|---|---|---|
| R1 | The paper API stopped sending answer keys, but the mobile save still required `original_ans` and marked against it | The save marks each answer from `answer_master`. `original_ans` is accepted and ignored. Only questions of that paper can score; a repeated question and option scores once |
| R2 | With no key, a stand-in option was marked correct and the True/False player ignored `instantFeedback={false}` | With feedback off the player reports the pick at once, allows changing it, and shows no verdict or score. The pick is sent as its stored option id |
| R3 | Every field named `correct` was emptied, including score counts | A whole number beside `attempted` or `total_questions` is kept. Keys are still removed |
| R4 | Two screens marked the same rows, and exam marking had no permission check | PAL review handles only PAL papers; exam marking handles the others. Both need the "Answer review" right |
| R5 | The keyless input showed only the stem | Assertion and reason are added to the stem, once |
| R6 | Written counselling answers became "pending" with no screen to mark them | A non-empty written answer counts again, as before. Options are still marked by the server |

## 2. Files and functions

Backend (`next_lms_erp`):

- `app/Http/Controllers/lms/lms_apiController.php`: new `gradeQuestionPaperAnswers`; `studentQuestionPaperSaveAPI`
- `app/Http/Middleware/HideAnswerKeys.php`: `strip`
- `app/Http/Middleware/CanReviewAnswers.php` (new), `app/Http/Kernel.php` (alias `answers.review`), `routes/api.php` (two exam marking routes)
- `app/Http/Controllers/api/lms/ExamMarkingApiController.php`: `answers`
- `app/Http/Controllers/lms/pal/palController.php`: `reviewer`, `pendingAnswers`, `reviewAnswer`
- `app/Http/Controllers/lms/counselling/counsellingExamController.php`: `store`, `get_calculate_marks`, new `optionStatus`
- Tests: `tests/Feature/Lms/PhaseRegressionTest.php` (new), `ExamMarkingTest.php`, `tests/Feature/Security/PalReviewWorkflowTest.php`, `ProtectedMediaTest.php`

Frontend (`lms_k12`):

- `app/h5p/h5p_true_false/[id]/player.tsx`: `instantFeedback`, `pick`
- `components/h5p/players/TrueFalsePlayer.tsx`
- `lib/h5p/true-false.ts`: new `trueFalseChoiceIds`
- `app/pal/_components/AssessmentInput.tsx`
- `lib/pal/keyless-players.dom.test.tsx` (new)

No migration and no database relationship changed.

## 3. Before and after

| Area | Before the fix | After |
|---|---|---|
| Mobile paper submit | "Parameter Missing" without `original_ans`; the client's key was trusted | Same request and response shape; server marks |
| Practice and diagnostic True/False | A verdict from a fake key | No verdict. The answer is now recorded (these two panels could not record a True/False pick before the security phases either) |
| Score summaries | "0 of N" | Real counts |
| PAL review | Marked any paper | PAL papers only |
| Exam marking | Any staff, including PAL answers | Staff with the right, non-PAL only |
| Assertion and reason | Statements missing | Shown |
| Counselling totals | Written answers not counted | Counted |

## 4. Test results

| Run | Result |
|---|---|
| New backend tests | 8 of 8 pass |
| Exam marking tests | 4 of 4 pass |
| PAL review workflow and permission tests, throwaway MariaDB with minimal seeded fixtures | 2 of 2 pass |
| All 61 test files in `Security`, `Lms`, `Pal`, compared with the previous run | No new failures after one expectation update |
| New frontend tests | 6 of 6 pass |
| Frontend `npm test` | 2204 pass, 1 fail (the older OpenAPI client test, failing before this work) |
| Type check | Pass |
| Lint on changed frontend files | Pass |

One expectation changed on purpose: `ProtectedMediaTest` expected the PAL review screen to mark an ordinary online exam. R4 separates the queues, so it now expects 404 and the answer still pending.

The full backend suite (about 2,300 runs, roughly an hour) was **not** re-run, at your request to shorten the check. The frontend production build and full lint were not re-run either.

Several database-dependent tests skip for lack of fixtures, including `AnswerKeyTest`, as in the previous run.

## 5. Security

- Keys are still removed from learner responses; the mobile paper route still uses `answers.hidden:always`.
- No client "correct" value is trusted on the mobile save (the last open path for "exam score trusts the browser").
- Exam marking now needs a permission it did not need before.
- Score counts are kept only when numeric and beside a count; true/false and text `correct` values are still removed.

## 6. Blockers and unverified

- **Mobile app not tested.** Only the API contract was tested. If the app marks answers on the device from the paper response, it has no key to do so.
- Mobile save keeps two older behaviours: for a question with several correct options, each correct id counts as right; `obtain_marks` stores the number of questions answered.
- Exam marking needs migration `2026_12_30_000001` before marks can be saved. Until then ordinary written answers cannot be marked anywhere.
- "Answer review" must be granted to teacher roles (migration `2026_12_30_100000`), otherwise both queues return 403.
- No browser check.

## 7. PDF improvement status

Only one row of the previous matrix changes: "Exam score trusts the browser" goes from Partial to implemented and tested (local, not live). Chatbot restoration, teacher resource generators, delivery formats, textbook images, stuck jobs, Economics data, legacy public files and exam-to-mastery are unchanged and not started.

## 8. Recommendation

- **Commit: GO**, ideally after one full backend suite run.
- **Deploy: NO-GO** until the migrations and role rights are in place, frontend and backend ship together, and the mobile submit is tried on a real device.
