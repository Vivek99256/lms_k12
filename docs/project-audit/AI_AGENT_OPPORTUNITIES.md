# AI and agent opportunities audit

Read-only audit. Frontend `c:\rajesh\lms_k12`, backend `F:\xampp\htdocs\next_lms_erp` (Laravel). Evidence is labelled VERIFIED (file and symbol read) or ASSUMPTION (inferred, not confirmed). No secrets or personal data recorded.

## 1. Existing AI inventory

### 1.1 Architecture in one paragraph
VERIFIED: conversational AI is owned by Laravel's twelve-stage lifecycle; Next.js only translates SSE (`docs/conversational-ai-architecture.md`, `lib/intelligence/ask-adapter.ts`, `lib/intelligence/ask-stream.ts`). The former client-side brain (`conversation.ts`, `planner.ts`, `tools.ts`, `model.ts`, `discovery.ts`) is retired and must not return. Tools are Laravel MCP tools; the agent engine lives in `lib/agents` (frontend) and `app/Agents`, `app/Domain/AI/Agents` (backend).

### 1.2 Component table

| Component | Evidence | What it is | Quality | Gaps |
|---|---|---|---|---|
| AI capability registry | VERIFIED `packages/ai-intelligence-core/src/registry.ts` (`AI_CAPABILITIES`, 13 entries: providers, models, prompts, policies, agents, conversational, knowledge-rag, recommendations, knowledge-graph, evaluation, usage-cost, guardrails, audit) | Single source for AI Hub menu and status; status borrowed from `lib/roadmap/registry.ts`, asserted by `lib/ai/ai-capabilities.test.ts` | Good: typed, tested, honest prose about what is not built | Only 5 `live`, 4 `in-progress`, 4 `coming-soon` (grep of status values). `ai.recommendations` and `ai.evaluation` say "Not built" |
| Conversational core | VERIFIED `packages/conversational-ai-core/src` has only `file-store.ts`, `followup-suggestions.ts` | Thin package. The 507-line `docs/universal-conversational-ai-platform.md` lists `audit.ts`, `context.ts`, `conversation-focus.ts` etc. | Doc and package disagree | VERIFIED: package is far smaller than the doc's layout. Runtime really lives in Laravel `AskController` plus `lib/ai/project-resolver.ts`. Doc should be marked aspirational |
| Project resolver | VERIFIED `lib/ai/project-resolver.ts` (`x-project-id`, registers lms_k12, G2G, Enterprise Brain; unknown id is an error) | Multi-product routing | Good fail-closed design | globalThis registry, no persistence |
| Agent engine (frontend) | VERIFIED `lib/agents/engine.ts` (`runAgent`: tenant-scoped lookup, `authorize(update, agents.<module>)`, `denied` run logged, one tool from allow-list, run written). `lib/agents/types.ts` (Agent, AgentRun carry acting user, never an agent identity) | Allow-list tool agent, manual trigger | Strong audit contract and RBAC inheritance, matches AGENTS.md section 9 | `trigger: 'scheduled'` reserved, not delivered. One tool per run (no multi-step plan). `executors.ts` is 2,139 lines and `registry.ts` 1,863 lines, hand-maintained tool list that duplicates the 135 backend MCP tool files |
| Agent registry catalogue | VERIFIED `lib/agents/registry.ts` (tool keys such as `fees.draft_reminder`, `fees.send_reminders`, `attendance.low_attendance`, `admissions.enquiry_followup`, `students.risk_scan`, `ptm.draft_invitation`, `exam.draft_result_note`, `g2g.draft_growth_note`) | About 30 module tools and many read-only module stubs | Good draft/send split | Many modules have read tools only; no cross-module tool |
| Backend agents | VERIFIED `app/Agents/{Admissions,Attendance,CurriculumPlanning,Engagement,Exam,ExamAssessment,Fees,NewPal,TeachLearn}`; `FeesPredictiveAgent.php`; `app/Domain/AI/Agents/{Agent,AgentRegistry,AgentRunner,AgentManifest}.php`; controllers in `app/Http/Controllers/AI/*AgentController.php` and `agenticAI/*` | Per-module agents plus governed runner | Real, with manifest and runner | Nine modules covered of about 60 menu modules |
| MCP tools | VERIFIED `app/Mcp/Tools` (135 files), `app/Mcp/ToolRegistry.php`, `ConfirmableMcpToolInterface`, `McpConfirmationService` (TTL 10 min, `config/mcp.php`), rate limit 60/user/min, 600/school/min, 20000/school/day | Official Laravel MCP server plus REST shim (sunset 2027-03-01) | Strong: preview/confirm handshake for writes, school-level quotas | Only 12 files reference the confirm interface (grep), versus about 10 clear write tools (send reminders, update enquiry, send parent message, create paper). Read tools dominate. Frontend `lib/ai/mcp-client.ts` is a thin REST-shim client that must migrate before sunset |
| Recommendations | VERIFIED `app/Domain/AI/Recommendations/{Fees,Engagement,ExamAssessment,CurriculumPlanning,Pal}NextBestActionResolver.php`, `RecommendationDrafter.php`, controllers `FeesNextBestActionController`, `FeesPredictiveInsightController`, `FeesGraphRecommendationController`, `FeesCrossModuleInsightController` | Five modules have next-best-action resolvers; Fees also has predictive and graph-reasoning cards | Best-in-class pattern: evidence-backed cards | Registry still says "Recommendation Engine: not built" (shared contract missing). Resolvers are per-module copies, not one scoring contract |
| Governance | VERIFIED `app/Domain/Governance/{GovernanceValidator,GroundedClaims,RecommendVerb,ExplainVerb}.php`, `config/ai_graph_provenance.php` (`enforce => false`), `config/ai_recommendation_audit.php`, tables `ai_evidence`, evidence ledger migrations | Grounded-claim checking against cited evidence rows | Unusually mature | Strict graph-provenance check is warn-only (`enforce=false`), so ungrounded graph claims do not block |
| Provider governor | VERIFIED `app/Domain/AI/Governor/ProviderGovernor.php`, `config/ai.php` (2,333 lines), `ai_api_keys` migration, `Ai*Command` health and queue commands | Central keys, fallback, queue supervisor | Good | `config/ai.php` is very large; model IDs must stay in catalogue |
| Enterprise Brain (frontend) | VERIFIED `app/enterprise-brain/{analytics,automation,capabilities,foundation,governance,ingestion,intelligence-loop,knowledge,settings}`, `lib/brain/api.ts` (`brainFetch`, 888 lines), `docs/enterprise-brain/INTEGRATION_AUDIT.md` | Screens read Laravel `Brain/*IntelligenceController` (33 controllers: Fees, Attendance, Hostel, HR, Library, Transport, PTM, ...) | Broad read coverage; knowledge page states every asset is traced to counted LMS rows and not written by a model | `app/enterprise-brain/knowledge/graph/page.tsx` exists, but it reads Brain data, not the Neo4j ERP graph |
| Knowledge and RAG | VERIFIED registry text; `app/Http/Controllers/AI/KnowledgeRagController.php`; `ContentEmbeddingService` per registry prose | Curriculum-only RAG, plain cosine similarity, no vector DB, answers `ok / insufficient_evidence / model_unavailable` | Honest and grounded | Curriculum documents only; no policies, circulars, SOPs, fee rules. Brute-force cosine will not scale per tenant |
| Knowledge graph (backend) | VERIFIED `app/Services/Graph/*` (`GraphSchema`, `GraphSync`, `GraphOutbox`, `GraphDrain`, `*GraphProjection`), `config/neo4j_graph.php` (156 NODE, 57 EDGE, 194 EXCLUDE table decisions), `app/Services/Neo4jService.php`, `GraphBrowserController` | Live Neo4j projection of the ERP | See sibling file `KNOWLEDGE_GRAPH_PLAN.md` | Product-local; not exposed via MCP |
| Teach-Learn | VERIFIED `app/Agents/TeachLearn/{ContentAgent,ActivityContentAnalysisAgent,CourseCatalogueReaderAgent}`, `TeachLearnCatalogueAgentController`, `app/api/teach-learn/catalogue-agent`, MCP `TeachLearn*Tool`. Memory notes planner and orchestrator in `ai_agent_runs`, advance command not scheduled, about 59 pre-existing backend test failures (memory, not re-verified) | Content-generation agents | Functional | Orchestrator advance command unscheduled (memory, ASSUMPTION still true) |
| PAL / New PAL | VERIFIED `app/Agents/NewPal/NewPalAgent.php`, `PalAgentController`, `PalRecommendationIntelligenceController`, `PalNextBestActionResolver`, `CompoundingRootBlockerDetector`, `CoherenceMapRepository` (Neo4j), `lib/new-pal/pal-agent-client.ts` (`PalAgentState` with interval, heartbeat, flagged learners), MCP `NewPalCoherenceGapsTool`, `NewPalDraftAdaptiveInterventionTool` | Daemon-style agent with heartbeat, coherence-gap graph | Most advanced agent: scheduled, graph-backed, drafts interventions | Daemon state lives per agent, not on the platform Scheduler (AGENTS.md section 7 wants Scheduler) |
| Orchestration, Dev Pilot | VERIFIED `OrchestrationController`, `OrchestrationGoalController`, `DevPilotController`, `AutonomousDev*Controller`, MCP `Orchestration*Tool`, `lib/intelligence/orchestration.ts`, `dev-pilot.ts` | Goal to agent run orchestration | Present | Not tied to ERP module workflows |
| Field assistant | VERIFIED `app/api/ai/field-edit`, `lib/ai/field-edit`, `docs/AI_FIELD_ASSISTANT.md` | Stateless local-model helper | Deliberately isolated | Only local-model path; keep it that way |
| Other | VERIFIED `lib/ai-pipeline`, `app/api/ai-pipeline`, `ModuleAgentPipelineController`, `lib/agents/pipeline-history.ts` | Backend pipelines surfaced as runs | Fine | |

