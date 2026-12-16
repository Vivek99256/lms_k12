# Developer task plan

Audience: the frontend (Next.js) and backend (Laravel) developers who will pick up the work in `PRODUCT_IMPROVEMENT_ROADMAP.md`.

**How to read a task:**
- **Repo:** FE is `lms_k12` and BE is `next_lms_erp`.
- **Migration:** "yes" means the PR needs a Laravel migration and a note in the PR description (CLAUDE.md §7, §13).
- **Effort:** estimated person-days for one developer who knows the area.
- **Source:** the audit finding the task comes from, using the same tags as the roadmap.
- **Verify first:** some tasks rest on an ASSUMPTION finding. They start with a verification step, and the task stops there if the finding doesn't hold.

**Rules that apply to every task:**
- Branch name `<type>/<short-description>`, starting from `master`.
- Commit messages in the form `<type>(<scope>): ...`.
- Run `npm run typecheck && npm run lint && npm test` before pushing. After a clean `npm ci` (2026-12-15), typecheck passes with 0 errors and lint reports 736 errors and 951 warnings (`TECHNICAL_DEBT.md`). Don't increase the lint count.
- No secrets or personal data in logs, tests or fixtures.

---

## Wave 1: critical (weeks 1–4)

### T01 Validate the docs search version parameter
- **Priority / Repo / Effort / Migration:** Critical · FE · 0.5 d · no
- **Source:** `[SECURITY S16]`
- **Status (2026-12-15):** steps 1–4 are implemented in the uncommitted working tree. Tests have been added to `lib/docs/docs-service.test.ts` (5 new) and `app/api/docs/search/route.test.ts` (4 new); all 17 docs tests pass. `npm test` doesn't yet pick up `app/api/**/*.test.ts` (T17 step 1). What remains is commit and merge.
- **Steps:**
  1. In `app/api/docs/search/route.ts`, reject any `version` that isn't in `AVAILABLE_VERSIONS` or equal to `v1`, with a 400 response.
  2. In `lib/docs/docs-service.ts:getDocsVersionDir`, replace the raw `path.join(DOCS_BASE_DIR, version)` with a lookup in an allowlist map. Unknown versions return `null`, and callers handle that case.
  3. Add a check that the resolved directory starts with `path.join(DOCS_BASE_DIR, 'v1')` or another allowlisted folder.
  4. Replace `catch (error: any)` with a generic message so internal errors aren't relayed to the browser.
- **Acceptance criteria:**
  - `?version=..`, `?version=project-audit` and `?version=%2e%2e` return 400 with no results.
  - `?version=1.0.0&q=fees` still returns results.
  - Unit tests in `lib/docs/docs-service.test.ts` cover all four cases.

### T02 Take the school ID from the verified token in `/api/proxy`
- **Priority / Repo / Effort / Migration:** Critical · FE and BE · 3 d · no
- **Source:** `[SECURITY S1]`
- **Steps:**
  1. **Verify first:** read the Laravel `api.session` middleware. Record whether it overrides or trusts `x-sub-institute-id`. If it overrides the header from the token, downgrade this task to High and keep only step 3.
  2. FE: in `app/api/proxy/route.ts` (the `GET` and `forwardWithBody` handlers), verify the JWT with `LARAVEL_JWT_SECRET`, read the school ID from its claims, and set `x-sub-institute-id` from the claim. Drop any value the client sent.
  3. BE: in the session middleware, compare the header against the token's school and return 403 if they differ.
  4. Return 401 when the token is missing or invalid.
- **Acceptance criteria:**
  - A request whose header names school B with a token for school A gets 403 from Laravel, or has its header rewritten to A by the proxy.
  - Integration tests in the T17 harness cover a missing token, an invalid token and a mismatched school.

### T03 Inventory and enforce authentication on Next.js API routes
- **Priority / Repo / Effort / Migration:** Critical · FE · 4 d · no
- **Source:** `[MODULE X3]` `[SECURITY S10]`
- **Steps:**
  1. Create `lib/security/with-session.ts`. It exports `withSession(handler, { schema?, rateLimit?, public?: true })`, verifies the JWT and passes the parsed session to the handler. Reuse the helpers in `app/api/agents/_lib/handler.ts`.
  2. List all 90 `route.ts` files in a table in this folder (`ROUTE_AUTH_INVENTORY.md`) with columns: path, method, how it authenticates today, intended visibility (public, session or webhook).
  3. Wrap every non-public handler. Public routes (`health`, `csp-report`, `forgot-password`, `google-auth`, the docs pages) must set `public: true` explicitly.
  4. Add a test that loads every `app/api/**/route.ts` and asserts that each exported handler is wrapped or marked public.
- **Acceptance criteria:**
  - The inventory is complete.
  - The guard test fails if a new unwrapped route is added.
  - Every route that sends SMS or WhatsApp messages or calls AI returns 401 without a session.

