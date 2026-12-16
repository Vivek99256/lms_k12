# Product improvement roadmap

Audience: engineering leads and product owners planning the next two quarters of Scholar Suite.

This roadmap draws on the eight reports in this folder. Each item points back to the finding it comes from, as `[SECURITY S1]`, `[DB §2]`, `[MODULE X3]`, `[DEBT C2]`, `[PERF P3]`, `[AI §3]` or `[KG phase 0]`. The task-level breakdown, with steps and acceptance criteria, is in `DEVELOPER_TASK_PLAN.md`; task IDs such as `T01` refer to it.

Evidence labels carry over from the source reports. **VERIFIED** means the code was read. **ASSUMPTION** means the item was inferred and needs checking before work starts. The audit was read-only: no database was queried and no build was run. Round 2 (2026-12-15) re-checked the earlier Critical register against current code and read all 90 Next route handlers. Section 6 lists what is still unverified.

---

## 1. Summary

The product is broad: about 45 frontend modules, roughly 835 backend tables, 135 MCP tools and a live Neo4j graph. On the AI side it is more mature than most ERPs, with an agent engine that inherits RBAC, grounded-claim governance, MCP confirm-before-write and per-school quotas. The weak points are the foundations underneath:

1. **Tenant isolation is enforced by convention, not by the platform.** The Next.js proxy forwards a school-ID header that the browser supplies `[SECURITY S1]`. Backend queries are scoped by hand across about 6,000 raw queries `[SECURITY S5]`. The Neo4j service has no tenant filtering `[KG §4.3]`. In a multi-tenant school ERP this is the highest-impact risk.
2. **The authentication edge is inconsistent.** Some Next routes check the session token and others rely on Laravel; the counts disagree `[MODULE X3]` `[SECURITY S10]`. Live chat has no authentication at all `[MODULE X4]`. Many backend routes show no auth middleware `[SECURITY S4]`.
3. **Fee data integrity has gaps.** Some fee write paths have no transactions `[DB §5]`. Amounts are stored without paise, as `decimal(10,0)` `[DB §5]`. The core fee and attendance tables have almost no indexes `[DB §2]`.
4. **The code is hard to change safely.** 168 files exceed 800 lines and no API route has a test `[DEBT C3, H1]`.

**Recommended order:** close the tenant and auth gaps (wave 1), make fee data trustworthy and fast (wave 2), then grow AI on top of a sound base (waves 3 and 4).

---

## 2. Cross-module intelligence (phase 6)

### 2.1 Module dependency map

Built from the module, database and AI reports. An arrow means "reads data from".

```
                 ┌──────────── Student core (tblstudent, enrollment) ────────────┐
                 │                         ▲                                      │
 Admissions ─────┘   Fees ─────────────────┤──────────── Transport, Hostel ───────┤
   (enquiry→student)  (collect, breakoff,   │            (assignments, rooms)      │
                      payment, concession)  │                                      │
 Attendance ────────────────────────────────┤──────────── Library, Front desk ─────┤
 Exams / Results ───────────────────────────┤                                      │
 LMS / Teach-Learn / Course master ─── PAL (concepts, misconceptions, mastery) ────┤
 HR / Payroll / Leave / Timetable ─────── Staff core ─── Talent / Recruitment       │
                                                                                    │
 Cross-cutting: RBAC (tblmenumaster + rights) · Platform services registry · AI (MCP, agents, Neo4j graph, Brain)
```

**Hub entities:**
- **Student:** used by about 20 modules.
- **Staff:** used by HR, timetable, attendance and talent.
- **School (`sub_institute_id`) and academic year (`syear`):** used by every module. The type of both columns varies from table to table `[DB §6]`, which makes every cross-module join fragile.

### 2.2 Centralised services to build or finish

