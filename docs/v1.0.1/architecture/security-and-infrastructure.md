---
title: Security, infrastructure and deployment
description: Authentication, request guards, SSRF allowlist, rate limiting, CSP, environment variables and deployment topology as of v1.0.1.
---

# Security, infrastructure and deployment

Last updated: 2026-12-14
Applies to: frontend `ec076cd7`, backend `a5f9c824e` (v1.0.0 baselines: `8fe500dc` / `86261072`)

Environment variable **names** are listed here; values are never documented.

## 1. Deployment topology

```mermaid
flowchart LR
  U["Browser / mobile WebView"] --> N["Next.js 16 app<br/>(Vercel, inferred from build-id logic)"]
  N -- "Bearer JWT + x-sub-institute-id" --> L["Laravel 12 API<br/>dev.triz.co.in / erp.triz.co.in"]
  U -- "direct calls (orchestration, recommendations)" --> L
  L --> M[("MySQL")]
  L --> G[("Neo4j<br/>sync triggers")]
  L --> Q[["Queue workers<br/>supervisor configs in deploy/"]]
  Q --> E["Engines: video, voice, pdf, edu-core"]
  L --> PY["services/orchestrator-py<br/>FastAPI, Docker, port 8790"]
  N -. requirements tab .-> TS["services/orchestrator-ts<br/>LangGraph.js (NEXT_PUBLIC_ORCHESTRATOR_URL)"]
  N -. direct MySQL .-> M
  L --> S[("Object storage<br/>DigitalOcean Spaces")]
```

| Concern | Frontend | Backend |
|---|---|---|
| Hosting | Vercel (inferred from `VERCEL_GIT_COMMIT_SHA` build id; there is no `vercel.json`) | PHP host with supervisor workers (`deploy/question-papers/*`, `deploy/course-presentation/supervisor-ai-queues.conf`, `supervisor-scheduler.conf`) |
| Containers | None | `services/orchestrator-py/Dockerfile`: python 3.12-slim, non-root, port 8790, `/health`, 1 worker (SQLite checkpoint store) |
| CI | **None** (no `.github/workflows`) | **None** |
| Direct DB access from Next | `lib/live-chat/db.ts`, `lib/agents/store.ts` (`LIVE_CHAT_DB_*`, then `DB_*`) | — |

