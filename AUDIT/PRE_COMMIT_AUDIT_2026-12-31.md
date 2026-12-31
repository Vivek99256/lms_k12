# Pre-commit verification: Phase 0 to Phase 10

31 December 2026. Internal: includes open security issues. Do not commit.

Read-only. No source file changed, nothing committed, pushed or deployed, no live database write (a few `SELECT` queries only), no production migration, no paid AI call.

## 1. Verdict: NO-GO

The automated tests show no new failure caused by the changes. Reading the code found **five broken or changed existing workflows** and one **security path the audit asked for that is still open**. None of them has a test, which is why the suites did not catch them.

## 2. How it was checked

- Original code (`git archive HEAD`) and current code copied to a scratch folder with no `.env`. Database: a throwaway local MariaDB 10.4 (live is 10.11). AI keys, Neo4j, storage and outbound network disabled.
- Every backend test file run on both copies: 644 original, 664 current.
- 14 files could not load on either side because old test fakes no longer match method signatures. The fakes were patched in the scratch copies only, and the files run on both sides.
- Reference PDF: `C:\vivek work\LMS_Audit_Short_v2.pdf` (15:48 version, with the 36-feature status column). The earlier work used the 15:37 upload, which lacks that column.
- Three independent read-only reviews (PDF coverage, backend diff, frontend diff). The main findings were re-checked in code; the rest are marked "reviewer".

## 3. Baseline against current

### Backend

| Run | Original pass / fail / skip | Current pass / fail / skip |
|---|---|---|
| Files that loaded (630 / 650) | 6350 / 718 / 334 | 6734 / 446 / 332 |
| 14 patched files | 302 / 20 / 0 | 302 / 20 / 0 |
| Total | 6652 / 738 / 334 | 7036 / 466 / 332 |

| Comparison | Result |
|---|---|
| Passed before, fails now | 2, both worker process tests. Run alone they also fail on the original code. Not regressions |
| Passed before, missing now | 1: renamed because written PAL answers are now held for a teacher |
| New tests failing | 2 in `ProtectedFilesTest`, from a missing storage bucket in this setup. 14 of 14 pass when set |
| Fail on both with a different error | 0 (after removing paths) |
| Failed before, passes now | 276 |
| Auto-processing worker test | Failed once on the original code when run alone, passed on all current runs: flaky |

**Limit:** 466 tests still fail on both sides (68 look like missing test setup). They give no protection for the behaviour they cover. Most are in study decks, course presentation, AI, documents and answer-sheet evaluation. Two small files also produced no results on either side (`BrainFoundationCreationTest`, and the database re-run of `EsoPolicyServiceTest`).

### By workflow (pass / fail; includes the patched files)

| Workflow | Original | Current | Passed before, fails now |
|---|---|---|---|
| Curriculum, textbook, Concept Intelligence | 1238 / 75 | 1252 / 63 | 0 |
| Lesson plan, timetable, homework | 145 / 0 | 155 / 0 | 0 |
| AI Stack automations and agents | 827 / 78 | 828 / 78 | 0 |
| Presentation, branching, study documents | 977 / 162 | 989 / 150 | 0 |
| Teacher resources, practicals | 169 / 0 | 171 / 0 | 0 |
| Video | 342 / 5 | 343 / 5 | 0 |
| H5P | 231 / 26 | 257 / 0 | 0 |
| Question generation, bank, papers | 515 / 281 | 800 / 21 | 2 (worker tests above) |
| Online exam, answer sheets, report cards | 425 / 25 | 443 / 25 | 0 |
| PAL, mastery, ESO | 490 / 14 | 512 / 14 | 0 |
| Roles, security, API guard | 364 / 16 | 399 / 18 | 0 |
| Fees, circulars, files | 326 / 23 | 349 / 25 | 0 |
| Queues, providers, retries | 336 / 35 | 359 / 35 | 0 |
| Mobile APIs | 31 / 6 | 31 / 6 | 0 |

Rows overlap, so they do not add up to the total.

### Frontend

| Check | Original | Current |
|---|---|---|
| Typecheck | Pass | Pass |
| `npm test` | 2 failures of 2191 | 1 failure of 2199 (`intelligence-client`, older) |
| Production build | not run | Pass (webpack; Turbopack could not run in the scratch copy) |
| Lint | not re-run | not re-run |

## 4. Regressions and required fixes