Doc gaps (VERIFIED): AGENTS.md section 3 says agents are defined in the registry as `status: 'live' | 'planned'`, but `CapabilityStatus` is `'live' | 'in-progress' | 'coming-soon'`. AGENTS.md section 6 names `ai_agent_approvals`; the frontend run model in `lib/agents/types.ts` has no approval state at all (statuses `success|failure|denied|running`). VERIFIED: `database/migrations/2026_08_20_000004_create_ai_agent_tables.php` creates only `ai_agents`, `ai_agent_tools`, `ai_agent_runs` (no approvals table there; a repo-wide search for `ai_agent_approvals` timed out, so absence elsewhere is unconfirmed). ASSUMPTION: approval is currently expressed by the MCP preview/confirm handshake, not an agent-level queue. The MCP confirm path is real; the agent-level `gated` policy needs confirmation in `app/Domain/AI/Agents/AgentManifest.php`.

### 1.3 Quality assessment
Strengths: RBAC inheritance with logged denials; tenant-scoped agent lookup; grounded-claims governance; fail-closed project resolution; per-school MCP quotas; honest registry copy.
Weaknesses:
1. Two parallel tool catalogues (frontend `lib/agents/registry.ts` and backend `app/Mcp/ToolRegistry.php`). Drift risk. Improve by generating the frontend catalogue from the MCP `tools/list` response.
2. Agents run one tool per manual press. No multi-step plan, no schedule, no event trigger, despite `lib/event-bus` and `lib/platform/cron.ts` existing.
3. No evaluation harness (registry: "Not built"). Prompt or model changes ship unmeasured.
4. Recommendation logic duplicated per module; no shared scoring contract.
5. Strict graph provenance not enforced.
6. RAG limited to curriculum.
7. `docs/universal-conversational-ai-platform.md` overstates what `packages/conversational-ai-core` contains.

