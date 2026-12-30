# Scholar Suite frontend - project architecture

Scope: read-only audit of `c:\rajesh\lms_k12` (Next.js frontend) with the Laravel backend at `F:\xampp\htdocs\next_lms_erp` read for route cross-references only. Date of audit: 2026-12-14, branch `rajesh`.
Evidence labels: **VERIFIED** = file read or counted by script in this audit (path cited). **ASSUMPTION** = inferred, not confirmed by reading code.
No credentials, tokens or personal data are reproduced here.

## 1. Stack and configuration

| Item | Finding | Evidence |
|---|---|---|
| Framework | Next.js 16.4.6, React 19.2.4, App Router, TypeScript strict | VERIFIED `package.json`, `tsconfig.json` |
| Scale | 778 `page.tsx`, 90 `route.ts` under `app/`, 158 `*.test.ts(x)` under `lib/` + `packages/` | VERIFIED (find counts) |
| Scripts | `dev`, `build`, `start`, `lint` (eslint), `typecheck` (tsc --noEmit), `test` (node --test via tsx over `lib/**`, `packages/**`), `test:edu`, `lint:edu`, `intelligence:types[:check]` | VERIFIED `package.json` |
| Path aliases | `@/*`, `@shared/ai-intelligence-core`, `@shared/conversational-ai-core/*`, `@shared/intelligence-client` -> local `packages/` | VERIFIED `tsconfig.json` |
| Build id | Derived from CI commit SHA / git HEAD / timestamp; exposed as `NEXT_PUBLIC_APP_BUILD_ID`; client purges caches on mismatch | VERIFIED `next.config.ts:resolveBuildId`, `lib/app-version.ts`, `contexts/AuthContext.tsx` (`syncAppBuild`) |
| Security headers | CSP limited to `frame-ancestors` (from `FRAME_ANCESTORS`), `object-src 'none'`, `base-uri 'self'`; a **Report-Only** CSP with `'unsafe-inline' 'unsafe-eval'` posts to `/api/csp-report`; nosniff, Referrer-Policy, Permissions-Policy, HSTS (no includeSubDomains) | VERIFIED `next.config.ts` SECURITY_HEADERS |
| Secret guard | Build warns on `NEXT_PUBLIC_*` names matching SECRET/PRIVATE/PASSWORD/API_KEY | VERIFIED `next.config.ts` |
| Rewrites | `/admission-enquiry`->`/admission-Enquiry`, `/admission-registration`, `/admission-confirmation`, course-master assessment view | VERIFIED `next.config.ts:rewrites` |
| Build memory | Source maps disabled because the ~690-page build was OOM-killed on Vercel | VERIFIED `next.config.ts` comment |
| Static runtime | `public/sim-runtime` vendored simulation runtime served with `ACAO: *`, immutable asset caching | VERIFIED `next.config.ts:headers` |
| Env vars seen | `NEXT_PUBLIC_APP_ENV`, `NEXT_PUBLIC_API_BASE_URL_PROD/_DEV`, `NEXT_PUBLIC_AI_BASE_URL`, `NEXT_PUBLIC_ERP_BASE_URL`, `LARAVEL_JWT_SECRET`, `TRUSTED_BACKEND_ORIGINS`, `FRAME_ANCESTORS`, `AI_UPSTREAM_BASE_URL`, `LIVE_CHAT_DB_*` | VERIFIED `api_url.tsx`, `session-token.ts`, `lib/live-chat/db.ts` |

### 1.1 Backend base URL resolution
`app/components/utils/api_url.tsx` picks `API_BASE_URL` from `NEXT_PUBLIC_API_BASE_URL_PROD` or `_DEV`. `NEXT_PUBLIC_APP_ENV` (`production`/`staging`/`development`) wins; otherwise the hostname decides (localhost, 192.168.*, 10.0.*, *.local, *.test, 172.16-31 = dev). **VERIFIED.**
`resolveAiBaseUrl()` precedence: `NEXT_PUBLIC_AI_BASE_URL` > localhost session host / `NEXT_PUBLIC_API_BASE_URL_DEV` / `http://127.0.0.1:8000` > session `host_name` (unless it contains `erp.triz.co.in`/localhost) > hardcoded `https://dev.triz.co.in`. **VERIFIED** `api_url.tsx:resolveAiBaseUrl`. This hardcodes both a loopback address and a dev host, which `CLAUDE.md` section 3.1 forbids (see MODULE_WISE_ANALYSIS, cross-cutting findings).

