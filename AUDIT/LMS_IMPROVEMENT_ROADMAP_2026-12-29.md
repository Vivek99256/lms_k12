# Scholar Suite LMS: gap analysis and improvement roadmap

29 December 2026 · Internal. Contains open security issues. Do not share outside the team or commit to a public place.

Source: `LMS_Audit_Short_v2.pdf` (26 December 2026), checked against frontend `zeel1` (ac116d4c) and backend `zeel_api1` (9e0e7c259). Both working trees were clean.

**Updated 30 December 2026.** Phase 0 is applied and Phase 1 is coded and tested, not committed or deployed. Phases 2 to 10 have not started. Sections 2 and 4 are the 29 December analysis; where they differ from section 7, section 7 applies.

## 1. How this was checked, and what was not

| Done | Not done |
|---|---|
| Code reading of both repositories | No test was run |
| SELECT-only queries on the shared database | No screen was operated in a browser |
| Local backend logs | Nothing was generated; no AI or HTTP calls made by us |
| | What is deployed on each server was not checked |
| | The PDF's data-dependency matrices were not re-verified cell by cell |

Because nothing was run, **no finding is classed "Already implemented and verified"**.

Status codes: **PI** partially implemented · **NI** not implemented · **BROKEN** implemented but not working · **INV** requires further investigation. No item is now "not committed": the work the audit called uncommitted is committed on both branches. No item is classed blocked.

Paths: `BE:` is `next_lms_erp`, `FE:` is `lms_k12`.

## 2. What has changed since the audit, and what is worse than it says

1. **The assessment retry loop is still running and is far larger than a few retries.** School 195 restarted single chapters about 1,345 times each between 28 December 00:00 and 29 December 17:28, with 0 completions. More than 100,000 assessment runs failed in that window. The automatic catalogue agent is active, on a 60-second interval, for every school in `lms_catalogue_agent_state`.
2. **AI spend continues.** All modules together: about 3,900 calls and 14 million input tokens a day on 26 to 29 December. Since 23 December nearly all calls are `assessment_ai`.
3. **At least three installations work the same queue database** (`C:\vivek work\…`, `D:\Vivek Work\…`, `/var/www/html/triz_erp`). A fix deployed to one does not stop the others.
4. **Failed AI calls are slow.** Successful calls averaged 12 to 17 seconds per day; failed calls averaged 3 to 5 minutes, which holds workers.
5. **Chatbot failures are mostly network, not billing.** The latest sampled errors are "Connection refused" to `generativelanguage.googleapis.com`, with no working fallback. The last chat record sampled is 28 December 01:09.
6. **Committed since the audit:** lesson scheduling, homework links, quiz mastery and offline video. Their migrations are applied on the shared database.
7. **Parts of the audit's "unused data" table are wrong.** Goal-to-outcome mapping is read by offline video; outcome codes on questions are read by PAL tagging.
8. **A security gap the audit missed:** the Concept Intelligence index endpoints were reported as unauthenticated in a code comment; they are now behind the guard, but `SemanticIntelligenceApiController::index` and `show` still ignore the school. CSRF protection is also switched off for all web routes on the development and production hosts.

### Database counts taken today

| Item | Result |
|---|---|
| Video projects | 19 failed (16 at plan, 3 at render), 16 plan ready, 7 ready, 1 published, 1 queued |
| Practical activities | 666 awaiting review, 97 published, 20 draft |
| Teacher-to-class mappings (`mapped_teachers`) | 11 rows across 2 schools |
| Items with the economics template text | 6 items, 1 school, 4 chapters, all visible (lower bound: three phrases searched) |
| Written online-exam answers waiting | 2 |
| Saved assessment blueprints | 3 drafts |
| Concepts by review status | 2,128 auto-accepted, 2,130 flagged, 1,181 low confidence, 1,116 verified, 2,571 legacy, 30 authored |
| Questions from another school inside school 1 chapters | 2,533 from school 1000 (64 chapters), 119 from school 195 (5 chapters) |

## 3. Traceability matrix

Every finding in the PDF, with the phase that handles it.