| Service | Today | Target | Source |
|---|---|---|---|
| Tenant context | School ID is taken from a client header in the proxy, and backend scoping is written by hand | School is derived only from the verified token. A Laravel global scope or query helper adds the school filter, and a Neo4j repository base class injects it | `[SECURITY S1, S5]` `[KG phase 0]` |
| Typed API client | `lib/erp-client.ts` only builds session headers, and modules hand-write `fetch` (89 calls in lms, 76 in pal, 63 in fees) | One typed client per module, layered on `erp-client.ts`, with Zod-parsed responses | `[MODULE X6, X5]` |
| Backend URL resolution | The same ~30-line block is pasted into 7 routes, and 70 hardcoded `triz.co.in` hosts remain | One server helper. Hosts come only from configuration and `TRUSTED_BACKEND_ORIGINS` | `[MODULE X1, X2]` `[DEBT C2]` |
| Route guard for `app/api` | The session check differs from route to route | A single `withSession(handler, { rateLimit, schema })` wrapper applied to all 90 routes | `[MODULE X3]` `[SECURITY S10–S12]` |
| Safe HTML | About 70 sites each sanitise in their own way | One `SafeHtml` component, with a lint rule that bans raw use | `[MODULE X13]` |
| Integration and outbound webhooks | n8n URLs are hardcoded in client code | Calls go out server-side only, through the Integration platform service, with per-school configuration | `[MODULE X12]` |
| Recommendation scoring | Five per-module NextBestAction resolvers, with the registry still saying "not built" | One scoring and evidence contract that the five resolvers sit behind | `[AI §1.3 #4]` |
| Agent scheduling and approvals | Agents run on a manual press, and the approval queue in `AGENTS.md` has no table | Scheduler and Event Bus triggers, plus one approvals table | `[AI §3 platform 2–3]` |
| Fee gateway layer | Five per-gateway tables, plus columns per gateway | One `fee_gateway_transactions` table, with a provider adapter | `[DB §4]` |

### 2.3 Cross-module workflows worth automating

Each workflow is human-gated as defined in `AI_AGENT_OPPORTUNITIES.md` §4.

1. **Student 360 early warning.** Combine falling attendance, rising fee arrears, a drop in marks and PAL blockers into one risk card for the class teacher and counsellor. The building blocks already exist: `students.risk_scan`, `FeesCrossModuleInsightController` and `CompoundingRootBlockerDetector` `[AI §3]`. Prediction only; any intervention stays a draft.
2. **Admission to onboarding.** A confirmed admission creates the fee schedule, transport and hostel requests, the LMS enrolment and a document checklist through Event Bus events. Today each module does its own part.
3. **Staff absence to substitute to timetable.** A leave approval triggers a substitute suggestion from timetable load, sent to the principal for approval `[AI §3 HR]`.
4. **Exam results to remediation.** Published results feed PAL misconception mapping, which drafts remediation paths and a teacher work list `[AI §3 LMS/PAL]`.
5. **Fee default to communication.** An overdue fee produces a reminder draft, then a bulk send confirmed with a count. Repeated default escalates to a counsellor review, and the case is never shared with students `[AI §3 Fees]`.
6. **Complaint and task SLA.** A breach triggers an escalation through the Notification service `[AI §3]`.

---

## 3. Missing product capabilities

| Capability | Status | Evidence |
|---|---|---|
| Scheduled and event-triggered agents | `trigger: 'scheduled'` is reserved but not implemented | `[AI §1.2 agent engine]` |
| Agent approval queue | Named in `AGENTS.md`, but no migration creates it (VERIFIED: no match in backend migrations) | `[AI §1.2 doc gaps]` |
| AI evaluation harness | The registry marks it "not built" | `[AI §1.3 #3]` |
| RAG beyond curriculum (policies, circulars, SOPs, fee rules) | Not built. The `ai_sops` table exists | `[AI §3 platform 7]` `[KG phase 3]` |
| Graph tools exposed to agents and the chatbot through MCP | Not built. The graph exists only inside the product | `[KG phase 1]` |
| Predictive analytics (dropout, attendance risk, exam forecast, staff attrition) | Only fees has a predictive agent | `[DB §8]` |
| Fee gateway reconciliation across providers | Data is split across five tables | `[DB §4]` |
| Audit-grade fee amounts (paise) | `decimal(10,0)` | `[DB §5]` |
| Unified student record (deduplicated fields, validated PII) | Duplicate columns such as `mobile` and `student_mobile`, and `caste` and `cast` | `[DB §4, §6]` |
| Real-time features with shared state (live chat) | Falls back to an in-memory store for each process | `[MODULE X4]` |
| Working exports in HRIT reports | The Export, Print and Save buttons only write to the console | `[MODULE §4 #6]` |
| Honest virtual-classroom behaviour | Falls back to demo data and reports a create as successful when it failed | `[MODULE §4 #4]` |