## 2. Repository layout

| Path | Role | Evidence |
|---|---|---|
| `app/` | App Router: 100+ top-level segments (see MODULE_WISE_ANALYSIS) | VERIFIED |
| `app/api/` | 90 Next route handlers (thin relays plus a few local-state routes) | VERIFIED |
| `app/_components/ai-stack/` | 34 files: per-module "AI Stack" screens and agent control cards, several >2000 lines | VERIFIED |
| `components/`, `components/ui/g2g` | shared UI (shadcn, g2g components local to repo) | VERIFIED `next.config.ts` comment |
| `contexts/` | `AuthContext.tsx`, `PageAiContext.tsx` | VERIFIED |
| `lib/` | domain libraries (agents, ai, brain, fees, hostel, library, pal, platform, security, session, teach-learn, ...) plus 158 tests | VERIFIED |
| `packages/ai-intelligence-core` | capability `registry.ts`, `solutions.ts`, `index.ts` | VERIFIED |
| `packages/conversational-ai-core` | `file-store.ts`, `followup-suggestions.ts` | VERIFIED |
| `packages/intelligence-client` | typed client for the Laravel intelligence API: `client.ts`, `transport.ts`, `errors.ts`, `generated/`, `openapi.yaml`, tests | VERIFIED |
| `services/` | `g2g-lms.ts`, `organization.ts` | VERIFIED |
| `docs/` | 28 entries (architecture, security-hardening, user-journey, h5p, placeholder status, etc.) | VERIFIED |
| `K-12 ERP Design System/` | read-only design system source (SKILL.md, oxlint adherence config) | VERIFIED |
| `AUDIT/`, `scratch/`, `g2g/`, `video-3d-poc/`, `diff_frontend.txt`, `grep.exe.stackdump`, `check_ts.js` | working debris at repo root; `CLAUDE.md` section 13 says `AUDIT/` must not be committed | VERIFIED (directory listing); whether tracked in git is ASSUMPTION |

### 2.1 Sidecar projects (not imported by the Next bundle)
| Project | Purpose | Interface | Evidence |
|---|---|---|---|
| `video-engine/` | Data-driven Remotion renderer (Remotion 4.0.548, three/R3F). Laravel writes a manifest (approved plan plus audio timings); this renders MP4. Has v2 scene catalogue, QA and recovery scripts | CLI scripts (`render`, `stills`, `v2:*`), own lockfile | VERIFIED `video-engine/package.json` |
| `pdf-engine/` | Offline PDF text extraction and OCR (eng/guj/hin) via pdfjs-dist + tesseract.js + @napi-rs/canvas; network-blocked tests; README says "Laravel queue integration is Step 6" (not yet done) | `bin/pdf-engine.mjs extract` | VERIFIED `pdf-engine/README.md`, `package.json` |
| `edu-core/` | Dependency-free ESM: exact rational maths parser/verifier, language adapters (en-IN, hi-IN, gu-IN), narration prep; `bin/math-verify.mjs` is called by Laravel `MathVerifier` | JSON stdin/stdout CLI | VERIFIED `edu-core/README.md` |
| `voice-engine/` | Local CPU TTS (Indic Tiny TTS, ONNX) with Praat PSOLA delivery; `analyze.mjs`, `render.py`, `check.py`, licence registry `models.json`; models directory not committed | Node + Python CLIs | VERIFIED `voice-engine/README.md` |
| `edu-core` + `voice-engine` lint/test | `npm run lint:edu`, `npm run test:edu` from the root | VERIFIED `package.json` |

Integration point is Laravel (queue/CLI invocation), not the Next app. Whether the Laravel side actually shells out to these in production is **ASSUMPTION** (only README claims read).

## 3. Authentication flow