### T04 Authentication for live chat and backend routes
- **Priority / Repo / Effort / Migration:** Critical · FE and BE · 3 d · no
- **Source:** `[MODULE X4]` `[SECURITY S4, R3-1]`
- **Round 2 note:** `GET /api/live-chat/session` with no parameters returns every school's chat sessions, and the route has no auth at all (`session/route.ts:25`, :81-85). Messages accept `senderRole: 'admin'` from the body. Step 1 must also scope every query by the token's school and take the sender role from the token.
- **Steps:**
  1. FE: wrap `app/api/live-chat/*` with `withSession` (T03). Take the session ID from the verified token, not the query string. Remove the `(session as any)` casts.
  2. FE: remove the in-memory fallback in `lib/live-chat/db.ts`. If the store is unavailable, return 503.
  3. BE: run `php artisan route:list --json`, filter for routes without `auth`, `api.session` or a webhook-signature middleware, and attach the list to the PR.
  4. BE: confirm that `VerifyWebhookSecret` applies to the `crm-whatsapp`, `whatsapp/webhook` and `crm-whatsapp-update` routes (`routes/api.php:248-254`).
  5. BE: add auth middleware to every route on the list that isn't intentionally public.
- **Acceptance criteria:**
  - Live chat returns 401 without a session.
  - A request without a valid signature to any webhook returns 401 or 403.
  - The `route:list` diff shows no unauthenticated non-public route.

### T05 Backend school-scoping guard and cross-school access tests
- **Priority / Repo / Effort / Migration:** Critical · BE · 8 d (first 20 resources) · no
- **Source:** `[SECURITY S5]`
- **Steps:**
  1. Add a `TenantContext` service, filled by the session middleware from the token.
  2. Add a `BelongsToTenant` global scope trait for Eloquent models, and a `tenantTable('name')` helper for `DB::table` that adds `where('sub_institute_id', TenantContext::id())`.
  3. Choose the 20 most-used resources from access logs or `routes/api.php`: student, enrollment, fees collect, fees payment, attendance, result marks, staff, leave, timetable, documents and others. For each one, add a feature test that creates records in two schools and checks that school A can't read, update or delete school B's record by ID.
  4. Fix each failure by switching that query path to the helper.
  5. Add a CI grep check that flags new `DB::table(` calls in controllers that don't use the helper. Warn only at first.
- **Acceptance criteria:**
  - All cross-school tests pass.
  - The guard is documented in `BACKEND.md`.
  - The CI warning is visible on PRs.

### T06 Review how student passwords are stored
- **Priority / Repo / Effort / Migration:** Critical · BE · 1 d review, plus 3 d fix if needed · yes, if a fix is needed
- **Source:** `[DB §6]`
- **Steps:**
  1. **Verify first:** read the student login, registration and password-reset code that touches `tblstudent.password` and `otp`. Record the storage format (plain text, MD5, bcrypt or other) in the PR description. Don't query production data.
  2. If the format is anything other than bcrypt or argon2:
     - Add a migration that widens the column to `string(255)`.
     - Hash values as each student next logs in, and support the legacy check only during the migration window.
     - Force a reset for any account that hasn't migrated after N days.
  3. Move `otp` out of `tblstudent` into a short-lived table with an expiry time, a hashed value and an attempt counter.
- **Acceptance criteria:**
  - No code path compares or stores a plain-text password.
  - Tests cover legacy login, the switch to the new hash, and the forced reset.

### T07 Harden `/api/proxy-file`
- **Priority / Repo / Effort / Migration:** Critical · FE · 1.5 d · no
- **Source:** `[SECURITY S2]`
- **Steps:**
  1. Wrap the route with `withSession`.
  2. Allow only listed response content types: PDF, PNG, JPEG, WebP, plain text and common office documents. For everything else, force `Content-Disposition: attachment` and `application/octet-stream`.
  3. Always set `X-Content-Type-Options: nosniff`, and never serve `text/html` or `image/svg+xml` for inline display.
  4. Reject request bodies larger than `MAX_UPLOAD_BYTES`, and check the MIME type of uploads.
- **Acceptance criteria:**
  - An upstream HTML or SVG file is downloaded, not rendered.
  - An oversized upload returns 413.
  - Integration tests cover both cases.

### T08 Move the n8n webhooks server-side
- **Priority / Repo / Effort / Migration:** Critical · FE and BE · 3 d · possibly, for integration config
- **Source:** `[MODULE X12]`
- **Steps:**
  1. Remove the client calls in `app/talent-management/_lib/recruitment-api.ts:216` and `app/task-management/my-tasks/components/create-task-modal.tsx:381`.
  2. Add Laravel endpoints that send the payload through the Integration platform service, with the URL taken from per-school integration configuration and never hardcoded.
  3. Remove the `webhook-test` URL completely. Send job descriptions and analysis in the POST body, not in the query string.
  4. Surface any failure through the standard response envelope and a toast, instead of swallowing it.
