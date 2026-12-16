# Frontend performance deep-dive (Next.js 16, C:\rajesh\lms_k12)

This builds on `docs/project-audit/PERFORMANCE_AUDIT.md` P1-P3, P6 and P7. Read-only; no `next build` or bundle analyzer was run, so sizes are source sizes, not chunk sizes.
Labels: **VERIFIED** means I read the code or grep output at the cited line. **ASSUMPTION** means I inferred it.

## (a) Data fetching patterns

### Library and caching baseline (VERIFIED)
- **No react-query or SWR.** There are 0 files with `useQuery(` or `useSWR(`, and neither package is in package.json.
- All client data loading is hand-written `useEffect` + `fetch`/helper: 736 `.tsx` files contain `useEffect(`, 90 call `fetch(` directly, and 175 use `AbortController`. The AbortController count is a good sign: unmount cancellation is common.
- **No request de-duplication or shared cache layer.** Only `lib/coursePresentation/poller.ts` and `hooks/use-runtime-check.ts` contain in-flight dedupe logic. Shared lookups (academic years, standards, menus) are refetched per component, and the `/api/proxy` relay forces `cache: 'no-store'` (P6).
- No `React.cache`, `unstable_cache` or `'use cache'` anywhere in app/ or lib/.
- 615 of 778 `page.tsx` files start with `'use client'`. Almost all data loads after hydration (client waterfall: HTML, then JS, then the session from localStorage, then fetch).

### Waterfall samples (VERIFIED)
- `app/lms/exam/page.tsx`: the create-exam dialog is a 4-step dependent cascade of effects. Courses (:2034) feed chapters (:2094, deps `selectedChapters`), which feed concepts (:2190), which feed questions and mapping levels (:2268). Each request starts only after the previous one's state update and re-render. Parts are user-driven, but the initial open fires courses then mapping levels serially.
- The same page makes 12 raw `fetch` calls straight to `${API_BASE_URL}` (e.g. :1987, :2060, :2121, :2224), bypassing any shared client.
- `app/course-master/[courseId]/chapters/page.tsx` imports `getRequestContext, getSyear` **from another page module** (`'../../page'`, :223). That pulls `app/course-master/page.tsx`'s whole import graph into this route's chunk. Move those helpers to a lib file. VERIFIED (import line); chunk impact ASSUMPTION.

### Polling intervals with network calls (VERIFIED file:line, period)

| File:line | Period | Visibility-aware? | Notes |
|---|---|---|---|
| hooks/use-live-admin-chat.ts:853-867 | **2 s** | no | Each tick calls `fetchMessages`, `fetchPresence`, `GET /api/live-chat/bookings` (used as an "expiry check" side effect) and, for admins, `fetchAdminQueue`: 3-4 requests every 2 s. Runs while the chatbot panel is open (`ChatbotPanel.tsx:288-300` passes `enabled: true`; the panel mounts when `isChatbotOpen`, `DashboardShell.tsx:1054`). Two of these endpoints are the unauthenticated direct-MySQL routes. |
| hooks/use-live-admin-chat.ts:836 | 15 s | no | admin heartbeat |
| components/live-chat/SlotPickerModal.tsx:75 | 2 s | no | while the modal is open |
| components/live-chat/AdminSlotConfigModal.tsx:109 | 2.5 s | no | |
| app/documents/_components/idms-library.tsx:382 | 2.5 s | no | |
| app/_components/ai-stack/fees-lifecycle-card.tsx:1142 | 3 s, plus a 1 s clock (:1141) | no | |
| app/_components/ai-stack/module-agent-pipeline-card.tsx:456 / :600 | 5 s / 3 s, plus a 1 s clock (:455) | gated by `liveSyncRef` only | two pollers in one card |
| components/videoGeneration/VideoProjectStep.tsx:115 | 3 s (`POLL_MS` :42) | no | |
| app/lms/exam/_exam-evaluation/ExamEvaluation.tsx:172 | 4 s (:64) | no | |
| app/lms/exam/evaluation/[batchId]/[sheetId]/page.tsx:231 | 4 s (:54) | no | |
| app/documents/_components/curriculum-panel.tsx:73 | 4 s busy / 20 s idle | no | adaptive (good) |
| app/enterprise-brain/automation/agents/_components/PipelinePanels.tsx:74 | 4 s / 15 s | **yes** (`document.hidden`) | good pattern |
| app/lms/homework/review/page.tsx:121 | 6 s | no | |
| app/lms/homework/submission/page.tsx:100; app/lms/lmsAssignment_submission/page.tsx:83 | 8 s (:44 / :37) | no | AI-grading poll |
| app/ai/orchestration/_components/useOrchestration.ts:99; ModuleView.tsx:269; AgentPanel.tsx:83; RunDetail.tsx:77 | 8 s / 16 s | **yes** (AgentPanel, ModuleView) | |
| app/_components/ai-stack/{catalogue,curriculum-planning,engagement,exam-assessment,pal}-agent-control-card.tsx (:1618, :531, :527, :588, :540) | 15 s each, plus a 1 s countdown | no | Several cards can mount on one AI-stack page. ASSUMPTION on co-mounting. |
| app/_components/graph/GraphSyncStatus.tsx:53 | 30 s (:23) | no | |
| components/domain/lms/delivery/use-my-learning.ts:365 | 30 s heartbeat (:41) | no | |
| app/components/NotificationBell.tsx:98 | 60 s (:15) | no | global shell, fine |
| app/exam/online/_hooks/use-exam-proctoring.ts:543 | `settings.heartbeatSeconds` | no | config-driven |
| components/document-template/editor/JsonPreviewPanel.tsx:75 | 5 s | no | Serializes the whole Craft tree every 5 s (CPU, not network). |

