# Next.js API route handler census (app/api/**/route.ts)

Scope: all 90 `route.ts` files under `C:\rajesh\lms_k12\app\api`. Read-only. This builds on `docs/project-audit/SECURITY_AUDIT.md` S1, S2, S10, S11, S12 and S16. Those items only matched helper names; this pass reads the code.
Status labels: **VERIFIED** means I read the code at the cited lines. **ASSUMPTION** means I inferred it and it is not confirmed.
There is no `middleware.ts` or `proxy.ts` at the repo root (VERIFIED). No route is gated centrally, so every handler has to authenticate itself.

## 0. What the auth helpers actually do (VERIFIED, lib/security/session-token.ts)

| Helper | What it really checks | Verdict |
|---|---|---|
| `checkSessionToken` / `requireSession(request)` (:59-83, :180-182) | Reads the token from `Authorization: Bearer` or `x-laravel-token`. Checks the shape, `exp` and the HS256 signature against `LARAVEL_JWT_SECRET`. If the secret is unset it fails closed in production (`return null`, :74) but returns unverified claims in dev. | **OK**, provided `LARAVEL_JWT_SECRET` is set in prod |
| `ensureClockSafeMcpToken(token)` (:144-172) | With the secret set, the signature is verified (:153-156). Without it, the function only checks the shape and `exp` and **relays a self-made token** (:158-171). It does not fail closed in production. Laravel re-verifies. | **WEAK** locally (a gate, not a verification) |
| `verifiedRunActor` (lib/agents/verified-actor.ts:23-35) | Requires `verified === true` and checks the header institute against the token's `sub_institute_id` list. | **OK** |
| `readRequestSession` + `laravelAuthorizer` (lib/agents/acting-user.ts:42-122) | Builds identity from client headers: `x-sub-institute-id`, `x-user-id`, `x-user-profile-id`, `x-user-profile-name` (:49-53). **:84-86 grants access with no token and no backend call when `x-user-profile-id` is `'1'` or `x-user-profile-name` contains "admin".** At :105-107, a `view` is allowed when Laravel's permission lookup fails, as long as some token string and a user or tenant header are present. | **NONE** (bypassable by headers) |
| "Presence" pattern (most proxies) | `if (!token) return 401`, or no check at all, then the token is forwarded to Laravel. | **WEAK** (presence) or **NONE** (optional) |
| `rateLimit` (lib/security/rate-limit.ts) | In-memory fixed window per instance, keyed by platform IP or the given key. | Per-instance only |
| `resolveBackendBaseUrl` / `isTrustedBackendUrl` (lib/security/trusted-backend.ts) | A client-chosen base URL is honoured only for configured origins, plus hard-coded `dev.triz.co.in`, `erp.triz.co.in` and wildcard `https://*.triz.co.in` (:51-52). | OK, but the wildcard trusts every triz.co.in subdomain |

Verdict key for the "Auth" column: **OK** means the token is verified locally (requireSession). **WEAK** means a token is required but only checked for presence or shape (Laravel is the real check). **NONE** means no local requirement. **PUBLIC** means unauthenticated by design.

## 1. Census table (90 routes)

Abbreviations: Tenant `hdr` = client header `x-sub-institute-id` / `x-mcp-institute-id`. `body` = request body. `claim` = verified JWT claim. `qs` = query string. BaseURL `hdr*` = `x-laravel-base-url` header that the client can choose but that is allowlisted. Cost: LLM / SMS / WA (WhatsApp) / PAY / WRITE / 3P (third-party API) / DB (direct MySQL from Next).