| ID | Severity | Phase | File and function | Root cause | Minimum fix (keeps security and API shape) |
|---|---|---|---|---|---|
| R1 | Blocker | 2 | `routes/lms.php:412`, `HideAnswerKeys`; `lms_apiController::studentQuestionPaperSaveAPI` | The paper API now hides correct answers, but save still needs the app to send `original_ans` and marks against it. The app can no longer supply it | Save reads the correct option of each question from `answer_master` (`AnswerGrader`) and ignores `original_ans` (still accepted, not required). Same response. This also closes the open security path below |
| R2 | High | 2 | `lib/pal/eso-answers.ts`, `diagnostic-answers.ts`, `practice-answers.ts` `toBankQuestion`; `TrueFalsePlayer` | With no key, option 1 is treated as correct, and the True/False player ignores `instantFeedback={false}` | Add `instantFeedback` to the True/False player (default true), pass it through, hide verdict and score when false. Teacher and H5P screens unchanged |
| R3 | High | 2 | `HideAnswerKeys::strip`; `DiagnosticService` `previous_attempt`; `AdaptiveLearningService::progress` | Every field named `correct` is emptied, including score counts. A student sees "0 of N correct" | Do not strip the score summaries (`previous_attempt`, `progress`) |
| R4 | High | 2 and 8 | `ExamMarkingApiController::queue`, `mark`; `palController::pendingAnswers`, `reviewAnswer` | Two new screens mark the same rows differently. Marking a PAL answer in the new queue records no PAL mastery and skips the review permission | New queue excludes PAL papers; PAL review lists only PAL papers; new queue requires `exam.answer_review` (needs its menu migration and role rights) |
| R5 | High | 2 | `app/pal/_components/AssessmentInput.tsx` | Assertion and reason questions show only the stem; both statements are lost | Compose assertion and reason as the question-bank mapping already does |
| R6 | High | 2 | `counsellingExamController` scoring | Written counselling answers are now "pending", and no screen can mark counselling answers. Totals change | Keep the earlier counselling behaviour for answers that have no marking screen, after confirming counselling is not graded |

**Open security path (PDF page 7, "exam score trusts the browser"):** `studentQuestionPaperSaveAPI` still trusts the answer key sent by the app. Closed by the R1 fix.

### Behaviour changes that need your decision before deploy

| Change | Effect | Checked |
|---|---|---|
| Videos private by default (`VIDEO_PROTECTED_PLAYBACK=true`); content viewer needs login or a signed link | Old links, mobile web views and clients that build storage addresses can fail. Links expire after 4 hours | Code |
| Practice and profile web pages need login | Anonymous or external callers get 401 or 403 | Reviewer |
| CSRF exemptions removed for fees and circulars | Test each payment gateway and one circular upload after deploy | Reviewer |
| Paper builder returns only live questions; route is staff only | 610 live rows (594 off, 16 empty status) no longer appear | Code and live read |
| Question bank hides answers from students for questions in any open paper | Student study play can show "not playable" | Reviewer |
| Image drag-and-drop questions left out of PAL API papers | Fewer questions, same total marks | Reviewer |
| Curriculum screen shows the new curriculum store first by default | Screen content changes (`CURRICULUM_REFERENCE_FIRST`) | Code |
| Mobile apps that mark offline receive no keys | Wrong or blank scores until updated | Reviewer; app code not available |

## 5. PDF completion matrix

"Tested" means an automated test exercises it. Nothing was checked in a browser, and nothing is live. Type: Fix = bug fix, New = optional new feature.

