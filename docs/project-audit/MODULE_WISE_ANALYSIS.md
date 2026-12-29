# Scholar Suite frontend - module-wise analysis

Read-only audit, 2026-12-14, branch `rajesh`. Companion to PROJECT_ARCHITECTURE.md.
Labels: **VERIFIED** = file read or counted by script (path cited). **ASSUMPTION** = inferred, not confirmed in code.
Counts (LOC, `fetch(` calls, `any` casts, lint suppressions, hardcoded hosts) come from a Node scan over `app/**/*.ts(x)` (VERIFIED). No credentials or personal data are included; external webhook hosts are named as findings without their secret-looking path segments.

## 0. Cross-cutting issues (apply to many modules)

| # | Finding | Evidence | Label |
|---|---|---|---|
| X1 | Backend fallback host `https://dev.triz.co.in` and loopback `http://127.0.0.1:8000` are hardcoded, against `CLAUDE.md` 3.1 | `app/components/utils/api_url.tsx:resolveAiBaseUrl` (~lines 128, 143); `app/_components/graph/graph-session.ts:32-34` | VERIFIED |
| X2 | The same `getDefaultBaseUrl` / `resolveBackendBaseUrl(untrustedBackendBaseUrl(...), 'https://dev.triz.co.in')` block (~30 lines) is copy-pasted into at least 7 route handlers | `app/api/{ai-pipeline/[module],curriculum-planning/agent-control,engagement/agent-control,exam-assessment/agent-control,fees/agent,fees/agent-control,pal/agent-control}/route.ts` lines ~12-52; `dashboard/admin/route.ts` has another variant | VERIFIED |
| X3 | Most `app/api` routes do not verify the JWT. Only 4 files import a session helper (`agents/_lib/handler.ts`, `integration-configs/_store.ts`, `process/convert/route.ts`, `screenCandidate/route.ts`). Others forward the caller's header and rely on Laravel (`api.session`). Contradicts `CLAUDE.md` 3.2 and 10. | grep of `app/api` for `requireSession|checkSessionToken|readSessionToken`; `dashboard/admin/route.ts` header comment | VERIFIED (absence by grep); runtime impact ASSUMPTION |
| X4 | `live-chat/*` routes have no authentication, take `sessionId` from the query string, and fall back from MySQL (`LIVE_CHAT_DB_*`) to a process-local in-memory store, so state differs per server instance. Uses `(session as any)`. | `app/api/live-chat/messages/route.ts`; `lib/live-chat/db.ts` | VERIFIED |
| X5 | Zod is used in only 3 of 90 route handlers (`ai/assistance-tickets`, `ai/field-edit`, `process/convert`) and in 0 page folders; `CLAUDE.md` 10 requires a Zod body schema in every handler | scan field `zod` | VERIFIED |
| X6 | `erp-client.ts` is a session/header helper only; no shared typed API layer, so each module hand-writes `fetch(`${session.baseUrl}/api/...`)` (lms 89, pal 76, fees 63, h5p 46, course-master 39, student 27, library 23, admissions 21, exam 18) | `lib/erp-client.ts`; scan field `fetch` | VERIFIED |
| X7 | `installErpAuthFetch()` patches global `window.fetch` to attach the bearer token to ERP-origin requests lacking one | `lib/erp-client.ts:installErpAuthFetch` | VERIFIED |
| X8 | JWT and full login payload kept in `localStorage` (`userData`); 20+ files read localStorage directly (fees 28, pal 21, student 20, lms 20, exam 16) | `contexts/AuthContext.tsx`; scan field `ls` | VERIFIED |
| X9 | Files over 1,500 lines: `course-master/[courseId]/chapters/page.tsx` (7,235), `_components/ai-stack/catalogue-agent-control-card.tsx` (5,308), `lms/exam/page.tsx` (4,218), `exam-assessment-agent-control-card.tsx` (3,367), `pal/eso/page.tsx` (3,099), `automations-screen.tsx` (2,934), eight talent-management center components (1,663-2,868), `organization_managment/Department/page.tsx` (2,153), `fees/collect/page.tsx` (2,443), `admissions/admission_enquiry/page.tsx` (1,893), `components/ChatbotPanel.tsx` (1,805). `CLAUDE.md` 4 asks for extraction beyond ~200 lines. | scan field `big` | VERIFIED |
| X10 | Lint suppressions: 139 `react-hooks/set-state-in-effect`, 86 `react-hooks/exhaustive-deps`, 37+ `@next/next/no-img-element`. `@ts-ignore`/`@ts-nocheck` count is 0. | grep over `app/` | VERIFIED |
| X11 | TODO/FIXME almost absent (one real marker: `course-master/data/chapters.ts:884` "TODO(backend): confirm the real store endpoint + field contract"). Incompleteness is signalled by prose ("coming soon", demo data), not markers. | grep over `app lib packages components` | VERIFIED |
| X12 | Third-party automation webhooks hardcoded in client code: `talent-management/_lib/recruitment-api.ts:216` (GET with job description and AI analysis in the query string to an n8n host) and `task-management/my-tasks/components/create-task-modal.tsx:381` (POST to an n8n `webhook-test` URL with task title, description, assignee ids, department). Errors swallowed; a test endpoint in production code; data leaves the tenant boundary. | files cited | VERIFIED |
| X13 | `dangerouslySetInnerHTML` appears 70 times; every `.tsx` that contains it also references sanitisation except 3 where the match is a comment (`components/questionBank/QuestionBankQuestionCard.tsx`, `h5p/text_activity/components/player.tsx`) or a static `<style>` block (`pal/journey/_components/path/PathJourneyView.tsx:703`). No unsanitised HTML sink found. | node scan | VERIFIED |
| X14 | Duplicate or misspelled route folders: `organization-management` vs `organization_managment` (+ `oragnization_profile`), `documents` vs `documents_new`, `admission-Enquiry` vs `admissions/admission_enquiry`, `student` vs `students`, `sqaa`/`sqaa_master`/`sqaa_document_report`, `proxy_master`/`proxy_report`/`todays_proxy_report`, `classteacher`/`classteacherReport`; capitalised `Inventory`/`Transportation`/`Utility`; snake_case `easy_com`, `front_desk`, `inward_outward` against the kebab-case rule. Rewrites in `next.config.ts` paper over some. | directory listing | VERIFIED |
| X15 | Segments `app/connectors`, `app/mcp`, `app/versions`, `app/version-docs` contain no ts/tsx | scan | VERIFIED (empty of ts/tsx); purpose ASSUMPTION |
| X16 | Console output in production paths: `course-master/[courseId]/chapters/sideDrawer.tsx:1041-1048` logs the generation prompt and chapter/course data; `course-master/lesson-plan/[courseId]/page.tsx:958-961`; `hrit/attendance-management/attendance-reports/page.tsx:615-623`; `students` (5) | grep `console.log` | VERIFIED |
| X17 | Tests: the `test` script globs only `lib/**` and `packages/**`; no page tests and no `app/api` integration tests despite `CLAUDE.md` 9. One DOM test (`app/components/OrchestrationProgress.dom.test.tsx`) is outside the glob. | `package.json` | VERIFIED |