- **Acceptance criteria:**
  - Searching the FE for `n8n` and `webhook-test` finds nothing.
  - Task creation and candidate screening still trigger the workflow in staging.

### T09 Make backend CORS fail closed
- **Priority / Repo / Effort / Migration:** Critical · BE · 0.5 d · no
- **Source:** `[SECURITY S3]`
- **Steps:**
  1. In `config/cors.php:25`, default to an empty array instead of `*`.
  2. Set `CORS_ALLOWED_ORIGINS` explicitly in every environment's `.env`.
  3. Document the variable in `BACKEND.md`.
- **Acceptance criteria:**
  - With the variable unset, cross-origin requests are refused.
  - Staging and production still work with their configured origins.

### T10 Transactions for fee writes
- **Priority / Repo / Effort / Migration:** Critical · BE · 3 d · no
- **Source:** `[DB §5]`
- **Steps:**
  1. **Verify first:** for each of `fees/other_fees_collect/other_fees_collect_controller.php`, `fees/other_fees_cancel/`, `fees/college_fees_collect/`, `fees/online_fees/confirmOnlineFeesController.php` and `fees/NACH/`, list which tables each action writes to.
  2. Wrap every action that writes to more than one table in `DB::transaction()`, following the pattern in `fees_collect_controller.php:772`.
  3. In `confirmOnlineFeesController`, make the gateway callback idempotent by order ID, so a repeated callback doesn't record the payment twice.
- **Acceptance criteria:**
  - Feature tests that force an exception halfway through the write leave no partial rows.
  - Sending the same gateway callback twice records one payment.

### T11 Isolate schools in the Neo4j graph
- **Priority / Repo / Effort / Migration:** Critical · BE · 5 d · no
- **Source:** `[KG §4.3, phase 0]`
- **Steps:**
  1. Add a `TenantGraphRepository` base class that requires a `$tenant` value and injects it into every `MATCH`. It refuses queries that don't carry the school ID.
  2. Move the Cypher in `Neo4jService`, `GraphBrowserController`, `CoherenceMapRepository` and the reasoning engines onto it.
  3. Add a test that runs each query template against two seeded schools and asserts the results don't overlap.
  4. Run `neo4j:verify` and `neo4j:recommendation-audit`, and store the baseline reports.
- **Acceptance criteria:**
  - The test returns no rows from the other school.
  - No direct `Neo4jService` call remains outside the repository. A grep test enforces this.


### Round 2 additions to wave 1 (2026-12-15)

These come from re-checking the earlier `AUDIT/` Critical register against the current code (`SECURITY_AUDIT.md` R2, R3). They are as urgent as T01–T11. **T42–T44 come first:** each is small, and each undoes a guard the rest of the plan relies on.

### T42 Remove the header-based authorisation shortcut in the agents engine
- **Priority / Repo / Effort / Migration:** Critical · FE · 2 d · no
- **Source:** `[SECURITY 002, R2-N1, R3-2]`
- **Steps:**
  1. In `lib/agents/acting-user.ts` `laravelAuthorizer` (:84-86), delete the branch that allows a request when `profile_id === '1'` or `profile_name` contains "admin".
  2. In `app/api/agents/_lib/handler.ts` `engineContextFor`, make token verification mandatory: no verified token, no context (401). Take tenant, user and role from claims only; ignore `x-sub-institute-id`, `x-user-profile-*` and `x-user-id`.
  3. Apply the same rule to `/api/conversational-ai/*`. The token-rotation route must return only a masked suffix of the new token.
- **Acceptance criteria:**
  - A request with `x-user-profile-name: admin` and no token gets 401 on every `agents/*` and `conversational-ai/*` route.
  - A school-A token with `x-sub-institute-id: B` gets 403.
  - Unit tests cover both cases.

### T43 Stop treating school admins as platform Super Admins
- **Priority / Repo / Effort / Migration:** Critical · BE · 1.5 d · no
- **Source:** `[SECURITY R2-N2, R2-N6; re-opens 046, 047, 050]`
- **Steps:**
  1. In `app/Http/Middleware/Concerns/HydratesLegacyApiSession.php:120-122`, map only `is_admin === 2` to "Super Admin". `is_admin === 1` keeps the profile name.
  2. Make `RequireSuperAdmin` and `checkPermission` decide super-admin status from the `is_admin` flag, not from the profile-name string.
  3. In `tbluserprofilemasterController::store`, reject the reserved name "Super Admin" (case-insensitive, trimmed).
- **Acceptance criteria:**
  - Feature tests: an `is_admin=1` token gets 403 on `superAdmin-store`, `download-folder` and `transferDocs`, and is still subject to `check_permissions`.
  - Creating a profile named " super admin " fails validation.