## 2. Prioritisation method
Score = value (1-5) x data readiness (1-5) / risk (1-5). Data readiness is high when a backend MCP tool, resolver or Brain controller already exists. P1 = quick win on existing assets; P2 = needs a new tool or table; P3 = needs graph or new data capture. Approval gate legend: AUTO (read/inform only), DRAFT (agent drafts, human sends), GATED (explicit approval, count-confirmed bulk), BLOCKED (never autonomous).

## 3. Per-module recommendations

Data sources below name real tools or controllers (VERIFIED they exist) and table families (ASSUMPTION unless cited in `config/neo4j_graph.php`, which lists every table with module/domain).

### Fees (P1, most mature)
| Item | Kind | Data source | Gate |
|---|---|---|---|
| Fee reminder drafter (exists: `fees.draft_reminder`); extend to schedule + channel choice | Agent | `FeesPendingService`, `FeesArrearsService`, `FeesReminderService`, MCP `FeesGetPendingTool`, `FeesReminderHistoryTool` | GATED, bulk with count |
| Defaulter risk prediction | Prediction | `FeesPredictiveAgent`, `FeesPredictiveInsightController`, graph `LIABLE_FOR`/`PAID` edges | AUTO to staff, never shown to parents |
| Collection forecast and cash-in dashboard narrative | Decision support | `FeesCollectionReportService`, `FeesPositionService` | AUTO |
| Late-fee waiver recommendation with policy citation | Recommendation | `FeesNextBestActionResolver` | GATED (finance approver) |
| Cross-module: fee default clustered with attendance drop and transport route | Insight | `FeesCrossModuleInsightController`, graph | AUTO, counselling referral GATED |

