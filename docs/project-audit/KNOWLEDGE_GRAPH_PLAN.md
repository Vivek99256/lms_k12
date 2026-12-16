# Knowledge graph plan

Read-only audit. Frontend `c:\rajesh\lms_k12`, backend `F:\xampp\htdocs\next_lms_erp`. Labels: VERIFIED (file and symbol read) or ASSUMPTION. No secrets or personal data recorded.

## 1. Headline finding
A knowledge graph already exists. The plan is to expose, govern and extend it, not to build one.

VERIFIED evidence:
- `config/neo4j_graph.php`: registry of every ERP table with a decision. Counts of decisions: 156 NODE, 57 EDGE, 194 EXCLUDE (grep of `'decision' =>`). Header states the "projection laws": L1 uid `"<Label>:<sub_institute_id>:<syear>:<pk>"` is the only MERGE key; L2 every node carries a tenant and no edge crosses tenants; L3 ledgers are edges not nodes; L4 aggregate in SQL before projecting; L7 MariaDB is the source of truth. Also a `hierarchy` block (24 parent-child edges).
- `app/Services/Graph/GraphSchema.php`: whitelist of node labels with key properties (Cypher cannot parameterise labels, so the whitelist closes injection from outbox rows). Labels include Student, StuDetail, Standard, Subject, Chapter, Concept, Curriculum, Unit, Misconception, Lesson, Assessment, Result, Question, Institute, Division, Department, Role, Topic, Staff, Examination, Grade, Book, Route and more.
- Live sync: `GraphSync`, `GraphOutbox`, `GraphDrain`, `ProjectionRegistry`, `StudentGraphProjection`, `StaffGraphProjection`, `ResultGraphProjection`, `EngagementGraphProjection`, `CoherenceGraphProjection`, `TableGraphProjection`; tables `neo4j_sync_queue`, `neo4j_sync_trigger_*` (named in registry prose).
- Relationship types found in `config/neo4j_graph.php` (89 distinct `rel`): ENROLLED_IN, HAS_STANDARD, OFFERS_SUBJECT, HAS_CHAPTER, HAS_CONCEPT, HAS_MISCONCEPTION, HAS_LESSON, HAS_TOPIC, MASTERS, SCORED, HAS_RESULT, ATTENDANCE, LIABLE_FOR, PAID, CLASS_TEACHER_OF, SIBLING_OF, SUBSTITUTED_FOR, BORROWED, ALLOCATED_ROOM, HAS_STOP, SERVES, COMMUNICATION, GAVE_FEEDBACK, REQUIRES_SKILL, HAS_SKILL, PAYROLL_MONTH, PETTY_CASH, PURCHASE_ORDER, among others.
- Consumers: `GraphBrowserController` (explorer, shortest path with tenant from JWT scope, never request body), `KnowledgeGraphSettingsController`, `app/Domain/KnowledgeGraph/{Fees,ExamAssessment,CurriculumPlanning}/*GraphReasoningEngine`, `FeesGraphRecommendationEngine`, `CoherenceMapRepository`, `app/Domain/Ontology/{OntologyRegistry,EntityResolver,EntityDefinition,RelationshipDefinition}` (entity and relationship definitions scoped by `sub_institute_id`).
- Provenance: `config/ai_graph_provenance.php` lists graph-backed classes; `enforce => false` (warnings only).
- Frontend: `lib/intelligence/ai-knowledge-graph-settings.ts` (per-module on/off with precedence institute_module, institute_default, platform_module, platform_default); `app/ai/knowledge-graph/settings`; `app/enterprise-brain/knowledge/graph/page.tsx`; registry entry `ai.knowledge-graph` says the K-12 graph is "large, live", product-specific, and no shared cross-product query endpoint exists.
- Second seeded instance for LMS+PAL: `config/neo4j.php` `targets.lms_pal` (one-time copy command `neo4j:copy-lms-pal`). Application writes are gated by a master switch defaulting false (config text, decision RESIDUAL-WRITERS).

## 2. Entities and relations from the real schema

Grouped by domain. Entity = label in `GraphSchema::LABELS` or a `NODE` decision in `neo4j_graph.php`.

