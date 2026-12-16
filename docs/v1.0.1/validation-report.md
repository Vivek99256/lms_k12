---
title: Validation report (v1.0.1)
description: How documentation release 1.0.1 was checked - build checks, link and diagram validation, HTTP checks, version isolation, and the accuracy audit of inherited content.
---

# Validation report: v1.0.1

Validated: 2026-12-14, against frontend working tree on branch `rajesh` (HEAD `ec076cd7`)

## 1. Summary

| Check | Result |
|---|---|
| TypeScript (`npm run typecheck`, whole repo) | **Pass**, 0 errors |
| ESLint on docs portal files (`lib/docs`, `app/docs`, `app/api/docs`, `components/docs`, `next.config.ts`) | **Pass**, 0 errors (14 pre-existing unused-variable warnings) |
| ESLint, whole repo (`npm run lint`) | 736 errors, 951 warnings, **all outside the files changed for this release** (pre-existing repository debt); the changed files have 0 errors |
| Docs unit tests (`lib/docs/docs-service.test.ts`, new) | **Pass**, 8/8 |
| Full unit suite (`npm test`) | 1907 pass, 12 fail, 7 skipped of 1926. **The same 12 fail on HEAD without the v1.0.1 changes** (agents engine/registry, api-url, session readers, conversational admin, intelligence navigation, roadmap scope). None is in docs code |
| Internal links in 1.0.0 (12) and 1.0.1 | **Pass**: 0 broken links, 0 broken anchors |
| Sidebar navigation (1.0.0: 201 entries, 1.0.1: 212 entries) | **Pass**: every entry resolves to a file |
| Version isolation | **Pass**: `docs/v1/` is byte-identical to HEAD; 1.0.0 pages contain no `/docs/1.0.1` links; the one cross-version link in 1.0.1 (README → 1.0.0) is intentional |
| Mermaid diagrams (15) | **Pass**: all parse (jsdom) and all render to SVG in headless Chrome with `securityLevel: "strict"` |
| HTTP checks against `next dev` on port 3000 | **Pass**, see section 3 |

## 2. Method

1. **Static checks:** typecheck, lint and unit tests as above.
2. **Link validator:** a script, not committed, walked every markdown file of each registered version.
   - It resolved every `/docs/...` link with the portal's own `resolveDocFilePath`.
   - It rendered each target with `renderMarkdownToHtml` to confirm that `#anchor` ids exist.
   - It checked that every sidebar entry resolves.