| ID | Audit finding | Status | Phase | Proposed solution | Evidence |
|---|---|---|---|---|---|
| F1 | Assessment generation keeps retrying | **Fixed in code, not deployed.** School 195 paused by setting | 0, 1 | Done: backoff, daily limit, one run per chapter, three per school, provider hold | `PHASE1_COMPLETION_2026-12-30.md` |
| F3a | 27 AI jobs held | Fixed in code; workers need server setup | 3 | Recover assessment jobs; supervised workers | BE `AiJobRecovery.php:159-222`; `jobs` table |
| F3b | Chatbot requests fail | Fallback exists in code; needs a second provider key | 3 | Fix host network, add fallback provider | `ai_usage_events` errors |
| F4 | Economics template text | Fixed in code; 4 rows await review | 6 | Refuse unknown types, remove builders, hide rows | BE `PedagogicalContentBuilder.php:730-1084`; `ContentAgentService.php:756-761` |
| S1 | Published video opens without login | **Fixed in code, not deployed.** Existing public files need the production migration and CDN purge | 2 | Signed, school-checked playback; `lms:video-access`, `lms:file-access` | BE `ProtectedLinks.php`, `ProtectedFiles.php` |
| S2 | Video public before publishing | **Fixed in code, not deployed** (new saves only) | 2 | Upload or grant at publish | BE `RenderVideoJob.php:109` |
| S3 | Cross-school Concept Intelligence | **Fixed in code, not deployed** | 2 | School filter on list and show | BE `SemanticIntelligenceApiController` ~150-200 |
| S4 | Lesson plan takeover by ID | **Fixed in code, not deployed** | 2 | Ownership check before save | BE `LessonPlanDocumentWriteApiController` ~135; `lms_lessonplanController.php:425-468` |
| S5 | Practice pages take student ID, no login | **Fixed in code, not deployed** | 2 | Session middleware, ownership check | BE `routes/web.php:95-134` |
| S6 | Browser "correct" flag trusted; answer keys sent to learners | **Fixed in code, not deployed.** Revision screens still show keys outside an open test | 2 | Grade on server; withhold keys | BE `InteractiveGrader.php`, `LearnerPaper.php`, `HideAnswerKeys.php` |
| Q7/S7 | Other schools' questions in pools | **Fixed in code, not deployed** | 2 | One shared visibility rule | BE `ApiLmsCourseController` ~4162; `AssessmentPaperBuilder.php:30`; `ChapterQuestionBankFiller.php:88-108` |
| C1 | Two curriculum stores | Curriculum screen fixed in code; other readers unchanged | 4 | Read adapter, new store first | BE `CurriculumDataStore.php`; `lmsCurriculumController.php:53-72` |
| C2 | 10% CI coverage; sparse sections | Backfill built, not applied | 4 | Rule-based backfill of empty sections | BE `TextbookConceptIntelligence.php:65-146` |
| C3 | Unreviewed concepts used like approved | Fixed in code, not deployed | 4 | Shared eligibility scope | 3,311 flagged or low-confidence concepts |
| C4 | Images not extracted | Blocked: publisher rights | 4 | Crop figures, ingest as candidates | BE `pdf-engine/src/extract/page.mjs:138-210` |
| L1 | Two planners, different counts | Fixed in code, not deployed | 5 | Term plan reads chapter plan count | BE `MacroPlanService.php:35-108` |
| L2 | Scheduling, homework, student view not live | Tests added; server not checked | 5 | Verify deployment, add tests | Committed in 77a9ac4ab; migrations applied |
| L3 | Manual scheduling fails for unmapped user | Fixed in code, not deployed | 5 | Teacher picker | BE `LessonPlanPeriodApiController.php:61-65` |
| L4 | Plan waits for all 18 sections (default) | Fixed in code; mandatory list to confirm | 5 | Gate on used sections only (decision) | BE `config/lessonplans.php` |
| R1 | Remedial ignores student results | Fixed in code, not deployed | 6 | Preselect weak concepts per class | BE `GenerateStudyDocumentJob.php:24-32` |
| R2 | 5 of 7 delivery formats missing | Messages only; 3 generators not built | 6 | Link two, build three | BE `config/course_presentation_pilot.php:88-216` |
| R3 | Practical activities await review | Fixed in code, not deployed | 6 | Cross-chapter review queue | 666 rows in review |
| R4 | Teacher training: failures hidden, no approval | Fixed in code, not deployed | 6 | Poll status; approval optional | FE `sideDrawer.tsx:1125-1144` |
| R5 | No LO, KSA, rubric, mind map generator | Scripts backed up; not ported | 6 | One command and job | Scripts exist only in gitignored storage |
| R6 | 19 of 44 video projects failed | Fixed in code, not deployed | 7 | Revise only failing scenes from UI | BE `PlanGenerator.php:129,220` |
| R7 | Offline video not ready | Not verified; needs the server | 7 | Now committed; run end to end | BE `routes/api.php:1429-1505` |
| Q1 | DoK and Bloom percentages ignored | DONE IN CODE | 8 | Honour filters in question query | BE `ApiLmsCourseController.php:3778-3850` |
| Q2 | AI questions live without approval | CLOSED BY DECISION | 8 | Held state plus bulk approve (decision) | BE `QuestionGenerationService.php:2192` |
| Q3 | Blueprints unused | DONE IN CODE | 8 | Optional blueprint in paper assembly | No consumer of `assessment_blueprint` |
| Q4 | Written online answers never marked | DONE IN CODE | 8 | Teacher marking queue | BE `onlineExamController.php:177-320` |
| Q5 | Scan results miss report cards | DONE IN CODE | 8 | Publish into `result_marks` | BE `ExamEvaluationApiController.php:1391-1590` |
| Q6 | Marks do not update mastery | DONE IN CODE | 9 | Extend quiz bridge to all sources | BE `QuizMasteryBridge` |
| U1 | Question-to-outcome links unused | DONE IN CODE | 10 | Outcome coverage in papers | Table behind the 40,364 figure not identified |
| U2 | Goal mapping and crosswalk unused | PARTLY DONE | 10 | Goal coverage in plans; keep crosswalk | `CurriculumSource.php:117`; `ChapterAligner` |
| U3 | CI index unused | NI | 2, 10 | Leave unused by generators | `ConceptIntelligenceIndexController` |
| U4 | AI reasoning unused | CLOSED, DISPLAY ONLY | 10 | Keep display only; drop from plan gate | `ConceptIntelligenceTabs.tsx:117` |
| U5 | Blueprints unused | NI | 8 | Same as Q3 | |
| U6 | Concept links on marked answers unused | DONE IN CODE | 9 | Same as Q6 | |
| EV | Evidence used by few features | PARTLY DONE | 10 | Add as grounding to existing prompts | `QuestionGenerationService.php:371` |

