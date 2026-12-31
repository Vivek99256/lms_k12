# Uncommitted changes (all phases)

Internal. Updated after each phase. Nothing here may be committed, pushed, merged or deployed without approval. `AUDIT/` is not in `.gitignore`, so take care not to stage it.

## Backend: `next_lms_erp`, branch `zeel_api1`, base 9e0e7c259

| Phase | File | State |
|---|---|---|
| 1 | app/Http/Controllers/AI/TeachLearnCatalogueAgentController.php | changed |
| 1 | app/Jobs/GenerateChapterAssessmentJob.php | changed |
| 1 | app/Services/QuestionGenerationService.php | changed |
| 1 | app/Services/lms/ChapterAssessmentRunner.php | changed |
| 1 | app/Services/lms/ChapterQuestionBankFiller.php | changed |
| 1 | app/Services/lms/ContentAgentService.php | changed |
| 1 | app/Services/lms/CourseCatalogueHierarchyValidator.php | changed |
| 1 | app/Services/lms/TeachLearnAgentPipelineService.php | changed |
| 1 | config/assessment_bank.php | changed |
| 1 | app/Services/lms/AssessmentIncompleteException.php | new |
| 1 | app/Services/lms/AssessmentRetryPolicy.php | new |
| 1 | tests/Unit/Lms/AssessmentRetryAndCostTest.php | new |
| 1 | tests/Feature/Lms/AssessmentFlowMysqlTest.php | new |
| 2 | app/Http/Middleware/LearnerAccess.php | new |
| 2 | app/Support/ContentTenants.php | new |
| 2 | app/Support/SameSiteRequest.php | new |
| 2 | app/Services/lms/Assessment/AnswerGrader.php | new |
| 2 | app/Services/lms/Assessment/EvidenceVerdict.php | new |
| 2 | tests/Feature/Security/TenantIsolationTest.php | new |
| 2 | routes/web.php | changed |
| 2 | routes/api.php | changed |
| 2 | app/Http/Kernel.php | changed |
| 2 | app/Http/Middleware/VerifyCsrfToken.php | changed |
| 2 | app/Http/Middleware/RequireApiJwt.php | changed |
| 2 | config/api_guard.php | changed |
| 2 | app/Http/Controllers/api/lms/LessonPlanDocumentWriteApiController.php | changed |
| 2 | app/Http/Controllers/lms/lessonplan/lms_lessonplanController.php | changed |
| 2 | app/Http/Controllers/api/ApiLmsCourseController.php | changed |
| 2 | app/Http/Controllers/api/ApiQuestionBankController.php | changed |
| 2 | app/Http/Controllers/api/ApiQuestionPaperController.php | changed |
| 2 | app/Http/Controllers/api/lms/SemanticIntelligenceApiController.php | changed |
| 2 | app/Services/lms/AssessmentPaperBuilder.php | changed |
| 2 | app/Http/Controllers/lms/onlineExamController.php | changed |
| 2 | app/Http/Controllers/lms/pal/palController.php | changed |
| 2 | app/Http/Controllers/lms/counselling/counsellingExamController.php | changed |
| 2 | app/Http/Controllers/api/PAL/CoherenceMapController.php | changed |
| 2 | app/Http/Controllers/lms/pal/CoherenceMapWebController.php | changed |
| 2 | app/Http/Controllers/lms/assessmentQuestionController.php | changed |
| 2 | app/Console/Commands/PAL/SyncLearnerEvidenceCommand.php | changed |
| 2 | app/Services/VideoGeneration/VideoStore.php | changed |
| 2 | app/Services/VideoGeneration/Offline/Render/OfflineVideoStore.php | changed |
| 2 | app/Http/Controllers/api/lms/VideoGenerationController.php | changed |
| 2 | app/Http/Controllers/AI/ExamAssessmentAgentController.php | changed |
| 2 | app/Http/Controllers/AI/EngagementAgentController.php | changed |
| 2 | tests/Feature/LessonPlanDocumentWriteApiTest.php | changed |
| 2 | app/Services/lms/ChapterQuestionBankFiller.php, config/assessment_bank.php, both Phase 1 tests | changed again |
| 2 | app/Support/ProtectedLinks.php | new |
| 2 | app/Http/Middleware/SignProtectedLinks.php | new |
| 2 | app/Console/Commands/LMS/VideoAccessCommand.php | new, not run |
| 2 | app/Services/lms/Assessment/InteractiveGrader.php | new |
| 2 | tests/Feature/Security/ProtectedMediaTest.php | new |
| 2 | app/Http/Controllers/lms/content_library/contentLibraryController.php | changed |
| 2 | app/Services/PAL/Questions/PalInteractiveAnswers.php | changed |
| 2 | config/video_generation.php | changed |
| 2 | tests/Unit/VideoGeneration/Offline/OfflineVideoStoreTest.php | changed |
| 2 | tests/Unit/VideoGeneration/Offline/Support/UsesOfflineSourceDatabase.php | changed |
| 2 | Kernel, routes, AnswerGrader, palController, ApiLmsCourseController, VideoGenerationController, VideoStore, OfflineVideoStore, TenantIsolationTest | changed again |