---

## 4. Prioritised improvements

### Critical: start now, wave 1 (weeks 1–4)

| # | Item | Modules | Source | Tasks |
|---|---|---|---|---|
| C1 | Close the docs-search path exposure. Until it is fixed, don't deploy with `docs/project-audit/` in place | Platform | `[SECURITY S16]` | T01 |
| C2 | Take the school ID from the verified token in `/api/proxy`, and stop trusting the client header | All | `[SECURITY S1]` | T02 |
| C3 | Inventory authentication on all 90 Next routes and on backend routes, then close the gaps (live chat first) | All | `[MODULE X3, X4]` `[SECURITY S4, S10]` | T03, T04 |
| C4 | Backend school-scoping guard, plus cross-school access tests for the 20 most-used resources | All | `[SECURITY S5]` | T05 |
| C5 | Review how `tblstudent.password` is stored. If it is plain text or a weak hash, hash every value and force a reset | Students | `[DB §6]` | T06 |
| C6 | Harden `/api/proxy-file`: send files as attachments, add `nosniff`, allow only listed content types, cap the size | All uploads | `[SECURITY S2]` | T07 |
| C7 | Move the n8n webhooks server-side and remove the `webhook-test` URL from production code | Tasks, Talent | `[MODULE X12]` | T08 |
| C8 | Make backend CORS fail closed when `CORS_ALLOWED_ORIGINS` is unset | Backend | `[SECURITY S3]` | T09 |
| C9 | Wrap the multi-table fee writes in `other_fees_collect`, `other_fees_cancel`, `college_fees_collect`, `confirmOnlineFeesController` and NACH in transactions | Fees | `[DB §5]` | T10 |
| C10 | Neo4j tenant-injecting repository and a two-school leakage test, before any new graph tool | AI | `[KG phase 0]` | T11 |

| C11 | **(Round 2)** Close the authorisation bypasses that undo the new backend guards: the agent-engine header shortcut, school admins treated as Super Admin, the integer-cast school check, and the query-string school override | All | `[SECURITY 002, R2-N1–N3, R2-N5]` | T42, T43, T44 |
| C12 | **(Round 2)** Bind parameters in the 9 still-open SQL-injection sinks (fees, admissions, attendance, payroll, PAL, results, menu rights, question papers) | Fees, Students, HR, LMS | `[SECURITY R2.2]` | T45 |
| C13 | **(Round 2)** Verify payment gateway callbacks (signature, status re-query, stored amount, idempotency) | Fees | `[SECURITY 011, 027]` | T46 |
| C14 | **(Round 2)** Put the remaining open backend routes behind auth, and make rights checks fail closed | All | `[SECURITY 023, 043, 045, R2-N7, R2-N8]` | T47 |
| C15 | **(Round 2)** Stop exposing and accepting password, OTP and bank fields; employee mass assignment; cross-school answer keys | HR, Students, LMS, Brain | `[SECURITY 013, 025, 049, R2-N9, R2-N10]` | T48 |
| C16 | **(Round 2)** Live chat lists every school's sessions with no auth (fold into C3/T04); SMS and WhatsApp bill the school named in the request | Communication | `[SECURITY R3-1, R3-3]` | T04, T49 |
| C17 | **(Round 2)** Re-enable CSRF on production hosts, remove `phpinfo.php`, lock down custom-module delete and DDL | Backend, Utility | `[SECURITY R2-N4, R2-N12, 032, 033]` | T50, T51 |

