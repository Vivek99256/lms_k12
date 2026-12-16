---
title: Architectural gaps and recommendations
description: Consolidated register of security findings, technical debt, scalability concerns and recommended improvements as of v1.0.1.
---

# Architectural gaps and recommendations

Last updated: 2026-12-14
Applies to: frontend `ec076cd7`, backend `a5f9c824e`

All items were found by reading the code. **None was changed** as part of this documentation release; application logic was left untouched. File paths are given so each item can be checked.

## 1. Priority summary

```mermaid
quadrantChart
  title Gap priority (impact vs effort)
  x-axis Low effort --> High effort
  y-axis Low impact --> High impact
  quadrant-1 Plan
  quadrant-2 Do first
  quadrant-3 Backlog
  quadrant-4 Opportunistic
  SEC-1 header auth: [0.2, 0.95]
  SEC-7 dev fallback: [0.25, 0.85]
  SEC-8 comms routes: [0.3, 0.75]
  SEC-2 AI rate limits: [0.5, 0.7]
  COM-2 sample rows: [0.25, 0.6]
  CI pipeline: [0.45, 0.65]
  AI-1 proxy dedupe: [0.6, 0.45]
  AI-5 dual run store: [0.7, 0.4]
  KG-3 drain ledger: [0.55, 0.35]
```

## 2. Security

| ID | Severity | Finding | Location | Recommendation |
|---|---|---|---|---|
| SEC-1 | Critical | Agent authorisation trusts the `x-user-profile-id` / `x-user-profile-name` headers | `lib/agents/acting-user.ts:52-53,84,112`; `lib/agents/engine.ts:89` | Use only verified token claims (`verified-actor.ts` pattern); fail closed for `view` |
| SEC-7 | High | Production AI calls fall back to `https://dev.triz.co.in` | `app/components/utils/api_url.tsx:136-143`, agent-control routes, `ai-pipeline` | Require `NEXT_PUBLIC_AI_BASE_URL` in production; remove the hardcoded host |
| SEC-8 | High | SMS/WhatsApp routes take tenant and user from the body; no session check; no rate limit | `app/api/communication/*` | Use `requireSession` and token claims; add `rateLimit` |
| SEC-2 | High | No rate limiting on AI, agent or pipeline routes | `app/api/ai-pipeline`, `*/agent-control`, `fees/agent`, `ai/field-edit` | Per-tenant limit keyed on `x-institute-id` (CLAUDE.md §10) |
| SEC-9 | High | Backend `ai/conversation/settings` appears unauthenticated | backend `routes/api.php` | Add `api.session` and `admin.only` for writes |
| SEC-3 | Medium | Run-log identity comes from unverified headers | agent-control routes | `verifiedRunActor` everywhere |
| SEC-4 | Medium | MCP relay accepts unverified tokens when the secret is unset | `lib/security/session-token.ts` | Fail closed in production, like `checkSessionToken` |
| SEC-5 | Medium | Conversational settings POST sends no auth header; the GET route has no auth | `lib/ai/conversational-admin/store.ts` | Forward the bearer token; guard the route |
| SEC-6 | Medium | Bearer token is sent to the orchestrator URL without an origin check | `lib/intelligence/requirements.ts` | Apply `isTrustedBackendUrl` |
| SEC-10 | Medium | Webhook secret middleware fails open and reads `env()` at runtime | backend `VerifyWebhookSecret` | Read from config; fail closed |
| SEC-11 | Medium | `*.triz.co.in` wildcard hard-trusted | `lib/security/trusted-backend.ts` | Use an explicit allowlist from env |
| SEC-12 | Low | Script CSP is report-only and permissive | `next.config.ts` | Tighten from `/api/csp-report` evidence, then enforce |
| SEC-13 | Low | `mintMcpToken` creates non-expiring tokens (unused) | `lib/security/session-token.ts` | Delete, or add `exp` |
| SEC-14 | Info | A deleted env backup remains in backend git history | backend history | Rotate the credentials it contained |

