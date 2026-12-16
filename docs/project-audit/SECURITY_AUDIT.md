# Security audit (read-only)

> **Read section R2 first.** Round 2 (2026-12-15) reconciled the 53 Critical items from the earlier `AUDIT/` register against the current code and found 13 new issues. The S-table below is the round-1 sampled pass; it remains valid but is not the priority list.

Scope: frontend `c:\rajesh\lms_k12`, backend `F:\xampp\htdocs\next_lms_erp`. No source modified. No secrets reproduced. This was a time-boxed sampling pass, not exhaustive; items marked ASSUMPTION need confirmation.

## Findings

| # | Sev | Finding | Location | Status | Fix |
|---|---|---|---|---|---|
| S1 | High | Generic relay `/api/proxy` forwards Authorization, Cookie, `x-sub-institute-id`, `x-academic-year` to Laravel without verifying the JWT locally and with no rate limit. Tenant header is client-controlled, so tenant isolation depends entirely on Laravel ignoring/validating it. CLAUDE.md s10 requires JWT check with LARAVEL_JWT_SECRET. | app/api/proxy/route.ts (GET, forwardWithBody) | VERIFIED (code); backend trust of header ASSUMPTION | Derive institute from verified JWT claims; drop client `x-sub-institute-id`; add per-IP/tenant rate limit. |
| S2 | High | `/api/proxy-file` forwards cookie and auth, streams upstream body back with upstream Content-Type and Content-Disposition (inline) unchanged, no JWT check, no size or MIME validation visible. Inline HTML/SVG served from app origin is a stored-XSS vector. | app/api/proxy-file/route.ts (POST handler) | VERIFIED | Force `Content-Disposition: attachment` for non-image/pdf, add `X-Content-Type-Options: nosniff`, allowlist content types, enforce MAX_UPLOAD_BYTES. |
| S3 | High | Backend CORS defaults to `*` when `CORS_ALLOWED_ORIGINS` unset. Credentials are off, so impact is limited to token-bearing requests from any origin that obtains a bearer token. | config/cors.php:25 | VERIFIED default; prod env value ASSUMPTION | Fail closed: default to empty list; set explicit origins in prod. |
| S4 | High | Large share of routes lack any visible auth middleware: ~462 route lines in routes/api.php have no `middleware`/`api.session` on the same line (some are grouped, so overcount likely). Includes `->withoutMiddleware(Authenticate)` webhooks (crm-whatsapp, whatsapp/webhook, crm-whatsapp-update). | routes/api.php:248-254 and others | PARTIAL: webhooks VERIFIED; count needs group-aware check (`php artisan route:list --json`) | Run route:list, list routes with no auth; give webhooks signature check (VerifyWebhookSecret exists, confirm it is applied). |
| S5 | High | Multi-tenant scoping is by convention: 6259 `DB::table(` calls in controllers; only ~803 controllers reference `sub_institute_id`. Unscoped queries/IDOR likely on id-based endpoints. | app/Http/Controllers/** | ASSUMPTION (count-based) | Add global scope/query helper that injects tenant from session; add IDOR tests per resource; audit `find($id)`/`where('id')` without tenant. |
| S6 | Medium | Next app uses mysql2 directly, contradicting CLAUDE.md (Laravel only). Live chat and agents store open pools with env credentials. | lib/live-chat/db.ts:2; lib/agents/store.ts:3, getDbPool ~1355 | VERIFIED | Move persistence to Laravel (already planned per agent memory), or document an exception and restrict DB user to those tables. |
| S7 | Medium | CSP is Report-Only and allows `'unsafe-inline' 'unsafe-eval' https:` for scripts; enforced CSP only has frame-ancestors/object-src/base-uri. XSS has no real mitigation. | next.config.ts:61-64 | VERIFIED | Move to nonce-based enforced CSP; remove unsafe-eval; use report data from /api/csp-report to tighten. |
| S8 | Medium | JWT in localStorage (`auth` key) is readable by any XSS; combined with S7 and S2 raises risk. | contexts/AuthContext.tsx:46 | VERIFIED (by design) | Long term: httpOnly cookie via BFF; short term: shorten token TTL, enforce CSP. |
| S9 | Low (revised) | Superseded by MODULE_WISE_ANALYSIS X13: a per-file node scan found ~70 `dangerouslySetInnerHTML` uses, each in a file that also sanitises, except 3 that are comments or a static `<style>` block. No unsanitised sink found. Remaining risk: a new use slipping in. Original sampled note: 9 sites; Candidates: app/components/questionBank/RichText.tsx, QuestionBankQuestionCard.tsx, h5p/* players, pal/* pages. | see grep list | ASSUMPTION | Centralise one `SafeHtml` component using isomorphic-dompurify; lint-ban raw usage. |
| S10 | Medium | ~40 of 90 route handlers under app/api did not match a JWT-verify helper name (agents, ai/ask/stream, fees/*, dashboard/*, communication/send-sms/whatsapp, conversational-ai token, process/convert). Some may use a different helper. | e.g. app/api/communication/send-sms/route.ts, app/api/agents/route.ts | PARTIAL: grep by helper name only | Confirm each authenticates; send-sms/whatsapp and ai routes are cost/abuse sensitive. |
| S11 | Medium | Rate limiting: only csp-report/forgot-password/google-auth/process/screenCandidate matched rate-limit terms or were flagged in the sweep; AI and SMS routes appear unlimited at the Next layer. | app/api/ai/**, communication/** | ASSUMPTION | Per-tenant limiter (x-institute-id), enforce in Laravel too. |
| S12 | Low | Zod used in only 3 of 90 route handlers; CLAUDE.md requires it everywhere. | app/api/** | VERIFIED (grep) | Add schemas to body-accepting routes. |
| S13 | Low | Error leakage: proxy handlers use `upstreamFailure` (good). Non-JSON upstream bodies are returned as `{raw: text}`, which can relay PHP stack traces to the browser. | app/api/proxy/route.ts parseUpstreamBody | VERIFIED | Return a generic message on non-JSON 5xx; log raw server-side. |
| S14 | Info | `.env.local` exists locally but is not tracked by git (only `.env.example` tracked). Backend `.env` contains APP_KEY/JWT_SECRET (values not read); `git ls-files .env` returned nothing, so not tracked. | repo roots | VERIFIED | Keep as is; rotate if ever shared. |
| S16 | High | `/api/docs/search` takes `version` from the query string unvalidated and passes it to `getDocsVersionDir`, which does `path.join(process.cwd(), "docs", version)` and uses it if it is a directory. No auth on the route. Result: `?version=project-audit&q=...` returns ~280-char excerpts of these audit reports (including this file); `?version=..` searches every `.md` under the repo root (CLAUDE.md, BACKEND.md, all docs). `next.config.ts:79-80` traces `./docs/**/*` into the build, so the files ship. The page route `app/docs/[version]/page.tsx:55` does validate against `AVAILABLE_VERSIONS`; the search route does not. | app/api/docs/search/route.ts (GET); lib/docs/docs-service.ts:25-40 (getDocsVersionDir), searchDocs ~233-272 | VERIFIED by code reading (not exercised against a running server) | Validate `version` against `AVAILABLE_VERSIONS` in the route and inside `getDocsVersionDir` (reject anything else, never fall through to a raw path); confirm the resolved path stays under `docs/v1`. Until fixed, do not deploy with `docs/project-audit/` present, or move the audit out of `docs/`. **Update 2026-12-15: fixed in the uncommitted working tree** (not by this audit). The search route checks `findVersionMeta(version)` and returns 400 otherwise; `getDocsVersionDir` returns `null` for unregistered versions instead of joining the raw string; an `isInside` check keeps resolved files under the version directory; and errors no longer echo filesystem messages. Still to do: commit and merge it, and add the unit tests listed in T01. The finding stays open until the fix is on `master` and deployed. |
| S15 | Info | SSRF guard exists (lib/security/trusted-backend.ts, isSafeRelayPath). `API_BASE_URL` in api_url.tsx is env-fixed and path is validated, so SSRF risk is low. | lib/security/*, app/api/proxy/route.ts | VERIFIED (partial read) | Confirm isSafeRelayPath blocks `..`, `//`, `@`, encoded forms (unit tests exist in security.test.ts). |