## 1. Module table

P = page.tsx count, LOC = TS/TSX lines, F = `fetch(` calls, any = `: any / as any`, hard = hardcoded http(s)/localhost matches (includes doc links). Backend references: PROJECT_ARCHITECTURE.md section 7.

| Segment | P | LOC | F | any | hard |
|---|---|---|---|---|---|
| pal | 67 | 77,492 | 76 | 14 | 24 |
| lms | 43 | 47,583 | 89 | 1 | 8 |
| _components (ai-stack, graph) | 1 | 42,893 | 1 | 7 | 20 |
| talent-management | 12 | 39,542 | 17 | 30 | 7 |
| h5p | 61 | 37,346 | 46 | 1 | 5 |
| fees | 52 | 35,907 | 63 | 1 | 4 |
| course-master | 7 | 34,823 | 39 | 0 | 2 |
| hrit | 15 | 22,203 | 4 | 3 | 3 |
| student | 40 | 20,464 | 27 | 1 | 0 |
| general | 15 | 15,516 | 15 | 2 | 2 |
| admissions | 22 | 15,484 | 21 | 1 | 0 |
| capability-intelligence | 6 | 14,155 | 6 | 2 | 0 |
| organization-management | 10 | 12,038 | 6 | 52 | 1 |
| ai | 15 | 10,660 | 1 | 1 | 2 |
| organization_managment | 2 | 10,190 | 10 | 0 | 0 |
| task-management | 13 | 9,632 | 7 | 1 | 5 |
| components (shared) | 0 | 9,368 | 5 | 1 | 11 |
| enterprise-brain | 33 | 9,273 | 0 | 0 | 0 |
| attendance | 5 | 8,832 | 2 | 1 | 0 |
| documents | 2 | 8,777 | 6 | 0 | 0 |
| exam | 9 | 7,717 | 18 | 0 | 0 |
| platform-services | 10 | 7,364 | 0 | 1 | 0 |
| dashboard | 1 | 7,276 | 4 | 0 | 0 |
| library | 14 | 6,804 | 23 | 1 | 0 |
| alumni | 23 | 6,720 | 3 | 0 | 0 |
| students | 13 | 6,514 | 1 | 1 | 0 |
| result | 25 | 6,199 | 0 | 1 | 0 |
| admin-services | 22 | 6,142 | 0 | 0 | 0 |
| Utility | 8 | 3,984 | 0 | 0 | 0 |
| user | 6 | 2,966 | 2 | 1 | 0 |
| hostel | 30 | 2,555 | 3 | 0 | 0 |
| front_desk | 14 | 2,517 | 5 | 0 | 1 |
| teach-learn | 11 | 2,188 | 1 | 0 | 0 |
| easy_com | 16 | 2,148 | 1 | 1 | 1 |
| Transportation | 17 | 2,113 | 2 | 0 | 0 |
| Inventory | 24 | 1,952 | 2 | 0 | 0 |