### Phase 2, final round

| File | State |
|---|---|
| app/Support/ProtectedFiles.php, app/Support/ObjectAccessMigration.php, config/protected_files.php | new |
| app/Http/Controllers/api/lms/ProtectedFileController.php | new |
| app/Console/Commands/LMS/FileAccessCommand.php | new, not run |
| app/Console/Commands/LMS/VideoAccessCommand.php | rewritten, not run |
| app/Http/Middleware/HideAnswerKeys.php, UnsignProtectedLinks.php | new |
| app/Services/lms/Assessment/LearnerPaper.php | new |
| deployment/PROTECTED_FILES.md | new |
| database/migrations/2026_12_30_100000_add_answer_review_menu.php | new, not run |
| database/migrations/2026_12_30_110000_add_answers_final_to_h5p_interactive_video.php | new, not run |
| tests/Feature/Security/AnswerKeyTest.php, ProtectedFilesTest.php, PalReviewWorkflowTest.php | new |
| tests/Feature/Pal/PalInteractiveSubmissionTest.php, PalQuestionFormsTest.php | changed |
| app/Support/ProtectedLinks.php, InteractiveGrader.php, SignProtectedLinks.php, Kernel, routes, config/rbac_modules.php | changed |
| Upload controllers and jobs, H5P controllers, palController, AdaptiveLearningService, RequireStaffRole, exam and interactive video views, SpacesDiagramImageStore | changed |

Open-item fixes: ProtectedFiles, ProtectedFileController, HideAnswerKeys, H5PXapiPipeline, VerifyCsrfToken, routes/web.php, SqaaApiController, sqaa_controller, sqaaReportController, instituteDetailController; frontend `app/sqaa/` (_lib/api.ts, _lib/types.ts, two components).

`git status` in each repository is the authoritative file list.

Migrations pending: the two above.

## Frontend: `lms_k12`, branch `zeel1`, base ac116d4c

| Phase | File | State |
|---|---|---|
| 2 | app/content-view/[id]/page.tsx | new |
| 2 | app/pal/review/page.tsx | new |
| 2 | components/h5p/players/MatchPairsPlayer.tsx | new |
| 2 | app/components/ConditionalApp.tsx | changed |
| 2 | app/_components/ai-stack/catalogue-agent-control-card.tsx | changed |
| 2 | components/h5p/players/types.ts | changed |
| 2 | app/h5p/text_activity/components/player.tsx | changed |
| 2 | lib/pal/exam-answers.ts | changed |
| 2 | app/pal/data/pal.ts | changed |
| 2 | app/pal/exam/page.tsx | changed |
| 2 | app/pal/result/page.tsx | changed |
| 2 final | app/pal/_components/AssessmentInput.tsx | new |
| 2 final | app/pal/_components/DiagnosticPanel.tsx, JourneyStepContent.tsx, PracticePanel.tsx, app/pal/eso/page.tsx | changed |
| 2 final | lib/pal/diagnostic-answers.ts, eso-answers.ts, practice-answers.ts, exam-answers.test.ts | changed |