### Added during implementation

| ID | Requirement or finding | Status | Phase | Note |
|---|---|---|---|---|
| P1-A | Check question answers against the textbook (grounding) | Not started | 8 | Moved from Phase 1. Needs AI calls and a design |
| P1-B | Independent answer verification | Not started | 8 | Moved from Phase 1. Only structural checks on multiple choice exist |
| P1-C | Hold failed questions for review or correction | Not started | 8 | Moved from Phase 1. Q1 status filter must come first |
| P1-D | Why successful calls saved no questions | Open | 1 rollout | Rejection reasons are now recorded; needs a real run |
| P1-E | Bloom and DoK checks on generated questions | Not changed | 8 | Existing strict quota option only |
| N-1 | All-standards sweep leaves failed items out of its report | Fixed in code, not deployed | 3 | The scheduler uses this path |
| N-2 | Selecting "Assessment" as a resource overrides `generate_assessment: false` | Fixed in code, not deployed | 3 | Does not affect school 195's current setting |
| N-3 | `tests/Unit/QuestionGeneration/Support` is not in the repository | **Done** | 10 | 223 of the 226 test errors name missing classes from that folder |
| N-4 | 39 question format tests fail: formats have no example row | New, existing | 8 | |
| P2-A | Signed delivery for published videos (rest of S1) | **Done in code** for generated videos; existing files need approval | 2 follow-up | Every content list must sign the address |
| P2-B | `lms-content-view` opens without login, including hidden rows | **Done in code** | 2 follow-up | Needs signed links for new-tab opens |
| P2-C | No screen for teachers to mark pending PAL answers | **Done in code** at `/pal/review`; menu migration not run | 9 | Consequence of server marking |
| P2-D | Offline video tests cannot run (lesson-sync job needs a `jobs` table) | **Done**, 122 of 122 | 10 | |
| P2-E | Activity players receive the answer key | **Done in code** for graded paths; teaching activities reveal on purpose | 2 | See Phase 2 report, sections 1 and 3 |
| P2-F | Uploaded videos and files are public, H5P media included | **Done in code** behind `PROTECTED_FILES`; production migration pending; mobile not verified | 2 | Deployment blocker |
| P2-G | Web-server `h5p_content` folder and office records are public | **Done in code**; web rule at deployment. Photos left for a separate task | 2 | Found in Phase 2 |