## Not covered
Per-controller IDOR review, AI key masking endpoint, upload handlers in Laravel (BlockExecutableUploads middleware exists), DB indexes, composer/npm audit.


## R2. Round 2 (2026-12-15): re-verification of the 53 earlier Critical items

**Why:** the earlier register (`AUDIT/14_MASTER_ISSUE_REGISTER.md`, Sep 30 / Nov 4) listed 53 Critical issues. Round 1 of this audit did not say which were still open.
**How:** every item was re-read against the current code (backend HEAD `fc5559cee`, frontend working tree). This was static reading only: nothing was run, and no server or database was contacted. The lead re-read the code for items marked *lead-verified*. Per-item evidence (file, function, line, fix hint) is in [evidence/recheck_LMS-AUDIT-001_026.md](evidence/recheck_LMS-AUDIT-001_026.md) and [evidence/recheck_LMS-AUDIT-027_053.md](evidence/recheck_LMS-AUDIT-027_053.md).

### R2.1 Result

| Status | Count | IDs |
|---|---|---|
| Fixed | 8 | 001, 006, 012, 016, 020, 031, 040, 053 |
| Partly fixed | 32 | 003, 004, 005, 007, 008, 009, 010, 011, 014, 015, 017, 018, 019, 021, 024, 026, 027, 029, 030, 033, 034, 036, 038, 039, 042, 044, 046, 047, 048, 050, 051, 052 |
| Still present | 13 | 002, 013, 022, 023, 025, 028, 032, 035, 037, 041, 043, 045, 049 |

