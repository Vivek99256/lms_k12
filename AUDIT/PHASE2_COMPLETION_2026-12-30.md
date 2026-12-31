# Phase 2 completion report: security and school isolation

Internal. 30 December 2026. Replaces the earlier reports of the same date. Nothing committed, pushed or deployed; no live data, storage, CDN, configuration or worker changed; no migration run; no paid AI call made.

**Status: the Phase 2 code is complete and tested locally. Phase 2 is not closed in production** until the deployment blockers in section 2 are done. The limits in section 3 remain open; none is an accepted exception.

## 1. Security issues resolved in code (not deployed)

| # | Issue | What now happens |
|---|---|---|
| 1 | Practice pages open without login | Session and ownership checks |
| 2 | CSRF switched off for whole hosts | Removed |
| 3 | Lesson plan takeover by ID | Ownership and school checked before save |
| 4 | Other schools' questions and Concept Intelligence visible | Filtered by school |
| 5 | Browser decided what was correct | Server marks from the stored key; unverifiable answers wait for a teacher and do not count in mastery |
| 6 | Generated videos public | Saved private, served by signed, expiring, school-checked addresses |
| 7 | Content viewer and library download open without login | Signed link or login required |
| 8 | Uploaded videos and files public | With `PROTECTED_FILES=true`: new uploads private, addresses signed per viewer, each open checked against the owning record |
| 9 | H5P activity media public (found in this round) | `public/h5p_content` protected the same way; signed addresses are turned back into stored ones on save |
| 10 | Answer keys sent to learners | Removed from PAL, exam, counselling, question paper and ESO responses; interactive video marked on the server |
| 11 | No menu for teacher marking | "Answer review" menu and `exam.answer_review` permission (migration not run) |
| 12 | Question bank gave a student the answers during a test | Answers withheld for questions in an open paper or an unsubmitted PAL diagnostic |
| 13 | H5P files on the web server's own disk public | Protected like stored files; web server rule needed at deployment |
| 14 | Office records public (inward, outward, compliance, SQAA, front desk) | Staff of the owning school only; a learner only their own health file or complaint |
| 15 | A browser could label its H5P result as a server-marked answer and move mastery | Relabelled; it cannot count |
| 16 | `fees/*` and `circular/*` exempt from CSRF; `/avionics-graph` open | Exemptions removed (requests with a token, or without the session cookie, are unaffected); page needs a staff login |

**Defect found and fixed in this round:** 22,407 live questions record their form only in `answer.item_form`, which the new marking and learner paper did not read. Some would have been marked as short text and shown the wrong input. Both now use one shared rule.

### Answer keys by format

| Format | Status |
|---|---|
| Multiple choice, multiple answer, true or false | Key withheld; marked on the server |
| Fill in the blanks, drag the words, numerical, mark the words | Same |
| Matching, categorise | Same; the PAL exam uses selects |
| Image drag and drop | Left out of the learner PAL paper (4 questions in the bank); it cannot be drawn without its key |
| Ordering | No such format in the question bank |
| Interactive video | Marked on the server. First answer is final only when a teacher ticks the new "Use as a test" setting (migration needed) |
| Course presentation, branching scenario and other H5P teaching activities | Still carry answers in the browser, on purpose: they give instant teaching feedback. Do not use them as graded tests. The PAL and exam paths are the secure alternative |
| Long answer, case study, proof, construction | Pending, marked by a teacher |

## 2. Deployment blockers (mandatory, production only)

1. Deploy backend and frontend together.
2. Run migrations `2026_12_30_100000_add_answer_review_menu` and `2026_12_30_110000_add_answers_final_to_h5p_interactive_video`, by path only.
3. Grant "Answer review" to the right roles and confirm it appears for teachers.
4. Set `STUDY_DECK_FRONTEND_URL`, then `PROTECTED_FILES=true`; clear route and config cache.
5. Test as Admin, Teacher and Student on web and mobile before changing existing files, including each H5P player.
6. Dry run, review, then apply `lms:video-access` and `lms:file-access` with your approval.
7. Purge the CDN from the purge lists, then run `--verify`. Confirm the CDN refuses a private object.
8. Add the web server rule for the protected `/storage` folders and `/h5p_content`.
9. After deployment, test one online fee payment on each gateway and one circular upload, because the CSRF exemptions were removed.

**Until steps 6 to 8 are done, every file uploaded or published earlier stays readable by anyone who has its address.**

## 3. Remaining limits

| # | Limit | What would close it |
|---|---|---|
| A | A student can still read answers in revision screens before a test starts, because PAL draws from the same questions. The PAL exam quiz is not recorded until submitted, so only open papers and diagnostics are locked | Separate assessment questions from revision questions, or remove answers from revision screens |
| B | Student, parent, staff and visitor photos, galleries, announcements and similar stay public | A separate task: they appear in ID cards, reports and the mobile app |
| C | H5P teaching activities and `/api/pal/h5p/xapi` accept what the browser reports, for progress charts only | Server marking for each activity type |