3. **Diagram validator:** every ```` ```mermaid ```` block was parsed with mermaid 11.
   - The blocks were then rendered to SVG in headless Chrome, using the same `mermaid.render` call that `components/docs/DocViewer.tsx` uses.
   - Docs pages themselves sit behind the application login gate (`app/components/ConditionalApp.tsx`), so a signed-out headless browser sees the login screen. That is why diagram rendering was verified in a standalone harness.
4. **HTTP checks:** a local `next dev` server on port 3000, exercised with curl.
5. **Accuracy audit:**
   - New content was built from read-only analysis of both repositories (`git log/diff 8fe500dc..HEAD`, backend `86261072..HEAD`).
   - High-impact claims were re-checked by hand in source. Examples: SEC-1 in `lib/agents/acting-user.ts`, SEC-7 in `app/components/utils/api_url.tsx`, the sample rows in communication delivery logs, and the table names in migrations.

## 3. HTTP results

| Request | Result |
|---|---|
| `/docs` | Redirects to `/docs/1.0.1` (latest) |
| `/docs/1.0.0`, `/docs/1.0.0/core`, `/docs/1.0.0/core/fees`, `/docs/1.0.0/insight` | 200, served from `docs/v1/` |
| `/docs/1.0.1` and all ten new pages | 200, served from `docs/v1.0.1/` |
| `/docs/v1`, `/docs/v1/core/fees` (legacy alias) | Redirect (307) to `/docs/1.0.0/...` |
| `/docs/releases` | 200; 1.0.1 shown as latest with a release-notes link, 1.0.0 as previous release |
| `/docs/2.0.0`, `/docs/1.0.0/release-notes` | Not-found page |
| `/docs/1.0.1/..%2F..%2Fpackage` | Not-found page (traversal rejected) |
| `/api/docs/search?version=1.0.1&q=orchestration` | Results from 1.0.1 only |
| `/api/docs/search?version=..%2F..&q=password` | 400 `Unknown documentation version` |
| `/api/docs/search?q=fees` (no version) | Searches the latest version |
| Page payloads | No absolute server paths (previously each sidebar item carried one) |

Next.js streams not-found and redirect responses on dynamic routes, so they arrive with HTTP 200 carrying the not-found UI or a `NEXT_REDIRECT` instruction.

## 4. Issues found and fixed during validation

| Issue | Fix |
|---|---|
| `version` query parameter and URL slug could escape `docs/` (path traversal); pre-existing | Version allowlist, plus slug containment check (`lib/docs/docs-service.ts`) |
| Search defaulted to non-existent version `2.0.0` and echoed server error messages | Defaults to latest; validates version; generic error message |
| Sidebar data sent absolute server file paths to the browser; pre-existing | Nav items carry docs-relative paths |
| Legacy `/docs/v1` URLs rendered with the title "vv1" | Aliases redirect to the canonical version |
| Releases page labelled every version "Current Stable (v1)" | Per-version badge |
| File tracing did not include nested doc routes for production builds | `outputFileTracingIncludes` key changed to `/docs/**` |
| Lint errors in docs portal files (`any` types, setState in effects, unescaped quotes); pre-existing | Fixed; the search modal now mounts only while open |
| One sequence diagram failed to parse (`;` in a note) | Fixed |
| Draft correction wrongly listed `/ai/agents` as missing (it is served by `app/ai/[capability]`) | Corrected before publishing |

## 5. Known limitations of this release

- **Inherited content is not fully re-verified.** The 1.0.0 pages carried into 1.0.1 cite 578 paths, and 181 of them do not resolve to a page in `app/` (Appendix A).
  - Most are Laravel endpoints written without `/api`, or in-page tab views written as routes. Some are stale.
  - Only the Insight overview was corrected in this release.
  - The route check counts a path as resolved when it matches a dynamic segment (for example `app/ai/[capability]`), so a few invalid slugs may be hidden among the resolved paths.
- **Backend claims** come from reading the backend repository (`F:\xampp\htdocs\next_lms_erp`) and were not exercised at runtime. Items marked "uncertain" in the architecture pages were not verified.
- **No production build** (`next build`) was run for this release; validation used `next dev`.
- **Signed-in visual review** of the rendered pages in a browser was not performed; diagram rendering was verified in isolation.

## Appendix A: unresolved paths inherited from v1.0.0

Paths cited in backticks in the 1.0.0 content that do not match any `page.tsx` route. Each needs one of three fixes: re-label it as a backend endpoint, replace it with the real route, or remove it.

| Cited path | Cited in (1.0.0 and 1.0.1) | Status |
|---|---|---|
| `/hrit/attendance-management/reports` | README.md, ccb/REPORTS.md | Open |
| `/hrit/leave-management/dashboard` | README.md | Open |
| `/hrit/leave-management/requests` | README.md, ccb/REPORTS.md | Open |
| `/hrit/leave-management/reports` | README.md, ccb/REPORTS.md | Open |
| `/hrit/leave-management/configuration` | README.md | Open |
| `/talent-management/dashboard` | README.md | Open |
| `/talent-management/performance` | README.md, ccb/REPORTS.md | Open |
| `/talent-management/mobility` | README.md | Open |
| `/people-competency/lms/dashboard` | README.md | Open |
| `/people-competency/lms/catalog` | README.md | Open |
| `/people-competency/lms/sessions` | README.md | Open |
| `/people-competency/lms/certifications` | README.md, ccb/REPORTS.md | Open |
| `/people-competency/lms/admin` | README.md | Open |
| `/task-management/projects` | README.md | Open |
| `/task-management/reports` | README.md, ccb/REPORTS.md | Open |
| `/task-management/administration` | README.md, ccb/REPORTS.md | Open |
| `/enterprise-brain/knowledge/knowledge-graph` | README.md | Open |
| `/career-explorer/sectors` | README.md, compass/REPORTS.md | Open |
| `/hrit/attendance-tracking` | ccb/README.md | Open |
| `/hrit/leave-management` | ccb/README.md | Open |
| `/hrit/payroll-processing` | ccb/README.md | Open |
| `/capability-intelligence/skills-matrix` | ccb/README.md | Open |
| `/capability-intelligence/gap-analysis` | ccb/README.md | Open |
| `/ccb/g2g-lms` | ccb/README.md | Open |
| `/hrit/payroll-management/` | ccb/hrit/payroll-processing.md | Open |
| `/payroll-type` | ccb/hrit/payroll-processing.md, ccb/hrit/salary-structure.md | Open |
| `/payroll-type/store` | ccb/hrit/payroll-processing.md | Open |
| `/salary-structure` | ccb/hrit/salary-structure.md | Open |
| `/salary-structure/store` | ccb/hrit/salary-structure.md | Open |
| `/career-counselling` | compass/README.md | Open |
| `/career-explorer/dashboard` | compass/README.md | Open |
| `/career/recommendations` | compass/README.md | Open |
| `/career-counselling/sessions` | compass/README.md | Open |
| `/career/counsellor-notes` | compass/README.md | Open |
| `/student/student_documents` | core/README.md | Open |
| `/face_attendance/dashboard` | core/README.md | Open |
| `/front_desk/visitor-management` | core/README.md | Open |
| `/exam/schedule` | core/README.md | Open |
| `/result/marks_entry` | core/README.md | Open |
| `/result/report-cards` | core/README.md | Open |
| `/library/books` | core/README.md | Open |
| `/hostel/rooms` | core/README.md | Open |
| `/Inventory/inventory` | core/README.md | Open |
| `/admissions/admission_reports/enquiry` | core/REPORTS.md | Open |
| `/admissions/admission_reports/registration` | core/REPORTS.md | Open |
| `/admissions/admission_reports/confirmation` | core/REPORTS.md | Open |
| `/admissions/admission_reports/followup` | core/REPORTS.md | Open |
| `/student/report/student_list` | core/REPORTS.md | Open |
| `/student/report/documents` | core/REPORTS.md | Open |
| `/student/report/health` | core/REPORTS.md | Open |
| `/student/report/discipline` | core/REPORTS.md | Open |
| `/fees/reports/collection` | core/REPORTS.md | Open |
| `/fees/reports/defaulters` | core/REPORTS.md | Open |
| `/fees/reports/cancellation` | core/REPORTS.md | Open |
| `/fees/reports/refund` | core/REPORTS.md | Open |
| `/fees/reports/other` | core/REPORTS.md | Open |
| `/fees/reports/online` | core/REPORTS.md | Open |
| `/admin-services/visitor` | core/admin-services/visitor-management.md | Open |
| `/admission/admission_enquiry_followup_report` | core/admissions/reports.md | Open |
| `/admission/admission_enquiry_report` | core/admissions/reports.md | Open |
| `/admission/admission_registration_report` | core/admissions/reports.md | Open |
| `/admission/admission_without_con_report` | core/admissions/reports.md | Open |
| `/admission/admission_confirmation_report` | core/admissions/reports.md | Open |
| `/alumni/edit` | core/alumni/alumni-management.md | Open |
| `/alumni/` | core/alumni/alumni-portal.md | Open |
| `/lo-master` | core/exam-result/learning-outcome.md | Open |
| `/indicator-mapping` | core/exam-result/learning-outcome.md | Open |
| `/fees/fees_cancel/create` | core/fees/cancel-refund.md | Open |
| `/fees-refund/search` | core/fees/cancel-refund.md | Open |
| `/fees-refund/save` | core/fees/cancel-refund.md | Open |
| `/fees/fees_collect/show_student` | core/fees/collect-fee.md | Open |
| `/fees/master/fees-title` | core/fees/master-setup.md | Open |
| `/fees/master/fees-month-header` | core/fees/master-setup.md | Open |
| `/fees/fees_title/index` | core/fees/master-setup.md | Open |
| `/fees/fees_title/store` | core/fees/master-setup.md | Open |
| `/fees/fees_title/update` | core/fees/master-setup.md | Open |
| `/fees/fees_config_master/store` | core/fees/master-setup.md | Open |
| `/fees/fees_late_master/store` | core/fees/master-setup.md | Open |
| `/fees/fees_month_header/store` | core/fees/master-setup.md | Open |
| `/fees/other_fees_title/store` | core/fees/master-setup.md | Open |
| `/fees/NACH/s1_excel_export` | core/fees/nach.md | Open |
| `/fees/NACH/s2_excel_import` | core/fees/nach.md | Open |
| `/fees/NACH/s3_excel_export` | core/fees/nach.md | Open |
| `/fees/NACH/s4_excel_import` | core/fees/nach.md | Open |
| `/fees/online_fees/collect` | core/fees/online-fees.md | Open |
| `/fees/other_fees_collect/index` | core/fees/other-fees.md | Open |
| `/fees/other_fees_collect/store` | core/fees/other-fees.md | Open |
| `/fees/other_fees_cancel/index` | core/fees/other-fees.md | Open |
| `/fees/other_fees_cancel/store` | core/fees/other-fees.md | Open |
| `/fees/fees-config` | core/fees/README.md | Open |
| `/fees/collection_report` | core/fees/README.md, core/fees/reports/collection-report.md | Open |
| `/fees/fees_defaulter_report` | core/fees/README.md, core/fees/reports/defaulters-report.md | Open |
| `/fees/fees_overall_report` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_overall_headwise` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_overall_headwise_pending` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_monthly_report` | core/fees/reports/collection-report.md | Open |
| `/fees/daily_voucher` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_status` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_typewise_report` | core/fees/reports/collection-report.md | Open |
| `/fees/tally_export` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_payout` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_structure_report` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_modification` | core/fees/reports/collection-report.md | Open |
| `/fees/student_breakoff_report` | core/fees/reports/collection-report.md | Open |
| `/fees/imprest_refund_report` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_report/index` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_report/show` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_report/export` | core/fees/reports/collection-report.md | Open |
| `/fees/daily_voucher/index` | core/fees/reports/collection-report.md | Open |
| `/fees/tally_export/index` | core/fees/reports/collection-report.md | Open |
| `/fees/fees_defaulter_report/index` | core/fees/reports/defaulters-report.md | Open |
| `/fees/fees_defaulter_report/export` | core/fees/reports/defaulters-report.md | Open |
| `/enterprise-brain/graph` | insight/README.md | Corrected in 1.0.1 |
| `/ai-reports` | insight/README.md | Corrected in 1.0.1 |
| `/reports/dashboard` | insight/README.md | Corrected in 1.0.1 |
| `/course-master/lesson-plan` | learn/README.md | Open |
| `/h5p/content-types` | learn/README.md | Open |
| `/pal/dashboard` | learn/README.md | Open |
| `/pal/mastery-tracking` | learn/README.md | Open |
| `/pal/coherence-map` | learn/README.md | Open |
| `/lms/assignment` | learn/README.md | Open |
| `/lms/online-exam` | learn/README.md | Open |
| `/lms/leaderboard` | learn/README.md, learn/lms/leaderboard.md | Open |
| `/h5p/fill_blanks` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/drag_drop` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/drag_text` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/true_false` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/single_choice_set` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/arithmetic_quiz` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/memory_game` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/image_hotspot` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/course_presentation` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/branching_scenario` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/interactive_video` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/flashcard` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/mark_the_words` | learn/h5p/h5p-content-types.md | Open |
| `/h5p/3d_model` | learn/h5p/h5p-content-types.md | Open |
| `/lms-assignment/store` | learn/lms/assignment.md | Open |
| `/lms-assignment/list` | learn/lms/assignment.md | Open |
| `/lms-assignment/submission-store` | learn/lms/assignment.md | Open |
| `/lms-assignment/annotate-store` | learn/lms/assignment.md | Open |
| `/lms-assignment/upload-homework` | learn/lms/assignment.md | Open |
| `/intelligence/curriculum-outcomes` | learn/lms/curriculum-planning.md | Open |
| `/intelligence/lesson-plans` | learn/lms/curriculum-planning.md, learn/lms/lesson-plan.md | Open |
| `/intelligence/curriculum-planning` | learn/lms/curriculum-planning.md | Open |
| `/intelligence/curriculum-planning/chapter` | learn/lms/curriculum-planning.md | Open |
| `/intelligence/curriculum-outcomes/outcome` | learn/lms/curriculum-planning.md | Open |
| `/intelligence/monthly-plan` | learn/lms/curriculum-planning.md | Open |
| `/teacher-dashboard/summary` | learn/lms/dashboard.md | Open |
| `/lms/student-engagement` | learn/lms/dashboard.md, learn/lms/leaderboard.md | Open |
| `/lms-homework/store` | learn/lms/homework.md | Open |
| `/lms-homework/list` | learn/lms/homework.md | Open |
| `/lms-homework/submission-store` | learn/lms/homework.md | Open |
| `/lms-homework/submission/store` | learn/lms/homework.md | Open |
| `/lms-homework/review-store` | learn/lms/homework.md | Open |
| `/lms-homework/question-bank/types` | learn/lms/homework.md | Open |
| `/lms-homework/question-bank/questions` | learn/lms/homework.md | Open |
| `/lms/leaderboard/filters` | learn/lms/leaderboard.md | Open |
| `/lms/leaderboard/rankings` | learn/lms/leaderboard.md | Open |
| `/lms/leaderboard-master` | learn/lms/leaderboard.md | Open |
| `/intelligence/lesson-plan-lookup/chapters` | learn/lms/lesson-plan.md | Open |
| `/intelligence/lesson-plan-lookup/periods` | learn/lms/lesson-plan.md | Open |
| `/intelligence/lesson-plan-detail` | learn/lms/lesson-plan.md | Open |
| `/lesson-plan-doc` | learn/lms/lesson-plan.md | Open |
| `/lesson-plan-doc/save` | learn/lms/lesson-plan.md | Open |
| `/intelligence/lesson-plan-periods` | learn/lms/lesson-plan.md | Open |
| `/lms-result-dashboard/summary` | learn/lms/online-exam.md | Open |
| `/lms/social-collaborative/lookups/subjects` | learn/lms/social-collaborative.md | Open |
| `/lms/social-collaborative/lookups/chapters` | learn/lms/social-collaborative.md | Open |
| `/lms/social-collaborative/lookups/topics` | learn/lms/social-collaborative.md | Open |
| `/general/sms_gateway` | _shared/integrations.md, _shared/settings.md | Open |
| `/general/whatsapp_settings` | _shared/integrations.md, _shared/settings.md | Open |
| `/general/email_settings` | _shared/integrations.md, _shared/settings.md | Open |
| `/general/institute_profile` | _shared/settings.md | Open |
| `/general/academic_year` | _shared/settings.md | Open |
| `/general/academic_term` | _shared/settings.md | Open |
| `/general/payment_gateway` | _shared/settings.md | Open |
| `/general/staff` | _shared/user-management.md | Open |
| `/general/user_profiles` | _shared/user-management.md | Open |
| `/general/change_password` | _shared/user-management.md | Open |
| `/general/login_history` | _shared/user-management.md | Open |

