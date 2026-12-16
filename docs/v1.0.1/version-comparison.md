---
title: Version comparison (v1.0.0 vs v1.0.1)
description: What changed between documentation release 1.0.0 and 1.0.1, and why.
---

# Version comparison: v1.0.0 vs v1.0.1

Last updated: 2026-12-14

## 1. At a glance

| | v1.0.0 | v1.0.1 |
|---|---|---|
| Published | 2026-11-04 | 2026-12-14 |
| Source commit (frontend / backend) | `8fe500dc` / `86261072` | `ec076cd7` / `a5f9c824e` |
| Folder | `docs/v1/` | `docs/v1.0.1/` |
| URL | `/docs/1.0.0` (alias `/docs/v1`) | `/docs/1.0.1` (latest; `/docs` redirects here) |
| Markdown pages | 201 | 212 |
| Organisation | Product → module → feature | Same, plus an **Architecture** section, release notes, gap analysis and validation report |
| Diagrams | None rendered | Mermaid diagrams (flowcharts, sequence, ER, state, quadrant) rendered in the portal |
| Status labelling | Not distinguished | Every new item is labelled implemented, partial, experimental or proposed |

v1.0.0 is unchanged and stays available. v1.0.1 started as a copy of it and was then updated.

## 2. Pages added in v1.0.1

| Page | Purpose |
|---|---|
| [Architecture overview](/docs/1.0.1/architecture) | High-level architecture, stack, repository layout |
| [AI agents and orchestration](/docs/1.0.1/architecture/ai-orchestration) | New in code since v1.0.0 |
| [Knowledge graph](/docs/1.0.1/architecture/knowledge-graph) | New in code since v1.0.0 |
| [Content engines](/docs/1.0.1/architecture/content-engines) | New in code since v1.0.0 |
| [Learning, dashboards and operations](/docs/1.0.1/architecture/learning-and-operations) | Module changes since v1.0.0 |
| [Data model changes](/docs/1.0.1/architecture/data-model-changes) | About 150 new backend migrations |
| [Security and infrastructure](/docs/1.0.1/architecture/security-and-infrastructure) | Auth flow, guards, deployment, findings |
| [Release notes](/docs/1.0.1/release-notes) | Change log |
| [Gap analysis](/docs/1.0.1/gap-analysis) | Consolidated findings and recommendations |
| [Validation report](/docs/1.0.1/validation-report) | How this release was checked |
| This page | Version comparison |

## 3. Pages changed in v1.0.1

| Page | Change | Reason |
|---|---|---|
| [README](/docs/1.0.1) | New version header and links to the new sections | Navigation |
| [Insight overview](/docs/1.0.1/insight) | Module table rewritten | **Correction.** v1.0.0 listed 4 routes and 8 tables that do not exist in the code or migrations |
| All pages | Internal links `/docs/1.0.0/…` → `/docs/1.0.1/…` | Links stay within the version being read |

## 4. Corrections to v1.0.0 content

| v1.0.0 statement | Actual implementation |
|---|---|
| Insight routes `/ai/module-approval-queue`, `/reports/dashboard`, `/enterprise-brain/graph`, `/ai-reports` (index) | Not present. `/ai/module-approval-queue` is not a registered capability slug, so `app/ai/[capability]` shows "unknown capability". Approvals happen in module AI Stack → Automations and `/ai/orchestration`; the graph is at `/ai/knowledge-graph`; reports are at `/ai-reports/[id]`. (`/ai/agents` **is** valid: it is the `agents` capability page.) |
| Tables `brain_knowledge_nodes`, `brain_entity_relations` | Not present. The graph lives in Neo4j, fed by `neo4j_sync_*` triggers |
| Tables `ai_agent_approvals`, `agent_control_cards` | Not present. Agents use `ai_agents`, `ai_agent_tools`, `ai_agent_runs`, and per-module `*_agent_state` |
| Tables `ai_model_registry`, `ai_token_budgets` | Not present. Models use `ai_models` and `ai_module_model_bindings`; usage is in `ai_usage_events` |
| Tables `institutional_kpis`, `predictive_scorecards` | Not present. Dashboards use `dashboard_kpi_snapshots`; signals are in `ai_signals` and `ai_recommendations` |
| Providers "Gemini, Claude, OpenAI" | `config/ai.php` providers are gemini, openrouter, deepseek and anthropic |

**Not corrected in this release.** v1.0.0 cites 578 frontend-style paths, and 181 of them do not resolve to a page in `app/`. Most are Laravel endpoints written without an `/api` prefix, or in-page tab views written as routes. These pages are carried into v1.0.1 unchanged and are listed in the [validation report](/docs/1.0.1/validation-report#appendix-a-unresolved-paths-inherited-from-v100) for follow-up.

## 5. Portal (framework) changes

| Change | Files |
|---|---|
| Versions are registered in one list, each with its own folder (`dir`), status, release date and source commit | `lib/docs/docs-types.ts` |
| Only registered versions resolve; slug path traversal is rejected | `lib/docs/docs-service.ts` |
| Search validates the version; defaults to latest; no error echo | `app/api/docs/search/route.ts` |
| Releases page shows a per-version badge and release-notes link | `app/docs/releases/page.tsx` |
| Mermaid fenced blocks are rendered lazily (`securityLevel: "strict"`) | `components/docs/DocViewer.tsx` |
| File tracing covers nested doc routes (`/docs/**`) | `next.config.ts` |

**To publish a future version:**
1. Copy the latest folder to `docs/<dir>`.
2. Add an entry at the top of `AVAILABLE_VERSIONS`.
3. Move `isLatest` and `status: "latest"` to the new entry.