Recommendation: add one `usePolling(fn, ms, {pauseWhenHidden:true, backoff})` hook. Cut live chat to 5-10 s, or better, Laravel Reverb/SSE, and drop the bookings call from the tick.

### High-frequency render timers (re-render cost; VERIFIED)
- `app/course-master/[courseId]/chapters/GenerationPipeline.tsx:387`: `setElapsed` every **100 ms**.
- `app/pal/_components/virtual-lab/VirtualLabRunner.tsx:198`: poll every **160 ms**, plus autosave every 8 s (:205).
- `components/document-template/editor/Topbar.tsx:110`: `refreshHistory` every **250 ms**.
- `components/classroom-activity/blocks.tsx:346`: 250 ms tick.
- `app/lms/exam/page.tsx:2327`: a 1 s countdown `setPracticeTimeLeft` inside a **4,217-line component with 64 `useState`**. The whole page re-renders every second during practice. Move the timer into a small child component.

## (b) Heavy libraries statically imported (no next/dynamic) — precise file lists (VERIFIED by grep of import lines, including multi-line `} from '...'`)

**recharts (static)**
- app/alumni/dashboard/page.tsx:5
- app/students/search_student/page.tsx:6
- app/pal/reports/_components/ActivityDiagnosticTrendChart.tsx:3, ActivityMasteryChart.tsx:3, ActivityMisconceptionChart.tsx:3. All three are statically imported by app/pal/reports/activity/page.tsx:24-26 and app/pal/reports/class-activity/page.tsx:20-22.
- app/student/report/StudentReportModule.tsx:16, plus _components/AgewiseReportView.tsx:12, StudentDisciplineInsights.tsx:16 and StudentHealthInsights.tsx:18. These are statically imported by StudentReportModule (:17-19), which is used by 7 report pages (agewise, inactive, missing_document, discipline, health, request, strength).
- app/hrit/leave-management/leave-reports/components/LeaveReportsSections.tsx:17, static from leave-reports/page.tsx:27.
- Already lazy (good): leave-dashboard DepartmentChart and LeaveTypeChart (`import()` at leave-dashboard/page.tsx:75, :87); compliance-dashboard (`React.lazy` at compliance-library-management.tsx:69).

**chart.js + react-chartjs-2 (static)**
- app/admissions/admission_enquiry/page.tsx:39-40
- app/attendance/attendance_dashboard/page.tsx:31-32
- app/career-counselling/knowing-yourself/_components/RiasecDoughnutChart.tsx:3-4 (via KnowingYourselfHub.tsx:17)
- app/dashboard/_components/DashboardBarChart.tsx:7-8. This is statically imported by AdminDashboard.tsx:13 and TeacherDashboard.tsx:8, and **both are statically imported by app/dashboard/page.tsx:6-7**, so the landing dashboard ships chart.js to every user. It is also used by app/lms/exam/_result-dashboard/ExamResultDashboard.tsx:15.
- app/lms/dashboard/page.tsx:20-21
- app/lms/student-analysis/[studentId]/page.tsx:23-24
- app/students/discipline/components/DisciplineChart.tsx:4-5 (static from discipline/page.tsx:5)
- app/students/health_medical/components/ComplianceChart.tsx:4-5 and ConditionChart.tsx:4-5 (static from health_medical/page.tsx:6-7)
- app/students/house/page.tsx:14-15
- app/students/search_student/components/StudentDetailDrawer.tsx:25-26 and StudentProfilesDashboard.tsx:30-31 (the drawer is also pulled into health_medical/components/StudentHealthTable.tsx:6)
- app/students/student_documents/components/DocumentCharts.tsx:14-15 and app/students/student_documents/page.tsx:37-38
- app/user/user_report/page.tsx:20-21

