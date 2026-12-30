# Technical debt, deep pass: component duplication and loading/error/empty-state coverage

Scope: `C:\rajesh\lms_k12` frontend, read-only. Date: 2026-12-15. This adds to `docs/project-audit/TECHNICAL_DEBT.md` and covers only the two items it lists as not done.

Labels: VERIFIED means the code was read or counted with rg. ASSUMPTION means it was inferred.

Importer counts are the number of `.ts`/`.tsx` files under `app/ components/ lib/ hooks/` with an `import ... from '<...path>'` that matches the module. Relative imports were counted only where the pattern caught them, so treat the counts as lower bounds.

---

## 0. The spec file the task points at does not exist (VERIFIED)

- `K-12 ERP Design System/components/05_component_library.yaml` is missing. That folder holds only the compiled JSX kit: `auth`, `buttons`, `cards`, `charts`, `communication`, `data-display`, `feedback`, `inputs`, `navigation`, `overlays`, `selection`, `tables`, `uploads`, `utilities`, `workflow`.
- `K-12 ERP Design System/readme.md:17` names `components/05_component_library.yaml` as "ground truth" and says it lives in a read-only spec folder, `ERP Design System/`. That folder is not in the repo either; the only `*Design*` directory at the root is `K-12 ERP Design System`. `CLAUDE.md:95` tells developers to check this map before creating a component, so that rule can't be followed today.
- The only anti-duplication map left is a summary at `readme.md:41` and `SKILL.md:22`:
  - `Badge` is the status indicator; there should be no `status-badge`.
  - `MetricCard` covers stat and KPI cards.
  - `StatusView` covers empty, error and success states.
  - `DescriptionList`, `Menu`, `TreeView`, and `DataTable` for editable grids.
  - "Reuse variants, never fork."
- The kit's canonical set (from `_ds_manifest.json` and the folder listing) is:
  - `DataTable`, `Modal`, `ConfirmationDialog`, `Drawer`
  - `DatePicker`, `FileUpload`, `FilterBar`, `SearchInput`
  - `Pagination`, `Badge`, `StatusView`, `Toast`
  - `Skeleton`, `Spinner`, `MetricCard`, `Select`, `Combobox`
- The production code does not import the kit; it uses `components/ui/*`, a shadcn-style set. The canonical mapping below therefore uses `components/ui/*` as the de facto canonical layer. This is an ASSUMPTION about intent.

## 1. Component duplication

### 1.1 Concept by concept

Kit name = the design-system component. De facto canonical = the `components/ui/*` file most code uses. Numbers in brackets are importer counts.