(All numbers VERIFIED from the scan; smaller segments are in section 3.)

## 2. Detailed module notes

### 2.1 pal (adaptive learning)
- **Purpose**: diagnostic, learn, adaptive, application lab, journey, ESO, explanation lab, experiments, intervention, teacher insights. 67 pages, 214 files. VERIFIED.
- **Key files**: `app/pal/eso/page.tsx` (3,099), `pal/data/pal-diagnostic.ts` (2,037), `pal/data/pal.ts` (1,923), `pal/journey/data/pal-journey.ts` (2,213), `pal/_components/JourneyStepContent.tsx` (2,016); Next routes `app/api/pal/{submit,pedagogy-engine,content-model,journey-images,agent-control}`.
- **Backend**: `lms/pal/{learn/concept,diagnostic/attempt|chapter|history,adaptive/chapter,application-lab/scope/chapter}`, `/api/pal/{submit,pedagogy-engine,coherence,content,h5p}`; backend `routes/pal_api.php` (`api.jwt`), `pal_eso_api.php`. VERIFIED.
- **Workflow**: diagnostic, adaptive path, application/virtual lab, feedback, completion; teacher "view as" student. ASSUMPTION on order (inferred from data file names).
- **Incomplete**: `pal/learning-intelligence/teacher-insights/page.tsx:6` states features are disabled behind a "coming soon" panel. VERIFIED.
- **Hardcoded**: `app/api/pal/journey-images/route.ts` lines 67, 109, 153-170: calls Openverse and Wikimedia directly and falls back to about 20 hardcoded Unsplash URLs; no session check. VERIFIED.
- **Duplicate/placement**: logic-bearing files `pal/data/pal-progression.ts`, `pal-intervention.ts` sit in the app tree while `CLAUDE.md` 3.6 says adaptive routing belongs in `packages/ai-intelligence-core`; `lib/pal` and `lib/new-pal` also coexist. ASSUMPTION (names only).
- **Validation**: 76 fetches, 246 `catch`, `any` 14, 17 lint suppressions.