**jspdf (static)**
- app/lms/reports/page.tsx:11
- app/teach-learn/reports/_components/TeachLearnDeliveryDashboard.tsx:26 (static from teach-learn/reports/_screens/teach-learn-report-screens.tsx:14)
- Already dynamic (good): app/library/_lib/library-module-utils.ts:98-99, app/lms/exam/_assessment-blueprint/pdf.tsx:142-143, app/lms/exam/_question-paper-templates/pdf.tsx:266-267, components/document-template/editor/Topbar.tsx:295-296, components/domain/lms/certifications-records/certificate-pdf.ts:21.

**html2canvas / html2canvas-pro**: no static imports. All 5 uses are `await import('html2canvas-pro')` (e.g. app/components/ChatbotPanel.tsx:839). Good.

**three / @react-three/fiber / drei**
- lib/virtual-lab/engine/LabScene.tsx:6-8 is correctly loaded via `next/dynamic` (app/pal/_components/virtual-lab/VirtualLabRunner.tsx:61).
- **But** VirtualLabRunner.tsx:26 statically imports `getKit` from `@/lib/virtual-lab/kits`. kits/index.ts:1-2 statically imports dissolving/kit.tsx:6-8 and iceMelting/kit.tsx:4-6, which import `three`, `@react-three/fiber` and `@react-three/drei`. **This defeats the dynamic LabScene split.** three.js lands in the runner's chunk anyway. Fix: lazy-load kits (`getKit` returns `import('./dissolving/kit')`), or split kit metadata from kit render code.

**tiptap (static)**
- app/course-master/lesson-plan-doc/edit/RichTextField.tsx:14-16 (static via LessonPlanEditorForm.tsx:40)
- components/document-template/blocks/TableBlock.tsx:4-19 and TextBlock.tsx:5-15. These belong to the editor route only (see Craft).

**craft.js**: app/document-templates/editor/[templateId]/page.tsx:5 plus about 20 files under components/document-template/{blocks,editor}/. Its only consumer is that editor route, so route-level splitting already isolates it. Low priority.