> **Release gate (round 2):** of the 53 Critical items in the September/November register, 13 are still present and 32 only partly fixed (`SECURITY_AUDIT.md` R2.1). Treat C11–C15 as blocking for onboarding any new school's real data.

### High: wave 2 (weeks 4–10)

| # | Item | Source | Tasks |
| H-R2a | **(Round 2)** Central 401 handling; one config-driven `AgentControlCard` without invented numbers | `[DEBT H8, H9]` | T52, T53 |
| H-R2b | **(Round 2)** Pause hidden-tab pollers; load charting and PDF libraries on demand; component map and one confirmation dialog | `[PERF P11, P12]` `[DEBT H6, H7]` | T54, T55 |
|---|---|---|---|
| H1 | Remove hardcoded hosts and keep one backend URL helper | `[MODULE X1, X2]` `[DEBT C2]` | T12 |
| H2 | Index migrations for `fees_collect`, `attendance_student`, `result_marks`, `tblstudent` and `fees_payment`, and a sweep for any remaining `DB::unprepaired` typo | `[DB §2]` | T13 |
| H3 | Rate-limit the AI, SMS and WhatsApp routes per school | `[SECURITY S11]` | T14 |
| H4 | Zod schemas for every route that accepts a body, delivered through the `withSession` wrapper | `[MODULE X5]` `[SECURITY S12]` | T15 |
| H5 | Migrate the frontend MCP client off the REST shim before its **2027-03-01 sunset** | `[AI §1.2 MCP]` | T16 |
| H6 | Integration test harness for `app/api`, with the proxy, agents and fee routes tested first | `[DEBT C3]` | T17 |
| H7 | Remove junk files from git: `AUDIT/`, `scratch/`, `.kilo/`, `*.stackdump`, `check_ts.js` | `[DEBT C1]` | T18 |
| H8 | Fix fee money precision (store paise) and change `cheque_no` to a string | `[DB §5, §6]` | T19 |
| H9 | Remove queries made inside loops in `feesStatusController` and the other fee, attendance and result controllers | `[DB §3]` `[PERF P4]` | T20 |
| H10 | Enforce a nonce-based CSP and remove `unsafe-eval` | `[SECURITY S7]` | T21 |
| H11 | Move the agent store and live chat from direct `mysql2` to Laravel | `[SECURITY S6]` `[DEBT L1]` | T22 |
| H12 | Resolve the agent approval queue: build the table and states, or correct `AGENTS.md` | `[AI doc gaps]` | T23 |

### Medium: wave 3 (one quarter)

| # | Item | Source | Tasks |
|---|---|---|---|
| M1 | Split the chapters page (7,234 lines) and `fees/collect`, and load chart and PDF libraries on demand | `[PERF P1–P3]` | T24 |
| M2 | Fix the virtual-classroom demo fallback and the HRIT export buttons | `[MODULE §4 #4, #6]` | T25 |
| M3 | Shared recommendation scoring contract | `[AI §3 platform 1]` | T26 |
| M4 | Agent scheduling and event triggers through the Scheduler and Event Bus | `[AI §3 platform 2]` | T27 |
| M5 | Generate the frontend agent tool catalogue from MCP `tools/list` | `[AI §1.3 #1]` | T28 |
| M6 | AI evaluation harness, then turn on `ai_graph_provenance.enforce` | `[AI §3 platform 4, 6]` `[KG phase 2]` | T29 |
| M7 | Read-only graph MCP tools (KG phase 1) | `[KG phase 1]` | T30 |
| M8 | Typed module API clients, starting with fees | `[MODULE X6]` | T31 |
| M9 | Soft deletes on student, staff and fee records, and standardise the `is_deleted` flags | `[DB §5]` | T32 |
| M10 | Remove `console.log` from production paths, and move the model IDs hardcoded in `assessment-console.tsx` to the central catalogue | `[MODULE X16]` `[DEBT M2]` | T33 |
| M11 | Cache reference data such as academic years and standards, per school | `[PERF P6]` | T34 |

### Low: ongoing and opportunistic

