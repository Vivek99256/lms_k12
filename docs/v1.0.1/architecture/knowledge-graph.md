---
title: Centralized knowledge graph
description: Neo4j-backed knowledge graph explorer, per-module graphs, KG settings, sync pipeline and graph-driven recommendations (v1.0.1).
---

# Centralized knowledge graph

Last updated: 2026-12-14
Applies to: frontend `ec076cd7`

> **New in v1.0.1.** v1.0.0 described an "Enterprise Brain" graph conceptually. v1.0.1 documents the explorer that is now implemented.

## 1. Summary for non-technical readers

School data (classes, staff, fees, attendance, admissions, workflows) is copied from the main database into a graph database (Neo4j). Administrators can browse it in a "Neo4j-Browser-style" explorer:
- Pick a module.
- See how records connect.
- Search for a record.
- Find the path between two records.

Each module also has its own **Knowledge Graph** tab. Fees and PAL recommendations use the graph to explain *why* something is recommended. The graph is read-only from the app.

## 2. Architecture

```mermaid
flowchart LR
  subgraph MySQL
    T[(Operational tables)] -- "neo4j_sync_* triggers" --> SL[(sync_log outbox)]
    SL --> RQ[(neo4j_sync_queue<br/>relationships)]
  end
  SL -- "neo4j:drain every minute<br/>graph_synced_at watermark" --> N[(Neo4j)]
  RQ --> N
  N --> B["Laravel GraphBrowserController<br/>/api/ai/knowledge-graph/browser/*"]
  N --> W["/api/ai/workspace/module-views, ontology-views, expand"]
  N --> R["Recommendation controllers<br/>fees, pal (coherence map)"]
  B --> CE["CentralizedKnowledgeGraphExplorer<br/>/ai/knowledge-graph"]
  W --> MK["ModuleKnowledgeGraph<br/>per-module tab"]
  R --> REC["Fees / PAL recommendation screens"]
  ST["/api/ai/workspace/graph-sync-status<br/>(MySQL only)"] --> GS["GraphSyncStatus badge (30s poll)"]
```

The sync mechanism above (outbox `sync_log`, `neo4j_sync_queue`, the `neo4j:drain` command) is as described in `lib/event-bus/sources.ts`. The triggers are listed in [Data model changes](/docs/1.0.1/architecture/data-model-changes).

## 3. Frontend components

| Component | Path | Role |
|---|---|---|
| Graph kit | `app/_components/graph/*` (17 files) | `GraphCanvas`, `GraphBubbleCanvas` (force simulation), `GraphDetailPanel`, `GraphModuleTree`, `GraphPathFinder`, `GraphSearchBar`, `GraphSyncStatus`; mappers in `graph-query-mapper.ts`; model types `KgNodeInput`, `KgEdgeInput`, `KgHop` |
| Central explorer | `app/ai/_components/CentralizedKnowledgeGraphExplorer.tsx` | Three panels (tree, canvas, detail) plus search and path finder. Mounted at `/ai/knowledge-graph` and in the Organization Management "Knowledge Graph" tab |
| Module graph | `app/_components/ModuleKnowledgeGraph.tsx` | A scoped view for each module, with expand/collapse, category filter and fullscreen. `teach_learn` also renders `CurriculumStructureView` |
| Org graph | `app/organization-management/knowledge-graph/*` | SVG physics graph of school, roles, departments and staff (`/api/organization-management/knowledge-graph`) |
| KG settings | `app/ai/knowledge-graph/settings/page.tsx`, `lib/intelligence/ai-knowledge-graph-settings.ts` | Enable or disable the graph per module |

## 4. API reference (Laravel, called from the browser)

| Endpoint | Purpose |
|---|---|
| `GET /api/ai/knowledge-graph/browser/erp-modules` | Module list for the tree (labels from `tblmenumaster`) |
| `GET …/erp-modules/{id}/submodules`, `…/erp-modules/{id}/graph`, `…/erp-submodules/{id}/graph` | Scoped subgraphs |
| `GET …/browser/search`, `…/browser/path`, `…/browser/node/{label}/{recordId}` | Search, shortest path, node detail |
| `GET …/browser/organization/staff-graph` | Staff graph |
| `POST /api/ai/workspace/module-views`, `/ontology-views/{viewKey}`, `/nodes/{entity}/{id}/expand` | Module graph data |
| `GET/POST/DELETE /api/ai/knowledge-graph/settings` (+ `/resolved`, `/tree`, `/live-inventory`) | KG settings; admin writes are checked server-side by `AdministratorCheck` |
| `POST /api/ai/workspace/graph-sync-status` | Sync health: idle, draining or attention, plus pending and failed counts |

**Settings precedence**, highest first: `institute_module`, `institute_default`, `platform_module`, `platform_default`, then the built-in default (enabled). The settings are stored in `kg_module_settings` and `kg_explorer_tree_settings`.

## 5. Graph-driven recommendations

| Consumer | Endpoint | Notes |
|---|---|---|
| Fees recommendation | `GET /api/ai/knowledge-graph/fees/recommendations` | Graph-only; no SQL fallback |
| Fees intelligence | `/api/ai/fees/recommendation-intelligence`, `/api/platform/workflow/fees-intelligence/{arrears, graph-signals, families/{id}}` | Arrears ranking, family groups, concessions |
| PAL recommendation | `/api/ai/pal/recommendation-intelligence` | Neo4j coherence map combined with SQL predictive signals |
| Teacher insights | `InterventionSignalsCard` → `CoherenceRiskAgent` | Root-blocker concepts. View-only for teachers, because approve/reject is admin-only |

## 6. Known gaps

| ID | Gap |
|---|---|
| KG-1 | KG settings fail open: if the resolved-settings call fails, the tab is shown |
| KG-2 | The Organization Management KG tab has two candidate renderers (central explorer and `OrgKnowledgeGraph`); which one wins is not verified, and a file comment about `@xyflow/react` is stale |
| KG-3 | No job-run ledger for `neo4j:drain`, so completion of the last drain cannot be audited. `hpbrain_*` event tables exist with no producers |
| KG-4 | `InterventionSignalsCard` must receive `student_ids`, or it sweeps the whole tenant |
| KG-5 | Module graphs depend on backend `ai_ontology_views` coverage; unmapped submodules show "not mapped" |