### T44 Close the two holes in tenant pinning
- **Priority / Repo / Effort / Migration:** Critical · BE · 2 d · no
- **Source:** `[SECURITY R2-N3, R2-N5]`
- **Steps:**
  1. In `RequireApiJwt.php` (:61-64), when `sub_institute_id` is present, require `ctype_digit`, then `merge` the integer back so controllers never see the raw string.
  2. In `SessionMiddleware`, `RequireMobileApiJwt` and `PinMobileIdentity`, write the pinned value to both the body (`merge`) and the query string (`$request->query->set`), or reject requests where the two differ.
  3. **Verify first:** write a feature test that POSTs with `?sub_institute_id=B` and a school-A token to `feesCancelController::store` and `PayrollController`. It should fail before the fix and pass after.
- **Acceptance criteria:**
  - `sub_institute_id="5 OR 1=1"` gets 403.
  - The query-string test passes for all listed controllers.

### T45 Bind parameters in the remaining SQL-injection sinks
- **Priority / Repo / Effort / Migration:** Critical · BE · 8 d · no
- **Source:** `[SECURITY 010, 017, 018, 022, 028, 035, 037, 041, 045]`
- **Steps:** replace string-built SQL with bindings or the query builder at:
  - `palController.php:2693,2786`
  - `AJAXController.php:2137`, plus the 9 fee report controllers listed in the evidence
  - `admissionRegistrationAPIController.php:59,135,271,639,675,766`
  - `studentAttendanceController.php:155,419-437,500-569`
  - `Helper.php:2676-2679` (use `whereIn`)
  - `PayrollController.php:1421,2397,2453`
  - `cbse_1t5_result_controller.php:725-755`
  - `MenuRightsController.php:54,67,125+`
  - `ApiQuestionPaperController.php:100-101,474`
- **Acceptance criteria:**
  - A grep CI check fails on `whereRaw(`, `selectRaw(` or `DB::select(` containing a `.$` concatenation in `app/Http/Controllers`, with an allow-list for reviewed literals.
  - One injection regression test per controller.

### T46 Verify payment gateway callbacks
- **Priority / Repo / Effort / Migration:** Critical · BE · 5 d · possibly (idempotency key column)
- **Source:** `[SECURITY 011, 027]`
- **Steps:**
  1. For the ICICI (`online_fees_collect_controller.php:1449-1495`), AggrePay (`:2276-2320`), PayPhi (`:4027-4045`) and Axis (`:2087+`) callbacks:
     - verify the gateway hash or signature;
     - re-query the gateway's status API;
     - take the amount from the stored order, never from the callback;
     - make the callback idempotent on the gateway transaction ID.
  2. `get_online_receipt` (GPay self-report): mark receipts "pending verification" until reconciled.
- **Acceptance criteria:**
  - A forged success, a tampered amount or a replayed callback creates no receipt.
  - Tests per gateway use recorded fixtures.

### T47 Close the remaining unauthenticated backend routes and fail closed
- **Priority / Repo / Effort / Migration:** Critical · BE · 5 d · no
- **Source:** `[SECURITY 023, 043, 045, R2-N7, R2-N8, R2-N11]`
- **Steps:**
  1. Add `routes/api.php:1001-1059` (complaints, consents, front-desk, gallery, petty-cash) to `config/api_guard.php` protect and staff, and remove the duplicate petty-cash registrations.
  2. Add `mobile.identity` to `routes/student.php:180-198`.
  3. Add a session plus student identity to the PAL routes at `routes/web.php:113-135`.
  4. Add a session plus rights check to `routes/result.php:212-213`.
  5. Add a session plus rate limit to `routes/lms.php:656-657` (H5P AI).
  6. Set `PERM_FAIL_CLOSED=true` in production, after seeding menu rows for legitimate routes (use the `route:list` output from T04).
- **Acceptance criteria:**
  - A CI test enumerates `route:list` and fails on any non-allow-listed route without auth.
  - Unmapped write routes return 403 in production.

### T48 Stop returning and accepting sensitive user fields
- **Priority / Repo / Effort / Migration:** Critical · BE · 4 d · yes (column drop, after a deprecation window)
- **Source:** `[SECURITY 013, 025, 049, R2-N9, R2-N10, R2-N13]`
- **Steps:**
  1. Add `$hidden` (password, plain_password, otp, bank, PAN, Aadhaar) to `tbluserModel` and the student model.
  2. Employee Directory (`EmployeeDirectoryController::buildAttributeArray` :1291-1310): allow-list writable fields; staff-only plus `check_permissions`.
  3. `BrainController::search` (:977-991) and `/lms_data`: select explicit columns; role-based table allow-list.
  4. `ApiQuestionPaperController::show` (:310-343): add a school filter, and strip answers for student tokens.
  5. Stop writing `plain_password` (e.g. `UserManagementApiController.php:203`) and remove `DUSER_PWD` from the session (`loginController.php:434`). Plan the column drop; T06 covers hashing.
