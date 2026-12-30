---
title: AI agents and orchestration
description: Agent pipelines, agent-control proxies, orchestration console, DevPilot, the Intelligence API SDK and chatbot changes in v1.0.1.
---

# AI agents and orchestration

Last updated: 2026-12-14
Applies to: frontend commit `ec076cd7` (v1.0.0 baseline `8fe500dc`)

> **Status legend.** **Implemented**: code paths exist and are wired to a UI. **Partial**: code exists but is unwired, behind an off-by-default flag, or has a known functional gap. **Proposed**: described only in plans or docs.

## 1. Summary for non-technical readers

Each module's AI Stack (fees, exams, transport, inventory, timetable, users, course catalogue, PAL, engagement, curriculum planning) now has an **Automations** screen. From it, staff can start, stop, schedule or run an AI agent pipeline once.

A pipeline is a chain of agent steps:
1. Read data.
2. Analyse.
3. Draft output.
4. Publish.

Each step must pass a quality gate before the next one runs. Anything that changes records goes to an approval queue.

Two administrator consoles were added:
- **Orchestration** (`/ai/orchestration`): watch the fleet of agents, queue work and resume runs.
- **DevPilot** (`/ai/dev-pilot`): approval-gated coding agents.

The agents themselves (models, prompts, tools) run in Laravel. The Next.js app is a control surface and a thin proxy.

## 2. Component map

```mermaid
flowchart TB
  subgraph UI["Next.js UI"]
    AUTO["AI Stack → Automations<br/>app/_components/ai-stack/automations-screen.tsx"]
    ORCH["/ai/orchestration<br/>OrchestrationConsole"]
    DEV["/ai/dev-pilot<br/>DevPilotConsole"]
    REC["Recommendation pages<br/>fees, pal, engagement, curriculum, exam"]
    CHAT["ChatbotPanel"]
    WF["Platform services → Workflow<br/>WorkflowConsole"]
  end
  subgraph Proxy["Next.js API routes (thin proxies)"]
    P1["/api/ai-pipeline/[module]"]
    P2["/api/{fees,pal,engagement,curriculum-planning,exam-assessment}/agent-control"]
    P3["/api/fees/agent"]
    P4["/api/teach-learn/catalogue-agent"]
    P5["/api/ai/ask/stream"]
    P6["/api/ai/field-edit"]
    AG["/api/agents/*<br/>lib/agents engine + store"]
  end
  subgraph Laravel["Laravel (remote)"]
    L1["/api/ai/{segment}/agent/*"]
    L2["/api/ai/orchestration/*"]
    L3["/api/ai/dev-pilot/*"]
    L4["/api/intelligence/v1/*"]
    L5["/api/ai/*/recommendation-intelligence"]
    DB[("ai_agent_runs")]
  end
  EXT["LangGraph.js requirements service<br/>NEXT_PUBLIC_ORCHESTRATOR_URL"]
  AUTO --> P1 & P2 & P3 & P4
  AUTO --> AG
  P1 & P2 & P3 & P4 --> L1
  ORCH -- "browser → Laravel direct" --> L2
  ORCH --> EXT
  DEV -- direct --> L3
  REC -- direct --> L5
  REC -- direct --> L1
  CHAT --> P5
  P6 -- "flag AI_GATEWAY_FIELD_EDIT" --> L4
  AG -.-> DB
```

## 3. Shared proxy pattern (all new agent routes)

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as Next.js route
  participant S as lib/security
  participant L as Laravel
  B->>R: request + Bearer token + x-mcp-institute-id
  R->>S: ensureClockSafeMcpToken(token)
  Note right of S: verifies signature only when LARAVEL_JWT_SECRET is set, checks exp and user id
  R->>S: resolveBackendBaseUrl(headers)
  Note right of S: x-laravel-base-url is honoured only if trusted (TRUSTED_BACKEND_ORIGINS, *.triz.co.in)
  R->>L: forward with Authorization + X-MCP-Institute-Id
  L-->>R: JSON envelope
  R-->>B: relayed JSON (step rows optionally mirrored to the agent store)