| Domain | Core entities | Key relations (VERIFIED names) |
|---|---|---|
| Organisation | Institute, AcademicYear, AcademicSection, SchoolSection, Standard, Division, Batch, Department, Role | HAS_ACADEMIC_YEAR, HAS_SECTION, HAS_STANDARD, HAS_DIVISION_POOL, HAS_BATCH, HAS_DEPARTMENT, HAS_ROLE |
| People | Student, StuDetail, Staff (is_teacher flag; Teacher label retired per `GraphSchema` note), parents (ASSUMPTION: via SIBLING_OF and student detail) | ENROLLED_IN, CLASS_TEACHER_OF, SIBLING_OF, IN_DEPARTMENT, HAS_SALARY_STRUCTURE |
| Curriculum | Curriculum, Unit, Subject, Chapter, Topic, Concept, Lesson, LearningObjective, LearningOutcome, Content, Misconception, MappingType | HAS_UNIT, HAS_CHAPTER, COVERS_CHAPTER, HAS_TOPIC, HAS_CONCEPT, HAS_LESSON, HAS_CONTENT, HAS_LEARNING_OUTCOME, HAS_MISCONCEPTION, SCOPED_TO, MAPPED_TO |
| Assessment | Assessment, Question, QuestionType, Examination, ExamType, Grade, ExamSchedule, Result, Skillset | SCORED, HAS_RESULT, ASSESSED_BY, REPORTCARD, CO_SCHOLASTIC_GRADE, MASTERS (aggregate to Chapter, decision CONCEPT-LINK) |
| Finance | fee heads and breakoffs, payments, PettyCash, PayrollType, SalaryStructure | LIABLE_FOR (from `fees_breakoff_other`, decision FEES-MODEL), PAID, PAYROLL_MONTH, PETTY_CASH, DEDUCTION |
| Attendance and engagement | attendance and interaction ledgers | ATTENDANCE, BIOMETRIC, ANECDOTAL_NOTES, COMMUNICATION, GAVE_FEEDBACK, EARNED_POINTS (ledgers as edges per L3) |
| Operations | Book, BookCopy, Route, Stop, Vehicle, Hostel rooms, Inventory items, Visitor | BORROWED, HAS_STOP, SERVES, ALLOCATED_ROOM, ALLOCATED_ITEM, REQUISITIONED, PURCHASE_ORDER, QUOTED, INFIRMARY_VISITS |
| Career and talent | Skill, occupation (O*NET sync commands `SyncONetOccupationDetail*`), CounsellingCourse | HAS_SKILL, REQUIRES_SKILL, REQUIRES |
| Governance (SQL, not graph) | `ai_evidence`, evidence ledger, `ai_agent_runs`, `ai_recommendation_audit` | ASSUMPTION: should become `Evidence`, `Recommendation`, `AgentRun` nodes (see section 4) |

Gaps (VERIFIED by absence in this scan, ASSUMPTION on importance): no Policy, SOP, Circular, Decision or Intervention entities as first-class nodes, though `ai_sops` and circular tables exist in SQL. No explicit Guardian entity was confirmed in the label list.

## 3. Knowledge graph vs context graph vs Graph RAG

| Approach | What it answers | Fit here | Verdict |
|---|---|---|---|
| Knowledge graph (ERP projection) | Stable structure: who is enrolled where, what prerequisite concepts exist, who owes what | Already built and synced; strongest for PAL coherence, Fees risk grouping, curriculum prerequisites | KEEP and expose. This is the system of record for relationships |
| Context graph (decisions, evidence, interventions, outcomes over time) | Why was this done, who approved, did it work, what precedent applies | Partly exists as SQL: `ai_evidence`, evidence ledger, `ai_agent_runs`, `ai_recommendation_audit`, `app/Domain/AI/{Cases,Decisions,Outcomes,Signals,Evidence,Explanations}`; Enterprise Brain "knowledge assets keyed by root-cause family" (`app/enterprise-brain/knowledge/page.tsx`) | BUILD on top. Project agent runs, approvals, outcomes as nodes linked to the KG entities they touched. This is what turns agents from one-shot to learning |
| Graph RAG | Natural-language answers that combine graph neighbourhood plus document passages | Today RAG is curriculum-only cosine (`KnowledgeRagController`, `ContentEmbeddingService`). Graph supplies neighbourhood expansion that cosine lacks | ADD, scoped: retrieve passages, then expand through Chapter, Concept, Misconception, Standard, Student cohort edges; answer with citations; keep `insufficient_evidence` behaviour |