| Concept | Kit name | De facto canonical [importers] | Duplicates [importers] | Notes |
|---|---|---|---|---|
| Data table | `DataTable` | `components/ui/table.tsx` [146]. This is only the primitive. `components/ui/data-table.tsx` [11] is the feature table. | `components/erp/RecordTable.tsx` [25]<br>`components/result/DataTable.tsx` [3]<br>`components/ui/g2g/data-table.tsx` [2] | Four feature tables, each with its own search, sort and pagination. `RecordTable` is the one most used. `g2g/data-table` is a copy "ported as-is from G2G" (its line 4). VERIFIED |
| Modal / dialog | `Modal`, `Drawer` | `components/ui/dialog.tsx` [57]<br>`components/ui/sheet.tsx` [46] | 128 `.tsx` files contain `fixed inset-0`, i.e. hand-rolled overlays. 64 files define their own `function *Modal/*Dialog`; there are 35 `*modal*`/`*dialog*` files. | Not every `fixed inset-0` is a modal (some are backdrops or full-screen views), so the 128 is an upper bound. ASSUMPTION |
| Confirm dialog | `ConfirmationDialog` | `components/ui/alert-dialog.tsx` [17] | `components/result/primitives.tsx:137` `ConfirmDialog` (`primitives` [29])<br>`app/talent-management/onboarding/components/onboarding-sheets.tsx:1612` `ConfirmDialog`<br>`app/lms/exam/_exam-evaluation/ConfirmActionDialog.tsx` [2]<br>About 137 files call native `confirm(` | Three bespoke confirm dialogs. Native `confirm()` is widespread. The `confirm(` regex is approximate. VERIFIED / approximate |
| Date picker | `DatePicker` | `components/ui/date-picker.tsx` [11]<br>`components/ui/calendar.tsx` [3] | 107 files use a native `<input type="date">` | The canonical picker is used in about 10% of date fields. VERIFIED |
| File uploader | `FileUpload` | `components/ui/file-upload.tsx` [4] | 72 files use a raw `<input type="file">`<br>`app/documents/_components/image-upload-dialog.tsx`<br>`app/bazar/bulk-upload/BazarUploadPage.tsx`<br>`.../edit-employee/upload-doc-tab.tsx` | VERIFIED |
| Search / filter bar | `FilterBar`, `SearchInput` | `components/ui/search-input.tsx` [18] | `components/result/FilterBar.tsx` [19], config-driven<br>`components/ui/g2g/filter-bar.tsx` [1]<br>`app/components/questionBank/QuestionBankFilterBar.tsx` [1]<br>`app/hrit/attendance-management/_shared/enhanced-attendance-filters.tsx`<br>`.../attendance-tracking/components/attendance-filters.tsx`<br>`app/h5p/question-bank-library/components/library-filters.tsx`<br>`app/documents/_components/image-filters.tsx` | There is no single `FilterBar` in `components/ui`. `result/FilterBar` is the most complete: it has the Term, Section, Standard, Division cascade built in. VERIFIED |
| Academic year / standard / division selector | none in the kit | `components/search-dropdown/SearchDropdown` [41]<br>`lib/academic-year.ts` [7] for the year | `components/erp/ClassFilters.tsx` [8], a grade → standard → division chain that reads `lib/class-options`<br>The cascade inside `components/result/FilterBar.tsx`<br>`app/Utility/_components/ClassFilters.tsx`, a shim that re-exports `erp/ClassFilters` [0 direct]<br>At least 9 pages fetch standard lists themselves: `app/students/search_student/page.tsx`, `app/student/add_student/page.tsx`, `app/fees/master/fees-late-master/page.tsx`, `app/lms/homework/page.tsx`, ... | Three parallel cascade implementations plus per-page fetches. VERIFIED |
| Pagination | `Pagination` | `components/ui/pagination.tsx` [7] | `AttendancePagination.tsx` [2]<br>`app/user_log/page.tsx:453` `Pagination`<br>`app/classteacherReport/page.tsx:419` `PaginationFooter`<br>`app/fees/_components/fees-report-shared.tsx:122` `PaginationFooter`<br>`PaginationBar` in both `talent-management/performance-.../performance-shared.tsx:281` and `onboarding/onboarding-shared.tsx:227`<br>`organization_managment/Department/page.tsx:584` `PaginationButton`<br>`getPaginationItems` written twice: `AdmissionReportWorkspace.tsx:67` and `Department/page.tsx:613`<br>`RecordTable` and `result/DataTable` each paginate internally | Ten local implementations. VERIFIED |
| Status badge | `Badge` (the kit forbids a separate status-badge) | `components/ui/status-badge.tsx` [72]<br>`components/ui/badge.tsx` [68] | `components/ui/g2g/badge.tsx` [7]<br>`app/students/search_student/components/StatusBadge.tsx` [2 relative]<br>`app/task-management/_components/priority-badge.tsx`<br>52 files define a local `StatusBadge`/`*StatusBadge`/`*Pill`, e.g.:<br>- `fees-lifecycle-card.tsx:166` and `:499`<br>- `fees-pipeline-sections.tsx:61`<br>- `module-agent-pipeline-card.tsx:105`<br>- `ModuleDeliveryLog.tsx:21`<br>- `assessment-console.tsx:1009` | `status-badge.tsx` itself goes against the spec's "no status-badge" rule. VERIFIED |
| Page header | none named (template chrome) | `components/result/PageHeader.tsx` [31] | `ErpPageHeader` in `components/erp/erp-ui.tsx:21` (`erp-ui` [34])<br>`app/career-explorer/_components/CareerExplorerPageHeader.tsx`<br>30 files define a local `*PageHeader`/`*Header` function | Two shared headers compete: `result/PageHeader` and `erp-ui`'s `ErpPageHeader`. VERIFIED |
| Empty state | `StatusView` | `components/ui/empty-state.tsx` [44] | `ErpEmpty` (`erp-ui.tsx:93`)<br>`components/result/primitives.tsx:336` `EmptyState`<br>`app/dashboard/_components/DashboardPrimitives.tsx:251` `EmptyState`<br>`app/alumni/_components/alumni-ui.tsx:105` `EmptyState`<br>`app/dashboard/_components/PremiumKit.tsx:214` `EmptyNote`<br>`components/intelligence/module/primitives.tsx:199` `NoData`<br>local `Empty` in `RemedialJourney.tsx:220` and `library-detail-modal.tsx:616`<br>20 files in total define a local one | VERIFIED |
| Error state | `StatusView` | `components/ui/error-state.tsx` [36] | `ErpAlert` (`erp-ui.tsx:53`)<br>`DashboardError` (`app/dashboard/_components`)<br>Most pages render their own rose or red `div` | VERIFIED |
| Loading | `Skeleton`, `Spinner` | `components/ui/skeleton.tsx` [73]<br>`components/ui/spinner.tsx` [16] | `ErpLoading` (`erp-ui.tsx:84`)<br>`DashboardSkeleton`<br>`PayrollTableSkeleton`<br>Hundreds of inline `Loader2 animate-spin` | VERIFIED (counts for the inline cases not taken) |
| Toast | `Toast` | `components/result/toast.tsx` [48]. It is the only toast system; `sonner` and `react-hot-toast` are not imported anywhere [0]. | Its `<Toaster/>` has to be mounted once per page (its line 5). Many pages show inline `setMessage` banners instead, e.g. `fees/cancel-refund/page.tsx:183`, `NACH_s2excel_import/page.tsx:85`. 12 files still call `alert(`. | There is no app-level toaster. Toast lives in the `result` module folder, not `components/ui`. VERIFIED |
| Rich text editor | none in the kit | none | `app/course-master/lesson-plan-doc/edit/RichTextField.tsx` (TipTap) [1]<br>`app/general/_components/TemplateHtmlEditor.tsx` [8]<br>`app/components/questionBank/RichText.tsx` [1], a KaTeX + DOMPurify renderer, not an editor<br>`components/document-template/editor/*`, its own canvas editor (ASSUMPTION: craft-style `useEditor`, not TipTap)<br>`app/general/form_builder/FormBuilderEditor.tsx` | `package.json` carries 16 `@tiptap/*` packages, but `useEditor` from TipTap is confirmed only in `RichTextField.tsx`. There is no shared editor. VERIFIED / ASSUMPTION as noted |
| Metric / stat card | `MetricCard` | `components/ui/stat-card.tsx` [7] | 21 files define a local `MetricCard`/`StatCard`/`KpiCard`, e.g. `students/search_student/components/MetricCard.tsx`, `students/discipline/components/MetricCard.tsx`, `attendance/attendance_dashboard/components/MetricCard.tsx` | VERIFIED |
| Select | `Select`, `Combobox` | `components/ui/select.tsx` [38] | `components/ui/g2g/select.tsx` [73] (the copy is used more than the original)<br>`g2g/searchable-select` [3]<br>`ui/combobox` [2] | VERIFIED |