| # | Path (app/api/...) | Methods | Auth (helper → verdict) | Tenant source | Validation | Rate limit | Cost / abuse | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | admissions/dashboard/summary | POST | none (token optional, :59,:91) → NONE | hdr → body | none | none | read | BaseURL hdr* (:58). VERIFIED |
| 2 | agents | GET, POST | engineContextFor → laravelAuthorizer → **NONE** | hdr (x-sub-institute-id) | manual in engine | none | WRITE, DB | Header bypass (acting-user.ts:84). VERIFIED |
| 3 | agents/[id] | PATCH, PUT | same → **NONE** | hdr | manual (status enum) | none | WRITE, DB | VERIFIED |
| 4 | agents/[id]/run | POST | same → **NONE** | hdr | none | none | runs agent tools, WRITE | VERIFIED |
| 5 | agents/runs | GET | same → **NONE** | hdr | none | none | read run log | `view` fallback at acting-user.ts:105. VERIFIED |
| 6 | ai-pipeline/[module] | GET, POST | ensureClockSafeMcpToken (:62) → WEAK | hdr (:56) | module allowlist | none | **LLM** (maxDuration 300, :94), WRITE (run store) | Run-store audit row takes tenant and user from headers (:149-151). BaseURL hdr* (:38). VERIFIED |
| 7 | ai/ask/localize | POST | none (Authorization optional, :28) → NONE | hdr x-mcp-institute-id | none | none | **LLM** | Raw body relayed. VERIFIED |
| 8 | ai/ask/stream | POST | none (:111, optional) → NONE | hdr x-mcp-institute-id | none (JSON.parse) | none | **LLM** (maxDuration 60) | Falls back to non-stream call. VERIFIED |
| 9 | ai/ask/translate | POST | none → NONE | hdr | none | none | **LLM** | VERIFIED |
| 10 | ai/assistance-tickets | POST | presence of Authorization (:43) → WEAK | token (Laravel) | **zod** | none | WRITE (ticket) | VERIFIED |
| 11 | ai/field-edit | POST | presence (:247) → WEAK | token / hdr x-mcp-institute-id | **zod** | none | **LLM** (maxDuration 180) | Highest-volume AI path, per the file's own comment. VERIFIED |
| 12 | communication/send-sms | POST | **none** (Authorization optional, :79/:112) → NONE | **body, default '1'** (:89-91) | manual (number regex) | none | **SMS** | No cap on the number of recipients. Falls back to the admin endpoint with `admin_id` taken from the body (:136-145). VERIFIED |
| 13 | communication/send-whatsapp | POST | none → NONE | **body, default '1'** | manual | none | **WA** | Sequential fetch per number (:98-118 in file numbering). VERIFIED |
| 14 | conversational-ai/projects | GET | adminContextFor (token string present) → WEAK | hdr | none | none | read | VERIFIED |
| 15 | conversational-ai/projects/[id]/settings | GET, PUT | GET: **none at all** (:12-21). PUT: adminContextFor + header-bypassable authorizer → NONE | n/a | manual validateSettings | none | WRITE (filesystem JSON store) | VERIFIED |
| 16 | conversational-ai/projects/[id]/token | POST | adminContextFor → authorizer bypass → **NONE** | n/a | none | none | **rotates service credential, returns plaintext** | See Top-10 #2. VERIFIED |
| 17 | csp-report | POST | PUBLIC | n/a | size cap | 30/min/IP | log only | VERIFIED |
| 18 | curriculum-planning/agent-control | GET, POST | ensureClockSafeMcpToken (:45) → WEAK | hdr (:64,:101) | none | none | **LLM agent** start/run | Same template as #21. VERIFIED (pattern) |
| 19 | dashboard/admin | POST | presence `if (!token)` (:55) → WEAK | hdr → body (:47,:61) | none | none | read | BaseURL hdr* (:45). Error echoes `error.message` (:106). VERIFIED |
| 20 | dashboard/student | POST | presence → WEAK | hdr → body | none | none | read | same template. VERIFIED |
| 21 | dashboard/teacher | POST | presence → WEAK | hdr → body | none | none | read | VERIFIED |
| 22 | dashboard/teacher-fee-dues | POST | presence → WEAK | hdr → body | none | none | read | VERIFIED |
| 23 | dashboard/teacher-icard | POST | presence → WEAK | hdr → body | none | none | read | VERIFIED |
| 24 | dashboard/teacher-timetable | POST | presence → WEAK | hdr → body | none | none | read | VERIFIED |
| 25 | docs/search | GET | PUBLIC | n/a | version allowlist (:8) | none | fs read | S16 fix is present in the working tree. VERIFIED |
| 26 | engagement/agent-control | GET, POST | ensureClockSafeMcpToken → WEAK | hdr | none | none | **LLM agent** | VERIFIED (pattern) |
| 27 | exam-assessment/agent-control | GET, POST | ensureClockSafeMcpToken → WEAK | hdr | none | none | **LLM agent** | VERIFIED (pattern) |
| 28 | fees/agent | GET, POST | ensureClockSafeMcpToken (:51) → WEAK | hdr (:46) | none | none | **LLM**, WRITE | Audit row tenant and user from headers (:139-141). VERIFIED |
| 29 | fees/agent-control | GET, POST | ensureClockSafeMcpToken (:45) → WEAK | hdr (:64,:103) | action allowlist | none | **LLM agent** start/stop/interval | BaseURL hdr or `x-backend-url`, allowlisted (:10,:29). VERIFIED |
| 30 | fees/audit-logs | GET | proxyFeesReportGet → NONE (token optional) | hdr → qs | none | none | read | **Token copied into the query string** (fees-report-proxy.ts:53). VERIFIED |
| 31 | fees/dashboard/summary | GET (405), POST | none (token optional, :71,:106) → NONE | hdr → body | none | none | read | Laravel `summary()` trusts the body's `sub_institute_id` (see Top-10 #8). VERIFIED |
| 32 | fees/menu-categories | GET | none → NONE | hdr → qs | none | none | read | VERIFIED |
| 33 | fees/online-payment/[gateway] | POST | token from form field, optional (:164) → NONE | token | gateway allowlist (:158) | none | **PAY** | Response is sandboxed by CSP (:174). Location is limited to http(s). VERIFIED |
| 34 | fees/online-payments | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 35 | fees/receipt-reprint | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 36 | fees/reconciliation-status | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 37 | fees/reports/datewise-summary | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 38 | fees/reports/datewise-summary/fees-title | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 39 | fees/reports/fees-cancel | GET, POST | fees-report-proxy → NONE | hdr → qs/body | none | none | POST = WRITE? (cancel report) | ASSUMPTION on whether the POST writes |
| 40 | fees/reports/fees-collection | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 41 | fees/reports/fees-collection/create | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 42 | fees/reports/fees-defaulter | POST | fees-report-proxy → NONE | hdr | none | none | read | VERIFIED |
| 43 | fees/reports/fees-structure | POST | fees-report-proxy → NONE | hdr | none | none | read | VERIFIED |
| 44 | fees/reports/fees-type-wise/create | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 45 | fees/reports/other-fees | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 46 | fees/reports/other-fees/create | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 47 | fees/reports/other-fees/ledger | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 48 | fees/reports/other-fees-cancel | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 49 | fees/reports/other-fees-cancel/create | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 50 | fees/reports/student-breakoff | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 51 | fees/reports/student-breakoff/create | GET | fees-report-proxy → NONE | hdr → qs | none | none | read | VERIFIED |
| 52 | forgot-password | POST | PUBLIC | n/a | manual | **5 / 15 min / IP** (:47) | email/OTP send | BaseURL hdr* (:50). VERIFIED |
| 53 | google-auth | POST | PUBLIC | n/a | manual | **20/min/IP** (:43) | login | BaseURL hdr* (:46). VERIFIED |
| 54 | health | GET | PUBLIC | n/a | n/a | none | none | Returns the build id only. VERIFIED |
| 55 | hostel/dashboard/summary | POST | none (token optional, :54,:86) → NONE | hdr → body | none | none | read | VERIFIED |
| 56 | import/match-fields | POST | **none, and forwards no credential at all** (:13-20) → NONE | n/a | none | none | — | Upstream is `api.session`, so this route can never succeed (functional bug). VERIFIED |
| 57 | import/parse | POST | Authorization optional → NONE | token | size guard | none | upload | VERIFIED |
| 58 | import/process | POST | Authorization optional → NONE | token | size guard | none | **WRITE (bulk import)** | VERIFIED (same file shape as parse) |
| 59 | import/tables | GET | **no credential forwarded** → NONE | n/a | n/a | none | — | Broken against `api.session` (routes/api.php:667-672). VERIFIED |
| 60 | integration-configs | GET, POST | **requireSession → OK** (_store.ts:55) | claim (header only if the claim is empty, :56) | none (String() casts) | none | WRITE (in-memory) | Data is per instance and lost on restart. VERIFIED |
| 61 | integration-configs/[id] | GET, PUT, DELETE | requireSession → OK | claim | none | none | WRITE | Tenant-scoped findIndex. VERIFIED |
| 62 | integration-configs/test | POST | requireSession → OK | claim | none | none | none | VERIFIED |
| 63 | library/books-list | GET | Authorization optional → NONE | **qs** (caller appends sub_institute_id) | none | none | read | VERIFIED |
| 64 | library/dashboard/summary | POST | none (token optional) → NONE | hdr → body | none | none | read | VERIFIED |
| 65 | live-chat/bookings | GET, POST | relayLiveChat: Authorization presence (proxy.ts:12-15) → WEAK | token (Laravel) | size guard | none | WRITE | Polled every 2 s by the client (see perf). VERIFIED |
| 66 | live-chat/meet | POST | relayLiveChat → WEAK | token | size guard | none | WRITE | VERIFIED |
| 67 | live-chat/messages | GET, POST | **none** → NONE | none; `senderId` and `senderRole` come from the body | manual required-fields | none | **DB read/write (direct MySQL)** | Cross-tenant (Top-10 #1). VERIFIED |
| 68 | live-chat/presence | GET, POST | relayLiveChat → WEAK | token | size guard | none | WRITE | VERIFIED |
| 69 | live-chat/session | GET, POST | **none** → NONE | qs `subInstituteId` (optional) | manual | none | **DB read/write** | GET with no params lists **all sessions of all tenants** (:81-85). VERIFIED |
| 70 | live-chat/slots | GET, POST, DELETE | relayLiveChat → WEAK | token | size guard | none | WRITE | VERIFIED |
| 71 | mcp/capabilities | GET | ensureClockSafeMcpToken, optional → WEAK | token | n/a | none | read | `?baseUrl=` allowlisted (:14). VERIFIED |
| 72 | mcp/health | GET | raw Authorization forwarded, optional → NONE | n/a | n/a | none | read | Echoes `error.message` (:17). VERIFIED |
| 73 | mcp/tools/call | POST | ensureClockSafeMcpToken, **optional** (:33-34) → WEAK | **body `meta.instituteId`** | `tool` required only | none | tool execution (may WRITE, may be LLM) | body.baseUrl allowlisted (:31). Echoes `error.message` (:55). VERIFIED |
| 74 | modules/menu-categories | GET | laravel-category-proxy, token optional → NONE | hdr → qs | none | none | read | VERIFIED |
| 75 | modules/menu-categories/registry | GET | same → NONE | hdr → qs | none | none | read | VERIFIED |
| 76 | pal/agent-control | GET, POST | ensureClockSafeMcpToken → WEAK | hdr | none | none | **LLM agent** | VERIFIED (pattern) |
| 77 | pal/content-model | GET | Authorization optional → NONE | token | none | none | read | VERIFIED |
| 78 | pal/journey-images | GET, POST | **none** → NONE | n/a | none | none | **3P fan-out** (Openverse, Wikimedia) | Unbounded `stages[]` and an unbounded in-memory cache (Top-10 #9). VERIFIED |
| 79 | pal/pedagogy-engine | GET | **no credential forwarded** → NONE | n/a | none | none | — | Upstream `api.jwt` (routes/pal_api.php:32), so this route always gets 401 (functional bug). VERIFIED |
| 80 | pal/submit | POST | Authorization optional → NONE | token / form | none | none | WRITE | BaseURL hdr* (:22-23). VERIFIED |
| 81 | process/convert | POST | **requireSession → OK** (:169) | claim | **zod** | **30/min per user** (:176) | **LLM** | Model of good practice. VERIFIED |
| 82 | proxy | GET, POST, PUT, PATCH, DELETE | none (relays Authorization/Cookie) → NONE | **hdr x-sub-institute-id forwarded** (:38,:49) | isSafeRelayPath | none | any Laravel path, WRITE | S1. Reaches web.php routes too, because cookies are relayed. VERIFIED |
| 83 | proxy-file | POST | none → NONE | n/a | isSafeRelayPath + size guard (:15) | none | upload/download | S2 is still open: upstream Content-Type plus `inline` (:46-47). The size guard is now present. VERIFIED |
| 84 | question-paper/asset | GET | PUBLIC (fetches without credentials) | n/a | host allowlist, 8 MB cap, manual redirects | none | 3P bandwidth | Good SSRF handling. VERIFIED |
| 85 | screenCandidate | POST | **requireSession → OK** (:26) | claim | manual (MAX_RESUME_CHARS) | **20/min per user** (:30) | **LLM** | VERIFIED |
| 86 | sim-cover | GET | PUBLIC | n/a | manual | 240/min/IP (:69) | 3P (spends the server's Pixabay key quota) | VERIFIED |
| 87 | students/dashboard/summary | POST | none (token optional) → NONE | hdr → body | none | none | read | VERIFIED |
| 88 | teach-learn/catalogue-agent | GET, POST | ensureClockSafeMcpToken (:47) → WEAK | hdr (:65,:116) | none | none | **LLM** (maxDuration 300) | Audit uses `verifiedRunActor` (:175), which is correct. VERIFIED |
| 89 | teach-learn/menu-categories | GET | none (token optional) → NONE | hdr → qs | none | none | read | VERIFIED |
| 90 | transportation/dashboard/summary | POST | none (token optional) → NONE | hdr → body | none | none | read | VERIFIED |

### Totals (VERIFIED counts from the table)
- Auth **OK** (local signature verification): 5 handlers (integration-configs x3, process/convert, screenCandidate). catalogue-agent verifies only for its audit row.
- **WEAK** (presence or shape only): about 27.
- **NONE** (no local requirement, or bypassable): about 51, including 8 that are header-bypassable or fully open with writes: agents x4, conversational-ai token/settings, live-chat messages/session.
- **PUBLIC** by design: 7 (csp-report, docs/search, forgot-password, google-auth, health, question-paper/asset, sim-cover).
- Tenant from a **verified claim**: only integration-configs, process/convert, screenCandidate. Every other route takes the tenant from client headers, body or query and relies on Laravel to reconcile it with the token.
- **zod**: 3 routes (ai/assistance-tickets, ai/field-edit, process/convert). This confirms S12.
- **Rate limited**: 6 (csp-report, forgot-password, google-auth, process/convert, screenCandidate, sim-cover). This confirms S11. None of the 13 LLM, SMS or WhatsApp-spending routes listed above is limited, except process/convert and screenCandidate.
- **Client-chosen upstream host**: `x-laravel-base-url` / `x-backend-url` / `?baseUrl=` / `body.baseUrl` on about 30 routes. All pass through `resolveBackendBaseUrl` or `isTrustedBackendUrl` (VERIFIED). The remaining risk is the hard-coded wildcard `*.triz.co.in` (trusted-backend.ts:52): any compromised or taken-over subdomain would receive user bearer tokens.

## 2. Top 10 riskiest handlers (line-cited)

1. **live-chat/session + live-chat/messages: unauthenticated, cross-tenant read and write via direct MySQL.** CRITICAL. VERIFIED.
   - `app/api/live-chat/session/route.ts:25-86`: GET has no auth check. With no params it returns `dbListSessions()` for **every tenant** (:81-85). `?adminQueue=true&subInstituteId=N` returns any institute's queue (:52-67).
   - POST actions `assign_admin` (:126), `close_session` (:142) and `mark_read` (:176) need only a `sessionId`; `create_or_get` (:99) takes the `user` object from the body.
   - `app/api/live-chat/messages/route.ts:9-52`: GET returns every message of any `sessionId`. POST (:54+) takes `senderId` and `senderRole` from the body (default `'user'`; `'admin'` is accepted), so anyone can impersonate staff in a parent's chat.
   - The sibling routes (bookings, presence, slots, meet) correctly relay to Laravel with Authorization (lib/live-chat/proxy.ts:11-15), so these two are inconsistent outliers.
   - Fix: move them behind `relayLiveChat`, or `requireSession` with a tenant taken from the claim and a session-ownership check.

2. **conversational-ai/projects/[id]/token: header-bypassable service-token rotation that returns plaintext.** CRITICAL. VERIFIED.
   - `app/api/conversational-ai/_lib/handler.ts:17` requires only that some token string is present.
   - `lib/agents/acting-user.ts:84-86` returns `allowed: true` when the header `x-user-profile-id: 1` or `x-user-profile-name` contains "admin". No backend call is made.
   - `lib/ai/conversational-admin/service.ts:126-134` then mints a new token, stores it and returns the plaintext.
   - Impact: the external project's credential can be taken over, and rotation knocks the legitimate integration offline.
   - The settings PUT (service.ts:113-124) is bypassable the same way. The settings GET has no auth at all (`settings/route.ts:12-21`).

3. **agents, agents/[id], agents/[id]/run, agents/runs: identity and authorization come entirely from headers.** HIGH. VERIFIED.
   - `app/api/agents/_lib/handler.ts:17-48` takes `tenant_id` and `user_id` from headers (acting-user.ts:49-53). The token-versus-tenant check runs only `if (verified?.verified)` (:24-32), so sending no token (or an unverifiable one) skips it.
   - The authorizer header bypass (acting-user.ts:84) gives create, update, run and status changes for any tenant chosen in `x-sub-institute-id`. Data lives in the Next-side MySQL store (lib/agents/store.ts, S6).
   - `view` falls back to allowed when Laravel's permission lookup fails (acting-user.ts:105-107).

4. **communication/send-sms: no local auth, tenant and user from the body with default `'1'`, unlimited recipients, no rate limit.** HIGH. VERIFIED.
   - `app/api/communication/send-sms/route.ts:55-160`. `sub_institute_id = body.sub_institute_id || '1'` and `userId = body.user_id || '1'` (:89-91).
   - On failure it retries the admin endpoint with `admin_id: userId` (:136-155).
   - Laravel side: `send_sms_parents_controller::teacherSendSmsParentsAPI` validates the JWT (`jwtToken()->validate()`) but then uses `$request->input('sub_institute_id')` and `teacher_id` from the body to send and bill (app/Http/Controllers/easy_com/send_sms_parents/send_sms_parents_controller.php, the function body). VERIFIED by reading.
   - Result: any logged-in user can send arbitrary SMS text to arbitrary Indian mobile numbers, charged to any institute.

5. **communication/send-whatsapp: same pattern.** HIGH. VERIFIED.
   - `send-whatsapp/route.ts`: `subInstituteId = body.sub_institute_id || '1'`. It loops serially over every number, one upstream call each, with no cap. That costs money and is a slow-request DoS.
   - Upstream is the web.php route `/whatsapp-send-reply-messages/store` (routes/web.php:282), with cookies relayed.

6. **proxy (generic relay): S1 deepened.** HIGH. VERIFIED.
   - `app/api/proxy/route.ts:22-60` and `forwardWithBody` (:108-151) relay Authorization, **Cookie**, Referer and the client's `x-sub-institute-id` to *any* path that passes `isSafeRelayPath`, including legacy web.php routes that authenticate by session cookie.
   - It has no method or path allowlist and no rate limit. Every handler in the 1,000+ Laravel routes is reachable same-origin, so the BFF adds no protection.

7. **AI and agent routes that spend LLM budget with no local verification and no rate limit.** HIGH (cost). VERIFIED.
   - `ai/ask/stream` (:107-111, maxDuration 60), `ai/ask/localize`, `ai/ask/translate`: no auth required, raw body relayed.
   - `ai/field-edit` (:247, presence only, maxDuration 180).
   - `ai-pipeline/[module]` (:62, maxDuration 300); the 5 `*/agent-control` routes (start/interval actions schedule recurring agent runs); `teach-learn/catalogue-agent` (maxDuration 300); `fees/agent`.
   - Only process/convert and screenCandidate apply `rateLimit` keyed by the verified user. The pattern exists and is not reused.

8. **Dashboard summary proxies: tenant from header into body, and Laravel `FeesDashboardApiController::summary` trusts the body.** HIGH (cross-tenant read). Code VERIFIED; whether a guard rejects a mismatch is ASSUMPTION.
   - `app/api/fees/dashboard/summary/route.ts:70-111` puts `x-sub-institute-id` into `sub_institute_id`.
   - In Laravel, `summary()` validates `sub_institute_id` from the request and queries by it (lines 70-88 of FeesDashboardApiController), while `insights()` correctly uses `session()->get('sub_institute_id')` (:41).
   - The `api.session` middleware hydrates the session from the token but does not overwrite request input (HydratesLegacyApiSession.php:149 only `put`s the session). `TenantDeleteGuard::crossesTenant` (ApiSessionHydrator.php:30) appears to be delete-only (ASSUMPTION).
   - The same "tenant in body" shape is used by the admissions, students, library, hostel and transportation summary routes. Each controller needs the same check.

9. **pal/journey-images: unauthenticated third-party fan-out with unbounded memory growth.** MEDIUM. VERIFIED.
   - `app/api/pal/journey-images/route.ts:15-16` holds a module-level `Map` cache keyed by caller-controlled subject/chapter/stage, with a 24 h TTL and no size cap.
   - POST (:273-290) accepts an arbitrary-length `stages[]` and runs `Promise.all` over it, each item calling Openverse and Wikimedia.
   - This is an amplification and memory DoS, and the route gets the server IP rate-limited by those APIs.

10. **Credential and identity hygiene in relays.** MEDIUM. VERIFIED.
    - (a) `app/api/fees/reports/_lib/fees-report-proxy.ts:53` puts the bearer token in the upstream **query string** (`params.set('token', ...)`). It is logged by Apache/Laravel access logs and proxies. This affects all 21 fees report routes (#30, #34-51).
    - (b) The audit run rows in `ai-pipeline/[module]/route.ts:149-151` and `fees/agent/route.ts:139-141` record `tenant_id` and `acting_user_id` from client headers, so audit logs can be forged. catalogue-agent does this correctly with `verifiedRunActor`.
    - (c) `import/match-fields` and `import/tables` forward no credential (functional break; Laravel group `api.session`, routes/api.php:667). `pal/pedagogy-engine` forwards none to an `api.jwt` route, so it always gets 401.
    - (d) `proxy-file` still serves upstream Content-Type with `inline` (S2).

## 3. Recommended shared fix (one helper, applied everywhere)
Write `requireCaller(request)`. It should call `requireSession` and require `verified` in prod, return `{userId, tenantId from claim (validated against an optional header from the claim's list)}`, and expose a `rateLimit(..., key: userId)` option. Then:
- Replace `readRequestSession`/`laravelAuthorizer`'s header-admin shortcut (acting-user.ts:84 and :112) with claim-based `is_admin`.
- Overwrite body or query `sub_institute_id` with the claim value in every proxy.
- Add per-user limits to the 13 LLM/SMS/WA routes.
- Remove `token` from query strings.
- Confirm `LARAVEL_JWT_SECRET` is set in every deployed environment. Without it `ensureClockSafeMcpToken` relays self-made tokens (ASSUMPTION about the prod env; values not read).