The audit's "Next steps" map to: 1 → Phases 0 and 1; 2 → Phase 2; 3 → Phase 3; 4 → Phases 4 and 5; 5 → Phase 9.

## 4. Phases

Time figures are my estimated active working time, and are rough. They exclude your review and approval, deployment, real model runs and manual checking.

### Phase 0: stop the spend (approval needed now; minutes)

Choose one:

- **A (recommended):** set `auto_generate_content = 0` in `lms_catalogue_agent_state` for all schools. A live database write. Stops new runs from every installation.
- **B:** stop the `ai-docs` workers on each of the three installations. No data change; queued jobs stay.

Rollback: restore the saved column values, or restart the workers. Before A, export the table.

### Phase 1: assessment retry and AI cost (1 to 2 hours)

- **Current:** per-run limits work (3 passes, 5 failed calls, one job per chapter). No limit across runs.
- **Root causes:** the agent tick restarts any missing assessment; `start()` erases the last failure; "permanent" errors are retried; a failed batch discards earlier paid batches; one call per question format yields 1 to 2 questions while resending the concept and up to 200 existing stems.
- **Not yet explained:** why chapters produce 0 questions. Local logs for 21 to 23 December show provider pauses; later days have no local assessment entries. First task of this phase is to group run errors and concept counts for school 195.
- **Changes:** in `start()` for automatic callers, read the latest run; back off by error kind; at most 3 automatic runs per chapter per 24 hours; never restart a permanent failure until inputs change; do not dispatch while the provider circuit is open; save after each batch; request fewer formats for small shortfalls; one targeted repair with the validator's reason; stop a run that adds nothing. Manual Retry stays.
- **Flow:** tick → check last run and circuit → dispatch or record a skip reason.
- **Files (BE):** `ChapterAssessmentRunner`, `ChapterQuestionBankFiller`, `QuestionGenerationService`, `TeachLearnAgentPipelineService`, `config/assessment_bank.php`.
- **Migrations:** none (`attempts`, `retry_at`, `error_kind` exist).
- **Risks:** too strict a cooldown stalls valid work; keep a manual override. Existing validated questions are untouched.
- **Tests:** mocked provider replies on a temporary database.
- **Accept:** at most 3 automatic runs per chapter per day; 0 dispatches with the circuit open; a permanent failure runs once; no inserted question lost when a later batch fails.
- **Rollback:** config flag, then revert.

### Phase 2: security and tenant isolation (3 to 5 hours)

Order: S5, S4, S7, S3, S6, then S2 with S1.

| Item | Severity | Change | Main compatibility risk |
|---|---|---|---|
| S5 | Critical | `session` middleware on practice and profile routes; own ID for students; `StudentAccess::allows` for staff; remove whole-host CSRF exemptions | Cross-origin POSTs without bearer and `type=API` |
| S4 | High | Look up by ID and token school; never reassign ownership | None for legitimate edits |
| S7 | High | `visibleTenants()` in question bank, paper builder, filler count and list, paper show; make the bank staff-only; remove the school 195 fallback | Pool counts shrink, which could trigger top-ups: do Phase 1 first |
| S3 | High | Filter list and show by `visibleTenants()` | Shared platform textbooks must stay visible |
| S6 | High | One server grader for PAL, counselling and evidence endpoints; unverifiable answers become pending; check `user_id` on submit and read | Shared-school answers need the same visibility rule |
| S1, S2 | High | Private storage until publish; signed, school-checked playback; same for `lms-content-view` | Every link that opens content in a new tab needs a signed link |

- **Sharing rule to keep:** own school, plus school 1 when `is_Lms='Y'`, plus school 0 global data. Writes stay own-school.
- **Migrations:** none. Making existing video files private is a data operation needing separate approval. Also check for lesson plans already moved between schools.
- **Tests:** negative tests with two test schools (anonymous 401, other school 404, forged answer scores 0), extending `ApiGuardTest`, never against the shared database. Check access logs for unknown mobile callers first.
- **Accept:** all negative tests pass and existing screens still load.
- **Rollback:** revert per item; restore video access settings.

### Phase 3: performance and reliability (1 to 3 hours, plus server work)