| # | Item | Source | Tasks |
|---|---|---|---|
| L1 | Normalise the types of school, student and academic-year columns, then add foreign keys | `[DB §6]` | T35 |
| L2 | Consolidate gateway tables into `fee_gateway_transactions` | `[DB §4]` | T36 |
| L3 | Consolidate folder names. Needs `tblmenumaster` route migrations | `[MODULE X14]` `[DEBT M1]` | T37 |
| L4 | Migrate to design tokens (4,475 hex colours and 1,015 inline styles), file by file as each file is touched | `[DEBT H3]` | T38 |
| L5 | Reduce `any` (350) and `eslint-disable` (436), with lint rules set to block new ones | `[DEBT H2]` | T38 |
| L6 | Decide the future of the sidecar projects (`video-engine`, `video-3d-poc`, `pdf-engine` and others): workspace, separate repo or archive | `[DEBT L2]` | T39 |
| L7 | Rewrite the README for Scholar Suite, and mark `docs/universal-conversational-ai-platform.md` as aspirational | `[AI §1.2]` | T39 |
| L8 | Predictive models for dropout, attendance risk and exam forecasting, after H2, L1 and a fairness review | `[DB §8]` `[AI §4]` | T40 |
| L9 | Graph RAG over policies, circulars and SOPs (KG phase 3) | `[KG phase 3]` | T41 |

---

## 5. Module-wise recommendations (summary)

| Module | Top three actions |
|---|---|
| Fees | C9 transactions · H2 indexes and H8 paise precision · H9 loop queries; then L2 gateway consolidation and expanding the existing reminder and defaulter agents |
| Students and admissions | C5 password review · unify duplicate columns (L1) · admission-to-onboarding workflow (§2.3 #2) |
| Attendance | H2 indexes · chronic-absence early warning · fold face-attendance staging tables into one source of truth `[DB §4]` |
| Exams and results | `result_marks` indexes and school-ID type fix · marks-anomaly agent · results-to-remediation workflow |
| LMS, course master, PAL, teach-learn | M1 split the mega-pages · move the PAL daemon onto the platform Scheduler · graph-backed remediation (KG phase 4) |
| HRIT, payroll, talent | M2 fix the export buttons · C7 n8n recruitment webhook · payroll anomaly check, with autonomous runs blocked |
| Task management | C7 webhook-test removal · overdue escalation through the Notification service |
| Live chat | C3 authentication · H11 move storage to Laravel and remove the in-memory fallback |
| Organisation management | L3 merge `organization_managment` into `organization-management` · reduce its 52 `any` uses |
| Enterprise Brain | Point the graph page at the ERP Neo4j graph through `GraphBrowserController` `[KG §5]` |
| Platform services | `withSession` wrapper, Integration service for outbound webhooks, Scheduler and Event Bus for agents |

---

## 6. Open verification items (before or during wave 1)

| Item | Why it matters | How to verify |
|---|---|---|
| How many Next routes check the session token: 4 `[MODULE X3]` or about 50 `[SECURITY S10]` | Both counts came from searching for helper names | Read each `route.ts`, or add a test that asserts every route goes through the guard (T03) |
| Backend routes without auth middleware | The count of about 462 lines is likely too high because route groups weren't considered | `php artisan route:list --json`, filtered by middleware |
| Whether Laravel trusts `x-sub-institute-id` | Determines whether C2 is exploitable today | Read the `api.session` middleware, and try a request with a mismatched header in a test environment |
| Storage format of `tblstudent.password` | Decides how urgent C5 is | Read the student login and password-reset code paths |
| Whether `/api/docs/search` is reachable in production | Decides how urgent C1 is | Hit the endpoint in staging with `version=v1` |
| Typecheck and lint baseline | **Measured after a clean install:** typecheck passes with 0 errors. Lint reports 736 errors and 951 warnings, so `npm run lint` fails on the current code | See `TECHNICAL_DEBT.md`. Add a lint ratchet to CI, so the count can only fall, as part of T38 |
| Data volumes per school | Shapes the index and prediction work | Row counts for `fees_collect`, `attendance_student` and `result_marks` on a replica |