**Not part of this work:** `app/lms/curriculum-planning/page.tsx` was edited on 30 December at 15:14 by someone else (a link to documents). It was left untouched; check before staging.

Untracked working documents are under `AUDIT/`.

## Live changes already made (not in Git)

| When | Change | Undo |
|---|---|---|
| 29 December 18:52 | `lms_catalogue_agent_state`, school 195: `pipeline_options.generate_assessment = false` | Rollback statement in `PHASE0_VERIFICATION_2026-12-29.md` |

## Phase 3 (2026-12-30)

Report: PHASE3_COMPLETION_2026-12-30.md. No migrations.

Backend (next_lms_erp):
- app/Services/Queue/AiJobRecovery.php, app/Jobs/GenerateChapterAssessmentJob.php, app/Jobs/Middleware/OneAfterAnother.php
- app/Services/lms/ChapterAssessmentRunner.php, app/Services/lms/TeachLearnAgentPipelineService.php
- app/Console/Commands/LMS/RunTeachLearnAgentPipelineCommand.php, app/Domain/AI/Support/GeminiClient.php
- deploy/supervisor-other-queues.conf (new)
- tests/Unit/Queue/AiQueueReliabilityTest.php, tests/Unit/Queue/FrontendPriorityExecutionTest.php, tests/Unit/AiProviderChainTest.php

Frontend (lms_k12): no code changes.

## Phase 4 (2026-12-30)

Report: PHASE4_COMPLETION_2026-12-30.md. No migrations.

Backend (next_lms_erp):
- app/Support/ConceptEligibility.php (new), used in ChapterQuestionBankFiller, ChapterAssessmentRunner, QuestionGenerationService, PedagogicalContentBuilder, CoursePresentation/SourceLoader, StudyDeck/ConceptContextBuilder, VideoGeneration/Offline/SourceDataBuilder, LessonPlanning/ChapterLessonPlanInputs
- app/Services/Documents/Textbook/ConceptIntelligenceBackfill.php, app/Console/Commands/LMS/BackfillConceptIntelligenceCommand.php (new)
- app/Services/Curriculum/CurriculumReadRepository.php, config/curriculum.php (new), lms/nextAPI/lmsCurriculumController.php
- tests/Unit/Lms/ConceptEligibilityTest.php, ConceptIntelligenceBackfillTest.php, CurriculumReadRepositoryTest.php (new)

## Phase 5 (2026-12-30)

Report: PHASE5_COMPLETION_2026-12-30.md. No migrations.

Backend (next_lms_erp):
- app/Services/LessonIntelligence/MacroPlanService.php
- app/Services/LessonPlanning/ChapterLessonPlanOrchestrator.php, ChapterLessonPlanInputs.php, config/lessonplans.php
- tests/Unit/Lms/MacroPlanDistributionTest.php, tests/Unit/LessonPlanning/MandatorySectionsTest.php, tests/Feature/LessonPlanning/LessonScheduleFlowTest.php (new)

Frontend (lms_k12):
- app/_components/lesson-teacher-select.tsx (new)
- app/lms/monthly-plan/page.tsx, app/lms/lesson-plan/page.tsx
- app/course-master/lesson-plan/[courseId]/page.tsx, LessonIntelligencePanel.tsx

## Phase 6 (2026-12-30)

Report: PHASE6_COMPLETION_2026-12-30.md. No migrations.

Backend (next_lms_erp):
- app/Services/lms/PedagogicalContentBuilder.php, ContentAgentService.php, TeachLearnAgentPipelineService.php, Eso/TeachLearnEsoRegistry.php
- app/Http/Controllers/api/lms/PrayogshalaApiController.php, ClassWeakConceptsApiController.php (new), routes/api.php, config/course_presentation_pilot.php
- tests/Feature/Lms/PrayogshalaReviewQueueTest.php, ClassWeakConceptsTest.php (new)

Frontend (lms_k12):
- lib/teacher-training-status.ts and its test (new)
- app/course-master/[courseId]/chapters/sideDrawer.tsx, WeakConceptPicker.tsx (new)
- app/course-master/practical-review/page.tsx (new), app/course-master/page.tsx, data/prayogshala.ts