Recommendation: three layers, one store family. KG for structure, context graph for decisions and outcomes, Graph RAG as the retrieval method for assistant answers. Do not build a second graph engine; reuse Neo4j and the Laravel projection pipeline.

## 4. Design

### 4.1 Layers
1. Projection layer (exists): MariaDB to Neo4j via outbox and drain (`GraphOutbox`, `GraphDrain`).
2. Ontology layer (exists, extend): `OntologyRegistry` entity and relationship definitions, per-institute overrides. Use it as the contract that MCP graph tools and agents read, rather than letting tools write raw Cypher.
3. Context layer (new): nodes `AgentRun`, `Recommendation`, `Evidence`, `Approval`, `Intervention`, `Outcome`, linked by `PROPOSED_BY`, `EVIDENCED_BY`, `APPROVED_BY`, `ACTED_ON`, `RESULTED_IN`, `ABOUT` (to Student, Chapter, Standard...). Source rows come from existing SQL tables; follow law L7 (SQL stays the source of truth) and L3 (ledger-like records as edges where high volume).
4. Retrieval layer (extend): graph-expanded RAG over a broadened corpus (policies, circulars, `ai_sops`, fee rules) in addition to curriculum.
5. Tool layer (new): a small, fixed set of read-only MCP graph tools.

### 4.2 MCP integration design
VERIFIED base: `app/Mcp/ToolRegistry`, `AbstractMcpTool` (institute-scoped context, role gate, preview/confirm), `config/mcp.php` quotas, JSON-RPC at `api/mcp` plus REST shim (sunset 2027-03-01), frontend `lib/ai/mcp-client.ts`. Backend-only invocation per AGENTS.md section 5.

Proposed tools (names follow existing `domain_verb` style):
- `graph_entity_get` (entity key from `OntologyRegistry`, id) returns node plus typed neighbours up to depth 2.
- `graph_neighbours` (entity, relation allow-list, limit) bounded fan-out.
- `graph_path` (wraps the `GraphBrowserController::path` logic, tenant from scope).
- `graph_cohort_summary` (Standard/Division, metric family) aggregated; never returns row-level PII unless the caller's RBAC permits.
- `graph_explain_recommendation` (recommendation id) returns evidence chain from the context layer.
- `graph_context_search` (text, entity filter) graph-expanded retrieval.

Rules:
- Read-only. No `graph_write` tool; writes happen only through the existing projection pipeline.
- Cypher is built server-side from templates and the `GraphSchema` label whitelist. Tools never accept Cypher or label strings from the model.
- Each tool declares a risk class and required permission like existing tools; student-level results require the same menu right as the SQL-backed tool for that module.
- Depth, fan-out and row caps enforced in the tool; counted against `school_per_minute` and `school_per_day`.
- Results carry node uids and `source_service` so `GroundedClaims` can verify citations; flip `ai_graph_provenance.enforce` once clean.
- Register capability in `packages/ai-intelligence-core/src/registry.ts` (`ai.knowledge-graph`), and mirror in `lib/agents/registry.ts` only via generated catalogue.
- External MCP clients (Claude Desktop, G2G, Enterprise Brain) use the official JSON-RPC endpoint with a service token resolved through `lib/ai/project-resolver.ts` (kind external); the REST shim must not be the integration surface.

### 4.3 Tenant isolation
VERIFIED controls:
- uid convention embeds tenant (`<Label>:<sub_institute_id>:<syear>:<pk>`); law L2 forbids cross-tenant edges; `neo4j:verify` exempts only declared-global labels (`MappingType`, `Misconception`, reference data with tenant 0 and `scope='global'`).
- `GraphBrowserController::path` takes tenant from JWT-derived scope, never from request body (comment at line 508) and rejects cross-tenant or out-of-scope-student nodes on a path (comment near line 546).
- Reasoning engines take `int $tenant` parameters (`FeesGraphReasoningEngine::reasoningFor`).
- `OntologyRegistry` filters by `subInstituteId`.