**What changed since November:** most of the progress comes from shared middleware rather than controller fixes:
- `RequireApiJwt`, driven by `config/api_guard.php`, requires a token on the `api/` paths it lists, rejects a foreign school and blocks student and parent tokens on staff paths.
- `SessionMiddleware`, `RequireMobileApiJwt` and `PinMobileIdentity` overwrite the request's `sub_institute_id` with the token's school.
- `super.admin` now guards the super-admin pages.

That is the right direction, but it has four limits that explain why 32 items are only partly fixed:
1. **Allow-list coverage.** The guard protects only the paths listed in `config/api_guard.php`. New or unlisted routes stay open (e.g. 043: `routes/api.php:1001-1059`). Web routes outside `api/` are not covered at all (e.g. 045, 023).
2. **SQL injection is still in the controllers.** Most SQL-injection items moved from "anonymous" to "any signed-in user" (008, 010, 017, 022, 028, 035, 037, 041, 045): the controllers still build SQL from request values. Rule R2-N3 below makes them reachable even through the new school check.
3. **The super-admin check is weak.** It is satisfied by any school admin (R2-N2), which re-opens 046, 047 and 050.
4. **Rights checks fail open.** `check_permissions` still fails open on routes that have no menu row (R2-N7), so "requires login" often means "any signed-in user, students included".

### R2.2 Still-present Critical items (fix first)