- **Current:** run and usage logging, provider ranking and a circuit breaker exist.
- **Root causes:** job recovery ignores assessment jobs; no dependable supervised worker seen for `ai-docs` or `default` (the Supervisor file is a template); a waiting task can sleep 1,500 seconds inside its job; calls are sequential; assessment usage rows carry no run or chapter link; no fallback reached for chat.
- **Changes:** recover assessment jobs; release and delay instead of sleeping; worker configuration for every queue; fail fast on connection errors; second provider for chat, keeping your provider-selection rules; record run ID, finish reason, queue wait, validation and image time; then parallelise concept calls within provider limits.
- **Claude against agent comparison:** not measured yet, and no single-pass path exists in the code. After the logging is added, compare on one chapter with mocked replies for call counts, and one real run only if you approve the cost.
- **Also check:** database host temporary-disk errors seen on 23 to 26 December.
- **Migrations:** none. **Risks:** duplicate runs during recovery; rate limits.
- **Accept:** no job held past its retry time; a queued job starts within 2 minutes when idle; 20 of 20 chat test questions answered, including with the first provider forced to fail; input tokens per saved question cut by half.
- **Rollback:** flags; previous worker configuration.

### Phase 4: curriculum, textbook and Concept Intelligence (3 to 6 hours)

- **C1:** approved `curriculum_*` rows become the source for a school, class, subject and year; the old store is the fallback. One read repository, readers moved in batches. No copying or deleting. Outcome analytics stays on the old IDs until an additive `legacy_outcome_id` column is approved. Accept: an approved upload shows on every moved screen; old-only schools get unchanged responses. Rollback: precedence flag.
- **C2:** dry-run backfill using the existing rule builder, writing only empty Evidence and Relationships; rubrics listed as suggestions. Bulk coverage beyond that needs the textbook pipeline or approved AI cost. Accept: no filled section changes. Rollback: per-row JSON backup. Note that these writes trigger lesson-plan updates.
- **C3:** exclude rejected concepts, warn on flagged and low-confidence ones. A hard block would remove about a third of concepts. Rollback: flag.
- **C4:** crop raster figures and ingest through the image library as candidates, nothing auto-published. Vector diagrams are a separate, uncertain task. Check publisher rights first. Accept: 90% of captioned raster figures on a sample chapter.
- **Migrations:** none, except the optional column in C1.

### Phase 5: lesson planning and timetable (1.5 to 3 hours)

- **L3:** add the existing teacher picker to the three scheduling screens. Only 11 teacher mappings exist, so most schools still need mappings entered. Accept: an admin schedules for a mapped teacher.
- **L1:** term planner uses the chapter plan's period count and shows a shortfall instead of rescaling. Existing plans change only on regeneration.
- **L2:** check deployed commit, flags and worker; add tests for schedule, record, assign and student view.
- **L4:** needs your decision. Proposed: block only on sections the plan actually reads, and label other drafts incomplete.
- **Preserve:** approved and hand-edited plans are never overwritten.
- **Migrations:** none new. **Rollback:** flags and code revert.

### Phase 6: classroom and teacher resources (6 to 12 hours; can be split)

- **F4:** refuse unknown resource types, delete the hard-coded builders, hide (not delete) affected rows after review. This also stops an in-place overwrite of short descriptions.
- **R4:** show job status and failure in the drawer. Approval step only if you want it.
- **R3:** review queue with preview and multi-publish. No auto-publish.
- **R1:** teacher picks a class; weak concepts from mastery are preselected. No student data in prompts, no per-student model calls. Depends on Phase 9 for useful data.
- **R2:** methods are all implemented (10). Missing generators: scenario lesson, video lesson, simulation, worksheet, Socratic dialogue. Link video and simulation to existing modules; build worksheet on the study-document pipeline; confirm requirements for the other two.
- **R5:** port the existing scripts into one command and job. **Back them up first: they exist on one machine only.**
- **Preserve:** AI Stack auto-approval and automatic publishing.
- **Migrations:** none expected. **Accept:** every selectable format opens a resource; others are disabled with a reason. **Rollback:** remove the format from configuration; hide rows.

### Phase 7: video (1 to 3 hours, plus render time)

- **R6:** group the 19 failures by error, add a UI and API for revising only failing scenes (exists as a command), then fix the largest failure classes.
- **R7:** check flag, voice runtime, renderer and rights on the server; one end-to-end MP4.
- **Keep** existing video styles. **Migrations:** already applied. **Accept:** a blocked plan is revised with calls for failed scenes only; a permitted teacher gets a playable offline MP4. **Rollback:** remove route; flag off.

### Phase 8: questions, exams and marking (3 to 5 hours)

