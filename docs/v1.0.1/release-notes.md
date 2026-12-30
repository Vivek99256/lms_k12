---
title: Release notes v1.0.1
description: Change log for documentation release 1.0.1, covering repository changes from frontend 8fe500dc to ec076cd7.
---

# Release notes: v1.0.1

Release date: 2026-12-14
Code range: frontend `8fe500dc` → `ec076cd7` (295 commits), backend `86261072` → `a5f9c824e` (301 commits)

Every item below carries a status:

| Status | Meaning |
|---|---|
| **Implemented** | Code is wired to a UI or API and reachable |
| **Partial** | Code exists but is behind an off-by-default flag, unwired, uses sample data, or has a documented functional gap |
| **Experimental** | Gated by an environment flag; not for production use |
| **Proposed** | Described in plans or design docs only; no implementation |

## 1. New features

| Feature | Product | Status | Details |
|---|---|---|---|
| Module AI automations (agent pipelines with quality gates and approval queue) for fees, exam, exam assessment, timetable, transport, inventory, users, course catalogue, PAL, engagement, curriculum planning | Insight | Implemented | [AI orchestration §4–6](/docs/1.0.1/architecture/ai-orchestration) |
| Attendance and admission agent pipelines | Insight | Partial (proxied; no automations card) | AI-4 |
| Orchestration console (`/ai/orchestration`): fleet, queue, runs, autonomous mode | Insight | Implemented (backend autonomous flags default off) | [§7](/docs/1.0.1/architecture/ai-orchestration) |
| Orchestration Requirements tab (external LangGraph.js service) | Insight | Partial (needs `NEXT_PUBLIC_ORCHESTRATOR_URL`) | |
| DevPilot / Autonomous Dev (approval-gated coding agents) | Insight | Implemented, disabled by default (`ai.dev_pilot.enabled=false`) | |
| Intelligence API v1 and typed SDK `packages/intelligence-client` | Platform | Partial (only consumer is field-edit, behind `AI_GATEWAY_FIELD_EDIT`; async generate and webhooks not live) | [§8](/docs/1.0.1/architecture/ai-orchestration) |
| Centralized knowledge graph explorer, per-module graph tabs, KG settings | Insight | Implemented | [Knowledge graph](/docs/1.0.1/architecture/knowledge-graph) |
| MySQL → Neo4j sync triggers on 17 tables | Platform | Implemented (backend) | [Data model](/docs/1.0.1/architecture/data-model-changes) |
| Recommendation intelligence: fees, PAL, engagement, curriculum planning, exam assessment | Insight | Implemented | |
| Chapter video generation (plan → approve → render → publish) | Learn | Implemented, with legacy templates. V2 visual engine behind `VIDEO_VISUAL_ENGINE_V2_ENABLED`; cinematic 3D, science and motion experimental | [Content engines](/docs/1.0.1/architecture/content-engines) |
| Local multilingual narration (en, hi, gu) and spoken maths | Learn | Experimental (flags; Hindi and Gujarati pending native review) | |
| Curriculum PDF extraction with offline OCR (eng, guj, hin) | Core / Learn | Partial (engine steps 1–5 done; Laravel queue step 6 not verifiable here) | |
| Document library: curriculum, image library and question papers tabs | Core | Implemented | |
| H5P interactive video: new interaction kinds, assessment mode, grading | Learn | Implemented | |
| H5P scenario-based popup hotspots studio and player | Learn | Implemented | |
| PAL journey, learning intelligence (KG, context inspector, teacher insights) | Learn | Implemented (focus-concept limitation) | [Learning and operations](/docs/1.0.1/architecture/learning-and-operations) |
| PAL application, experiment, explanation and virtual labs; lab studio | Learn | Implemented. Two virtual labs registered | |
| Prayogshala simulations in course master | Learn | Implemented (runtime events not stored) | |
| Role workspace dashboard (13 roles), drill-down, TrusteeBoard | Core | Implemented | |
| Module dashboards with insights and intelligence feed | Core | Implemented | |
| Role access administration (module rights, tabs, mobile, copy, effective access, history) | Platform | Implemented | |
| Per-module communication tabs (about 22 modules) | Core | Partial (delivery history in `localStorage`; sample-row fallback) | COM-1, COM-2 |
| Module reports: attendance, organization management, capability intelligence | Core / CCB | Implemented, except the attendance student record view, which is a hardcoded stub | RPT-1 |
| Fees workflow intelligence (arrears, families, concessions, escalations), "Activate all" workflows | Core | Implemented | |
| Data ingestion wizard (upload, match, defaults, results) | Platform | Implemented | |
| Mobile auth (OTP, PIN, devices) and mobile role menus | Platform | Implemented (backend) | |
| Exam proctoring sessions and events | Learn | Implemented (backend APIs; UI not reviewed for this release) | |
| Docs portal: multi-version support, Mermaid diagrams | Platform | Implemented in this release | §5 |

## 2. Updated modules

- **Chatbot:**
  - Navigation answers carry route metadata.
  - Orchestration progress is shown inside answers.
  - Page context is sent with each question.
  - Voice and language settings are module-specific.