1. **Email/password**: `AuthContext.login()` POSTs `${API_BASE_URL}/api/api-login` (Laravel `ApiLoginController@login`, `throttle:20,1`, `routes/api.php:114`). **VERIFIED.**
2. **Google**: GIS credential -> Next `app/api/google-auth/route.ts` (rate limited 20/min/client) -> Laravel `/api/google-auth`. **VERIFIED.**
3. **Mobile handoff**: `/mobile-bridge` page -> `loginFromHandoffTicket()` -> `GET /api/mobile/web-handoff/claims?ticket=...` (`MobileWebHandoffApiController@claims`, `routes/api.php:155`). **VERIFIED.**
4. **Persistence**: `persistLoginPayload()` writes localStorage keys `auth` (name, email, avatar), `menuContext` (institute, user, profile, client ids) and `userData` (full payload incl. token, academic years/terms). **VERIFIED** `contexts/AuthContext.tsx`. The JWT lives in JS-readable storage (XSS-exposed by design; see Security track).
5. **Header injection**: `lib/erp-client.ts:installErpAuthFetch()` monkey-patches `window.fetch` to add `Authorization: Bearer <token>` to any request aimed at the ERP origin that lacks one; `createAuthHeaders()` is the explicit path. **VERIFIED.** Side effect: every legacy `fetch()` silently inherits auth, so a request to a mis-resolved host leaks the token only if the host matches the ERP origin check (not re-read in full: ASSUMPTION on the origin comparison).
6. **Session context**: `buildSessionContext()` merges `userData`, `menuContext`, `sessionData` from localStorage/sessionStorage to produce `{baseUrl, token, subInstituteId, syear, userId, termId, isAdmin}`; academic year derives from `academicTerms[0]` then `academicYears[0]`, validated against stored `selectedAcademicYear`. **VERIFIED.**
7. **Server-side verification**: `lib/security/session-token.ts` verifies HS256 only when `LARAVEL_JWT_SECRET` is set; otherwise `verified:false` (shape check only). It also contains a signing helper (`signSessionToken`-style, refuses without secret). **VERIFIED.** Only 4 files under `app/api` import a session helper (`agents/_lib/handler.ts`, `integration-configs/_store.ts`, `process/convert/route.ts`, `screenCandidate/route.ts`); see section 4.
8. **No idle timeout** by design (comment in `AuthContext.tsx`). **VERIFIED.**
9. **Authorization (menu/RBAC)**: backend `tblmenumaster` + `tblgroupwise_rights`/`tblindividual_rights`; frontend reads `/api/menu-rights`, `/api/permissions`, `/api/master-menu-rights` (`hooks/`, `app/components`). Page-level guards such as `canAccessDocuments`, `RequireStaff` are client-side backstops only (their own comments say Laravel is the real control). **VERIFIED** (`app/documents_new/page.tsx` comment).

## 4. API proxy layer (`app/api/`)

90 route handlers. Grouped:

| Group | Routes | Behaviour | Evidence |
|---|---|---|---|
| Generic relay | `proxy`, `proxy-file` | `GET/POST ?path=<laravel path>`; `isSafeRelayPath` filter; forwards `Authorization`, `Cookie`, `Referer`, `x-sub-institute-id`, `x-academic-year`; maps `proxy_master*` paths to `school_setup/`; target host = `API_BASE_URL` | VERIFIED `app/api/proxy/route.ts` |
| Dashboards | `dashboard/{admin,student,teacher,teacher-fee-dues,teacher-icard,teacher-timetable}`, `{admissions,students,hostel,library,transportation,fees}/.../summary` | session sent as `x-*` headers; Laravel enforces via `api.session` | VERIFIED `dashboard/admin/route.ts` |
| Fees reports | 15 `fees/reports/*` routes via `_lib/fees-report-proxy.ts`, plus `fees/{online-payment/[gateway],online-payments,receipt-reprint,reconciliation-status,audit-logs,agent,agent-control,menu-categories}` | one-line proxies | VERIFIED `fees/reports/fees-defaulter/route.ts` |
| AI | `ai/ask/{stream,localize,translate}`, `ai/assistance-tickets`, `ai/field-edit`, `ai-pipeline/[module]`, `{pal,curriculum-planning,engagement,exam-assessment,fees}/agent-control`, `teach-learn/catalogue-agent`, `pal/{submit,pedagogy-engine,content-model,journey-images,agent-control}` | SSE relay and agent controls; 3 use Zod | VERIFIED route list; Zod in `ai/assistance-tickets`, `ai/field-edit`, `process/convert` |
| Agents (local engine) | `agents`, `agents/runs`, `agents/[id]`, `agents/[id]/run` | `lib/agents` JSON-file store, RBAC key `agents.<module>`, runs logged as calling user | VERIFIED `agents/_lib/handler.ts`; design from project memory |
| Conversational AI admin | `conversational-ai/projects[/id/settings|token]` | local project registry; token rotation reply carries plaintext once; actor from request session, authorisation delegated to Laravel via `laravelAuthorizer` | VERIFIED `conversational-ai/_lib/handler.ts` |
| MCP | `mcp/{capabilities,health,tools/call}` | relay to Laravel MCP (`routes/mcp.php`, prefix `api/mcp`) | VERIFIED route list; backend prefix VERIFIED |
| Platform / integration | `integration-configs[/test|/id]`, `modules/menu-categories[/registry]`, `docs/search` | `integration-configs` requires session | VERIFIED `_store.ts:requireSession` |
| Import | `import/{tables,parse,match-fields,process}` | relay to Laravel `import` group (`api.session`) | VERIFIED backend `routes/api.php:667` |
| Communication | `communication/{send-sms,send-whatsapp}` | send relays | VERIFIED route list |
| Live chat | `live-chat/{bookings,meet,messages,presence,session,slots}` | local state: MySQL pool (`LIVE_CHAT_DB_*`) with in-memory fallback | VERIFIED `lib/live-chat/db.ts`, `messages/route.ts` |
| Misc | `csp-report`, `health`, `forgot-password`, `google-auth`, `screenCandidate`, `sim-cover`, `question-paper/asset`, `process/convert`, `curriculum-planning/agent-control`, `students/dashboard/summary` | mixed | VERIFIED route list |

Cross-cutting findings in this layer are listed under "Cross-cutting issues" in MODULE_WISE_ANALYSIS.md section 0.

### 4.1 Shared helpers
`lib/security/{trusted-backend,request-guards,rate-limit,client-ip,sanitize-html,session-token}.ts`; `resolveBackendBaseUrl()` is the SSRF guard (against `TRUSTED_BACKEND_ORIGINS`). `request-guards` supplies `isSafeRelayPath`, `rejectOversizedBody`, `upstreamFailure` (hides internal host in errors). **VERIFIED** (imports in `proxy/route.ts`, `dashboard/admin/route.ts`).

## 5. `lib/erp-client.ts` (270 lines)
Exports `SessionContext`, `ApiEnvelope`, `readString`, `readNumber`, `normalizeAcademicYear`, `normalizeNumericId`, `normalizeApiStatus`, `buildSessionContext`, `createAuthHeaders`, `appendCommonParams`, `installErpAuthFetch`. It is a **session/header helper, not a typed API client**: it has no endpoint methods, no pagination helper and no error envelope handling. Modules call `fetch(`${session.baseUrl}/api/...`)` themselves (counts: lms 89, pal 76, fees 63, h5p 46, course-master 39, student 27, library 23, admissions 21, exam 18). **VERIFIED** (read file; counts from `fetch(` grep per folder). This contradicts the `CLAUDE.md` claim that all Laravel calls go through `erp-client.ts` and that it has pagination helpers.
Optional override `NEXT_PUBLIC_ERP_BASE_URL` forces every module onto one ERP host. **VERIFIED.**

## 6. `packages/`
- **ai-intelligence-core** (`registry.ts`, `solutions.ts`): capability metadata that drives header menus and AI Stack screens (per `CLAUDE.md` 3.4). Internals not read in depth: ASSUMPTION for runtime behaviour.
- **conversational-ai-core**: file store + follow-up suggestion helpers used by the chatbot and `lib/ai/conversational-admin`. ASSUMPTION on consumers.
- **intelligence-client**: `openapi.yaml` + generated types (`scripts/intelligence-client-types.mjs`), client with transport and typed errors, has `client.test.ts`. Backend counterpart is `routes/intelligence_v1.php`. VERIFIED file presence.
- `CLAUDE.md` mentions only two packages; a third (`intelligence-client`) exists. **VERIFIED.**

