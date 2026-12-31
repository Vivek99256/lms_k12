# Technical debt audit

Scope: frontend `c:\rajesh\lms_k12` (read-only) and backend `F:\xampp\htdocs\next_lms_erp` (light touch). Date: 2026-12-14.
Labels: VERIFIED = measured by grep/wc/git in this audit. ASSUMPTION = inferred, not measured. Counts are for `*.ts`/`*.tsx` under app, lib, components, contexts, hooks, packages, services unless stated. No source was modified.

## Critical

### C1. Tracked junk and internal audit material in git (VERIFIED, effort: 1 hour)
- `git ls-files` shows tracked: `AUDIT/` (42 files, 5.9 MB), `scratch/` (22 one-off patch scripts, 193 KB), `.kilo/` (2 files), `check_ts.js` (0 bytes), `grep.exe.stackdump` (1.7 KB).
- CLAUDE.md section 13 says never commit `AUDIT/`, `.kilo/`, large binaries. `.gitignore` covers `*.tsbuildinfo`, `/diff_frontend.txt`, `/.kilo/conversational-ai/` only; it does not cover `AUDIT/`, `scratch/`, `*.stackdump`, `check_ts.js`.
- `tsconfig.tsbuildinfo` and `diff_frontend.txt` exist on disk but are NOT tracked (ignored correctly).
- Fix: `git rm -r --cached` those paths and extend `.gitignore`. Check `.kilo` contents for conversation or PII data first (ASSUMPTION: only config).

### C2. Hardcoded environment hosts in code (VERIFIED, effort: 1-2 days)
- 70 occurrences of `triz.co.in` across 26 source files; 78 `localhost`/`127.0.0.1` occurrences (many in tests/probes).
- Example: `lib/agents/acting-user.ts:35-44` and `lib/agents/pipeline-history.ts:81` string-match `erp.triz.co.in` / `localhost` to pick a backend. This contradicts CLAUDE.md 3.1 (single resolver `app/components/utils/api_url.tsx`).
- Fix: route all through the one resolver; keep only the SSRF allowlist as config.

### C3. API route handlers have zero tests (VERIFIED, effort: 2-3 weeks)
- 90 `app/api/**/route.ts` files, 0 `*.test.ts` under `app/api`. CLAUDE.md section 9 requires integration tests for new Laravel-talking routes.
- `npm test` globs only `lib/**/*.test.ts(x)` and `packages/**/*.test.ts`. 213 test files exist repo-wide; none for components or pages (1,685 `.tsx` files under `app/`).

## High

### H1. Oversized files (VERIFIED, effort: 4-8 weeks incremental)
- 168 TS/TSX files exceed 800 lines (CLAUDE.md target is about 200 per component).
- Largest: `app/course-master/[courseId]/chapters/page.tsx` 7,234; `app/_components/ai-stack/catalogue-agent-control-card.tsx` 5,307; `app/lms/exam/page.tsx` 4,217; `exam-assessment-agent-control-card.tsx` 3,366; `app/pal/eso/page.tsx` 3,098; `automations-screen.tsx` 2,933; talent-management `performance-tabs.tsx` 2,867; `lib/agents/executors.ts` 2,139; `lib/agents/registry.ts` 1,863; `app/components/ChatbotPanel.tsx` 1,804.
- Pattern: 8+ `*-agent-control-card.tsx` files of 1,900-5,300 lines each (ASSUMPTION: shared structure that could be one config-driven component; not diffed).

### H2. Lint suppression and `any` (VERIFIED, effort: 1-2 weeks)
- `eslint-disable`: 436 occurrences. `: any` / `as any`: 350. `@ts-ignore`: 1 (`components/ui/checkbox.tsx:27`); `@ts-expect-error`/`@ts-nocheck` total across repo: 3 combined with the above.
- CLAUDE.md forbids `@ts-ignore` and unexplained `any`. Per-file concentration not ranked here.

### H3. Design-token violations (VERIFIED, effort: 3-6 weeks)
- Hardcoded 6-digit hex colours: 4,475 occurrences (top: `app/lms/exam/page.tsx` 204, `template-design-canvas.tsx` 126, `lesson-plan/[courseId]/page.tsx` 113, `lms/monthly-plan/page.tsx` 90).
- Inline `style={{}}`: 1,015 occurrences. Both contradict CLAUDE.md sections 4 and 14.