### 2.2 lms
- **Purpose**: assignments, worksheets, projects, homework, exam, lesson plan, monthly/syllabus plan, teacher diary, timetable, leaderboard, portfolio, social collaborative, virtual classroom, student analysis, activity stream, question-wise report. 43 pages, 125 files. VERIFIED.
- **Key files**: `lms/exam/page.tsx` (4,218), nine data/service modules under `lms/data/`.
- **Backend**: `lms/lmsmapping`, `lms/lb_master`, `lms_lessonplan`, `api/question-paper[-templates]`, `api/intelligence/lesson-plan-periods|lesson-plan-lookup`, `frontdesk/book_list`, `school_setup/lessonplanningReport`; `routes/lms.php`. VERIFIED.
- **Mock data**: `lms/data/virtualClassroom.ts:48` defines `DEMO_VIRTUAL_SESSIONS` (named teachers, fake meeting URLs) and falls back to it when the API call fails or no session exists (lines ~124, 176-185). The create path does `DEMO_VIRTUAL_SESSIONS.unshift(...)` (line ~222), so a failed create can appear to succeed. `lms/virtual-classroom/page.tsx:52` seeds a placeholder meeting URL. VERIFIED code; user-visible impact ASSUMPTION.
- **Duplicate**: question-paper UIs in `lms`, `exam`, `app/components/questionBank`, Next `app/api/question-paper`, backend `platform/question_papers.php`. Overlap ASSUMPTION.

### 2.3 h5p
- **Purpose**: interactive content authoring and players (scenario-based, branching, interactive video, flashcards, text activity, drag-and-drop, question bank). 61 pages, 120 files. VERIFIED.
- **Key files**: `h5p/data/h5p.ts` (2,087), `h5p-branching.ts`, `h5p-content-types.ts`, `question-bank-library.ts`; docs `docs/h5p-*.md`.
- **Backend**: `h5p/scenario_based[/ai-draft|/media]`, `h5p/h5p_interactive_video`, `h5p/h5p_flashacard`, `h5p/h5p_branching_scenario/generate`, `/api/pal/h5p/xapi`, `/api/lms-question-bank`; `routes/lms.php` (`H5PIndexController`, `H5PQuestionBankController`, `H5PScenarioController`). VERIFIED.
- **Issues**: 14 `dangerouslySetInnerHTML` (sanitised per X13), 31 lint suppressions, 46 ad hoc fetches. Media upload validation (`CLAUDE.md` 5) not verified: ASSUMPTION.

### 2.4 fees
- **Purpose**: config master, collect, breakoff, circulars, late fees, other-fee map, online gateway, reconciliation, receipt reprint, reports, fees intelligence, AI agent. 52 pages, 98 files. VERIFIED.
- **Key files**: `fees/collect/page.tsx` (2,443), `fees/master/fees-config-master/page.tsx` (1,789), `fees/intelligence/_components/fees-intelligence-screen.tsx` (1,769); `app/api/fees/*`.
- **Backend**: `fees/fees_config_master`, `fees/fees_collect/*`, `fees_circular_master`, `fees_late_master`, `other_fee_map`; `routes/fees.php` (`fees_collect_controller`, `tblfeesConfigController`), `FeesDashboardApiController`, `FeesRefundApiController`, `platform/fees_intelligence.php`. VERIFIED.
- **Workflow**: search student, show dues, collect (cash/online), receipt, reconcile, refund; concession requests via `/api/platform/fees/concession-requests`. ASSUMPTION on step order.
- **Issues**: 33 lint suppressions, 7 `dangerouslySetInnerHTML` (print templates, sanitised per X13), 28 localStorage reads; money-handling page is one 2,443-line component; 15 report routes are one-line proxies with no Next-side auth or validation (X3, X5). Backend transaction use is outside this audit.
- **Agent**: "Fee reminder drafter" preset in AI Stack (project memory); `fees/agent/route.ts` carries the X2 URL block. VERIFIED route.

### 2.5 course-master
- **Purpose**: courses, chapters, lesson plans, authoring, concept intelligence, coherence map, semantic intelligence, question bank. 7 pages, 34.8k LOC. VERIFIED.
- **Key files**: `[courseId]/chapters/page.tsx` (7,235, largest in repo), `lesson-plan/[courseId]/page.tsx` (2,677), `[courseId]/chapters/sideDrawer.tsx` (1,758), `data/chapters.ts` (1,717).
- **Backend**: `api/lms/coherence-map/relations`, `api/lms/concept-intelligence/tab-labels`, `api/lms/content/author`, `api/lms-study-deck/pdf`, `api/lms-chapter-content`, `api/intelligence/questions/generate`, `api/semantic-intelligence`, `api/question-bank/*`, `lms/new_chapter_master`. VERIFIED.
- **TODO**: `data/chapters.ts:884`. **Console logs**: X16. **Other**: 39 fetches, 5 `dangerouslySetInnerHTML`. VERIFIED.
- **Duplicate**: `course-master/data/{courses,lmsCourses,curriculum,questionBank}.ts` vs `app/subjects`, `app/chapters`, `lib/curriculum-planning`: ASSUMPTION.