Outside the repositories: C:\vivek work\backups\teacher-resource-scripts-2026-12-30.tar.gz

## Phase 7 (2026-12-30)

Report: PHASE7_COMPLETION_2026-12-30.md. No migrations.

Backend (next_lms_erp):
- app/Jobs/GenerateVideoPlanJob.php, app/Http/Controllers/api/lms/VideoGenerationController.php, routes/api.php
- app/Services/VideoGeneration/Offline/SourceDataBuilder.php, tests/Unit/VideoGeneration/Offline/OfflineVideoApiTest.php
- tests/Unit/VideoGeneration/ReviseFailureKeepsPlanTest.php (new)

Frontend (lms_k12):
- components/videoGeneration/VideoProjectStep.tsx, lib/videoGeneration/api.ts, types.ts

## Phase 8 (30 December 2026) — questions, exams and marking

Backend (`next_lms_erp`):
- `app/Http/Controllers/api/ApiLmsCourseController.php` (level, type and status filters)
- `app/Http/Controllers/api/lms/ExamMarkingApiController.php` (new), `ScanReportCardApiController.php` (new)
- `routes/api.php` (lms/exam-marking, exam-evaluation/batches/{id}/report-card)
- `database/migrations/2026_12_30_000001_*`, `2026_12_30_000002_*` (new, not applied)
- `tests/Feature/Lms/QuestionLevelFilterTest.php`, `ExamMarkingTest.php`, `ScanReportCardTest.php` (new)
- `tests/Unit/QuestionGeneration/QuestionFormatsTest.php` (line endings)

Frontend (`lms_k12`):
- `app/exam/data/aiPaper.ts`, `app/exam/exam-creation/page.tsx`
- `lib/exam/blueprint-paper.ts` and test (new)
- `app/course-master/marking-queue/page.tsx`, `data/exam-marking.ts` (new), `app/course-master/page.tsx` (link)
- `app/lms/exam/_exam-evaluation/ReportCardPanel.tsx` (new), `api.ts`, `ExamEvaluation.tsx`
- `AUDIT/PHASE8_COMPLETION_2026-12-30.md`

## Phase 9 (30 December 2026) — mastery from exam marks

Backend (`next_lms_erp`):
- `app/Services/Assessment/QuizMasteryBridge.php`, `app/Services/PAL/Runtime/BktEngine.php`, `app/Services/PAL/Coherence/MasteryUpdater.php`
- `app/Services/LessonPlanning/Scheduling/LessonAssessmentService.php` (re-marked homework)
- `app/Http/Controllers/api/lms/ExamMarkingApiController.php`, `lms/onlineExamController.php`, `api/ExamEvaluationApiController.php` (hooks)
- `app/Console/Commands/PalExamMastery.php` (new), `config/pal.php` (`mastery_from_exams`, default off)
- `database/migrations/2026_12_30_000003_*` (new, not applied)
- `tests/Feature/Assessment/ExamMasteryBridgeTest.php` (new), `QuizMasteryBridgeTest.php` (port can be set with `ISOLATED_DB_PORT`)

Frontend: `AUDIT/PHASE9_COMPLETION_2026-12-30.md`.

## Phase 10 (30 December 2026)

Backend (`next_lms_erp`):
- `app/Services/StudyDeck/ConceptContextBuilder.php`, `Documents/Writers/{Activity,RevisionNotes,Remedial,TopicRevision}Writer.php`
- `app/Services/lms/Prayogshala/PrayogshalaGenerator.php`
- `app/Services/QuestionGeneration/H5p/AbstractH5pContentType.php` (minus sign)
- `app/Http/Controllers/api/lms/ClassWeakConceptsApiController.php`, `ApiLmsCourseController.php` (`g_lo_code`)
- `tests/Unit/QuestionGeneration/Support/` (new) and five test files there

Frontend: `app/exam/data/aiPaper.ts`, `app/exam/exam-creation/page.tsx`, `lib/exam/outcome-coverage.ts` and test, `AUDIT/PHASE10_COMPLETION_2026-12-30.md`, `AUDIT/FINAL_VERIFICATION_2026-12-30.md`.