| Item | Change | Accept | Rollback |
|---|---|---|---|
| Q1 | Apply DoK and Bloom filters and `status=1`; report shortfalls | 100% DoK 2 returns only DoK 2 or states the gap | Revert |
| Q2 | Held state and bulk approve, behind a flag. Pending questions must count toward the target or the retry loop returns | New AI question absent until approved | Flag off, bulk approve |
| Q3 | Optional blueprint in paper assembly | Section counts and marks match, or gaps listed | Omit parameter |
| Q4 | Teacher marking queue; optional AI suggestion | Status leaves pending; re-mark replaces total | Hide route |
| Q5 | Teacher maps a scan batch to a report-card exam; never overwrite manual marks silently | Scaled mark shows; repeat changes nothing | Disable mapping |

Migrations: marking columns on `lms_online_exam_answer`; `exam_evaluation_batch.result_exam_id`.

### Phase 9: mastery and personalised learning (2 to 3 hours)

- **Current:** quiz, adaptive practice, diagnostics and lesson-linked homework update mastery. Online exams, other homework, assignments and answer sheets do not. Re-marked homework is never re-read.
- **Design:** extend `QuizMasteryBridge` with `source_type` and a unique key on source, attempt, learner and question. Each run adds, corrects or removes evidence, then replays mastery. Republishing changes nothing.
- **Rules:** only final teacher-approved marks; pending answers give nothing; totals without question detail give no concept evidence.
- **Decision:** partial marks count as correct at what share (proposed 50%)?
- **Migration:** one column and unique index. **Risks:** backfill shifts dashboards and recommendations, so dry-run first.
- **Accept:** a second run changes 0 rows; a correction equals a fresh replay; other-school concepts are skipped.
- **Rollback:** disable adapters, delete their evidence by source, replay.

### Phase 10: unused data, missing inputs and full testing (2 to 4 hours)

Worth connecting, using prompts and rules that already run (no new AI calls):

| Gap in the PDF's matrices | Proposal |
|---|---|
| Revision, remedial, activities ignore outcomes and competencies | Pass approved outcomes as context |
| Practical activity ignores Concept Intelligence | Pass misconceptions and real-world sections |
| Paper selection ignores outcomes, Bloom, blueprint | Phase 8 plus outcome coverage report |
| Evidence unused in study documents, decks, training | Pass as page-cited grounding |
| Marking results feed nothing | Phase 9 |
| Goal mapping unused in plans and reports | Use once the Phase 4 adapter is in place |

Leave unused: AI reasoning, the CI index, the chapter crosswalk (tagger plumbing), and manual or uploaded features (H5P, uploaded files).

Full test: one test school from textbook upload to remediation, on an isolated database with mocked providers.

## 5. Dependencies

```
Phase 0 → 1 → 3
Phase 1 → 2 (S7 changes pool counts) and → 8 (Q2)
Phase 2 (S6, S7) → 8 → 9 → 6 (R1)
Phase 4 (C1) → 10 (goal mapping)
Phase 5, 7 are independent after Phase 2
```

## 6. Rules for every phase

- No migration, live data change or deployment without your explicit approval.
- Backend tests run only on a temporary database; the default PHPUnit setup points at the live one.
- Apply migrations by path, not all at once.
- Each phase ends with files changed, database changes, tests run, before and after figures, what remains and deployment readiness. Then it waits.
- Nothing is marked resolved without a test or measurement showing it.

## 7. Decisions taken (29 and 30 December)

1. Phase 0: assessment paused for school 195 only. Keep it disabled.
2. Validated AI questions keep publishing automatically; only failing ones are held. No mandatory teacher approval (replaces the Q2 proposal above).
3. Lesson plans require only academically necessary Concept Intelligence sections; mandatory and optional are distinguished.
4. Teacher training: automatic validation and storage, with progress, failure reasons, retry and optional review.
5. The new curriculum store is primary; the old one is a fallback. No deletion or duplication.
6. Mastery prefers weighted evidence from actual marks, after analysing the existing algorithm. No duplicate evidence on corrections (replaces the threshold proposal).
7. Video: private storage with school-authorised playback; separate approval before changing existing production files.
8. No commit, push, merge, deploy or new branch until the whole implementation is reviewed. Each phase still waits for approval.

Also: keep Gemini-only requirements and the DeepSeek to Gemini fallback; add no Claude API to the AI Stack; no unnecessary paid calls; no tests on the shared database.