- **LMS:**
  - AI homework review fields.
  - Assignment re-evaluation and cascading filters.
  - Student dashboard.
  - Unified classroom resource model.
  - Staged course-presentation workflow.
- **Agent Management (`lib/agents`):**
  - Backend run history is merged in.
  - `updateAgent` added.
  - Central `module=all` view.
  - Optional MySQL mirror of runs.
- **Platform services:** the registry grew to 33 modules, 92 components, 74 notifications, 109 tasks and 34 workflows.

## 3. Architecture and database changes

- About 150 backend migrations. The new tables are listed in [Data model changes](/docs/1.0.1/architecture/data-model-changes).
- New backend route files: `routes/intelligence_v1.php`, `platform/fees_intelligence.php`, `platform/question_papers.php`, `signup.php`, `pal_eso_api.php`. `routes/ai.php` grew by about 490 lines.
- New backend configs: `intelligence`, `mcp`, `mobile_auth`, `image_library`, `pdf_engine`, `video_generation`, `video_visuals`, `exam_proctoring`, `role_dashboards` and others.
- New backend services: `services/orchestrator-py` (FastAPI, Docker) and `services/orchestrator-ts` (LangGraph.js).
- New frontend workspace package `packages/intelligence-client`, with the alias `@shared/intelligence-client`.
- Five standalone engines added outside the Next build.

## 4. API and integration changes

- **New Next.js routes:**
  - `api/ai-pipeline/[module]`
  - `api/{fees,pal,engagement,curriculum-planning,exam-assessment}/agent-control`
  - `api/fees/agent`
  - `api/teach-learn/catalogue-agent`
  - `api/communication/send-sms`, `send-whatsapp`
  - `api/csp-report`, `api/sim-cover`, `api/docs/search`
- **Modified Next.js routes:** `ai/field-edit` (optional gateway), `ai/ask/stream`, `agents/*`, `live-chat/*`, `mcp/*` (clock-safe token), `proxy` (forwards tenant and academic-year headers; tolerates PHP notices).
- **Integrations added:**
  - Pixabay (simulation covers, server-side key).
  - WhatsApp Cloud API through Laravel, with webhook secret middleware.
  - An external LangGraph.js orchestrator.

## 5. Bug fixes and performance improvements

- `checkSessionToken` now **fails closed** in production when `LARAVEL_JWT_SECRET` is missing.
- Rate-limit client IP no longer trusts the spoofable first `x-forwarded-for` entry.
- `config/api_guard.php` now protects `lms-study-deck`, `lms-vocabulary-class` and `lms-classroom-activity`.
- `next` upgraded 16.3.6 → 16.4.6; `isomorphic-dompurify` upgraded → 4.6.
- `tsconfig.json` invalid JSON (missing comma in `exclude`) fixed in `e7d96f75`.
- Video renders are resumable through a hashed frame store.
- **Docs portal (this release):**
  - Path traversal through the `version` query parameter and the slug is closed.
  - The search route no longer defaults to a nonexistent version.
  - Server errors are no longer echoed to the browser.

## 6. Deprecated or removed

- `app/fees/ai-stack/_screens/fees-approval-queue.tsx` removed.
- `video-3d-poc/` is superseded by `video-engine/src/cinematic3d` and kept for reference only.
- **Effectively dead code** (no importers; candidates for removal): `/api/fees/agent-control`, `FeesAgentControlCard`, `fees-pipeline-sections`, `QuestionPaperBuilder`, `mintMcpToken`.

## 7. Known limitations and pending implementations

See [Gap analysis](/docs/1.0.1/gap-analysis) for the full list. Highlights:
- **Security:** SEC-1 (header-trusted agent authorisation), SEC-7 (production AI traffic may fall back to the dev host), SEC-8 (communication routes), SEC-2 (no AI rate limits).
- **Sample data presented as real:** communication delivery logs (COM-2) and the attendance student record (RPT-1).
- **Infrastructure:** no CI in either repository; the rate limiter is in-memory only.
- **Engines:**
  - The pdf-engine HTTP worker is design only.
  - The voice parselmouth licence (GPL-3.0) needs review.
  - Hindi and Gujarati content is pending native review.

## 8. Recommended future improvements

These are **proposed**, not implemented:
1. Derive agent authorisation only from verified token claims, and remove the header-based admin shortcut.
2. Add a single shared agent-proxy helper with rate limiting, timeouts and verified run actors, replacing the eight route variants.
3. Remove the hardcoded `dev.triz.co.in` fallbacks, and require `NEXT_PUBLIC_AI_BASE_URL` in production builds.
4. Persist communication delivery history on the server, and remove the sample-row fallbacks.
5. Add CI that runs `typecheck`, `lint`, `npm test`, `test:edu` and `intelligence:types:check`.
6. Move rate limiting to a shared store (Redis or WAF).
7. Consolidate agent runs on `ai_agent_runs` and retire `.data/agents.json`.
8. Add a `neo4j:drain` job-run ledger and alerting.