## 3. Data integrity and honesty of UI

| ID | Finding | Location |
|---|---|---|
| COM-1 | Delivery history is kept in browser `localStorage` | `lib/communication/dispatch-store.ts` |
| COM-2 | Sample delivery rows are shown as real (`is_sample: 0`) when the server returns nothing | 18 files under `app/*/communication/_components/` |
| RPT-1 | Attendance student record view is fully hardcoded | `app/attendance/reports/_components/StudentAttendanceRecordView.tsx` |
| COM-3 | LMS announcements and automated triggers are in-memory stubs | `LmsAnnouncementsBoard.tsx`, `LmsAutomatedTriggers.tsx` |
| PAL-1 | Adaptive practice silently substitutes generated questions on any error | `app/pal/data/pal-diagnostic.ts` (~L723-736) |
| CE-10 | Non-deterministic shuffle in H5P interactions | `interaction-bodies.tsx` |

## 4. Technical debt

| ID | Finding |
|---|---|
| AI-1 | Eight near-duplicate agent proxy routes, each with its own base-URL logic |
| AI-2 | Agent controls reached by two paths: Next.js proxies, and direct browser → Laravel calls |
| AI-3 | Dead code: `/api/fees/agent-control`, `FeesAgentControlCard`, `fees-pipeline-sections`, `QuestionPaperBuilder` |
| AI-5 / DM-3 | Two run stores: `.data/agents.json` and `ai_agent_runs` |
| AI-7 | `https://dev.triz.co.in` hardcoded in about 19 files (CLAUDE.md §3.1) |
| DB-1 | Two `module-category-page.tsx` implementations |
| CE-2 | `video-engine/src/cinematic3d` duplicates `video-3d-poc/src/v2` |
| CE-1, CE-3, CE-7 | Missing `stills.mjs`; hardcoded developer path in `video-3d-poc/gen`; edu-core types depend on video-engine `node_modules` |
| DM-1, DM-2 | Duplicate `fees_agent_state` migration; back-dated migrations |
| REPO-1 | Stray root artefacts: `grep.exe.stackdump`, `diff_frontend.txt`, `check_ts.js`, `scratch/` |

## 5. Scalability and operations

| ID | Concern | Recommendation |
|---|---|---|
| OPS-1 | No CI in either repository | Add a pipeline: typecheck, lint, test, `test:edu`, `intelligence:types:check`, phpunit |
| OPS-2 | In-memory, per-instance rate limiter | Shared store (Redis) or edge WAF |
| OPS-3 | The Next server opens MySQL directly (`lib/live-chat/db.ts`, `lib/agents/store.ts`) | Route through Laravel, or document pool sizing per serverless instance |
| OPS-4 | JSON-file agent store does not survive serverless or multi-instance deploys | Make `ai_agent_runs` authoritative |
| OPS-5 | No job-run ledger for `neo4j:drain`; `QUEUE_CONNECTION=sync` leaves `failed_jobs` empty | Add a ledger and alerting; use an async queue |
| OPS-6 | Teacher insights fetches one journey per student | Add a batched class endpoint |
| OPS-7 | `orchestrator-py` is limited to 1 worker by its SQLite checkpoint store | Move checkpoints to a shared DB before scaling |
| OPS-8 | Engines need native binaries (canvas, onnxruntime, Blender) and side-by-side folders | Containerise the engines with pinned images |

## 6. Compliance and licensing

| ID | Item |
|---|---|
| LIC-1 | `parselmouth` (GPL-3.0) used by voice-engine: legal review needed before distribution |
| LIC-2 | Voice models are CC-BY-4.0: attribution in `voice-engine/ATTRIBUTION.md` must ship with the product |
| LIC-3 | 3D assets (Quaternius / Polyhaven) in `video-3d-poc/assets-src`: licence files included; confirm before reuse |
