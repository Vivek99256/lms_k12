---
title: Learning, dashboards and operations updates
description: PAL learning intelligence and labs, LMS changes, role workspace dashboards, role access, communication and reports added in v1.0.1.
---

# Learning, dashboards and operations updates

Last updated: 2026-12-14
Applies to: frontend `ec076cd7`

This page covers module-level changes since v1.0.0. The v1.0.0 module pages under [Scholar Learn](/docs/1.0.1/learn) and [Scholar Core](/docs/1.0.1/core) still describe each module's baseline behaviour.

## 1. PAL (personalised adaptive learning)

### 1.1 Learner journey

```mermaid
flowchart LR
  D[Diagnostic] --> P[Plan] --> L[Learn concept] --> C{Check understanding}
  C -- understood --> PR[Adaptive practice]
  C -- not understood --> L
  PR --> F[Feedback] --> EL[Explanation lab] --> AL[Application / virtual lab] --> M[Mastery]
  PR -- weak --> L
```

- `app/pal/journey/*` combines existing diagnostic and ESO data into 12 stages (`journey-stages.ts`). There are mountain and path views, plus a teacher view at `/pal/teacher/journey/[studentId]`.
- The Check stage reads `eso_decision_log.action` (`check_understanding`, `understood`, `not_understood`).
- Limitations documented in the code:
  - Only one focus concept per chapter has real data.
  - The feedback stage mirrors practice.
  - The explanation lab and experiment stages are treated as "not saved". This may be stale now that save and submit endpoints exist.

### 1.2 Learning intelligence (`app/pal/learning-intelligence/`)

| Screen | Data |
|---|---|
| Knowledge graph | Hierarchy from the coherence map, relationships from ESO (`api/pal/eso/knowledge-map`), optional Neo4j AI overlay (`api/pal/coherence/*`, shown as unreviewed drafts) |
| Context inspector | `api/pal/eso/context-inspector/{learnerId}/{conceptId}`, `api/pal/context-graph/{learnerId}` |
| Teacher insights | `api/pal/eso/reports/activity/class`, `/class/roster`, `/{learnerId}`; `IsometricClassBoard`, `MisconceptionBoard`, `InterventionSignalsCard` |

### 1.3 Labs

| Lab | Client (`app/pal/data/`) | Laravel endpoints |
|---|---|---|
| Experiment builder | `pal-experiment-builder.ts` | `lms/pal/application-lab/builder/chapter/{id}`, `/save`, `/submit` |
| Experiment design | `pal-experiment-design.ts` | `…/application-lab/design/…` |
| Student creation | `pal-student-creation.ts` | `…/application-lab/creation/…`, `…/pictures` |
| Explanation lab | `pal-explanation-workspace.ts` | `lms/pal/explanation-lab/chapter/{id}`, `/generate`, `/save`, `/submit` |
| Lab studio (authoring) | `pal-lab-studio.ts` | `lms/pal/lab-studio/*` (validate, generate, save, approve) |
| Virtual lab | `pal-virtual-lab.ts`, `lib/virtual-lab/*` (Three.js) | `lms/pal/virtual-lab/chapter/{chapterId}/{labId}`, `/save`, `/submit` |
| Prayogshala simulations | `app/course-master/data/simulations.ts`, `lib/simulation-host.ts` | `lms/prayogshala/simulations/*` (writes: platform-tenant staff only) |

- **Virtual lab:** only two labs are registered (dissolving and ice melting).
- **Prayogshala:** the player runs `public/sim-runtime/` in a sandboxed iframe (`allow-scripts` only) and talks to it over postMessage. Runtime events are not stored yet.
- **Simulation covers:** `app/api/sim-cover` looks up a Pixabay image server-side, with rate limiting.

### 1.4 Diagnostic, adaptive practice and recommendations

- **Diagnostic and adaptive endpoints:** `lms/pal/diagnostic/*`, `lms/pal/adaptive/*`, `lms/pal/plan`, `lms/pal/mastery`, `lms/pal/recall`.
- **Recommendations:** `app/pal/recommendation` (`/api/ai/pal/recommendation-intelligence`; approve, reject or defer), and `RecommendedNextCard` (`/api/pal/recommendations/next`).
- **Gap (PAL-1):** `generateFallbackAdaptiveQuestions()` in `pal-diagnostic.ts` substitutes client-generated questions on *any* backend error, including authentication and network errors.

## 2. LMS

| Area | Change | Key paths |
|---|---|---|
| Homework review | AI evaluation fields on submissions (`ai_status`, `ai_score`, `reviewed_pdf_path`, …); exam papers scoped to a chapter | `app/lms/homework/*`, `lib/homeworkChapterContext.ts` |
| Assignment annotation | Re-evaluate (`POST lms-assignment/reevaluate/{id}`, refused once the review is complete); cascading filters; `work_type` filter | `app/lms/lmsAnnotate_assignment/*` |
| Student dashboard | Combines courses, dashboard, submissions and online exams | `app/lms/dashboard/StudentDashboard.tsx` |
| Classroom resources | One pure model shared by the teacher and student views; tabs with zero count are hidden | `app/course-master/[courseId]/chapters/classroomResourceModel.ts` |
| Course presentation | Staged generation workflow (queued → processing → saving → completed / failed / cancelled) | `lib/coursePresentation/{poller,progress,workflow}.ts` |
| Video generation | See [Content engines](/docs/1.0.1/architecture/content-engines) | `components/videoGeneration/*` |