| ID | Issue | Current evidence | Fix |
|---|---|---|---|
| 002 | Agents engine authorises from request headers | `lib/agents/acting-user.ts:84-86` `laravelAuthorizer` returns allowed when `x-user-profile-id` is `1` or `x-user-profile-name` contains "admin", **before checking any token**; `app/api/agents/_lib/handler.ts:24` verification is optional (lead-verified) | Delete the header shortcut; require a verified token in `engineContextFor`; take role, tenant and user from token claims only |
| 011 (partly fixed) | Payment callbacks accept forged success | `online_fees_collect_controller.php` ICICI `:1449-1495`, AggrePay `:2276-2320` (credits the amount sent in the request), PayPhi `:4027-4045`; Axis `:2087+` has no replay guard. Only ICICI Orange is fixed | Verify the gateway signature or hash, re-query the gateway for status, take the amount from the stored order, and make callbacks idempotent on the transaction ID |
| 013 | Employee Directory mass assignment / account takeover | `routes/organization_management.php:32` requires only a login; `EmployeeDirectoryController::buildAttributeArray` `:1291-1310` writes `is_admin`, `sub_institute_id`, `password` from the request; `show`/`index` return full `tbluser` rows | Allow-list writable fields; staff-only plus a rights check; add `$hidden` on `tbluserModel` |
| 022 | PAL result SQL injection | `palController.php:2693`, `:2786` | Bind parameters |
| 023 | PAL practice, diagnostic, chapter-gate and history routes are anonymous | `routes/web.php:113-135`; `student_id` is taken from the request | `mobile.identity:student` or `api.session` with the student taken from the token |
| 025 | Brain search returns whole `tbluser` rows (hash, plain password, OTP) | `BrainController::search` `:977-991` | Select explicit columns; add `$hidden` on the model |
| 028 | Fees SQL injection | `AJAXController.php:2137` (`receipt_id_html`) and about 9 fee report controllers | Bind parameters |
| 032 | Custom module deletes any row of any table | `routes/custom_module.php:6` (no `check_permissions`), `:30` → `CustomModuleController::viewDelete` `:861-868` → `DynamicModel::deleteRecord($request->table_name, $id)` | Allow-list the module's own tables; add a school check and `check_permissions` |
| 035 | Admission SQL injection through `sub_institute_id` | `admissionRegistrationAPIController.php:59,135,271` (`whereRaw` concatenation), also `:639,675,766` | Bind parameters; see R2-N3 |
| 037 | Attendance SQL injection | `studentAttendanceController.php:155,419-437,500-569` | Bind parameters |
| 041 | Payroll / HR SQL injection | `Helper.php:2676-2679`; `PayrollController.php:1421,1927-1928,2397,2453` | Bind parameters (use `whereIn`) |
| 043 | Complaint, consent, front-desk, gallery and petty-cash APIs: any valid token from any school | `routes/api.php:1001-1059` have no middleware and are **not** in `config/api_guard.php`; `ComplaintApiController::authenticate` `:45-63` checks only the signature | Add the paths to `api_guard` protect and staff; take the tenant from the token |
| 045 | Anonymous `save_result_html` with SQL injection | `routes/result.php:212-213` are outside every group; `cbse_1t5_result_controller.php:725-755` | Session plus rights middleware; bind parameters |
| 049 | Plaintext secrets at rest | `plain_password` in 14 files under `app/`, e.g. `UserManagementApiController.php:203` writes it; no `encrypted` casts in `app/Models` | Stop writing `plain_password`; migrate and drop the column; add encrypted casts for OTP, Aadhaar, bank and API keys |

### R2.3 New issues found in round 2