#### Shared kits that fork the primitives (VERIFIED)

- **`components/ui/g2g/*`** has 14 files ported "as-is" from a G2G project: badge, button, card, data-table, filter-bar, input, select, table, textarea, and others. These shadow `components/ui/*` one for one.
- **`components/result/*`** is a full parallel kit: DataTable, FilterBar, PageHeader, toast, primitives with ConfirmDialog and EmptyState, and MasterCrud [5].
- **`components/erp/erp-ui.tsx`** is a third mini kit: header, alert, loading, empty, section, and class names.

None of the three is documented as canonical in CLAUDE.md. Pick one per concept and turn the others into adapters.

### 1.2 The `*-agent-control-card.tsx` files (VERIFIED)

There are 6, not "8+":

| File | Lines |
|---|---|
| `catalogue-agent-control-card.tsx` | 5,307 |
| `exam-assessment-agent-control-card.tsx` | 3,366 |
| `engagement-agent-control-card.tsx` | 2,411 |
| `curriculum-planning-agent-control-card.tsx` | 2,037 |
| `pal-agent-control-card.tsx` | 1,956 |
| `fees-agent-control-card.tsx` | 1,953 |
| **Total** | **17,030** |

Four of them are mounted from `app/_components/ai-stack/automations-screen.tsx:1831-1883`. `module-agent-pipeline-card.tsx` (858 lines) is a separate, more generic card.