- **Acceptance criteria:**
  - No API response contains `password`, `plain_password` or `otp` (a response-scanning test over the main endpoints).
  - A student token gets 403 on employee writes and receives no answer keys.

### T49 Make SMS and WhatsApp sending bill only the caller's school
- **Priority / Repo / Effort / Migration:** High · FE and BE · 2 d · no
- **Source:** `[SECURITY R3-3, R3-4]`
- **Steps:**
  1. In `app/api/communication/send-sms/route.ts` (:89-91) and `send-whatsapp`, remove the `'1'` defaults, require `requireSession`, and take school and user from claims.
  2. Cap recipients per request; add a per-school daily limit enforced in Laravel `teacherSendSmsParentsAPI`; write an audit row per send.
  3. Apply the same `requireSession` plus per-user limiter to the AI routes listed in R3-4.
- **Acceptance criteria:**
  - A body naming another school is ignored or rejected.
  - Sending over the cap returns 429.

### T50 Turn CSRF protection back on and clean the web root
- **Priority / Repo / Effort / Migration:** High · BE · 1 d · no
- **Source:** `[SECURITY R2-N4, R2-N12]`
- **Steps:**
  1. Remove the full-URL host wildcards (and `fees/*`, `circular/*` unless each is bearer-only) from `VerifyCsrfToken::$except`.
  2. Delete `public/phpinfo.php`, and check the production web root for it and for the scripts in 015.
- **Acceptance criteria:**
  - A cross-site POST to a cookie-authenticated web route returns 419.
  - No `phpinfo` file is reachable on any host.

### T51 Lock down the custom-module delete and DDL
- **Priority / Repo / Effort / Migration:** Critical · BE · 2 d · no
- **Source:** `[SECURITY 032, 033]`
- **Steps:**
  1. Add `check_permissions` to the `routes/custom_module.php:6` group.
  2. In `viewDelete`, look up the table from the module record instead of the request, and filter by school.
  3. Validate column names, types, lengths and defaults against allow-lists, and quote identifiers, in `CustomModuleController.php:27,569-623,663`.
- **Acceptance criteria:**
  - A request naming `tbluser` as `table_name` deletes nothing.
  - DDL with an injected default is rejected.

---

## Wave 2: high (weeks 4–10)

### T12 One backend URL resolver
- **Priority / Repo / Effort:** High · FE · 2 d · **Source:** `[MODULE X1, X2]` `[DEBT C2]`
- **Steps:**
  1. Extract the duplicated ~30-line block from the seven `app/api/*/agent-control` and `ai-pipeline` routes into `lib/security/backend-url.ts`.
  2. Remove the `https://dev.triz.co.in` and `127.0.0.1:8000` fallbacks from `app/components/utils/api_url.tsx` and `app/_components/graph/graph-session.ts`. When the backend URL isn't configured, the app should fail at startup.
  3. Replace the host string matching in `lib/agents/acting-user.ts:35-44` and `pipeline-history.ts:81` with the resolver.
- **Acceptance criteria:**
  - Searching code for `triz.co.in` finds nothing except tests and docs.
  - A production build without `NEXT_PUBLIC_APP_ENV` and a backend URL fails with a clear error.

### T13 Index migrations for core tables
- **Priority / Repo / Effort:** High · BE · 3 d · migration: yes · **Source:** `[DB §2]`
- **Steps:**
  1. Get slow-query or `EXPLAIN` output for the defaulter, daily receipt, class attendance, result entry and student search queries on a replica.
  2. Add composite indexes:
     - `fees_collect`: (sub_institute_id, syear, student_id) and (sub_institute_id, receiptdate)
     - `attendance_student`: (sub_institute_id, attendance_date, standard_id, section_id) and (student_id, attendance_date)
     - `result_marks`: (sub_institute_id, exam_id, student_id)
     - `tblstudent`: (sub_institute_id, enrollment_no) and (sub_institute_id, mobile)
     - `fees_payment`: gateway order ID
  3. Drop the redundant `index(['id'])` on `fees_collect`.
  4. Search all migrations for `DB::unprepaired` and fix any outside the Brain backfill.
  5. Build the indexes online (`ALGORITHM=INPLACE, LOCK=NONE`) and schedule them outside school hours.
- **Acceptance criteria:**
  - `EXPLAIN` shows the indexes in use for each target query.
  - p95 latency of the target endpoints is recorded before and after.

### T14 Rate limits on costly routes
- **Priority / Repo / Effort:** High · FE and BE · 2 d · **Source:** `[SECURITY S11]`
- **Steps:**
  1. Use `withSession({ rateLimit })` with a per-school key on `app/api/ai/**`, `communication/send-sms` and the WhatsApp routes.
  2. Mirror the limits in Laravel `config/ai.php` and the communication throttles.
  3. Return 429 using the standard response envelope.
- **Acceptance criteria:**
  - A test that exceeds the limit receives 429.
  - Limits are per school, not global.