### H4. Unsanitised HTML risk (VERIFIED count, risk ASSUMPTION; effort: 3 days)
- 73 `dangerouslySetInnerHTML` uses. Not verified how many are wrapped by `isomorphic-dompurify`; audit each.

### H5. Backend test failures (ASSUMPTION from memory, effort: 1-2 weeks)
- Memory notes about 59 pre-existing failing backend tests (teach-learn area). Backend has 497 `*Test.php` files and 3,180 PHP files in `app/`; 13 controllers exceed 100 KB. Tests were not run in this audit.

## Medium

### M1. Inconsistent folder naming (VERIFIED, effort: 1-2 days plus redirects/menu updates)
- `app/Inventory`, `app/Transportation`, `app/Utility` (PascalCase), `front_desk`, `organization_managment` (typo) AND `organization-management` both exist, `oragnization_profile` (typo) inside, `admission-Enquiry` (mixed case) alongside `admissions`.
- Snake_case: `proxy_master`, `proxy_report`, `teacher_daily_report`, `todays_proxy_report`, `sqaa_master`, `sqaa_document_report`, `user_log`, `face_attendance`, `inward_outward`, `easy_com`.
- Overlapping pairs (possible duplicates, ASSUMPTION): `student`/`students`, `documents`/`documents_new`/`document-templates`, `alumni`/`alumni-portal`, `exam`/`exam-assessment`, `classteacher`/`classteacherReport`. Renames need `tblmenumaster` route updates (backend migration).

### M2. Model strings in UI (VERIFIED, effort: 1 day)
- `components/domain/lms/assessments/assessment-console.tsx` lines 40, 57, 74 hardcode `claude-3-5-sonnet` / `gpt-4o` (CLAUDE.md 3.4 forbids). Other hits are input placeholders (acceptable).

### M3. Console logging (VERIFIED, effort: 0.5 day)
- 23 `console.log` in source. Sensitive-pattern search (token/jwt/password/auth/otp) returned 0 matches. No evidence of secret logging.

### M4. TODO / stub density (VERIFIED, low count)
- Only 5 `TODO|FIXME|HACK|XXX` markers repo-wide. Case-insensitive stub/placeholder/mock markers concentrate in `lib/ai` (90), `lib/coursePresentation` (17), `app/pal` (13), `lib/roadmap` (12), `app/talent-management` (11). Many are test fixtures; not triaged. The `app/talent-management` module has very large components (2,000-2,900 lines) that may be mock-data driven (ASSUMPTION).

### M5. localStorage use (VERIFIED, effort: ongoing)
- 350 `localStorage` references; CLAUDE.md allows only a defined key set. Not checked for module-level (SSR) access or Zod validation.

### M6. Client-component ratio (VERIFIED, effort: ongoing)
- 1,477 of 1,685 `.tsx` files under `app/` carry `'use client'` (about 88%), against the "server by default" rule.

## Low

### L1. Dependencies (VERIFIED)
- `mysql2` is NOT dead: used by `lib/agents/store.ts` and `lib/live-chat/db.ts`. However a direct MySQL connection from the Next app conflicts with CLAUDE.md 3.1 ("thin proxy, Laravel owns data") (ASSUMPTION on intent). Effort: design decision, 1-2 weeks to migrate to Laravel.
- No axios/lodash/moment imports detected in the earlier scan. `npm audit` not run.

### L2. Other root clutter (VERIFIED, effort: 1 hour)
- Top-level directories `g2g`, `edu-core`, `video-3d-poc`, `video-engine`, `voice-engine`, `pdf-engine`, `services`, `K-12 ERP Design System` (spaces in name break naive tooling; wc/xargs errored on it). Whether each is live is an ASSUMPTION.

