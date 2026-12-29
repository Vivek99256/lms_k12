# Scholar Insight — Product Overview

Last updated: 2026-11-04  
**Product:** Scholar Insight  
**Scope:** Enterprise Brain, Central AI Infrastructure & Institutional Analytics

---

## 1. Executive Summary

**Scholar Insight** serves as the cognitive intelligence and governance engine for Scholar Suite. It hosts the **Enterprise Brain**, a centralized deliberation and orchestration system that powers Agentic AI, knowledge graph reasoning, dynamic multi-dimensional reporting, and cross-module automated audits.

Insight ensures that AI deployments remain strictly audited, cost-controlled, and grounded in institutional reality.

---

## 2. Key Modules & Sub-systems

| Module | Purpose | Key Routes | Key Entities & Capabilities |
|---|---|---|---|
| **Enterprise Brain** | Cross-platform orchestration plane connecting operational database records to institutional AI knowledge graphs. | `/enterprise-brain` (sub-areas: analytics, automation, capabilities, foundation, governance, ingestion, intelligence-loop, knowledge, settings), `/ai/knowledge-graph` | Neo4j graph (fed by `neo4j_sync_*` triggers), `ai_ontology_views`, `kg_module_settings` |
| **Agentic AI & Automations** | Module-specific agent pipelines with quality gates, approval queues and run history. | `/ai/agents`, Module AI Stack → Automations, `/ai/orchestration`, `/ai/dev-pilot`, `/ai-journey` | `ai_agents`, `ai_agent_tools`, `ai_agent_runs`, `*_agent_state` |
| **AI Administration & Governance** | Central model catalogue, API key isolation, system prompts, guardrails, policies and usage cost across providers (Gemini, OpenRouter, DeepSeek, Anthropic). | `/ai/models`, `/ai/providers`, `/ai/guardrails`, `/ai/policies`, `/ai/usage-cost`, `/ai/prompts`, `/ai/audit`, `/ai/evaluation` (capability pages served by `app/ai/[capability]` from the registry in `packages/ai-intelligence-core/src/registry.ts`) | `ai_api_keys`, `ai_models`, `ai_module_model_bindings`, `ai_policies`, `ai_usage_events`, `ai_audit_logs` |
| **Recommendations & Analytics** | Recommendation intelligence per module, AI-generated reports, module dashboards with insight feeds. | `/ai/recommendations`, `/ai-reports/[id]`, `<module>/recommendation`, module dashboards | `ai_recommendations`, `ai_signals`, `ai_cases`, `ai_generated_reports` |

> **Corrected in v1.0.1.** The v1.0.0 table above listed routes (`/ai/module-approval-queue`, `/reports/dashboard`, `/enterprise-brain/graph`, and `/ai-reports` without an id) and tables (`brain_knowledge_nodes`, `brain_entity_relations`, `ai_agent_approvals`, `agent_control_cards`, `ai_model_registry`, `ai_token_budgets`, `institutional_kpis`, `predictive_scorecards`) that do not exist in the repository or the backend migrations. See [Version comparison](/docs/1.0.1/version-comparison).

---

## 3. Human-in-the-Loop Approval Queue

Every agent action that affects persistent database records follows a **supervised** or **gated** workflow:
- The agent formulates a proposal (e.g., "Dispatch WhatsApp reminders to 42 fee defaulters").
- The action enters a pending queue: the module's AI Stack → Automations card (for example `queue-approve` / `approve-delivery` actions on the fees and pipeline agents) or the orchestration console queue at `/ai/orchestration`. *(Corrected in v1.0.1; v1.0.0 named `/ai/module-approval-queue`, which does not exist.)*
- An authorized staff member reviews the target records and approves or rejects the execution.
- Executed actions write immutable audit rows to `platform_audit_log`.