### T15 Validate request bodies with Zod
- **Priority / Repo / Effort:** High · FE · 4 d · **Source:** `[MODULE X5]` `[SECURITY S12]`
- **Steps:**
  1. For every route in the T03 inventory that accepts a body, add a Zod schema passed to `withSession({ schema })`.
  2. Return 400 with field errors in the response envelope.
- **Acceptance criteria:**
  - Every route that accepts a body has a schema, and the T03 guard test asserts it.

### T16 Migrate the MCP client before the REST shim sunset (2027-03-01)
- **Priority / Repo / Effort:** High (dated) · FE · 3 d · **Source:** `[AI §1.2 MCP]`
- **Steps:**
  1. Move `lib/ai/mcp-client.ts` from the REST shim to JSON-RPC against the Laravel MCP server.
  2. Keep confirm handling as it is: preview, then confirm within the 10-minute window.
  3. Add contract tests against a staging server.
- **Acceptance criteria:**
  - No calls to the shim endpoints remain.
  - The confirm-required tools still preview before they write.
  - The work ships before 2027-02-15.

### T17 Integration test harness for `app/api`
- **Priority / Repo / Effort:** High · FE · 5 d, then ongoing · **Source:** `[DEBT C3]`
- **Steps:**
  1. Add `app/api/**/*.test.ts` to the `npm test` glob.
  2. Build a harness that calls route handlers directly with `NextRequest`, using a stub Laravel upstream built with Node `http`. The Next layer is a relay, so stubbing the upstream here is correct; backend tests still use a real database.
  3. Cover the proxy, proxy-file, agents, fees agent-control and docs search routes first.
- **Acceptance criteria:**
  - At least 5 route files are covered, and CI runs them.

### T18 Remove junk files from git
- **Priority / Repo / Effort:** High · FE · 0.5 d · **Source:** `[DEBT C1]`
- **Steps:**
  1. Check `.kilo/` and `AUDIT/` for personal data first.
  2. Run `git rm -r --cached AUDIT scratch .kilo check_ts.js grep.exe.stackdump`.
  3. Add these patterns to `.gitignore`.
  4. If secrets or personal data turn up in the history, raise it separately. Rewriting history is a team decision.
- **Acceptance criteria:**
  - `git ls-files` no longer lists those paths.

### T19 Fee amounts in paise and cheque numbers as text
- **Priority / Repo / Effort:** High · BE · 4 d · migration: yes · **Source:** `[DB §5, §6]`
- **Steps:**
  1. Change `fees_collect.amount`, `fine` and `fees_discount` to `decimal(12,2)`.
  2. Change `cheque_no` to `string(20)`.
  3. Fix the types of `fees_payment.amount` and `student_id`.
  4. Check every report and receipt template for rounding assumptions.
  5. Recover existing cheque numbers that lost their leading zeros from source documents where possible.
- **Acceptance criteria:**
  - A ₹1,250.50 payment is stored and shown exactly.
  - Receipts and reports show no rounding differences in the regression tests.

### T20 Remove queries inside loops
- **Priority / Repo / Effort:** High · BE · 5 d · **Source:** `[DB §3]` `[PERF P4]`
- **Steps:**
  1. In `feesStatusController.php`, around lines 350 and 499, load `fees_title` once, keyed by ID.
  2. Repeat for the other listed controllers: `feesReportController`, `fees_collect_controller`, `tblfeesLateController`, `confirmOnlineFeesController`, `studentAttendanceController`, `result_report_controller`, `resultAPIController` and `dashboardController`.
  3. Turn on `Model::preventLazyLoading()` outside production.
  4. Delete `cbse_1t5_result_controller_OLD.php` and `_OLD2.php` if no route points to them.
- **Acceptance criteria:**
  - Query counts per request, measured with Telescope or Debugbar, are recorded before and after.
  - The fee status report makes O(1) queries per page instead of O(n).

### T21 Enforce a nonce-based CSP
- **Priority / Repo / Effort:** High · FE · 4 d · **Source:** `[SECURITY S7]`
- **Steps:**
  1. Generate a nonce per request in middleware.
  2. Move the script policy from Report-Only to enforced.
  3. Remove `unsafe-eval`, and keep `unsafe-inline` only as a fallback for old browsers.
  4. Review `/api/csp-report` data for two weeks before enforcing.
  5. Keep the `FRAME_ANCESTORS` behaviour exactly as it is.
- **Acceptance criteria:**
  - The enforced policy has no `unsafe-eval`.
  - A smoke test of the main modules produces no CSP violations.

### T22 Move direct MySQL access behind Laravel
- **Priority / Repo / Effort:** High · FE and BE · 8 d · migration: yes · **Source:** `[SECURITY S6]` `[DEBT L1]`
- **Steps:**
  1. Add Laravel endpoints for agent store operations and live chat messages.
  2. Switch `lib/agents/store.ts` (`getDbPool`) and `lib/live-chat/db.ts` to `erp-client` calls.
  3. Remove `mysql2` and the `LIVE_CHAT_DB_*` and agent database variables.