### 2.6 hrit (HR, payroll, leave, attendance)
- 15 pages, 98 files, 22k LOC; sections attendance-management, leave-management, payroll-management, communication. VERIFIED.
- **Backend**: `/api/attendance/regulariz*`, `/api/leave/*`, `monthly-payroll-report/pdf`, `salary-certificate-pdf-download`; `routes/hrms.php` (`PayrollController`), `api.php` `hrms` group (`api.session`), controllers `Leave/`, `Payroll/`, `HRITDashboard/`. VERIFIED.
- **Incomplete**: `attendance-management/attendance-reports/page.tsx:615-623` Export, Print and Save handlers only `console.log`; `leave-management/leave-dashboard/components/RecentLeaveRequests.tsx:102` contains a logging-only action (intent ASSUMPTION). VERIFIED lines.
- Only 4 direct `fetch(` calls; the rest go through helpers in `hrit/_lib` (not enumerated: ASSUMPTION).

### 2.7 talent-management
- Recruitment (job postings, applications, AI candidate screening), onboarding, performance, development/career paths, mobility/succession, certifications, offboarding, compensation, administration. 12 pages, 70 files, 39.5k LOC. VERIFIED.
- **Key files**: eight center components of 1,663-2,868 lines (X9); `_lib/recruitment-api.ts`; `app/api/screenCandidate/route.ts` (uses session helper).
- **Backend**: `/api/talent/*`, `/api/performance/*`, `/api/mobility/*`, `/api/onboarding/*`, `/api/offboarding/*`, `api/talent-offer-letter`; `routes/talent_management.php` with `hr.manage`. VERIFIED.
- **Incomplete**: `compensation/page.tsx:13-21` documents a "coming soon" placeholder required by the migration brief. `administration/components/admin-tabs.tsx:506-550` is a manual setup guide linking to Google, Microsoft, LinkedIn and DocuSign consoles. VERIFIED.
- **Hardcoded**: n8n webhook (X12). **Types**: 30 `any`.

### 2.8 task-management
- My tasks, assignment, audit logs, KRA/KPI, repeat tasks. 13 pages, 77 files, 9.6k LOC. Backend `routes/task_management.php` (prefix `task-management`) and legacy `task/*`. VERIFIED.
- **Issues**: n8n `webhook-test` POST (X12); a browser `CustomEvent('notificationUpdated')` is dispatched after task creation (`create-task-modal.tsx` ~line 377), a local notification path parallel to the Notification platform service. VERIFIED line; overlap ASSUMPTION.

### 2.9 student and students
- **student** (40 pages, 76 files, 20k LOC): `app/student/page.tsx` 1,979 lines; calls `/api/proxy`, `lms/new_curriculum`, `get_admin*`, `/api/mcp/tools/call`, `/api/agents`, `/api/ai/modules/students/usage`; 20 localStorage reads. VERIFIED.
- **students** (13 pages, 6.5k LOC): `/api/students/dashboard/summary`, `/api/students-dashboard/insights`; 5 `console.log`. VERIFIED.
- Two sibling roots for one domain (X14). Backend `routes/student.php`.

### 2.10 organization-management and organization_managment
- **organization-management** (10 pages, 12k LOC): employee directory, compliance library, disciplinary library, role and permissions, reports, knowledge graph, AI stack, communication. Backend `routes/organization_management.php` (`KnowledgeGraphController`). 52 `any`, for example `employee-directory/components/edit-employee/personal-info-tab.tsx:24-26` (`employee: any; departments: any[]; jobRoles: any[]`). VERIFIED.
- **organization_managment** (2 pages, 10k LOC): `Department/page.tsx` (2,153), `oragnization_profile/page.tsx` (1,906); calls `api/ai-sop/*`, `api/departments/hierarchy`, `api/departments-management/*`, `settings/organization_data`; backend `AiSopGenerationController`. VERIFIED.
- Both own org-structure screens (X14); functional overlap ASSUMPTION.