## 3. Dashboards

```mermaid
flowchart TB
  P[User profile] --> RR[resolveDashboardRole.ts]
  RR -- "teacher / student / core admin" --> WS[RoleWorkspaceDashboard]
  RR -- "director / owner / administrator" --> AD[Admin dashboard]
  WS --> API["/api/role-workspace/*<br/>RoleWorkspaceApiController"]
  WS --> TB[TrusteeBoard]
  WS --> DR["useDrill() → tblmenumaster rights"]
```

- **`app/dashboard/RoleWorkspaceDashboard.tsx`:** driven by `KPIS`, `LISTS` and `ROLE_LAYOUTS` across 13 roles. The server chooses the role. Figures the server cannot compute are hidden, not faked.
- **Drill-down (`useDrill`):** a figure is clickable only if the user's rights-filtered menu includes the target screen.
- **TrusteeBoard:** health, decisions, delivery, payroll and trust cards (fees collection, attendance, admissions target, retention, delivery rate).
- **Module dashboards** (`app/modules/_components/*`): summary and insights for each module (fees, library, admissions, students; hostel and transport updated), plus the `IntelligencePanel` feed.
- **Debt (DB-1):** there are two `module-category-page.tsx` implementations, in `app/_components/` and `app/modules/_components/`.

## 4. Role access (`app/general/role_access/`, new)

- **Tabs:** module-wise rights, module tabs, mobile app, copy rights, who-can-see-what, history.
- **Backend:** `RoleAccessApiController` (admin-only): `role-access/roles`, `roles/{id}/rights`, `roles/{id}/copy/preview|apply`, `users/{id}/effective`, `coverage`, `history`, `roles/{id}/categories`, `roles/{id}/mobile-modules`.
- **Rights model:** view, add, edit and delete, plus dashboard and mobile flags. New tables are `module_category_rights`, `mobile_role_modules` and `role_access_changes`.
- The frontend `access.ts` only hides the menu; Laravel enforces access.

## 5. Communication

```mermaid
sequenceDiagram
  participant UI as Module BroadcastNotice
  participant DS as lib/communication/dispatch-store.ts
  participant N as /api/communication/send-sms | send-whatsapp
  participant L as Laravel
  UI->>DS: dispatchCommunicationNotice()
  DS->>N: POST recipients + message
  N->>L: teacherSendSmsParentsAPI (fallback add_adminSendSmsAPI) / whatsapp-send-reply-messages/store
  DS->>DS: record dispatch in localStorage (lms_communication_live_dispatches)
  UI->>L: GET /api/platform/notifications/log (delivery log)
```

About 22 modules now have a communication tab: `*BroadcastNotice`, `*DeliveryLog`, and optionally `*NotificationSettings`. Smaller modules use the generic `app/_components/module-notice/*`.

| ID | Gap |
|---|---|
| COM-1 | Delivery history is kept in browser `localStorage`, not on the server |
| COM-2 | When the server returns no rows, delivery logs fall back to hardcoded `SAMPLE_*` rows **marked as real** (`is_sample: 0`); 18 files affected |
| COM-3 | `LmsAnnouncementsBoard` and `LmsAutomatedTriggers` are stubs with in-memory sample data |
| COM-4 | See SEC-8: the send routes take the tenant and user from the body and have no rate limit |

## 6. Reports

| Module | New reports | Status |
|---|---|---|
| Attendance | `AttendanceReportWorkspace` (reuses the day, month and year pages and the HRMS report) | Implemented, except **`StudentAttendanceRecordView` is fully hardcoded** (a sample student with fixed totals), gap RPT-1 |
| Organization management | Compliance, disciplinary, employee directory | Implemented on existing APIs |
| Capability intelligence | Skill coverage, mentor crosswalk, development plans, mentor-skill mapping | Implemented |

## 7. Fees

- **Workflow console additions:** "Activate all" workflows, and a fees KG intelligence widget with arrears ranking, concession queue, escalation report and family groups.
- **Endpoints:** `/api/platform/workflow/fees-intelligence/*` and `/api/platform/fees/concession-requests*`. The new table is `fees_concession_grants`.
- **Fees recommendation:** `app/fees/recommendation`.
- **Fees AI stack:** `FeesLifecycleCard` via `/api/fees/agent`. `fees-approval-queue.tsx` was removed. See [AI orchestration](/docs/1.0.1/architecture/ai-orchestration).

## 8. Data ingestion and H5P

See [Content engines §5–6](/docs/1.0.1/architecture/content-engines).