Smaller limits: a signed storage redirect works for up to 60 minutes after an item is hidden; streamed responses are not signed; a school whose academic year has lapsed gets an error on practice pages when called with a token.

## 4. Test results

All on temporary or local databases, with Neo4j and AI keys disconnected.

| Suite | Result |
|---|---|
| Security files (media, isolation, answer keys, protected files, review, API guard, audit rounds, upload guard, fee roles, RBAC, session) | 106 of 106 |
| Assessment unit tests, assessment flow, lesson plan write | 17 of 17, 5 of 5, 9 of 9 |
| Offline video folder | 122 of 122 |
| Video generation | 39 of 40 |
| PAL folder, 14 files | 69 of 70. The diagnostic gate file passes 4 of 4 only on freshly seeded data |
| ESO folder | 318 run, 27 errors and 43 failures, identical with and without our changes |
| Graph security | Disabled module 8 of 8, health and governance 8 of 8, ontology 4 of 4, teacher scoping 11 of 13, 18 tests skipped |
| Frontend type check, tests | Pass; 2,191 of 2,192 |
| Frontend lint | 9 errors in 3 files, all present before our changes |
| Browser checks (video, viewer, isolation, marking, attachments, PAL exam) | 24 of 24. Run before the H5P media protection and the section 1 items 12 to 16 were added |

### Failures: cause

All are older than Phase 1 and 2, confirmed against the base commit or git history.

| Failure | Cause |
|---|---|
| Video model mapping | A later merge changed the retired-model map; the test expects the old ids. Choosing the models affects cost, so it is not changed |
| Frontend client parity | The client has three graph methods missing from its OpenAPI file |
| PAL question vocabularies (1) | Fails the same way on the base commit |
| ESO folder | Same failures on the base commit |
| Graph teacher scoping (2) | Non-admins now always get an explicit label list. With only that expectation relaxed, 13 of 13 passed |
| Ontology resolver (earlier 3) | Local database had no ontology seed; passes after seeding |
| Skipped graph tests (3 files, 18) | Need a live Neo4j with real student nodes. **Not verified**; run on staging |
| Diagnostic gate (earlier 4) | Missing local fixtures |

Tests we changed, because behaviour changed on purpose: two expectations in `PalInteractiveSubmissionTest` (one renamed) and one in `PalQuestionFormsTest` (a learner no longer receives the model answer).

**Not run:** the full backend suite (blocked by the permission system), ESO after the H5P and open-item changes, MariaDB 10.11, H5P players in a browser, the real storage provider and CDN.

## 5. Functionality regression

- Signed-in screens keep working; anonymous or cross-student calls get 401 or 403.
- PAL written answers show "Awaiting teacher review" and add no mark until marked.
- PAL practice in the ESO screen now submits to the server and records evidence; before it was local only.
- The PAL exam uses plain inputs instead of H5P players.
- With protection off (the default) no file address changes.

## 6. Mobile compatibility

**Not verified:** the mobile app code is not in these repositories.

- Links are signed for a bearer token or a `token` form field. A caller sending neither gets a plain address, which stops working after migration.
- A signed link expires after 4 hours, so an app must not store it.
- `studentQuestionPaperAPI` and `/lms/pal/create` now return no answer key to students. An app that marks on the device will stop marking.

## 7. Storage and CDN migration

`deployment/PROTECTED_FILES.md` in the backend has the order, dry run, backup manifest, purge list, verify and rollback. Both commands were tested with simulated storage only.

## 8. Deployment and rollback

Deploy in the order of section 2. Roll back with `--rollback=<manifest>` on both commands, purge again, remove the web rule, then set `PROTECTED_FILES=false`, in that order. Files uploaded while the setting was on are private and in no manifest. To undo code, revert the Phase 2 files.

## 9. Traceability and question bank

The audit matrix is updated in `LMS_IMPROVEMENT_ROADMAP_2026-12-29.md`.

Question pools after school isolation (live, read only). All 12 chapters belong to school 1; no question is deleted.

| Chapter | Before | After | Below 100 |
|---|---|---|---|
| 1012 | 1192 | 1070 | |
| 8631 | 126 | 82 | Yes |
| 8633 | 211 | 181 | |
| 8628 | 105 | 90 | Yes |
| 8629 | 111 | 96 | Yes |
| 8630 | 100 | 85 | Yes |
| 29832 | 204 | 196 | |
| 29833 | 231 | 223 | |
| 29830 | 166 | 160 | |
| 29829 | 233 | 230 | |
| 29827 | 145 | 143 | |
| 29828 | 184 | 182 | |

Shortages cannot start a retry loop: generation runs only on a school's own chapters and stays within the Phase 1 limits. School 195's automatic assessment generation is still off.

## 10. Phase 3 readiness

Phase 3 (performance and reliability) does not depend on these limits and can start on your approval. It has not been started.