## Not completed
- `npm run typecheck` timed out at 100 s and `npm run lint` was not run; no error counts recorded (VERIFIED: not measured). Run both in CI-like conditions.
- Follow-up run (2026-12-14): **no valid baseline is possible on this machine because the local `node_modules` is broken** (VERIFIED):
  - `node_modules/.bin` has no `tsc`/`eslint` shims, so `npm run typecheck` and `npm run lint` fail with "not recognized".
  - Running `node node_modules/typescript/bin/tsc --noEmit` directly reported 2,033 errors, but 1,269 are TS7016 (missing declaration files) and 511 are TS2307 (cannot find module), 464 of them for `next/navigation`, `next/link` and `next/server`. These are install failures, not code errors; TS7006 (173) is probably a knock-on effect of the missing types.
  - ESLint 9.39.5 crashes while loading config (`@eslint/eslintrc` ajv error: "Cannot set properties of undefined (setting 'defaultMeta')"), which points to an `ajv` version mismatch in the tree.
  - Fix: clean install (`rm -rf node_modules && npm ci`), then rerun both and record counts here. Until then, treat CI (if any) as the only source of truth.
  - Likely cause of the corruption: a second `npm install` (adding `mermaid`) ran in the same `node_modules` at the same time as the reinstall. Don't run two npm operations on one tree concurrently.

## Baseline after a clean `npm ci` (2026-12-15, VERIFIED)

- **`npm run typecheck`: passes, 0 errors.** The 2,033 errors recorded earlier were entirely caused by the broken install.
- **`npm run lint`: 736 errors and 951 warnings across 3,070 files linted; 277 files have errors.**

| Rule (errors only) | Count |
|---|---|
| `@typescript-eslint/no-explicit-any` | 321 |
| `react-hooks/set-state-in-effect` | 261 |
| `react/no-unescaped-entities` | 53 |
| `react-hooks/immutability` | 15 |
| `react-hooks/refs` | 15 |
| `@typescript-eslint/no-require-imports` | 13 |
| `react-hooks/preserve-manual-memoization` | 11 |
| `react/jsx-no-comment-textnodes` | 11 |
| `prefer-const` | 8 |
| `react-hooks/static-components` | 7 |

| Directory | Errors |
|---|---|
| `components/document-template` | 189 |
| `app/organization-management` | 72 |
| `app/_components` | 62 |
| `app/talent-management` | 52 |
| `app/pal` | 38 |
| `app/lms` | 33 |
| `components/domain` | 18 |
| `app/ai`, `app/hrit`, `video-3d-poc/src` | 17 each |

Notes:
- `npm run lint` fails on `master` as it stands, so CLAUDE.md §13's "run lint before pushing" can't be met by anyone today. Either fix the 736 errors or set a ratchet: record this count and fail CI only if it grows.
- `components/document-template` alone has a quarter of all errors; it's the cheapest place to start.
- The 321 `no-explicit-any` errors match the earlier grep count of 350 `any` uses (H2).
- The 261 `set-state-in-effect` errors are real React 19 correctness risks (extra renders, effect loops), not style issues. Prioritise them over `any`.
- The lint config also covers `video-3d-poc/src`. Decide whether sidecar projects belong in the root lint run (see L2).
- Duplicate-component and loading/error-state reviews: done in round 2, see the next section.
- Backend tests were not executed.

## Round 2 (2026-12-15): component duplication and page states

Full evidence: [evidence/techdebt_duplication_and_states.md](evidence/techdebt_duplication_and_states.md). All items VERIFIED by code reading unless marked.

### H6. The anti-duplication spec does not exist (VERIFIED, effort: 1 day)
- CLAUDE.md:95 says to check `ERP Design System/components/05_component_library.yaml` before creating a component. Neither the file nor that folder exists. `K-12 ERP Design System/` has only a short summary in `readme.md:41` and `SKILL.md:22`.
- Fix: declare `components/ui` canonical, write the map (concept, canonical file, banned alternatives), and add a lint rule for the worst repeat offenders.

### H7. Three UI kits run in parallel with `components/ui` (VERIFIED, effort: 2-4 weeks)
- `components/ui/g2g/*` (14 files ported as-is from G2G; its `select` has 73 importers vs 38 for `components/ui/select`), `components/result/*` (its own DataTable, FilterBar, PageHeader, toast, ConfirmDialog, EmptyState) and `components/erp/erp-ui.tsx`.