**mermaid**: only dynamic (components/docs/DocViewer.tsx:48). Good.
**xlsx / exceljs**: not dependencies (package.json). N/A.
**katex**: static in app/components/questionBank/RichText.tsx:4 (used via QuestionBankQuestionCard, which is imported by the 7k-line chapters page). Medium.
**framer-motion**: 13 files (e.g. app/dashboard/_components/ExploreStack.tsx, app/pal/reports/*). Not split; consider `LazyMotion` + `m`.

## (c) next.config.ts settings relevant to performance (VERIFIED, next.config.ts)
- **No `images` block.** Also 0 files import `next/image`, while 46 files use raw `<img>`. There is no responsive sizing, lazy loading by default, or AVIF/WebP, and the 2.3 MB PNG below would be served as-is.
- **No `experimental.optimizePackageImports`.** lucide-react, recharts, date-fns-style barrels and framer-motion are imported via barrels across hundreds of files. Next auto-optimizes some known packages (lucide-react is in its default list; ASSUMPTION for recharts). Add `optimizePackageImports: ['recharts', 'framer-motion', '@tiptap/react']` and verify with the analyzer.
- `experimental.serverSourceMaps: false`, `productionBrowserSourceMaps: false`, `enablePrerenderSourceMaps: false`: build-memory mitigations after a Vercel OOM ("~690-page build").
- **No `output`** setting (default; not `standalone`). Fine for Vercel; set `output: 'standalone'` if self-hosted.
- `outputFileTracingIncludes` adds `./docs/**/*` to `/api/docs/search` and `/docs/**`. The function bundle grows by the whole docs tree, including `docs/project-audit`.
- `generateBuildId` from the git SHA: chunk URLs are stable per commit (good for caching).
- Cache headers are set only for `/sim-runtime/assets/*` (immutable). The default Next static caching applies elsewhere.
- No `@next/bundle-analyzer` wiring. Add it to quantify (b).

## (d) Large static assets and data modules
public/ is 26 MB across 135 files. Files over 1 MB (VERIFIED by `find -size +1M`):

| File | Size | Referenced by |
|---|---|---|
| public/sim-samples/ramp-lab.zip | 6.4 MB | app/course-master/[courseId]/chapters/simulations/CreateSimulationTab.tsx:31 (download sample; fine if fetched on click) |
| public/sim-samples/pendulum-lab.zip | 6.3 MB | same file :29 |
| public/sim-runtime/assets/rapier-CG4SaQWi.js | 4.4 MB | vendored sim runtime (immutable cache header). Loaded only inside the sim iframe. ASSUMPTION. |
| public/images/career-explorer/college-campus-fallback.png | 2.3 MB | **no reference found** in app/, components/, lib/, packages/ (grep). Likely dead weight, or built dynamically (ASSUMPTION). If used, convert to WebP/AVIF at ~100-200 KB. |

Large imported data modules (client-bundled when imported from client components; VERIFIED sizes):
- app/data/routeMapper.ts (71 KB) is imported by the global shell (`app/components/DashboardShell.tsx:19`, Sidebar.tsx:8, Level3Subheader.tsx:8 and 9 others), so it ships on every authenticated page. Consider server-side mapping or a lazily loaded JSON.
- app/pal/journey/data/pal-journey.ts (94 KB), app/pal/data/pal-diagnostic.ts (87 KB), app/h5p/data/h5p.ts (76 KB), app/pal/data/pal.ts (68 KB), app/pal/data/pal-eso.ts (67 KB). Check whether these are static fixtures or API clients (ASSUMPTION: mixed).
- lib/**/fixtures/*.json (up to 119 KB) are imported **only by tests** (VERIFIED via grep). No bundle impact.
- The largest source files: app/course-master/[courseId]/chapters/page.tsx 333 KB and app/_components/ai-stack/catalogue-agent-control-card.tsx 287 KB (a single client component).

## (e) Memoization and render issues in the 10 largest pages (VERIFIED counts via grep)

| Page | Lines | useState | useEffect | useMemo | useCallback | .map( | Notes |
|---|---|---|---|---|---|---|---|
| app/course-master/[courseId]/chapters/page.tsx | 7,234 | 110 | 16 | 40 | **3** | 95 | 110 state slices in one component: any `setX` re-renders the whole 7k-line tree. Only 3 `useCallback`, so the handlers passed to `ContentCard`, `QuestionBankQuestionCard` etc. are new every render, and no child is `React.memo`. Imports another page module (:223). |
| app/lms/exam/page.tsx | 4,217 | 64 | 11 | 7 | 4 | 38 | 1 s timer re-renders the page (:2327); 12 raw fetches; effect cascade (:2034-2268). |
| app/pal/eso/page.tsx | 3,098 | 49 | 11 | **0** | 2 | 27 | `key={i}` at :1058 (list items) and `key={index}` at :2105 (paragraphs; acceptable for static text). No memoization at all. |
| app/course-master/lesson-plan/[courseId]/page.tsx | 2,676 | 28 | 10 | 12 | **0** | 13 | |
| app/fees/collect/page.tsx | 2,442 | 24 | 1 | 6 | 5 | 29 | `summaryCards` array with JSX icons rebuilt each render (:506); `rows` arrays at :1056 and :1214; `nestedKeys` at :1994. Hot path for cashiers. |
| app/admissions/admission_enquiry/page.tsx | 1,892 | 21 | 2 | 8 | 2 | 18 | **Inline chart `options={{...}}` objects** at :1219, :1244 and :1281. react-chartjs-2 sees new props each render and runs `chart.update()`. Hoist them to module constants or `useMemo`. Also static chart.js import. |
| app/student/page.tsx | 1,978 | 32 | 6 | 17 | 0 | 36 | No pagination tokens found (`pageSize/slice/paginat` = 0); lists are subject cards (:1228). Low risk. |
| app/organization_managment/Department/page.tsx | 2,152 | 36 | 2 | 5 | 0 | 20 | |
| app/organization_managment/oragnization_profile/page.tsx | 1,905 | 10 | 1 | 0 | 1 | 10 | |
| app/fees/master/fees-config-master/page.tsx | 1,788 | 19 | 3 | 0 | 1 | 11 | |

Cross-cutting (VERIFIED):
- **No virtualization library** (react-window, react-virtuoso, @tanstack/react-virtual: 0 references). Long tables (fees reports, student lists, question banks) render every row; mitigation relies on server pagination where present. Per-table row counts are ASSUMPTION.
- `React.memo` count in the top 10 pages: 0.
- Index-as-key in the top 10 pages is rare (2 hits, both pal/eso). Key hygiene is otherwise good.

## Priority fixes (perf)
1. Live-chat polling: 2 s x 3-4 requests with no visibility pause (use-live-admin-chat.ts:853). Back off, pause when hidden, and drop the bookings call.
2. `app/dashboard/page.tsx:6-7`: lazy-load AdminDashboard and TeacherDashboard, or DashboardBarChart via `next/dynamic({ssr:false})`. chart.js currently sits on the most-visited route.
3. VirtualLabRunner.tsx:26: make kits lazy so three.js actually splits.
4. Split the 7k-line chapters page and the 4k-line exam page into memoized children. Isolate timers (exam :2327, GenerationPipeline :387).
5. Add an `images` config and move the 46 `<img>` uses to `next/image`. Remove or compress the 2.3 MB PNG.
6. Introduce TanStack Query (or a tiny SWR) for shared lookups to get de-duplication and caching. Wire `@next/bundle-analyzer` to measure (b) before and after.