| # | Sev | Finding | Evidence | Status | Fix |
|---|---|---|---|---|---|
| R2-N1 | Critical | Anonymous callers can list, create and run agents in any school (header-based RBAC bypass; see 002) | `lib/agents/acting-user.ts:84-86`; `lib/agents/engine.ts:88-91`; `app/api/agents/_lib/handler.ts:24` | VERIFIED (lead) | As 002 |
| R2-N2 | Critical | Any **school** admin (`is_admin=1`) is labelled platform "Super Admin" on every token request. That skips all `check_permissions` rights checks, passes `super.admin` (create platform admins, 046; all schools' staff documents, 047; path traversal to a public bucket, 050) and disables `TenantDeleteGuard`. The web login maps only `is_admin=2` | `app/Http/Middleware/Concerns/HydratesLegacyApiSession.php:120-122`; `loginController.php:437-443` | VERIFIED (lead) | Map only `is_admin=2` to Super Admin; add a regression test |
| R2-N3 | Critical | The tenant guard compares `(int)` casts, so `sub_institute_id="<own id> OR 1=1"` passes the school check and the raw string reaches `whereRaw` sinks. This keeps 010, 017, 035 and similar exploitable by any signed-in user | `app/Http/Middleware/RequireApiJwt.php:61-64` | VERIFIED (lead) | Require `ctype_digit` and replace the value with the int via `merge`; still bind parameters in the controllers |
| R2-N4 | High | CSRF is effectively off on the production and dev hosts: `$except` contains full-URL wildcards for both hosts (plus `fees/*`, `circular/*`), so every cookie-authenticated web route can be forged cross-site | `app/Http/Middleware/VerifyCsrfToken.php` `$except` | VERIFIED (lead) | Remove the host wildcards; keep only bearer-token API paths exempt |
| R2-N5 | High | Tenant pinning can probably be bypassed through the query string on POST. The middleware `merge()` writes only the body, and controllers using `$request->get()` read the query value first. Affects `feesCancelController::store:258`, `PayrollController` (`:47,91,218,272,536,778,1763`) and `AJAXController::ajax_PDF_FeesReceipt:1803` | `SessionMiddleware.php:57`; `RequireMobileApiJwt`; `PinMobileIdentity` | ASSUMPTION (code-read, not runtime-tested) | Also `$request->query->set(...)`, or reject when the query and body values differ; add a test |
| R2-N6 | High | A school can create a user profile named "Super Admin". A web-session user assigned it skips `check_permissions` and passes `super.admin` | `tbluserprofilemasterController::store` `:55-66`; `loginController.php:442` | VERIFIED (agent) | Reserve the name; decide super-admin status from `is_admin` alone |
| R2-N7 | High | `check_permissions` fails open for routes with no menu row; `PERM_FAIL_CLOSED` defaults to false | `checkPermission.php:52-68`; `config/permissions.php:18` | VERIFIED (agent) | Default to closed in production; add menu rows for legitimate routes |
| R2-N8 | High | Legacy mobile APIs have no middleware: `studentAttendanceAPI`, health, infirmary, vaccination, homework, leave, certificate, `teacherSendSmsParentsAPI` | `routes/student.php:180-198` | VERIFIED (agent) | `mobile.identity` like the routes after them |
| R2-N9 | High | `/lms_data?table=tbluser` gives any signed-in user, students included, the school's staff table; bank, PAN and UAN-style columns are not stripped | `AJAXController.php:2974,3019-3029` | VERIFIED (agent) | Allow-list tables and columns per role, or retire the endpoint |
| R2-N10 | High | Cross-school answer-key read: `GET /api/question-paper/{id}` has no school filter and is not staff-only | `ApiQuestionPaperController::show` `:310-343` | VERIFIED (agent) | Scope by school; staff-only, or strip answers for students |
| R2-N11 | Medium | H5P AI endpoints are anonymous, so anyone can spend the platform's AI quota | `routes/lms.php:656-657` (`get-h5p-ai-scenario`, `get-h5p-ai-output`) | VERIFIED (agent) | Require a session; per-school rate limit |
| R2-N12 | Medium | `public/phpinfo.php` sits in the backend web root of this checkout (untracked by git) | `next_lms_erp/public/phpinfo.php` | VERIFIED (lead); production presence unknown | Delete it; check the production web root for the same file |
| R2-N13 | Medium | The web session stores the user's password | `loginController.php:434` (`DUSER_PWD`) | VERIFIED (agent) | Remove it |

**Cannot be verified from code:** whether the JWT secret and the database passwords exposed earlier (053, 015) were rotated, and whether production runs with `APP_ENV=local` (which would re-enable `/api/testkey`). Ask the ops owner.


## R3. Round 2: census of all 90 Next.js route handlers

Every `app/api/**/route.ts` was read, not grepped. Full table (methods, auth helper and verdict, tenant source, validation, rate limit, cost sensitivity): [evidence/next_api_route_census.md](evidence/next_api_route_census.md). This supersedes the partial counts in S10, S11 and S12.

| Auth verdict | Handlers |
|---|---|
| Verifies the token signature locally (`requireSession`) | 5: the 3 `integration-configs` routes, `process/convert`, `screenCandidate` |
| Checks only that a token is present or well-formed | about 27 |
| No local check (relies on Laravel, or nothing) | about 51 |
| Public by design | 7: csp-report, docs/search, forgot-password, google-auth, health, question-paper/asset, sim-cover |

- There is no root `middleware.ts` / `proxy.ts`, so nothing gates `/api` centrally (VERIFIED).
- Only 3 handlers take the tenant from a verified token; the rest take it from headers, body or query string.
- Rate limits exist on 6 handlers. None of the 13 routes that spend on LLMs, SMS or WhatsApp is limited, except `process/convert` and `screenCandidate`.
- `ensureClockSafeMcpToken` (`lib/security`, :144-172) passes self-made tokens through when `LARAVEL_JWT_SECRET` is unset, even in production. `requireSession` correctly fails closed in production.

| # | Sev | Finding | Evidence | Status | Fix |
|---|---|---|---|---|---|
| R3-1 | Critical | Live chat is open across schools. `GET /api/live-chat/session` with no parameters returns every school's chat sessions. Messages can be posted with `senderRole: 'admin'` taken from the body, and sessions assigned or closed knowing only an id. The data comes straight from MySQL | `app/api/live-chat/session/route.ts` (GET :25, no auth; list-all branch :81-85); `app/api/live-chat/messages/route.ts`; `lib/live-chat/db.ts` | VERIFIED (lead) | `requireSession`; scope every query by the token's school and user; take the role from the token; move persistence to Laravel (T22) |
| R3-2 | Critical | The header RBAC bypass (R2-N1) also covers `conversational-ai/.../token`, which **rotates the external service token and returns it in plaintext** | `lib/agents/acting-user.ts:84-86`; conversational-ai token route | VERIFIED (agent; bypass lead-verified) | As 002; never return the rotated secret, only a masked suffix |
| R3-3 | High | SMS and WhatsApp sending bills any school: `send-sms` and `send-whatsapp` take `sub_institute_id` and `user_id` from the body and **default both to `'1'`**. No recipient cap, no rate limit. Laravel `teacherSendSmsParentsAPI` validates the token but bills the school the body names | `app/api/communication/send-sms/route.ts:89-91` (lead-verified); send-whatsapp route; `routes/student.php:180-198` (R2-N8) | VERIFIED | Tenant from the token; cap recipients per request; per-school daily limit; audit row per send |
| R3-4 | High | AI cost exposure: `ai/ask/*`, `ai/field-edit`, `ai-pipeline`, the 5 `*/agent-control` routes and `catalogue-agent` have at most a presence check and no rate limit | see census | VERIFIED (agent) | `requireSession` plus the existing per-user limiter; per-school budget enforced in Laravel |
| R3-5 | High | Fees dashboard cross-school read (probable): `FeesDashboardApiController::summary` queries by the school in the request body, not the session | backend `FeesDashboardApiController.php:70-88` | ASSUMPTION (whether middleware blocks a mismatch is not confirmed) | Use the session school; add it to `api_guard` |
| R3-6 | Medium | The fees report proxy copies the login token into the URL query string, where it lands in access logs | `fees-report-proxy.ts:53` | VERIFIED (agent) | Send it as a header only |
| R3-7 | Medium | Audit rows in `ai-pipeline` and `fees/agent` take tenant and user from headers, so audit history can be forged | see census | VERIFIED (agent) | Write audit identity from verified claims |
| R3-8 | Medium | `pal/journey-images` is unauthenticated and fans out to third-party image APIs. It accepts an unbounded `stages` list and keeps an unbounded in-memory cache | see census | VERIFIED (agent) | Auth, a cap on `stages`, an LRU cache |
| R3-9 | Medium (functional) | `import/tables`, `import/match-fields` and `pal/pedagogy-engine` forward no credential, so they cannot succeed against protected Laravel routes | see census | VERIFIED (agent) | Forward the bearer token |
| R3-10 | Info | Status of round-1 items: S16 (`docs/search`) is fixed in the uncommitted working tree. S2 (`proxy-file` serves upstream content inline) is still open, though a size limit was added | | VERIFIED (agent) | Commit S16; finish S2 |