| PDF item | Status | Type | Note |
|---|---|---|---|
| Assessment retry loop: wait and limit | Fully implemented and tested | Fix | |
| Why generated questions are not accepted | Partial | Fix | Reasons now recorded; cause not proven on a live run |
| Stuck background jobs | Partial | Fix | Recovery code exists. 147 jobs are still held on the live database; workers not installed |
| **Chatbot restoration** | **Pending** | Fix | No code changed. Needs a provider or server fix |
| Economics template for any subject | Partial | Fix | Text builders removed; `PedagogicalContentBuilder` still gives social-science and "price/bank/money" chapters economics pictures |
| Existing wrong Economics resources | Pending (approval) | Fix | Content 64096, 64097, 64110, 64111 are still visible |
| Published video without login | Fully implemented and tested | Fix | Reviewer: the media route checks school, not the student's class |
| Video files public before publishing | Implemented but disabled for existing files | Fix | `lms:video-access` and CDN purge not run |
| Cross-school Concept Intelligence | Fully implemented and tested | Fix | |
| Lesson plan takeover | Fully implemented and tested | Fix | |
| Practice pages take any student ID | Fully implemented and tested | Fix | |
| Exam score trusts the browser | **Partial** | Fix | Mobile save path still open (R1) |
| Two curriculum stores | Partial | Fix | Only the curriculum screen reads the new store first |
| Concept Intelligence coverage (10%) | Pending | Ops | Backfill fills only Evidence and Relationships on existing rows; not run |
| Sparse sections (Rubrics, AI reasoning, Relationships, Evidence) | Partial | New | Rubrics and AI reasoning not filled |
| Unreviewed and low-confidence concepts | Partial | Fix | Rejected and hidden excluded; flagged still used on purpose; practical activities not filtered |
| Textbook images and diagrams | Intentionally excluded | New | Waits for publisher rights |
| Plan waits for all 18 sections | Fully implemented and tested | Fix | Please confirm the six mandatory ones |
| Two planners, different period counts | Fully implemented and tested | Fix | |
| Scheduling, homework, student view | Implemented and tested, not committed | Fix | |
| Manual scheduling for an unmapped user | Implemented but not tested | Fix | |
| Remedial ignores student results | Implemented and tested (class level) | Fix | Not individual students |
| 5 of 7 delivery formats | **Pending** | New | Only the messages changed |
| Practical activities await review | Implemented and tested | New | |
| Teacher training failure not shown | Implemented and tested (logic) | Fix | |
| Teacher training approval step | Pending | New | |
| LO, KSA, rubric, mind map, worksheet, project generators | **Pending** | New | Upload only |
| AI video failures | Partial | Fix | "Rewrite failing scenes" added; provider and server causes remain |
| Offline video | Code present; server run not verified | New | |
| DoK and Bloom ignored on AI paper screen | Implemented and tested (server filter) | Fix | |
| AI questions live without approval | Intentionally excluded | New | Your decision: automatic publishing stays |
| Saved blueprints unused | Partial | New | AI paper screen only |
| Written online answers never marked | Implemented but disabled | Fix | Migration not run; see R4 |
| Scan results to report cards | Implemented but disabled | Fix | Migration not run |
| Exam and answer-sheet marks to mastery | Implemented but disabled | Fix | Flag off, migration not run |
| Homework to mastery | Partial | Fix | Lesson-linked homework only |
| Assignment to mastery | Pending | Fix | No question-level marks exist |
| Quiz to mastery | Implemented and tested, not live | Fix | |
| Next-step recommendation | **Partial** | Fix | Reads only quiz evidence (`LessonAssessmentService.php:190`); ignores the new exam and scan evidence |
| Remediation | Partial | Fix | Class level only |
| Other schools' questions in chapter pools | Fully implemented and tested | Fix | Filtered on read |
| H5P course presentation, personalised concept video | Pending | New | Marked "Partly" in the PDF; unchanged |
| Staff competency test, outcome analytics | Not verified | Check | Unchanged |
| Question-to-outcome links | Partial | New | Count shown only |
| Goal mapping, crosswalk, CI index, AI reasoning | Intentionally excluded or unconfirmed | New | Goal mapping reaching lesson plans was not confirmed |
| Section use by period plan, training, Gamma, video, personalised learning | Pending | New | Unchanged |
| Outcomes and textbook wording in study documents | Implemented but not tested | New | |

## 6. Pending work

**Mandatory fixes before commit:** R1 to R6.

**Mandatory items the PDF names that remain open:** chatbot; held jobs; the four Economics rows and the economics pictures; old public video and files; recommendation logic (before enabling exam mastery).

**Optional new features, not started or partial:** teacher resource generators; five delivery formats; textbook images; approval steps; wider blueprint and outcome use; more Concept Intelligence sections per feature.

## 7. Minimal fix plan

| Order | Work | Tests to add |
|---|---|---|
| 1 | R1: server marking in the mobile save | Old-style request with and without `original_ans`; wrong key sent by client is ignored |
| 2 | R3: keep score summaries | Diagnostic and adaptive responses keep counts and still hide keys |
| 3 | R2 and R5: True/False feedback, assertion and reason | Component or mapping tests |
| 4 | R4: separate the two queues and add the permission | Each queue lists only its rows; no right means 403 |
| 5 | R6: counselling | Totals equal the earlier behaviour |
| 6 | Re-run the affected suites, then a browser check on an isolated database | |

No architecture, workflow or database change is needed. No migration beyond those already written.

## 8. Unnecessary or separate changes

- `app/exam/exam-creation/page.tsx`: 100 real lines added, but the whole file changed to CRLF with one stray carriage return, so Git would commit it as a full rewrite. Restore line endings first.
- `app/lms/curriculum-planning/page.tsx`: another developer's change (a documents link). Leave out of this commit.
- `AUDIT/` is not ignored by Git. Do not stage it.
- `app/Exceptions/Handler.php` is ignored by Git but required to run; not changed by this work.
- No large unrelated feature change was found. About 1,360 removed lines of unused template builders have no remaining callers (reviewer).

## 9. Deployment prerequisites

1. Fix R1 to R6.
2. Deploy backend and frontend together: the old frontend cannot play questions once keys are hidden.
3. Decide each behaviour change in section 4, and whether the mobile app must be updated first.
4. Migrations by path: `2026_12_30_000001`, `000002`, `000003`, `100000`, `110000`. The `100000` menu migration fails if the `/exam/online` or `/exam/marks-entry` menu rows are missing.
5. Grant "Answer review" to teacher roles.
6. Workers from the supervisor templates; scheduler running; `QUEUE_RETRY_AFTER=1860`.
7. Protected files: `deployment/PROTECTED_FILES.md` (dry runs, purge, verify).
8. After deploy: one payment per gateway, one circular upload, one mobile question paper submit.

## 10. Not verified

Browser behaviour, the mobile app, real AI generation, real storage and CDN, live migrations, MariaDB 10.11, payment gateways.