### Students and Admissions (P1)
| Enquiry follow-up agent (exists `admissions.enquiry_followup`); add lead-score and next-call list | Agent / Prediction | `AdmissionsListEnquiriesTool`, `AdmissionsTodayService`, `app/Domain/Admissions/Risk` | DRAFT for messages, GATED for `AdmissionsUpdateEnquiryTool`, `AdmissionsConfirmTool` |
| Enquiry-to-admission conversion forecast and seat planning | Prediction | enquiry funnel history | AUTO |
| Duplicate-student and incomplete-document detector | Automation | `admission-document` lib, student directory | DRAFT |
| Student 360 risk scan (exists `students.risk_scan`) | Decision support | Student, attendance, results, fees | AUTO, interventions DRAFT |

### Attendance and Staff attendance (P1)
| Low-attendance sweep (exists) with trend and cause grouping | Agent | `AttendanceInsightService`, MCP `AttendanceOverviewTool`, `app/Domain/Attendance/Risk` | DRAFT parent note, GATED send |
| Chronic-absence early warning (rolling 10-day) | Prediction | daily attendance + health visits (`StudentMedicalVisitsTool`) | AUTO to class teacher |
| Staff absence and substitute suggestion | Recommendation | `StaffAttendanceSummaryTool`, `TimetableScheduleTool`, graph `SUBSTITUTED_FOR` | GATED (principal) |

### Exams, Results, Exam assessment (P1-P2)
| Marks anomaly detector (outlier marks, entry errors) | Agent | `ExamsResultsTool`, `ExamsPerformanceTool` | AUTO flag, correction GATED |
| Question paper blueprint check and balanced paper draft | Agent | `ExamAssessmentChapterQuestionPoolTool`, `ExamAssessmentCreateQuestionPaperTool` (confirm tool), `ExamAssessmentNextBestActionResolver` | DRAFT |
| Report-card remark drafter with grounded evidence | Automation | `RemarkTemplate` node, results | DRAFT teacher edits, publish GATED |
| Pass-risk prediction per subject | Prediction | result history, PAL mastery | AUTO |

### LMS, Teach-Learn, Curriculum planning, PAL (P1, strongest graph fit)
| Curriculum pace drift agent | Agent | `CurriculumPlanningLessonPaceTool`, `CurriculumPlanningStatusTool`, `CurriculumPlanningNextBestActionResolver` | AUTO alert, plan changes DRAFT |
| Misconception-driven remediation path | Recommendation | `NewPalCoherenceGapsTool`, `CompoundingRootBlockerDetector`, graph `Misconception`/`Concept`/`Chapter` | DRAFT intervention (`NewPalDraftAdaptiveInterventionTool`) |
| Content coverage and quality gap report | Decision support | `TeachLearnContentModelCoverageTool` | AUTO |
| Student mastery forecast | Prediction | `MASTERS` edges, PAL attempts | AUTO |
| Move PAL daemon schedule onto Platform Scheduler | Automation | `lib/platform`, `PalAgentState` | n/a |

### Homework, Engagement, Interactions, Parent communication, PTM (P1)
| Engagement attention list (exists tools `EngagementStudentsNeedingAttentionTool`) with intervention drafts | Agent | `EngagementNextBestActionResolver`, `EngagementDraftInterventionTool` | DRAFT |
| Homework non-submission pattern agent | Agent | `HomeworkInsightService`, `AssignmentReportService` | AUTO, parent nudge DRAFT |
| PTM scheduling assistant (slot suggestions, no-show prediction) | Recommendation | `PtmMeetingsTool`, `PtmBookingsTool` | DRAFT invitations (exists `ptm.draft_invitation`) |
| Parent message tone and language adapter | Automation | `CommunicationSendParentMessageTool` (confirm) | GATED |