## 7. Module to route to API to backend controller map

Frontend segment -> main Next route/proxy -> Laravel route file / controller. Routes sampled by grepping the backend `routes/` directory; "not traced" means the endpoint string was found on the frontend but not matched in a controller.

| Module (app/) | API surface used | Backend route file / controller | Evidence |
|---|---|---|---|
| fees | `/api/proxy` -> `fees/fees_config_master`, `fees/fees_collect`, `fees_circular_master`, `fees_late_master`, `other_fee_map`; Next `fees/reports/*`; `/api/mcp/tools/call` | `routes/fees.php` (`fees_collect_controller`, `tblfeesConfigController`); `FeesDashboardApiController`, `FeesRefundApiController` | VERIFIED |
| admissions / admission-Enquiry | `api/admission_enquiry`, `admission_registration`, `admission_student`, `admission/admission_master|follow_up`, `/api/admissions-dashboard/summary` | `routes/admission.php` (`admissionEnquiryController`), `routes/api.php:527`, `AdmissionsDashboardApiController` | VERIFIED |
| attendance | `student/student_attendance`, `show_student_attendance`, `save_student_attendance`, `/api/mcp/tools/call` | `routes/student.php:88` (`studentAttendanceController`) | VERIFIED |
| student, students | `/api/proxy`, `lms/new_curriculum`, `get_adminAcademicSection`, `/api/students/dashboard/summary`, `lms-study-deck` | `routes/student.php`; summary via Next route | VERIFIED (partly) |
| exam, exam-assessment, result, question-paper | `lms/online_exam[_attempt]`, `api/question-paper[-templates]`, `api/exam-proctoring`, `result/exam_master`, `api/lms-questions` | `routes/lms.php:319-320` (`onlineExamController`), `ApiQuestionPaperController`, `ExamProctoringApiController`, `routes/result.php`, `platform/question_papers.php` | VERIFIED |
| lms (+ course-master, h5p, subjects, quiz, chapters) | `lms/lmsmapping`, `lms/lb_master`, `lms_lessonplan`, `api/intelligence/lesson-plan-*`, `api/lms-chapter-content`, `api/lms/concept-intelligence/*`, `h5p/*` | `routes/lms.php` (`lmsmappingController`, `lms_lessonplanController`, `H5P*Controller`), `intelligence_v1.php` | VERIFIED |
| pal | `lms/pal/{learn,diagnostic,adaptive,application-lab}/*`, `/api/pal/*`, `result_personalize_marks` | `routes/pal_api.php` (`api/pal/pedagogy-engine`, `api.jwt`), `pal_eso_api.php` | VERIFIED (prefix) |
| hrit | `/api/leave/*`, `/api/attendance/regulariz*`, payroll PDFs | `routes/hrms.php` (`PayrollController`), `api.php` `hrms` group (`api.session`), `Leave/`, `Payroll/`, `HRITDashboard/` | VERIFIED |
| talent-management | `/api/talent/*`, `/api/performance/*`, `/api/mobility/*`, `/api/onboarding/*`, `/api/offboarding/*`, `talent-offer-letter`, Next `screenCandidate` | `routes/talent_management.php` (`TalentDashboardController`, `JobPostingController`, `hr.manage` middleware) | VERIFIED |
| task-management | `api/task-management/*` (audit export etc.), `task/*` legacy | `routes/task_management.php` (prefix `task-management`) | VERIFIED |
| organization-management / organization_managment | `api/organization-management/knowledge-graph[/staff/{id}]`, `api/ai-sop/*`, `api/departments(-management)/*` | `routes/organization_management.php` (`KnowledgeGraphController`), `AiSopGenerationController` | VERIFIED |
| capability-intelligence, people-competency | `competency/*`, `taxonomy/*`, `kasa/*`, `/api/brain/*` | `routes/competency_management.php` (`EmployeeCompetencyProfileController`), `routes/brain.php` | VERIFIED |
| enterprise-brain, dashboard | `/api/brain/*`, `/api/role-workspace/*`, `/api/admin-dashboard/summary` | `routes/brain.php` (`brain.auth`, `brain.tenant`, `brain.permission`), `RoleDashboardApiController` | VERIFIED |
| platform-services, platform-administration, platform-roadmap, versions | `/api/platform/fees/concession-requests`, `/api/platform/workflow/runs` | `routes/platform.php` + `routes/platform/{audit_integrations,engines,fees_intelligence,question_papers,reports_dashboard}.php` (prefix `api/platform`, `perm:platform.<svc>,<action>`) | VERIFIED |
| documents, documents_new, document-templates | `api/documents`, `api/v1/documents`, `api/v1/image-library`, `api/document-templates` | `routes/documents.php` (mounted `api/documents`), `routes/api.php:1257` (`staff.only`), `DocumentTemplateApiController` | VERIFIED |
| teach-learn | `/api/teach-learn/menu-categories`, `teach-learn/catalogue-agent/*` | `routes/ai.php:455` | VERIFIED |
| ai, ai-* , _components/ai-stack, engagement, curriculum-planning | `/api/ai/*`, `/api/agents*`, `/api/ai/modules/<m>/usage`, `*/agent-control`, `/api/ai/recommendations/*` | `routes/ai.php`, `Controllers/AI`, `agenticAI` | VERIFIED (prefixes) |
| hostel | `/api/proxy`, `/api/hostel/dashboard/summary`, `hostel-setup/{module}` | `routes/api_hostel.php` (`HostelSetupApiController`), `HostelDashboardApiController` | VERIFIED |
| library | `/api/library/books-list`, `library-dashboard/{summary,insights}` | `routes/api.php:198-199` (`LibraryDashboardApiController`, `api.cache:60`) | VERIFIED |
| Inventory | `api/inventory/{module}`, `api/inventory/receivables/items` | `routes/api.php:584-585` (`InventoryApiController`); `routes/inventory.php` web CRUD | VERIFIED |
| Transportation | `api/transportation-setup/{module}`, `student-mappings/bulk[-delete]` | `routes/api.php:573-575` (`TransportationApiController`) | VERIFIED |
| alumni, alumni-portal | `/api/proxy`, `/api/proxy-file` | `routes/alumni.php`, `alumni_portal.php`, `api/alumni/*Controller` | VERIFIED (files) |
| front_desk, inward_outward, easy_com, face_attendance | `/api/proxy` | `routes/frontdesk.php`, `inward_outward.php`, `easycomapi.php`, `FaceAttendanceApiController` | VERIFIED (files) |
| import-data | `api/import/{tables,parse,match-fields,process}` | `routes/api.php:667` `ImportApiController` | VERIFIED |
| migration-modules, learning-outcome, bazar | `api/migration-modules/<module>`, `bazar-upload` | `MigrationModulesApiController` | VERIFIED (controller presence) |
| mobile-apps, mobile-bridge | web-handoff claims, mobile menu rights | `MobileWebHandoffApiController`, `MobileAppMenuRightsApiController` | VERIFIED |
| pay | `api/public-pay/*` | `routes/public_pay.php` | VERIFIED (file) |
| profile, user, user_log, academic_setup, general, settings | `api/own-profile`, `api/general-setup`, `api/academic-setup`, `api/fields-configuration`, `api/menu-rights` | `GeneralSetupApiController`, `AcademicSetupApiController`, `MenuRightsController` | VERIFIED (controller presence) |
| sqaa*, proxy_*, teacher_daily_report, teachertransfer, classteacher*, timetable, todays_proxy_report | `/api/proxy` -> `school_setup/*`, `sqaa/*` | `routes/web.php` legacy controllers under `school_setup`, `sqaa` | ASSUMPTION (path from proxy mapping; controllers not traced) |

Backend size: routes directory is about 9,000 lines across 45 files (VERIFIED `wc -l`). Auth middleware names seen: `api.session`, `api.jwt`, `brain.auth`, `brain.tenant`, `brain.permission`, `staff.only`, `hr.manage`, `perm:platform.*`, `session`, `check_permissions` (VERIFIED in route grep).