## 2. Request authentication

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as Next.js route handler
  participant L as Laravel
  B->>N: Authorization: Bearer <JWT>
  alt LARAVEL_JWT_SECRET set
    N->>N: checkSessionToken: verify HS256 + exp
  else secret unset (production)
    N->>N: checkSessionToken fails closed
  else secret unset (MCP relay)
    N->>N: ensureClockSafeMcpToken: shape + exp only
  end
  N->>L: forward token
  L->>L: api.jwt (RequireApiJwt) for paths in config/api_guard.php protect, or McpAuth for /api/ai/*
```

- **No Next.js middleware.** There is no `middleware.ts` or `proxy.ts`. Each route handler protects itself, and `requireSession` is used in about 6 places.
- **Session token helpers** (`lib/security/session-token.ts`):
  - `checkSessionToken` now **fails closed in production** when `LARAVEL_JWT_SECRET` is unset.
  - `ensureClockSafeMcpToken` is new.
  - `mintMcpToken` is new: it mints tokens with no expiry and is currently unused.
- **Verified actor** (`lib/agents/verified-actor.ts`): used only by the catalogue-agent route.
- **Backend middleware added:**
  - Global: `BlockExecutableUploads`, `LimitSimulationBody`.
  - Aliases: `admin.only`, `super.admin`, `staff.writes`, `hr.manage`, `webhook.secret`, `mobile.identity`, `mobile.jwt`, `livechat.identity`.
  - `config/api_guard.php` now protects `lms-study-deck`, `lms-vocabulary-class` and `lms-classroom-activity`, which previously needed no token.
- **Mobile:**
  - New `mobile-auth/*` routes (OTP, PIN, device registration). Tables: `mobile_auth_credentials`, `mobile_auth_otps`, `mobile_auth_devices`.
  - Web handoff (`app/mobile-bridge`) is unchanged since v1.0.0.

## 3. Request guards

| Guard | File | Status |
|---|---|---|
| SSRF allowlist | `lib/security/trusted-backend.ts` | Implemented. Env origins plus `TRUSTED_BACKEND_ORIGINS`, and **hard-trusts `https://*.triz.co.in`** |
| Body size | `lib/security/request-guards.ts` (`rejectOversizedBody`, `MAX_UPLOAD_BYTES`, default 50 MB) | Unchanged |
| Rate limiting | `lib/security/rate-limit.ts` | In-memory, per instance. Client IP now prefers `x-vercel-forwarded-for` / `x-real-ip` / last `x-forwarded-for` entry. Applied to `csp-report`, `forgot-password`, `google-auth`, `process/convert`, `screenCandidate`, `sim-cover`. **Not** applied to AI, agent or communication routes |
| CSP | `next.config.ts` | Enforced: `frame-ancestors` (`FRAME_ANCESTORS`), `object-src 'none'`, `base-uri 'self'`. **New report-only** full policy that reports to `/api/csp-report` (30 req/min, 8 KB) |
| `/sim-runtime/*` headers | `next.config.ts` | New: `Access-Control-Allow-Origin: *`, `Cross-Origin-Resource-Policy: cross-origin`, immutable assets |
| Docs portal | `lib/docs/docs-service.ts` | **Hardened in v1.0.1.** Version must be registered; slug path traversal is rejected |

## 4. Environment variables (names only)

**Frontend, added or newly referenced since v1.0.0:**
- AI gateway, orchestration and backend URLs: `AI_GATEWAY_FIELD_EDIT`, `NEXT_PUBLIC_AI_BASE_URL`, `NEXT_PUBLIC_ORCHESTRATOR_URL`, `NEXT_PUBLIC_GRAPH_API_BASE_URL`, `DEVPILOT_E2E_URL`
- Stores and databases: `AGENTS_STORE_PATH`, `CONVERSATIONAL_AI_STORE_PATH`, `LIVE_CHAT_DB_*`, `DB_*`
- Content features: `NEXT_PUBLIC_SIM_RUNTIME_URL`, `NEXT_PUBLIC_COURSE_PRESENTATION_ALL_CHAPTERS`, `PIXABAY_API_KEY`

**Backend `.env.example` additions:**
- Intelligence API: `INTELLIGENCE_API_ENABLED`, `INTELLIGENCE_SERVICE_JWT_*`, `INTELLIGENCE_*_PER_MINUTE`
- MCP and GitHub: `MCP_GITHUB_*`, `MCP_ORCHESTRATOR_*`, `MCP_TOOL_TIMEOUT_SECONDS`, `MCP_IDEMPOTENCY_TTL_MINUTES`, `GITHUB_MCP_TOKEN`, `GITHUB_API_URL`
- Messaging webhooks: `WHATSAPP_WEBHOOK_SECRET`, `CRM_WHATSAPP_SECRET`
- Mobile OTP: `OTP_REVIEW_NUMBERS`, `OTP_REVIEW_CODE`, `MOBILE_AUTH_SEND_IN_LOCAL`
- Permissions and proxies: `PERM_FAIL_CLOSED`, `PERM_UNMAPPED_ALLOW`, `TRUSTED_PROXIES`
- Exam proctoring: `EXAM_PROCTORING_*`
- Legacy database: `LEGACY_DB_*`, `LEGACY_LOCAL_DB_*`, `LEGACY_API_SECRET_KEY`

**Engines:** `VIDEO_ENGINE_DIR`, `VOICE_ENGINE_DIR`, `VOICE_MODEL_DIR`, `VIDEO_VISUAL_ENGINE_V2_ENABLED`, `VIDEO_VOICE_MULTILINGUAL_ENABLED`, `VIDEO_MATH_SPEECH_ENABLED`, `VIDEO_MATH_VERIFY_ENABLED`.

## 5. Backend configuration registries (keys only)

| File | Top-level keys |
|---|---|
| `config/ai.php` | provider, rate_limit, page_types, knowledge_graph, generation, governance, lifecycle, `orchestration`, `dev_pilot` (new; every live/apply/publish/migrate flag defaults to **false**, `require_plan_approval` true) |
| `config/platform_services.php` | channels (web, email, mobile, sms, whatsapp), 33 modules, 92 components, 74 notifications, 109 tasks, 34 workflows, approver_types, escalation_actions |
| `config/intelligence.php` (new) | enabled, service_tokens, products (k12, g2g, eb), task_capabilities, quota, billing, client |
| New config files | `ai_queue`, `ai_graph_provenance`, `ai_recommendation_audit`, `mcp`, `mobile_auth`, `mobile_app_modules`, `image_library`, `pdf_engine`, `video_generation`, `video_visuals`, `exam_proctoring`, `role_dashboards`, `signup`, `idms`, `talent_integrations`, `pedagogical_workflow`, `claude`; `neo4j.php` grew by about 600 lines |

## 6. Security findings

Findings are ranked by severity. Each was verified in code. None has been fixed as part of this documentation release.

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| SEC-1 | **Critical** | Agent authorisation trusts the `x-user-profile-id` / `x-user-profile-name` headers. Profile `1`, or a name containing "admin", bypasses the permission check | `lib/agents/acting-user.ts:52-53,84,112`; `lib/agents/engine.ts:89` |
| SEC-7 | **High** | AI base URL excludes `erp.triz.co.in` and falls back to `https://dev.triz.co.in`. Without `NEXT_PUBLIC_AI_BASE_URL`, production AI calls and bearer tokens go to the dev host | `app/components/utils/api_url.tsx:136-143`; same pattern in the agent-control routes and `ai-pipeline` |
| SEC-8 | High | `/api/communication/send-sms` and `/send-whatsapp` take `sub_institute_id` / `user_id` from the body (default `'1'`), with no session check and no rate limit | `app/api/communication/*` |
| SEC-2 | High | No rate limiting on AI, agent or pipeline routes; the limiter is in-memory per instance | `lib/security/rate-limit.ts` |
| SEC-9 | High (backend) | `ai/conversation/settings` appears unauthenticated and echoes exception messages (unverified against the full `api_guard` list) | `routes/api.php`, `ConversationalSettingsController` |
| SEC-10 | Medium (backend) | `VerifyWebhookSecret` fails open when the secret is empty and reads `env()` at runtime (null under `config:cache`) | backend middleware |
| SEC-3 | Medium | Agent run logs are written with an identity from unverified headers | agent-control routes |
| SEC-4 | Medium | `ensureClockSafeMcpToken` relays unverified tokens when the secret is unset | `lib/security/session-token.ts` |
| SEC-11 | Medium | `*.triz.co.in` is hard-trusted for bearer-token forwarding | `lib/security/trusted-backend.ts` |
| SEC-12 | Low | The enforced CSP covers only frame/object/base; the script policy is report-only and permissive | `next.config.ts` |
| SEC-13 | Low | `mintMcpToken` creates non-expiring tokens (currently unused) | `lib/security/session-token.ts` |
| SEC-14 | Info (backend) | A deleted `.env.bak-before-ai-provider` is still in backend git history; rotate whatever it held | backend git history |
| SEC-15 | Info (backend) | Fixed OTP for app-store review numbers (`OTP_REVIEW_*`) | `app/Support/ReviewOtp.php` |