I sampled curriculum-planning, pal and fees, and also checked engagement and exam-assessment.

**Same skeleton in five files.** Curriculum-planning, pal, engagement and exam-assessment, plus catalogue in a variant form, all follow this layout:
1. A props interface with `onValidated`.
2. `<MODULE>_ESO_FALLBACKS: Record<string, AgentEsoStructuredObject>` (pal:64, curriculum:62, engagement:61, exam:72, catalogue:100).
3. A local `function AgentEsoCard` with four sections: `1. KNOWLEDGE`, `2. ACTIVITIES`, `3. ABILITIES`, `4. USAGE` (pal:247-425, curriculum:239-417).
4. `INTERVAL_OPTIONS`.
5. The main component, built from these sections:
   - "Master Agent Control Header Card"
   - "Master Action Buttons"
   - "Notifications"
   - "Automated Collaboration Bar & Controls"
   - "Autonomous Monitoring & Live Controls"
   - "Loop Interval Selector"
   - Three or four metric tiles
   - Hierarchy tabs, a findings ledger, a draft viewer drawer, and an ESO panel.

**How much of it is copied:**
- `AgentEsoCard` is byte-identical in pal and curriculum-planning (diff = 0 lines). Engagement differs by 4 lines and exam-assessment by 37. Catalogue has a reworked copy (672 changed lines).
- Over the whole file, pal vs curriculum-planning is 855 changed diff lines out of about 2,000 per file. In the main body (pal 426-1956 vs curriculum 418-2037) 631 lines change, and almost all of them are renames:
  - `getPalAgentState` ↔ `getCurriculumPlanningAgentState`, and the same for start/stop monitoring, set interval, run pipeline and get ESO.
  - Type names: `PalPipelineReport`, `DraftAdaptiveInterventionNote` ↔ `DraftAlignmentNote`.
  - Copy strings, e.g. "Failed to fetch PAL agent state." and the `fetchRuns({ module: 'new_pal' | 'curriculum_planning' })` value.
- The client libraries are also clones. `lib/new-pal/pal-agent-client.ts` and `lib/curriculum-planning/curriculum-planning-agent-client.ts` expose the same six functions. After normalising the module name, the two files differ in only 80 diff lines (335 vs 351 lines).
- Pal vs engagement: 1,619 changed lines. Pal vs fees: 3,381. Pal vs exam: 3,618. Pal vs catalogue: 5,527.

**What actually varies** (pal vs curriculum, read from the diff):
1. Module key and API client: the six functions with an identical shape.
2. Report and finding types plus the finding lists. Curriculum has `curricula`, `behind_schedule_periods`, `upcoming_periods` and `draft_notes`. Pal has `learner_profile`, `flagged_learners` and `draft_notes`.
3. Hierarchy tab keys (`behind`/`upcoming` vs `stagnant`/`streaks`) and ledger filter keys (category vs severity).
4. Pipeline run parameters: curriculum takes `standard_name` and `syear`; pal takes `standard_name`, `student_id` and `limit`.
5. Labels for the three or four metric tiles, and the copy for the success and error messages.
6. The ESO fallback content.

**Verdict.**

*Pal, curriculum-planning and engagement* can become one config-driven `<AgentControlCard config={...}/>` plus a generic `createAgentClient(moduleKey)`. Each config would hold:
- the client
- tab and filter definitions
- metric tile definitions
- run-parameter fields
- a findings-list renderer slot
- the ESO fallbacks

The shared shell takes over the header, action buttons, notifications, the monitoring loop and interval control, `AgentEsoCard`, and the draft drawer. Rough saving: about 1,400 of every 2,000 lines per module (ASSUMPTION, based on the share of rename-only diff lines).

*Exam-assessment* fits the same shell. It also has an extra "4 Step Progress Bar" and a history call (`getExamAssessmentHistory`), which can go in a slot.

*Fees* and *catalogue* differ structurally:
- Fees has no `ESO_FALLBACKS` or `INTERVAL_OPTIONS` and uses a different `AgentEsoCard` signature (fees:78-479, 499 changed lines vs pal).
- Catalogue's client has a different shape: `toggleAutoGenerateContent`, `runContentAgentBatch` and `getContentTasksLedger` (`lib/teach-learn/catalogue-agent-client.ts`, 1,103 lines).

They can reuse `AgentEsoCard`, the header, the notifications and the interval sub-components, but should keep custom bodies.