### 2.11 admissions and admission-Enquiry
- 22 pages, 48 files, 15k LOC; `admissions/admission_enquiry/page.tsx` 1,893 lines; public form `app/admission-Enquiry/page.tsx` (385 lines) reachable by rewrite `/admission-enquiry`; registration and confirmation via rewrites. AI hooks `/api/ai/modules/admissions/usage`, `/api/agents`, `/api/mcp/tools/call`. Backend `routes/admission.php`, `api.php:527`, `AdmissionsDashboardApiController`. VERIFIED.
- Public enquiry form posts to Laravel with no Next-side validation or rate limit (no `app/api` route involved); Laravel throttling ASSUMPTION.

### 2.12 attendance and face_attendance
- **attendance** (5 pages, 8.8k LOC): `student/student_attendance`, `show_monthwise_student_attendance`, `save_student_attendance`; backend `routes/student.php:88`. VERIFIED.
- **face_attendance** (2 pages, 1.2k LOC, 7 fetch, 4 suppressions): `/api/proxy`, `/api/proxy-file`; backend `FaceAttendanceApiController`. Image upload MIME/size checks not verified (ASSUMPTION).

### 2.13 exam, exam-assessment, result, quiz, subjects, chapters
- **exam** (9 pages, 7.7k LOC, 18 fetch, 16 localStorage reads): online exam, attempt, proctoring (`api/exam-proctoring`), progress reports; backend `routes/lms.php:319-320`, `ExamProctoringApiController`. What is stored client-side during an attempt not inspected (tamper risk ASSUMPTION).
- **exam-assessment** (1 page): agent control via `/api/ai/exam-assessment/*`, X2 route duplication.
- **result** (25 pages, 6.2k LOC, 0 fetch): `/api/proxy`, `storage/upload_result/`; backend `routes/result.php`, `resultapi.php`.
- **quiz** (3 pages), **subjects** (3 pages, `/api/lms-courses`), **chapters** (1 page): small consumers. VERIFIED.

### 2.14 library, hostel, Inventory, Transportation, front_desk, inward_outward, easy_com, alumni, alumni-portal
- **library** (14 pages, 6.8k LOC, 23 fetch): `/api/library/books-list`, `library-dashboard/{summary,insights}` (`api.cache:60`). VERIFIED.
- **hostel** (30 pages, 2.6k LOC, 3 fetch): thin CRUD over `hostel-setup/{module}`. VERIFIED.
- **Inventory** (24 pages, 1.9k LOC), **Transportation** (17 pages, 2.1k LOC): generic CRUD over `api/inventory/{module}` and `api/transportation-setup/{module}` (`InventoryApiController`, `TransportationApiController`); capitalised folder names break the kebab-case rule. VERIFIED.
- **front_desk** (14), **inward_outward** (9), **easy_com** (16): `/api/proxy` plus `storage/` file URLs (photo/video gallery, documents). VERIFIED.
- **alumni** (23 pages, 6.7k LOC, 119 `catch`) and **alumni-portal** (7 pages): all via `/api/proxy` and `/api/proxy-file`; backend `routes/alumni.php`, `alumni_portal.php`. VERIFIED.
- Repeated list/CRUD scaffolding per entity rather than a shared generic page: ASSUMPTION.

### 2.15 enterprise-brain
- 33 pages, 50 files, 9.3k LOC, 0 direct fetch (data through `lib/brain`): analytics, automation, capabilities, foundation, governance, ingestion, intelligence-loop, knowledge, settings. Backend `routes/brain.php` (`brain.auth`, `brain.tenant`, `brain.permission:read`). Docs `docs/enterprise-brain/`. VERIFIED.
- `automation/agents/page.tsx:19` comment rejects a "coming soon" badge; status is rendered from registry data. VERIFIED.

### 2.16 platform-services, platform-administration, platform-roadmap
- **platform-services** (10 pages, 7.4k LOC, 0 fetch): audit, dashboard, event-bus, files, notification, reports, scheduler, workflow, versions; `workflow/_components/WorkflowConsole.tsx` 1,613 lines. Endpoints `/api/platform/workflow/runs`, `/api/platform/fees/concession-requests`. Backend `routes/platform.php` and `routes/platform/*`, `perm:platform.<svc>,<action>`. VERIFIED.
- **platform-administration** (`page.tsx:22`) and **platform-roadmap** show status markers from a registry, including "coming soon"; see `docs/placeholder-build-plan-status.md`. VERIFIED header comment.