```

| Check | Where | Notes |
|---|---|---|
| Token parse, expiry and signature | `lib/security/session-token.ts` (`ensureClockSafeMcpToken`) | Signature is checked only if `LARAVEL_JWT_SECRET` is configured |
| SSRF allowlist | `lib/security/trusted-backend.ts` (`resolveBackendBaseUrl`, `isTrustedBackendUrl`) | Defaults: `dev.triz.co.in`, `erp.triz.co.in`, `*.triz.co.in`, plus env origins |
| Rate limiting | — | **Not applied** to agent, pipeline or AI proxy routes (see gaps) |

## 4. Agent proxy routes

| Route | Methods / actions | Laravel target | Status |
|---|---|---|---|
| `app/api/ai-pipeline/[module]/route.ts` | GET `state`, `eso`, `outputs`, `run`, `actions`, `queue-state`. POST `start`, `stop`, `interval`, `decide-action`, `queue-start`, `queue-stop`, `queue-approve`; anything else runs `pipeline` | `/api/ai/{segment}/agent/*` for users, attendance, fees, exam, exam_assessment, timetable, admission, transport, inventory | Implemented (`maxDuration` 300s; 45s GET with one retry; 280s POST) |
| `app/api/{fees,pal,engagement,curriculum-planning,exam-assessment}/agent-control/route.ts` | GET `state`, `eso` (fees also `standards`). POST `run-now`, `start`, `stop`, `interval`, `pipeline`. Exam-assessment adds `history`, `question-paper-pool`, `question-paper-runs` and POST `question-paper` | `/api/ai/<module>/agent/*` | Implemented. `/api/fees/agent-control` has no caller |
| `app/api/fees/agent/route.ts` | GET `state`, `eso`, `standards`, `students`, `channels`, `delivery-history`, `history`, `delivery-run`, `message-activity`. POST `pipeline`, `start`, `stop`, `interval`, `run-now`, `send`, `channels`, `approve-delivery` | `/api/ai/fees/agent/*` | Implemented (used by `lib/fees/fees-agent-client.ts`) |
| `app/api/teach-learn/catalogue-agent/route.ts` | GET `state`, `content-tasks`, `eso`, `standards`, `subjects`, `chapters`. POST `run-now`, `start`, `stop`, `interval`, `auto-generate-toggle`, `auto-generate-batch`, `pipeline`, `check-content`, `resource-status`, `resource-retry` | `/api/ai/teach-learn/catalogue-agent/*` | Implemented. Only route that logs runs with a verified identity (`lib/agents/verified-actor.ts`). An unknown action falls through to `run-now` |

**Pipeline step result.** A step returns `data.report.step_result`. On a 422 gate failure it is under `errors.details.step_result` instead. A step carries:
- Identity and outcome: `step`, `agent_id`, `agent_name`, `tool`, `status`, `gate`, `gate_score`, `duration_ms`.
- `records {fetched, processed, produced}`.
- `metrics`, `tables`, `findings`, `sources`, `actions`.

Types are in `lib/ai-pipeline/module-agent-pipeline-client.ts`.

## 5. Agent Management engine (`lib/agents`)

| File | Responsibility (v1.0.1 changes) |
|---|---|
| `pipeline-modules.ts` | **New.** `PIPELINE_RUN_MODULES` (module → backend segment), `PIPELINE_AGENT_IDS`, `STRICT_TENANT_MODULES` |
| `pipeline-history.ts` | **New.** `fetchPipelineRuns()` maps backend `/agent/history` into `AgentRun[]` |
| `engine.ts` | `listRuns` merges local and backend runs. `listAgents('all')` gives a central view. New `updateAgent` |
| `store.ts` | Default store is still `JsonFileAgentStore` (`AGENTS_STORE_PATH` or `.data/agents.json`). Adds an optional MySQL mirror of `ai_agent_runs` when DB env vars are present |
| `registry.ts`, `executors.ts` | New MCP-read tools for fees, teach_learn, curriculum_planning, engagement, new_pal and exam_assessment |
| `client.ts` | `updateAgent` (PUT). `notifyAgentsChanged` broadcasts `agents:changed` and the `agents_sync_channel` BroadcastChannel |
| `verified-actor.ts` | **New.** Builds the run actor only from a signature-verified token |
| `acting-user.ts` | Laravel-backed authoriser. **See security finding SEC-1** |

## 6. Automations screen

`AiStackAutomationsScreen({ module })` in `app/_components/ai-stack/automations-screen.tsx` picks a control card for the module:

| Module | Card |
|---|---|
| `k12_course_catalogue` | `CatalogueAgentControlCard` + `PendingResourcesPanel` + `TemplateDesignCanvas` |
| `k12_exam_assessment` | `ExamAssessmentWorkflow` + `PipelineOutputsPanel` |
| exam, transport, inventory, timetable, users | `ModuleAgentPipelineCard` + `PipelineOutputsPanel` |
| `k12_engagement`, `k12_curriculum_planning`, `k12_new_pal` | `EngagementAgentControlCard`, `CurriculumPlanningAgentControlCard`, `PalAgentControlCard` |
| fees | `FeesLifecycleCard` |
| any other module with a bound agent | `BoundAgentPanel`; otherwise `NoBoundAgentPanel` |

Below the card, `AgentManagement` lists the module's tool agents, gated on `agents.<module>` rights. `PendingResourcesPanel` polls generated resources every 8s for up to 45 minutes and supports retry.

## 7. Orchestration console and DevPilot

**`/ai/orchestration`** (`OrchestrationConsole`)
- Tabs: Overview, Queue and runs, Autonomous mode, Requirements. Each view is addressable in the URL.
- The browser calls `${aiBase}/api/ai/orchestration/*` directly through `lib/intelligence/client.ts`:
  - `fleet`, `submit`, `queue`, `queue/{ticket}/cancel`, `queue/run`
  - `runs`, `runs/{ref}`, `runs/{ref}/resume`
  - `autonomous`, `autonomous/start|stop`
  - `agent-detail/{key}`, `module-workflow/{module}`
- SSE events are folded into a view model by `lib/intelligence/orchestration.ts` (tested).
- The Requirements tab talks to an **external LangGraph.js service** (`lib/intelligence/requirements.ts`) at `NEXT_PUBLIC_ORCHESTRATOR_URL`. The default is `http://127.0.0.1:8787`. It uses `/v1/tasks`, `/clarification`, `/decision` and `/record`.

**`/ai/dev-pilot`** (`DevPilotConsole`)
- Endpoints: `POST /api/ai/dev-pilot/start`, `GET /api/ai/dev-pilot/{workspace}`, `POST …/approvals/{id}`.
- Approval kinds are file_change, commit and pull_request.
- Administrator gating is enforced by the backend; the UI shows a 403 as "administrators only".

## 8. Intelligence API SDK (`packages/intelligence-client`)

A typed client for Laravel `/api/intelligence/v1`, generated from `packages/intelligence-client/openapi.yaml` by `npm run intelligence:types`. Use `npm run intelligence:types:check` in CI.

| Method | Endpoint |
|---|---|
| `recommend` | POST `/recommend` |
| `generate` | POST `/generate` (template or completion mode) |
| `graphQuery` | POST `/graph/query` |
| `signals` | POST `/signals` |
| `models` | GET `/models` |
| `startWorkflow` / `getJob` / `cancelJob` / `decideApproval` / `waitForJob` | `/workflows`, `/jobs/{id}`, `/jobs/{id}/cancel`, `/jobs/{id}/approval` |

- Requests send `X-Trace-Id`, `X-Tenant-Id` and `Idempotency-Key`.
- Every failure becomes an `IntelligenceError`.
- An untrusted origin fails as `not_configured`.

The app wrapper is `lib/intelligence/gateway.ts` (`createGatewayClient`). Its **only consumer** is `app/api/ai/field-edit` (via `lib/ai/field-edit/gateway.ts`), and only when `AI_GATEWAY_FIELD_EDIT` is on, which it is not by default. Status: **Partial**.

## 9. Chatbot changes

- **`app/api/ai/ask/stream`:** navigation answers now carry `nav_route`, `nav_label`, `nav_title` and `nav_desc`. Intent is classified by `lib/intelligence/chatbot-navigation.ts`.
- **`lib/intelligence/ask-stream.ts`:** turns SSE `orchestration` frames into `data-orchestration` parts.
- **`ChatbotPanel`:**
  - Renders `OrchestrationProgress` and sends page context (`entity_type`, `entity_id`, `page_title`, `page_type`, `page_filters`, `page_data`).
  - Reads voice and language settings from `/api/conversational-ai/projects/lms_k12/settings`.
  - Still holds no model, tool or key.

## 10. Recommendations and module intelligence

| Screen | Data source |
|---|---|
| Fees recommendation (`app/fees/recommendation`) | `/api/ai/knowledge-graph/fees/recommendations`, `/api/ai/fees/recommendation-intelligence` |
| PAL recommendation (`app/pal/recommendation`) | `/api/ai/pal/recommendation-intelligence`, `/api/ai/recommendations/{id}/approve|reject|defer` |
| Engagement, curriculum planning, exam assessment | Mounted through `app/_components/module-category-page.tsx`; call `/api/ai/<module>/recommendation-intelligence` |
| Module dashboards | `app/modules/_components/intelligence-panel.tsx`, `attention-cards.tsx`, `insight-panels.tsx`, `module-briefing.tsx` (display only) |
| Workflow console | "Activate all" (`POST /workflow/activate-all`) and the fees KG intelligence widget (`/workflow/fees-intelligence`) |

## 11. Findings (AI layer)

| ID | Severity | Finding | Evidence |
|---|---|---|---|
| SEC-1 | **Critical** | Agent authorisation trusts client headers. `x-user-profile-id: 1`, or any `x-user-profile-name` containing "admin", grants every agents action. For `view`, a failed permission lookup is allowed | `lib/agents/acting-user.ts:52-53, 84, 112, 124`; `lib/agents/engine.ts:89` |
| SEC-2 | High | No rate limiting on any agent, pipeline or AI proxy route (CLAUDE.md §10 requires it) | `app/api/ai-pipeline`, `app/api/*/agent-control`, `app/api/fees/agent` |
| SEC-3 | High | Run-log identity comes from unverified `x-user-*` headers (except catalogue-agent) | agent-control routes → `getAgentStore().appendRun` |
| SEC-4 | Medium | `ensureClockSafeMcpToken` only parses the token when `LARAVEL_JWT_SECRET` is unset | `lib/security/session-token.ts` |
| SEC-5 | Medium | Conversational settings: POST to Laravel sends no Authorization header; the GET route has no auth check | `lib/ai/conversational-admin/store.ts`, `app/api/conversational-ai/projects/[id]/settings` |
| SEC-6 | Medium | The Requirements tab sends the bearer token to `NEXT_PUBLIC_ORCHESTRATOR_URL` without a trusted-origin check (the URL is build-time only) | `lib/intelligence/requirements.ts` |
| AI-1 | Debt | Five near-identical agent-control routes plus three proxy variants, each with its own base-URL logic | `app/api/*/agent-control` |
| AI-2 | Debt | Two paths to the same agent controls: Next.js proxies, and direct browser → Laravel calls from recommendation pages | §10 |
| AI-3 | Debt | Dead code: `/api/fees/agent-control`, `FeesAgentControlCard`, `fees-pipeline-sections`, `QuestionPaperBuilder` | No importers |
| AI-4 | Gap | Attendance and admission pipelines are proxied but have no automations card | `automations-screen.tsx` |
| AI-5 | Debt | Two sources of truth for runs: `.data/agents.json` and `ai_agent_runs` | `lib/agents/store.ts` |
| AI-6 | Gap | The Intelligence SDK is used only by field-edit, behind an off-by-default flag | `lib/ai/field-edit/gateway.ts` |
| AI-7 | Debt | `https://dev.triz.co.in` is hardcoded as a fallback in about 19 files (CLAUDE.md §3.1) | `app/api/**`, `lib/**` |