**Data-integrity smell.** The cards fall back to invented numbers when the API returns nothing. This goes against CLAUDE.md's no-fake-data rule:
- `pal-agent-control-card.tsx:694`: `?? 420`
- `pal-agent-control-card.tsx:697`: `?? 12`
- `pal-agent-control-card.tsx:698`: `?? 84`
- curriculum: `|| 38` and `?? 325` in the metrics block.

The `*_ESO_FALLBACKS` objects are hardcoded agent descriptions shown when the ESO call fails.

---

## 2. Loading, error and empty-state coverage

### 2.1 Route-segment files under `app/` (VERIFIED, from `git ls-files`)

| File | Count | Location |
|---|---|---|
| `page.tsx` | 778 | |
| `layout.tsx` | 11 | |
| `loading.tsx` | 1 | `app/career-intelligence/loading.tsx` |
| `error.tsx` | 1 | `app/error.tsx`, root only |
| `not-found.tsx` | 1 | `app/not-found.tsx`, root only |
| `global-error.tsx` | 1 | `app/global-error.tsx` |

**Global boundaries exist** (VERIFIED):
- `app/error.tsx` renders a friendly message with "Try again" (`reset()`) and "Go to dashboard". It logs with `console.error` only; no telemetry.
- `app/global-error.tsx` replaces the document, with its own `html`/`body` and inline styles.
- There are no module-level `error.tsx` boundaries, so any render error replaces the page with the generic message.
- Route `loading.tsx` coverage is effectively zero (1 of 778). This is expected given that 88% of pages are client components that fetch in `useEffect`. Every page has to manage its own loading state.

### 2.2 Central 401 / expired-session handling (VERIFIED: there is none)

- `lib/erp-client.ts:221-269` `installErpAuthFetch()` monkey-patches `window.fetch`. It is installed once in `app/components/ConditionalApp.tsx:13`.
  - It only adds request headers: `Authorization: Bearer`, `x-sub-institute-id`, `x-academic-year`, `x-academic-year-id`.
  - It does this only for ERP-origin URLs and for `/api/live-chat/*`.
  - It never inspects the response. A 401 is not intercepted, there is no sign-out, no redirect to login, and no token refresh.
  - It also leaves alone same-origin `/api/*` calls other than live-chat.
- `app/components/utils/api_url.tsx` (144 lines) only resolves base URLs. It has no fetch wrapper and no status handling.
- 401 handling is therefore done file by file. About 52 files check `status === 401`. Most turn it into a thrown message, and there are at least four different wordings:
  - `app/pal/data/pal.ts:455`: "You are not allowed to view this recommendation."
  - `app/pal/data/pal-content.ts:91`: "Your session has expired. Please sign in again."
  - `app/talent-management/_lib/talent-dashboard-api.ts:108`: "Your session has expired. Sign in again to continue."
  - `app/dashboard/_lib/dashboard-api.ts:57`: throws the typed `DashboardAuthError`.
- Only `app/dashboard/AdminDashboard.tsx:224-227` acts on it, by calling `logout()`. No other sampled page signs the user out or redirects.
- Most other "auth" handling only pre-checks that session fields are present ("Session data is missing. Please sign in again."). That does not cover a token that has expired on the server.

### 2.3 Sample of 25 pages

Method: read each page plus its local imports up to 2 levels deep, ran rg for loading, error, empty and auth patterns, then spot-read the lines cited (VERIFIED for every row unless the row says otherwise).

Legend:
- **Err visible**: the error is rendered to the user, not just sent to the console or swallowed.
- **401**: Y = handles an expired session and re-authenticates or signs out. Partial = shows a session message, or only pre-checks that session fields exist. N = a 401 ends up as a generic error.