### 2.17 documents, documents_new, document-templates, import-data
- **documents** (2 pages, 30 files, 8.8k LOC, 16 suppressions) is the legacy aggregation dashboard plus IDMS components. **documents_new** (55 lines) mounts the new IDMS at `/documents_new` by explicit design (header comment) with a client-side `canAccessDocuments` guard and Laravel 403s as the real control. Two overlapping routes with no retirement plan found: ASSUMPTION.
- **document-templates**: `api/document-templates` (`DocumentTemplateApiController`).
- **import-data** (1 page): 4-step import through Next routes `import/{tables,parse,match-fields,process}`; `tables` and `match-fields` have no session check in Next (X3); upload size/MIME handling (`MAX_UPLOAD_BYTES`) not verified (ASSUMPTION).

### 2.18 teach-learn, ai, engagement, curriculum-planning, AI Stack
- **teach-learn** (11 pages): menu categories and catalogue agent; backend `routes/ai.php:455`. Planner/orchestrator in Laravel with ~59 pre-existing backend test failures (project memory, not re-verified).
- **ai** (15 pages, 10.7k LOC), **ai-journey**, **ai-reports**, **ai-platforms** (136 lines: static catalogue of third-party AI sites with 9 hardcoded external URLs and CDN logos; VERIFIED).
- **Agent-control pattern**: engagement, curriculum-planning, exam-assessment, pal and fees each call `/api/ai/<module>/agent/{start,stop,run-now,interval}` and `recommendation-intelligence` through near-identical Next route files (X2). VERIFIED.
- **`app/_components/ai-stack`**: 34 files; `catalogue-agent-control-card.tsx` 5,308 lines, `exam-assessment-agent-control-card.tsx` 3,367, `automations-screen.tsx` 2,934, `template-design-canvas.tsx` 2,211; per-module agent control cards are separate copies of one shape. Sizes VERIFIED; internal duplication ASSUMPTION (not diffed). `CLAUDE.md` 3.4 says capability additions need only the registry; per-module cards suggest otherwise (ASSUMPTION).
- **Chatbot**: `app/components/ChatbotPanel.tsx` is 1,805 lines against the "thin presentation component" rule; `app/components` has 22 localStorage reads. VERIFIED counts.

### 2.19 dashboard, modules, general, admin-services, user, profile, Utility, academic_setup
- **dashboard** (1 page, `RoleWorkspaceDashboard.tsx` 1,636): six `app/api/dashboard/*` routes plus `/api/role-workspace/*` and `/api/brain/*`; routes unauthenticated at the Next layer (X3). VERIFIED.
- **modules** (3 pages): `/api/module-dashboard/summary`, `/api/module-menu-categories`.
- **general** (15 pages, 15.5k LOC, 16 suppressions): `api/general-setup/`, `fields-configuration`, `menu-rights`, `onboarding-modules`, `/api/process/convert`. VERIFIED.
- **admin-services** (22 pages, 6.1k LOC, 0 fetch, 16 suppressions): data source not traced (ASSUMPTION: via `services/` or `lib`).
- **academic_setup** (`api/academic-setup/`), **user**, **profile** (`api/own-profile`), **Utility**: small admin screens.

### 2.20 Career and capability family
- **career-awareness** (321 LOC, no fetch, no `catch`), **career-counselling** (10 suppressions, 1 `dangerouslySetInnerHTML`; `lms/lmsCounsellingExam`, `lms/lmsMBTIPaper`), **career-explorer** (14 suppressions, 2 `dangerouslySetInnerHTML`), **career-intelligence**, **capability-intelligence** (14k LOC; `competency-library/components/competency-library.tsx` 1,986), **people-competency** (9 pages, 701 LOC). Backend `routes/competency_management.php`, `skill.php`. VERIFIED counts.