| Concept | What exists | Where it is used |
|---|---|---|
| Data table | 4 implementations: `RecordTable` (25 importers), `ui/data-table` (11), `result/DataTable` (3), `g2g/data-table` (2) | |
| Pagination | about 10 local copies | |
| Empty state | 20 local definitions | Only 11 files import the shared `EmptyState` |
| Status badge / pill | 52 local definitions | Besides `ui/status-badge`, which has 72 importers |
| Class / standard / division selector | 3 cascades: `SearchDropdown` (41), `erp/ClassFilters` (8), the cascade inside `result/FilterBar` | At least 9 more pages fetch standard lists themselves |
| Date input | `ui/date-picker` has 11 importers | 107 files use a native date input |
| File upload | `ui/file-upload` has 4 importers | 72 raw file inputs |
| Modal overlay | 128 files hand-roll a `fixed inset-0` overlay (upper bound) | |
| Confirmation | about 137 native `confirm(` calls | No shared confirm dialog in use |

### H8. Agent control cards are near-copies and invent numbers when data is missing (VERIFIED, effort: 1-2 weeks)
- There are 6 `*-agent-control-card.tsx` files under `app/_components/ai-stack/`, totalling 17,030 lines (the earlier "8+" in H1 was an overcount).
- `AgentEsoCard` is identical in the pal and curriculum-planning cards, and differs by 4 lines in engagement. The pal and curriculum-planning cards differ by 855 diff lines out of about 2,000, almost all renames; their client libraries differ by 80 lines.
- What varies between cards: the module key and API client, the finding types and lists, tab and filter keys, pipeline run parameters, metric tile labels and messages, and the ESO fallback text. Pal, curriculum-planning, engagement and exam-assessment can be one config-driven `AgentControlCard`. Fees and catalogue have a different structure and should share only the sub-components.
- **Data-integrity defect:** when the API returns nothing, the cards display hard-coded numbers as if they were real, e.g. `pal-agent-control-card.tsx:694-698` (`?? 420` points, `?? 7` streak, `?? 12` papers, `?? 84` attempts), and `|| 38` / `?? 325` in the curriculum-planning card. Show "no data" instead.

### H9. No central handling of expired sessions (401) (VERIFIED, effort: 1-2 days)
- `installErpAuthFetch` (`lib/erp-client.ts:221`) adds auth headers to outgoing requests and never inspects the response. `app/components/utils/api_url.tsx` only works out base URLs.
- About 52 files handle 401 themselves with different messages. Only `app/dashboard/AdminDashboard.tsx:224` logs the user out.
- In a 24-page sample, 1 page handles 401 fully, 13 partly and 10 not at all.
- Fix: in the fetch wrapper, on a 401 from the ERP origin, clear the session once, keep the return URL and redirect to login.

### M7. Page states are present but hand-built per page (VERIFIED)
- Of 778 `page.tsx` files there is 1 `loading.tsx` (career-intelligence). `error.tsx`, `not-found.tsx` and `global-error.tsx` exist at the root only. No module has its own error boundary.
- Sample of 24 pages across fees, students, admissions, attendance, lms, pal, exam, HR/payroll, talent and dashboard:

| State | Yes | Partly | No |
|---|---|---|---|
| Loading | 22 | 1 | 0 |
| Error shown to the user | 22 | 1 | 1 |
| Empty state | 19 | 0 | 3 |
| 401 handled | 1 | 13 | 10 |

- Weakest pages: `app/students/search_student/page.tsx` reports load errors to the console only and has no empty state; `app/students/discipline` and `app/pal/content` have no empty state; the dropdown loaders in `app/exam/marks-entry` fail silently to the console.
- Only 10, 11 and 8 files import the shared `ErrorState`, `EmptyState` and `Skeleton`. There are 116 empty or swallowing `catch` blocks in 63 files; many are harmless JSON-parse fallbacks (ASSUMPTION for the rest).

### Suggested order
1. Central 401 handling in `lib/erp-client.ts` (1-2 days).
2. Declare `components/ui` canonical and write the missing component map (1 day).
3. Shared `AgentControlCard`, removing the invented fallback numbers (1-2 weeks).
4. Consolidate tables, class selectors, pagination and empty/error states (2-4 weeks).
5. One app-level toast and a confirmation dialog in place of native `confirm(` (1 week).