| # | Page | Loading | Err visible | Empty | 401 | Evidence |
|---|---|---|---|---|---|---|
| 1 | `app/fees/collect/page.tsx` | Y | Y | Y | N | Loading: L146 state, L796 `loading && students.length === 0`. Error: L718 `{error && …}`. Empty: L737 "No collection transactions found…" |
| 2 | `app/fees/dashboard/page.tsx` | Y | Y | Y | Partial | Loading: L63. Error: L110. Empty: `fees-charts.tsx:210` `rows.length === 0`. Session: L77 missing-session message only |
| 3 | `app/fees/cancel-refund/page.tsx` | Y | Y | Y | Partial | Loading: L129, L418. Error: L183/L264 `setMessage` errors. Empty: L573 "No fee receipts match…". Session: pre-check only |
| 4 | `app/fees/audit-trail/page.tsx` (via `app/_components/module-category-page.tsx`) | Y | Y | Y | Partial | Loading: L602 `LoadState`. Error: L636. Empty: L1222. Session: L619 "No active session found. Sign in again" |
| 5 | `app/fees/NACH_s2excel_import/page.tsx` | Y (action only) | Y | n/a | Partial | Loading: L97 upload spinner. Error: L62 → L85 `InlineMessage`. Session: L37 pre-check |
| 6 | `app/students/search_student/page.tsx` | Partial | **N** | **N** | N | Loading: L65-66 covers only the dropdowns. Error: initial student load is `console.error` only (L88); sections and standards too (L100, L113). Empty: no empty-list message found; `StudentProfilesDashboard.tsx:493` shows only the counts |
| 7 | `app/students/leave/page.tsx` | n/a | n/a | n/a | n/a | Redirect stub to `/front_desk/leave_application` (L4) |
| 8 | `app/students/discipline/page.tsx` | Y | Y | **N** | N | Loading: L50. Error: L62 `{error && …}`. Empty: `IncidentsTable.tsx:37` maps with no empty branch |
| 9 | `app/admissions/admission_enquiry/page.tsx` | Y | Y | Y | Partial | Loading: L1356 "Loading enquiries...". Error: L1362 `rosterError`. Empty: L1368 "No enquiries found." Session: `followUpApi.ts:49` pre-check |
| 10 | `app/admissions/admission_reports/admission-inquiry/page.tsx` | Y | Y | Y | N | All in `AdmissionReportWorkspace.tsx`. Loading: L471/L606. Error: L143, L532. Empty: L620-623 |
| 11 | `app/admissions/admission_registration/page.tsx` | Y | Y | Y | Partial | Loading: L411. Error: L264. Empty: L429-432 "No registrations found." Session: L220 pre-check |
| 12 | `app/attendance/attendance_dashboard/page.tsx` | Y | Y | Y | Partial | Loading: L402. Error: L118, L151. Empty: `DailyRegister.tsx:97` "No students found…". Session: `attendance-api.ts:258` pre-check |
| 13 | `app/attendance/reports/page.tsx` (via `module-category-page.tsx`) | Y | Y | Y | Partial | Same shared shell as row 4 |
| 14 | `app/lms/homework/list/page.tsx` | Y | Y | Y | Partial | Loading: L63, L102. Error: L130. Empty: L276-283 "No homework assigned yet". Session: `exam/_question-paper-templates/api.ts:74` pre-check |
| 15 | `app/lms/book-list/page.tsx` | Y | Y | Y | Partial | Loading: L47. Error: L296-301 rose alert. Empty: L445 `emptyTitle`. Session: `pal/data/pal-lookups.ts:103` turns 401/403 into a message |
| 16 | `app/lms/dashboard/page.tsx` | Y | Y | Y | Partial | Loading: L298. Error: L242. Empty: L283 "No students found". Session: `lms/data/lmsDashboard.ts:25` pre-check |
| 17 | `app/pal/content/page.tsx` | Y | Y | **N** | Partial | Loading: L98, L162. Error: L123/L174. Empty: no empty branch. Session: `pal-content.ts:91` maps 401 to "session has expired" text, but there is no sign-out |
| 18 | `app/pal/diagnostic/chapter/[chapterId]/page.tsx` | Y | Y | Y (ASSUMPTION) | Partial | Loading: L134, L215. Error: L389. Empty: `CompletionState.tsx:417` "No questions yet"; not confirmed that this path is reached. Session: `pal-diagnostic.ts:86` pre-check. The file has 4 silent catches |
| 19 | `app/exam/marks-entry/page.tsx` | Y | Partial | Y | N | Loading: L389. Error: search failure is shown (L161), but the dropdown loaders are `console.error` only and reset to `[]` (L635). Empty: L492 |
| 20 | `app/exam/exam-master/page.tsx` | Y | Y | Y | N | Loading: L316. Error: L90. Empty: L354 "No exam records found." |
| 21 | `app/hrit/payroll-management/monthly-payroll-report/page.tsx` | Y | Y | Y | Partial | Loading: `PayrollTableSkeleton` (L61). Error: `ErrorState` (L303). Empty: `EmptyState` (L36). Session: `use-monthly-payroll.ts:102` pre-check |
| 22 | `app/hrit/leave-management/leave-requests/page.tsx` | Y | Y | Y | N | Loading: `Skeleton` (L14). Error: `ErrorState` (L13, L498). Empty: L513 "No leave requests found" |
| 23 | `app/talent-management/recruitment/page.tsx` | Y | Y | Y | N | In `recruitment-center.tsx`. Loading: L366. Error: L370. Empty: `candidate-kanban.tsx:159`. Also `recruitment-api.ts:218` is console-only on a webhook failure |
| 24 | `app/talent-management/employee-profiles/page.tsx` | Y | Y | Y | N | In `employee-profiles-center.tsx`. Loading: L318. Error: L319. Empty: L511-512 |
| 25 | `app/dashboard/page.tsx` (`AdminDashboard.tsx`) | Y | Y | Y | **Y** | Loading: L49 spinner and `DashboardSkeleton`. Error: `DashboardError`. Empty: L166 `EmptyState`. Session: L224-227 `DashboardAuthError` → `logout()` |