### 2.21 Legacy proxy-based pages and migration placeholders
- `proxy_master`, `proxy_report`, `todays_proxy_report`, `teacher_daily_report`, `teachertransfer`, `classteacher`, `classteacherReport`, `user_log`, `sqaa*`, `timetable`, `bazar`: single-page screens with about one fetch each relaying legacy Laravel web routes via `/api/proxy`, which rewrites `proxy_master*` to `school_setup/` (`app/api/proxy/route.ts:resolveTargetPath`). The generic relay is gated only by `isSafeRelayPath` (allowlist strength not read: ASSUMPTION).
- **Stubs**: `settings`, `sqaa_master`, `sqaa_document_report`, `learning-outcome/*`, `reports/*`, `integration/*` are 6-25 line wrappers. The three `learning-outcome` pages (`lo-master`, `indicator-mapping`, `reports`) all render `MigrationModulePage` (`app/migration-modules/MigrationModulePage.tsx`), a generic read-only record viewer on `api/migration-modules/<module>`; its title map also covers `bazar-upload`, `dynamic-reports`, `biomatrix`, `broken-links`, `nomenclature`. These modules have no create/edit workflow. VERIFIED.
- **pay** (715 LOC, `api/public-pay/`): public payment page, session-less by nature; backend `routes/public_pay.php`; relay tests in `lib/security/payment-relay.test.ts`. VERIFIED.

### 2.22 Auth pages and misc
- **login** (528 LOC), **forgot-password** (25 lines, `/api/forgot-password`), **mobile-bridge** (92 lines), **onboarding**, `error.tsx`, `global-error.tsx`, `not-found.tsx`. VERIFIED.
- **docs**: `app/docs` has 4 pages; `/api/docs/search` and `/docs/*` trace `./docs/**/*` into the deployment (`next.config.ts:outputFileTracingIncludes`), so internal docs including this audit folder ship with the build. Whether `/docs/*` serves them publicly is ASSUMPTION (route not read).
- **mcp**, **connectors**, **versions**, **version-docs**: no ts/tsx; runtime surface is `app/api/mcp/*`, `app/api/versions`, `lib/connectors`. VERIFIED.

## 3. Remaining small segments
`bazar` (2 pages, upload to `api/migration-modules/bazar-upload`), `interactions` (26 lines), `integration` (7 pages, 145 LOC, static), `data` (5 files, 2k LOC static datasets), `lib` (1 file), `hooks` (menu-rights and permission hooks), `_lib` (menu-category registry client), `curriculum-planning` and `engagement` (agent UI, 0 or 2 pages), `timetable` (3 files, 0 pages, shared components). VERIFIED counts.

## 4. Consolidated bug and risk list (highest first)

| Rank | Finding | Evidence | Label |
|---|---|---|---|
| 1 | Unauthenticated live-chat API with per-process in-memory fallback | X4 | VERIFIED |
| 2 | Next route layer verifies JWT on only 4 of 90 routes, contrary to project rules | X3 | VERIFIED |
| 3 | Task and recruitment data posted to hardcoded external n8n endpoints (one is a `webhook-test` URL) | X12 | VERIFIED |
| 4 | Virtual classroom silently falls back to demo data and fakes create success | `lms/data/virtualClassroom.ts:~124,176-185,~222` | VERIFIED |
| 5 | Hardcoded dev-host and loopback fallbacks: a misconfigured production build can reach the dev backend | X1 | VERIFIED |
| 6 | HRIT attendance report Export/Print/Save only log | `hrit/attendance-management/attendance-reports/page.tsx:615-623` | VERIFIED |
| 7 | Console logging of generation prompts and chapter data | X16 | VERIFIED |
| 8 | Mega-components (7,235-line chapters page and others) | X9 | VERIFIED |
| 9 | Duplicate or misspelled route folders; heavy reliance on generic `/api/proxy` | X14, 2.21 | VERIFIED |
| 10 | Weak typing in organization-management (52 `any`) and talent-management (30) | scan | VERIFIED |
| 11 | `pal/journey-images` route: no auth, external fetches, ~20 hardcoded stock URLs | `app/api/pal/journey-images/route.ts` | VERIFIED |
| 12 | Upload and public-form validation depends on Laravel; not re-checked | 2.3, 2.11, 2.12, 2.17 | ASSUMPTION |

## 5. Method and limits
- Counts come from a Node regex scan over every `.ts`/`.tsx` under `app/`; `catch` counts include `.catch` and comments; "hardcoded host" counts include documentation links.
- Business workflows are inferred from page names, endpoint strings and header comments; per-page step flows were not traced.
- Backend controllers were matched by route-file grep, not by reading controller bodies; transactions, throttling and soft deletes are outside this audit.
- Not run: `npm run typecheck`, `npm run lint`, `npm test` (read-only task).
