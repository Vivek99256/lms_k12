# Performance audit (read-only)

| # | Sev | Finding | Location | Status | Fix |
|---|---|---|---|---|---|
| P1 | High | Giant client component: 7,234 lines, statically imports heavy libs. | app/course-master/[courseId]/chapters/page.tsx | VERIFIED (line count; imports matched grep) | Split into feature components; dynamic-import editor, charts, PDF; lift data fetching to server/route. |
| P2 | High | Other very large pages (>80 KB): admissions_enquiry, course-master/lesson-plan/[courseId], fees/collect, lms/exam, pal/eso. | app/admissions/admission_enquiry/page.tsx, app/fees/collect/page.tsx, app/lms/exam/page.tsx, app/pal/eso/page.tsx, app/course-master/lesson-plan/[courseId]/page.tsx | VERIFIED (size) | Same split plan; fees/collect is a hot path. |
| P3 | High | Heavy libs (recharts/chart.js/jspdf/html2canvas/three) imported statically in ~30 page and component files, contrary to CLAUDE.md s6 (use dynamic import, ssr:false). Examples: app/lms/dashboard/page.tsx, app/students/search_student/page.tsx, app/dashboard/_components/DashboardBarChart.tsx, app/fees/collect/[studentId]/page.tsx, app/fees/circulars/page.tsx, app/lms/reports/page.tsx. | grep list | VERIFIED (import matched; actual lib per file ASSUMPTION since regex covered several libs) | `next/dynamic` wrappers for chart components; `await import('jspdf')` inside export handlers; run `next build` analyzer. |
| P4 | Medium | Backend: 6,259 `DB::table(` and 5,128 raw-query call sites in controllers; business logic and queries inline, high N+1 risk. Only ~803 `paginate(` call sites versus thousands of `->get()`. | app/Http/Controllers/** | VERIFIED (counts); specific N+1 ASSUMPTION | Enable `Model::preventLazyLoading` in non-prod, add Telescope/Debugbar query counts to hot endpoints (fees collect, dashboards, student search). |
| P5 | Medium | `::all()` occurrences in controllers return unbounded sets. | app/Http/Controllers/** | VERIFIED count (command output truncated, value not reliable) | Replace with paginate/cursor and column select. |
| P6 | Medium | Caching: `api.cache:60` middleware used on dashboard POST endpoints; many list endpoints have none. Proxy uses `cache: 'no-store'` for all calls, including static lookups (academic years, standards). | routes/api.php:182-190; app/api/proxy/route.ts | VERIFIED | Cache tenant-scoped reference data (key by institute) with short TTL in Laravel; allow `revalidate` for lookups in Next. |
| P7 | Medium | Next proxy buffers entire bodies (`request.text()`, `upstream.text()`) and re-parses JSON on every call; large report payloads double-handled. | app/api/proxy/route.ts | VERIFIED | Stream where payload is not transformed; avoid parse/re-serialise. |
| P8 | Low | Direct MySQL pools in Next (live chat, agents) add connection load and cold-start cost on serverless. | lib/live-chat/db.ts, lib/agents/store.ts | VERIFIED | Cap pool size; move to Laravel. |
| P9 | Low | Missing indexes cannot be assessed without DB access. | n/a | ASSUMPTION | Run slow-query log + EXPLAIN on tblstudent/fees_* filters by sub_institute_id and academic year. |



## Round 2 (2026-12-15): deeper frontend pass

Full evidence with file:line: [evidence/performance_deep_dive.md](evidence/performance_deep_dive.md). No `next build` or bundle analyser was run, so sizes are source sizes, not shipped chunk sizes.

| # | Sev | Finding | Location | Status | Fix |
|---|---|---|---|---|---|
| P10 | High | No shared data layer: no react-query or SWR, no request de-duplication. 615 of 778 pages are client components that fetch in `useEffect`. Dependent fetch chains: `lms/exam/page.tsx` loads courses, then chapters, then concepts, then questions (:2034-2268) | app/** | VERIFIED | Adopt TanStack Query (already a dependency of the sibling project) with keys per school and year; start with lookups and dashboards |
| P11 | High | Polling: `hooks/use-live-admin-chat.ts:853` fires 3-4 requests every 2 s while the chat panel is open and never pauses for hidden tabs. About 20 other pollers run at 2.5-15 s; only the orchestration and pipeline panels pause when hidden | hooks/use-live-admin-chat.ts:853 and others | VERIFIED | Pause on `visibilitychange`; back off when idle; move live chat to SSE |
| P12 | High | chart.js is statically imported in about 17 files, including `app/dashboard/page.tsx:6-7`, so the landing dashboard ships it to every user. recharts is static in about 9 files and jspdf in 2. `VirtualLabRunner.tsx:26` statically imports the lab kits, which pull in three.js and defeat the lazy scene at :61. mermaid and html2canvas are already lazy | see evidence | VERIFIED | `next/dynamic` for chart components; `await import()` for jspdf; lazy-load the lab kits |
| P13 | Medium | Re-render timers: `GenerationPipeline.tsx:387` updates every 100 ms. `lms/exam/page.tsx:2327` runs a 1 s timer inside a 4,217-line component with 64 state values, so the whole page re-renders every second during practice | as cited | VERIFIED | Isolate the timer in a small child component |
| P14 | Medium | `next.config.ts` has no `images` block, no `experimental.optimizePackageImports` (lucide, date-fns, recharts) and no `output`. Nothing uses `next/image`; 46 files use raw `<img>` | next.config.ts | VERIFIED | Add `optimizePackageImports`; migrate hero and list images to `next/image` |
| P15 | Medium | Large static assets: two 6 MB sample zips and a 4.4 MB simulation runtime in `public/`; a 2.3 MB PNG that nothing in app, components, lib or packages references. The 71 KB `routeMapper.ts` ships on every page through the dashboard shell | public/; routeMapper.ts | VERIFIED (sizes); PNG unreferenced in source dirs only | Move samples to object storage; delete the unused PNG after a wider check; load the route map server-side or split it |
| P16 | Medium | Largest pages re-render heavily: the 7,234-line chapters page holds 110 state values, with 3 `useCallback` and no memoised children. `admission_enquiry` passes inline chart `options={{}}` (:1219, :1244, :1281), so the charts update on every render. No list virtualisation is used anywhere | as cited | VERIFIED | Split state by feature; hoist constant options; virtualise long tables |

## Not covered (still)
Shipped bundle sizes, runtime profiling, and database EXPLAIN plans. All need a build or database access that this read-only audit did not have.