- **Acceptance criteria:**
  - `mysql2` is no longer in `package.json`.
  - The agent run history and live chat work in staging.

### T23 Resolve the agent approval queue
- **Priority / Repo / Effort:** High · FE and BE · 1 d decision, plus 5 d build · migration: yes, if built · **Source:** `[AI §1.2 doc gaps]`
- **Steps:**
  1. Read `app/Domain/AI/Agents/AgentManifest.php` for its `gated` handling.
  2. Decide whether to keep approvals at tool level (the MCP preview and confirm flow) or add an agent-level queue.
  3. If you add a queue: create the `ai_agent_approvals` migration with school, run, requester, approver, status, payload hash and expiry. Add an `awaiting_approval` status to `lib/agents/types.ts`, and list pending approvals in AI Hub.
  4. If you don't: correct `AGENTS.md` §3 and §6, including the `live | planned` statuses, to match the code.
- **Acceptance criteria:**
  - The docs match the code.
  - If the queue is built, a gated bulk send waits for approval and expires on time.


### Round 2 additions to wave 2 (2026-12-15)

| ID | Task | Source | Repo | Effort | Acceptance criteria |
|---|---|---|---|---|---|
| T52 | Central handling of expired sessions: in `lib/erp-client.ts` `installErpAuthFetch`, on a 401 from the ERP origin, clear the session once, keep the return URL and redirect to login. Remove the 52 per-page variants as pages are touched | `[DEBT H9]` | FE | 2 d | An expired token on any page lands on login with the return URL; no request storm on expiry |
| T53 | One config-driven `AgentControlCard` for pal, curriculum-planning, engagement and exam-assessment, with no invented fallback numbers (e.g. `pal-agent-control-card.tsx:694-698`) | `[DEBT H8]` | FE | 8 d | The four cards render from configs; with an empty API the tiles show "no data", not numbers |
| T54 | Pause pollers on hidden tabs and back off when idle (`hooks/use-live-admin-chat.ts:853` first); load chart.js, recharts, jspdf and the lab kits via `next/dynamic` / `import()`, starting with `app/dashboard/page.tsx` | `[PERF P11, P12]` | FE | 4 d | No requests from a hidden tab; the dashboard's first-load JS drops (measure with `next build`) |
| T55 | Write the missing component map (`components/ui` canonical, banned alternatives) and replace native `confirm(` with one confirmation dialog | `[DEBT H6, H7]` | FE | 3 d | Map committed; lint warns on new `confirm(` and on new imports from `components/ui/g2g` |

---

## Wave 3: medium (one quarter)

| ID | Task | Repo | Effort | Key steps | Acceptance criteria |
|---|---|---|---|---|---|
| T24 | Split the mega-pages and load heavy libraries on demand `[PERF P1–P3]` | FE | 10 d | Split `course-master/[courseId]/chapters/page.tsx` into feature components under 400 lines each, and move data fetching to server components or route handlers. Do the same for `fees/collect/page.tsx`. Wrap recharts and chart.js in `next/dynamic` with `ssr: false`, and load `jspdf` and `html2canvas-pro` inside export handlers. | First-load JS of the target routes recorded with `next build` before and after; no file over 800 lines in the split areas |
| T25 | Remove the virtual-classroom demo fallback and fix the HRIT exports `[MODULE §4 #4, #6]` | FE | 3 d | In `lms/data/virtualClassroom.ts`, show an error state and stop reporting failed creates as successful. Implement Export, Print and Save in `hrit/attendance-management/attendance-reports/page.tsx:615-623` (CSV, print CSS, Laravel save endpoint). | A failed API call shows an error toast; the exports produce files |
| T26 | Shared recommendation scoring contract `[AI §3 platform 1]` | BE | 8 d | Define a `RecommendationScorer` interface with evidence, confidence and action verb. Put the five NextBestAction resolvers behind it, and update `ai.recommendations` in the registry. | One endpoint serves recommendations for all five modules; governance validation passes |
| T27 | Agent scheduling and event triggers `[AI §3 platform 2]` | FE and BE | 8 d | Implement `trigger: 'scheduled'` with the platform Scheduler (15-minute minimum interval) and Event Bus subscriptions. Move the PAL daemon heartbeat onto the Scheduler. | A scheduled fee-reminder draft runs and is logged as the owning user; it respects RBAC |
| T28 | Generate the agent tool catalogue from MCP `[AI §1.3 #1]` | FE | 4 d | A script builds the `lib/agents/registry.ts` tool list from the MCP `tools/list` response, with a CI drift check like `intelligence:types:check`. | CI fails when the FE and BE catalogues differ |
| T29 | Evaluation harness and provenance enforcement `[AI §3 platform 4, 6]` | BE | 8 d | Fixed test sets per capability, and a gate that blocks prompt or model promotion when scores regress. Then set `ai_graph_provenance.enforce = true` once `neo4j:recommendation-audit` is clean. | The `ai.evaluation` registry status moves to live; claims not backed by graph evidence are blocked |
| T30 | Read-only graph MCP tools `[KG phase 1]` | BE | 10 d | Add `graph_entity_get`, `graph_neighbours`, `graph_path` and `graph_cohort_summary` on top of T11, with role gates, result caps and `McpAuditService` logging. | Agents and the chatbot can query the graph under RBAC; the two-school tests pass |
| T31 | Typed fee API client `[MODULE X6]` | FE | 5 d | Add `lib/api/fees.ts` with typed functions and Zod-parsed responses, and migrate the 63 `fetch` calls in the fees module. Use it as the template for the other modules. | No raw `fetch(` to the ERP remains in `app/fees` |
| T32 | Soft deletes on student, staff and fee records `[DB §5]` | BE | 5 d (migration) | Add `deleted_at` and `SoftDeletes` to the student, staff and fee models, and replace the string `is_deleted` flag. | Delete actions archive records instead of removing them; restore works |
| T33 | Remove logging and hardcoded model IDs `[MODULE X16]` `[DEBT M2]` | FE | 1 d | Remove the prompt and data logs in `sideDrawer.tsx:1041-1048` and the other files listed. Make `assessment-console.tsx` read models from the central catalogue. Add the lint rule `no-console` (warn and error only). | Searching for `console.log` in `app/` finds nothing; no hardcoded model IDs remain |
| T34 | Cache reference data `[PERF P6]` | FE and BE | 3 d | Cache academic years, standards and sections in Laravel per school with a short time limit, and let the proxy `revalidate` for these paths only. | Repeated lookups hit the cache; nothing authentication-sensitive is cached |