Totals over the 24 pages that apply (row 7 excluded):

| Column | Y | Partial | N | Notes |
|---|---|---|---|---|
| Loading | 22 | 1 | 0 | One page is action-only (row 5) |
| Error visible | 22 | 1 | 1 | |
| Empty | 19 (1 is an ASSUMPTION) | 0 | 3 | One n/a |
| 401 | 1 | 13 | 10 | |

### 2.4 Overall findings

1. **Coverage is better than the audit assumed** (VERIFIED for the sample). Most current pages render loading, error and empty states. The real gap is **consistency, not presence**:
   - Only 10 / 11 / 8 `page.tsx` files import `components/ui/error-state`, `empty-state` and `skeleton` respectively.
   - The rest hand-roll rose `div`s, "Loading…" text and table rows. That is the duplication described in section 1.
2. **Session expiry is the systemic gap** (VERIFIED): there is no central 401 handler. Fix it in one place, `installErpAuthFetch` or a shared `erpFetch`:
   - On a 401 from an ERP origin or `/api/*`, clear the session and route to login with a return URL.
   - Then remove the per-file messages.
3. **Silent failures** (VERIFIED count, severity ASSUMPTION):
   - 116 empty or swallowing `catch` blocks across 63 `app/**/*.tsx` files. Many are `.json().catch(() => null)`, which is benign.
   - Highest counts: `pal/diagnostic/chapter/[chapterId]/page.tsx` 4, `pal/_components/JourneyStepContent.tsx` 4, `ai/_components/CentralizedKnowledgeGraphExplorer.tsx` 4, `fees/collect/page.tsx` 3.
   - 11 `page.tsx` files use `console.error`. Only `app/students/search_student/page.tsx` uses it as its only error path for the main data load.
4. **No per-module `error.tsx`** (VERIFIED). A crash in one module's widget shows the generic root message.
   - Fix: add `error.tsx` for the heavy modules (`lms`, `pal`, `fees`, `talent-management`, `hrit`, `course-master`), with module-specific recovery links.

## 3. Suggested fix order (ASSUMPTION on effort)

1. Central 401 handling in `lib/erp-client.ts`. 1-2 days.
2. Restore or recreate `05_component_library.yaml`, or replace the CLAUDE.md reference with a concrete canonical list. Declare `components/ui/*` canonical and mark `ui/g2g`, `result/*` and `erp/erp-ui` as adapters or deprecated. 1 day.
3. Extract `AgentControlCard`, `AgentEsoCard` and `createAgentClient`, then migrate pal, curriculum and engagement first. Remove the invented fallback numbers. 1-2 weeks.
4. Consolidate:
   - one feature `DataTable` (pick `RecordTable` or `result/DataTable`)
   - one `FilterBar` with the class cascade (merge `erp/ClassFilters`, `search-dropdown` and the `result/FilterBar` cascade)
   - one `Pagination`
   - one `EmptyState`/`ErrorState` (`StatusView`)

   2-4 weeks, incremental.
5. Move the toast to `components/ui` and mount it once in the shell. Replace the 12 `alert(` calls and about 137 `confirm(` calls with `ConfirmationDialog`. 1 week.