### HR, Payroll, Leave, Talent (P2)
| Leave clash and coverage advisor | Recommendation | `LeaveRequestsTool`, `LeaveSummaryTool`, timetable | AUTO |
| Payroll anomaly check before run (month-over-month deltas) | Agent | `PayrollMonthlyTool`, `PayrollHeadsTool` | AUTO flag, run BLOCKED from autonomy |
| Attrition and workload prediction | Prediction | staff attendance, leave, timetable load | AUTO to HR head only; ASSUMPTION on data quality |
| Recruitment screening (`screenCandidate` route exists, `TalentAcquisitionService.php`) | Agent | applications | DRAFT shortlist, human decides; bias review required |

### Transport, Hostel, Library, Inventory, Petty cash, Visitors, Front desk (P2)
| Route load balancing and unassigned-student finder | Recommendation | `TransportAssignmentsTool`, `TransportRoutesTool` | AUTO |
| Hostel vacancy and allocation matcher | Recommendation | `HostelAvailableRoomsTool`, `HostelOccupancyTool` | GATED allocation |
| Library overdue and acquisition demand | Automation | `LibraryCirculationTool`, `LibraryCatalogueTool` | DRAFT reminders |
| Inventory reorder suggestion and PO draft | Agent | `InventoryItemsTool`, `InventoryRequisitionsTool`, `InventoryPurchaseOrdersTool` | GATED PO |
| Petty-cash anomaly and duplicate-claim detector | Prediction | `PettyCashTransactionsTool` | AUTO |
| Visitor without exit alert, front-desk summary | Automation | `VisitorWithoutExitTool`, `FrontDeskVisitsTool` | AUTO |

### Timetable, Circulars, Complaints, Tasks, Documents, Certificates, Consent (P2)
| Timetable conflict resolver | Recommendation | `TimetableConflictsTool` | GATED publish |
| Complaint triage and SLA-breach alert | Agent | `ComplaintsListTool`, `ComplaintsSummaryTool` | AUTO triage, response DRAFT |
| Overdue-task escalation | Automation | `TasksOverdueTool` | AUTO notify |
| Circular drafting and audience targeting | Agent | `CircularsListTool`, document templates | DRAFT, publish GATED |
| Consent completion chaser | Automation | `ConsentSummaryTool` | DRAFT |

### Platform-wide (P1)
1. Shared recommendation scoring contract (closes registry gap `ai.recommendations`); fold the five NextBestAction resolvers behind it.
2. Agent scheduling and event triggers via `lib/platform/cron.ts` and `lib/event-bus` (AGENTS.md section 7, 15-minute floor).
3. Agent approval queue backed by one table, using the MCP confirm TTL pattern; today approvals are tool-level only (ASSUMPTION, verify `AgentManifest`).
4. Evaluation harness: fixed test sets per capability, gate prompt or model promotion (registry `ai.evaluation`).
5. Generate `lib/agents/registry.ts` tool catalogue from MCP `tools/list` to remove duplication.
6. Turn `ai_graph_provenance.enforce` on after `neo4j:recommendation-audit` shows no regressions (the config's own stated procedure).
7. Extend RAG corpus to policies, circulars, fee rules, SOPs (`ai_sops` table exists, migration `2026_07_17_000001_create_ai_sops_table.php`).
8. Executive weekly briefing: `DashboardBriefingTool`, `AdminBriefings` already exist; schedule and cache per tenant.

## 4. Approval-gate rules (apply to every item above)
- Read, summarise, score: AUTO, but RBAC-inherited and logged.
- Anything that messages a parent or student, changes a record, allocates a seat or room, publishes a result, or moves money: DRAFT or GATED. Bulk sends need a count confirmation (AGENTS.md section 6).
- Payroll execution, fee posting, grade publication, student discipline and admission rejection: BLOCKED from full autonomy.
- Predictions about individuals (defaulter, dropout, attrition) are staff-only, show evidence and confidence, and carry a human-review label. ASSUMPTION: a bias and fairness review is not yet in place.
- Prompt injection: free text such as complaint bodies and enquiry notes passes as data, never into system prompts (AGENTS.md section 9).

## 5. Suggested sequence
1. Platform-wide items 1, 2, 3, 6 (unblock everything else).
2. Fees, Attendance, Admissions, Engagement agents (tools already exist).
3. Exams, Curriculum, PAL graph-backed items.
4. HR, Operations, then Documents/Circulars RAG.