## Wave 4: low (ongoing)

| ID | Task | Repo | Effort | Acceptance criteria |
|---|---|---|---|---|
| T35 | Normalise the types of `sub_institute_id`, `student_id` and `syear` across tables, merge duplicate `tblstudent` columns, then add foreign keys (`[DB §4, §6]`; migration needed) | BE | 15 d | One type per key column; foreign keys on enrollment, fee, attendance and result tables |
| T36 | Consolidate gateway data into `fee_gateway_transactions` with a provider adapter (`[DB §4]`; migration needed) | BE | 10 d | All five gateways write to one table; reconciliation report works |
| T37 | Folder naming consolidation, with `tblmenumaster` route migrations and redirects (`[MODULE X14]`; migration needed) | FE and BE | 4 d | No PascalCase or misspelled route folders; old URLs redirect |
| T38 | Design-token and type-safety cleanup as files are touched (`[DEBT H2, H3]`) | FE | ongoing | Lint rules block new hex colours, `any` and unexplained `eslint-disable`; counts go down each release |
| T39 | Sidecar project decision, README rewrite and an "aspirational" note on the conversational-AI doc (`[DEBT L2]` `[AI §1.2]`) | FE | 2 d | Decision recorded; README describes Scholar Suite |
| T40 | Predictive models for dropout, attendance risk and exam forecasting (`[DB §8]`). Depends on T13 and T35, plus a fairness review | BE | 20 d | Staff-only cards with evidence and confidence; review signed off |
| T41 | Graph RAG over policies, circulars, `ai_sops` and fee rules, with embeddings keyed by school (`[KG phase 3]`). Depends on T29 and T30 | BE | 15 d | Answer accuracy measured before and after; `insufficient_evidence` behaviour kept |

---

## Dependencies

```
T03 ─┬─> T04, T07, T14, T15, T17-tests
     └─> T02 (uses withSession)
T11 ──> T30 ──> T41
T29 ──> T41
T13 ──> T40 <── T35
T17 ──> regression safety for T12, T24, T31
T22 ──> T04 step 2 can be dropped once live chat moves to Laravel
T44 ──> T45 (the digit check limits blast radius while bindings are added)
T43, T44 ──> T05 (school-scoping tests assume the guards hold)
T04 (route:list) ──> T47 step 6
T42 ──> T49 step 3
```

## Suggested staffing for wave 1

- **One FE developer:** T01, T03, T07 and T04 (FE parts), then T02 (FE part).
- **One BE developer:** T09, T06, T10 and T04 (BE parts), then T05.
- **One BE developer with graph experience:** T11, then T08 (BE part).

### Staffing update for round 2

Wave 1 grew by about 30 BE days (T43–T48, T50, T51) and 4 FE days (T42, T49). Recommended:
- **Week 1:** T42 (FE), and T43 and T44 (BE). These are small and close the bypasses everything else relies on.
- **Then:** a second BE developer on T45 and T46 for the rest of wave 1.
- **Hold:** don't put new school data into production until T42–T48 are merged.