Risks and required hardening (ASSUMPTION unless stated):
1. Single Neo4j database holds all tenants (VERIFIED by uid scheme; separate database per tenant is not used). A missing tenant predicate in any Cypher leaks across schools. `Neo4jService` has no tenant reference (VERIFIED: no match for "tenant" or "sub_institute"), so every caller must supply it. Mitigation: route all new reads through one repository base class that injects `{tenant: $tenant}` on every MATCH and refuses queries without it; add a test that runs each template against two tenants and asserts disjoint results.
2. Global labels (Misconception, MappingType, reference data) are shared; keep them read-only and free of tenant-specific properties.
3. Embeddings and RAG index must be keyed by tenant; no shared vector namespace.
4. Context-layer nodes (`AgentRun`, `Evidence`) must carry tenant and acting user id, and respect RBAC at read time, not only at write.
5. Student-level visibility: parents, students and teachers see only in-scope students. The existing path check shows the pattern; reuse it for every neighbour tool.
6. Audit every graph tool call into `McpAuditService` (VERIFIED service exists in `app/Services/Mcp`).
7. Consider the separate `lms_pal` instance (`config/neo4j.php` targets) as a precedent for isolating very large tenants later.

## 5. Building on Enterprise Brain
VERIFIED: Enterprise Brain screens already render organisational memory, deliberation, evidence, executions and signals via `lib/brain/api.ts` against `Brain/*Controller`. `docs/enterprise-brain/INTEGRATION_AUDIT.md` records that the reference `hpbrain_*` schema (105 tables) was studied read-only and that K-12 AI routes target a different API family.
Plan:
- Treat Enterprise Brain's evidence, case, decision and execution concepts as the template for the context layer (`app/Domain/AI/{Cases,Decisions,Evidence,Outcomes,Signals}` already mirror it).
- Replace the Brain "graph" page data source with the ERP Neo4j graph through the `GraphBrowserController` plus new MCP tools, so one explorer serves both.
- Reuse `knowledge assets keyed by root-cause family` as graph nodes (`RootCause` linked to incidents and remedies).
- Keep G2G, K-12 and Brain on one ontology via the "documented shared vocabulary" the registry mentions; ship it as data in `OntologyRegistry`, not a document.

## 6. Phased plan

| Phase | Scope | Exit criteria |
|---|---|---|
| 0 Safety (1-2 wks) | Tenant-injecting repository base; two-tenant leakage test for every existing Cypher in `Neo4jService`, `GraphBrowserController`, `CoherenceMapRepository`, reasoning engines; run `neo4j:verify`; run `neo4j:recommendation-audit` | Zero cross-tenant rows; baseline audit report |
| 1 Expose (2-3 wks) | Read-only MCP tools `graph_entity_get`, `graph_neighbours`, `graph_path`, `graph_cohort_summary` with role gates, caps, audit; list in `ai.knowledge-graph` capability; migrate `lib/ai/mcp-client.ts` to JSON-RPC | Agents and chatbot can query graph under RBAC; quotas hold |
| 2 Context layer (3-4 wks) | Project `AgentRun`, `Recommendation`, `Evidence`, `Approval`, `Outcome` as nodes via the existing outbox; `graph_explain_recommendation`; enable `ai_graph_provenance.enforce` | Every recommendation shows its evidence chain; no ungrounded graph claim passes |
| 3 Graph RAG (3-4 wks) | Add policies, circulars, `ai_sops`, fee rules to corpus; tenant-keyed embeddings; graph expansion step; evaluation set per `ai.evaluation` | Answer accuracy measured before and after; `insufficient_evidence` preserved |
| 4 Agent use (ongoing) | Agents from `AI_AGENT_OPPORTUNITIES.md` consume graph tools (Fees defaulter clustering, PAL remediation, staff substitute, transport balancing) | Agent runs link to outcomes; precedent lookup live |
| 5 Federation | Shared ontology across K-12, G2G, Enterprise Brain; cross-product person view only with explicit consent and mapping table | Cross-product query path with tenant and consent checks |

## 7. Risks and open questions
- ASSUMPTION: graph freshness depends on the drain worker; `config/neo4j.php` says application writes are off by default during rebuild. Confirm the drain is scheduled in production before agents rely on live edges.
- Data quality of edges (ledgers as edges, aggregates recomputed by `neo4j:refresh-aggregates`) means some metrics are stale between refreshes. Show an as-of timestamp.
- Registry says no shared cross-product endpoint exists; Phase 5 needs a person-identity mapping and legal review of cross-product personal data (ASSUMPTION).
- Neo4j credentials live in backend env only. Never expose a graph URL or driver to the Next.js app (CLAUDE.md sections 3.1, 5).
- The frontend `lib/agents/store.ts` persists runs (mapping rows to `input`, `output`, tools JSON); memory file says JSON-file adapter. Confirm which adapter is active before projecting runs to the graph (ASSUMPTION).
