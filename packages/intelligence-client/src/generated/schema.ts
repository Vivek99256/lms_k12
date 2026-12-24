/**
 * GENERATED FILE — do not edit by hand.
 * Source: packages/intelligence-client/openapi.yaml
 * Regenerate with: npm run intelligence:types
 */

export interface paths {
    "/recommend": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Get recommendations for a subject
         * @description Returns the best next action for the `module` named in the envelope. Backed by the same
         *     next-best-action resolver the module's own screen uses; the gateway ranks and words nothing.
         *     Recommendations that need human approval are returned with `requires_approval: true`
         *     and stay in the existing approval queue.
         *
         *     Live modules: `fees`, `pal`, `exam_assessment`, `curriculum_planning`, `engagement`. Any other
         *     module answers 422 and lists these. `task_type` must be `next_best_action`. Each call returns at
         *     most one recommendation, because the resolvers rank a single pick; `input.limit` is validated
         *     but cannot return more. When there is nothing to recommend the answer is 200 with
         *     `result.available: false`, the reason, and an empty list. Student accounts are refused (403).
         *
         *     Hosts: the G2G gateway answers this endpoint from the recommendations G2G's own engine has already stored
         *     and that await a decision (status open or pending), most confident first, up to `input.limit` of them
         *     (default 10, at most 50). `module` is informational. `input.subject` and `input.filters` are refused (422):
         *     G2G's recommendations belong to the organisation, not to one subject. Each item carries its title as `action`,
         *     `priority` (its rank), `confidence`, `status`, `category` and `requires_approval: true`; the description, impact,
         *     cost and risk prose are never returned. The service account needs `view` on `/ai/recommendations`, and
         *     deciding stays in G2G's existing approval queue.
         */
        post: operations["recommend"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/generate": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Generate text, questions or summaries
         * @description Two input modes, chosen by `input.mode`.
         *
         *     * `template` renders a managed AI template and generates from it. Backed by the
         *       generation service and its template, policy and review rules.
         *     * `completion` sends chat messages to the providers configured for the module.
         *
         *     Every call goes through model management, so provider choice, fallback, cost and
         *     usage logging happen in one place. Set `options.async` for long generations to receive
         *     a job instead of waiting.
         *
         *     **Availability.** `completion` and `template` are live. `options.async` is in the contract but answers
         *     `422 validation_failed` until the job phase ships; `Idempotency-Key` is accepted and ignored until then.
         *
         *     **Template mode** runs the same governed path as the product's own screens. The school's AI policy is
         *     checked (403 with the policy's own message when it blocks), required variables are checked (422, one error
         *     per variable), the template's prompt-safety, grounding, output-format and safety rules apply, and a row is
         *     written for provenance. Content that fails the output checks is never returned (502). Image templates
         *     answer 422 for now. The result carries `output_id` and `needs_review`; recording the human review is not
         *     part of this API yet.
         *
         *     **Routing.** In completion mode the capability is `input.capability` if given, else the one the envelope's
         *     `task_type` maps to (the table `GET /models` uses), else `generative_ai`. Template mode takes its capability
         *     from the template, so `task_type` does not route it.
         *
         *     The envelope's `module` is the calling product module (`fees`, `competency`), and lets a module that
         *     chose its own model on its own AI Stack get it. The AI capability that picks the providers is
         *     `input.capability` and defaults to `generative_ai`.
         */
        post: operations["generate"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/graph/query": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Traverse the knowledge graph from an entity
         * @description A bounded, read-only traversal that starts at one entity. The caller names an entity,
         *     optional relations and a depth. Raw graph-query text is never accepted, and any field not listed
         *     is refused. Results are limited to the tenant in the token; every hop is filtered again.
         *     Not available to student accounts.
         *
         *     `data.result` is `{found, start, nodes, edges, truncated}`. A start record that does not exist, or
         *     is outside the caller's scope, answers `200` with `found: false` (the two cannot be told apart).
         *     Nodes are `{entity, id, label, attributes, via, depth}`; edges are `{id, from, to, relation, provenance}`
         *     where `from` and `to` are `entity:id`. `confidence` is always `null` — a deterministic walk is not a
         *     probabilistic claim. `data.result.edges[].id`/`.provenance` were added 2026-12 (Universal Graph
         *     Intelligence API) as an additive widening — previously computed internally but not returned;
         *     existing callers reading only `from`/`to`/`relation` are unaffected.
         *     Some entities are only reachable when the token carries a `client_id`; without it they return nothing.
         */
        post: operations["graphQuery"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/graph/search": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Search the knowledge graph by free text
         * @description Added 2026-12 (Universal Graph Intelligence API) alongside `entity.resolve` and
         *     `evidence.retrieve` — one contract for 5 capabilities (`graph.search`, `graph.traverse`
         *     [= this gateway's existing `/graph/query`], `entity.resolve`, `evidence.retrieve`,
         *     `recommend`) shared across K-12, G2G and EB, each implementing it against its own
         *     existing engines (see `mapping.md`). Not available to student accounts — search reaches
         *     named records.
         *
         *     `data.result` is `{term, hits, truncated}`. A hit is `{node: {entity, id}, label, relevance,
         *     explanation}`. `confidence` (top-level) and `relevance` (per hit) are always `null` — this
         *     engine does substring matching, not ranked scoring; no score is invented. `truncated` is
         *     `true` only when the result count reached `input.limit` (more may exist).
         *
         *     **Hosts.** G2G answers the same contract from its own copy of this search engine
         *     (`GraphModuleBrowser`, `GET /api/ai/v1/graph/search`, query-string `q`/`labels[]`/`limit` —
         *     a different transport and field names, same response shape). EB answers it from
         *     `GraphQueryPort::search()` (`POST /api/v1/graph-intelligence/{tenantId}/search`, reachable
         *     cross-product via a K-12/G2G service JWT). See each product's own mapping doc.
         */
        post: operations["graphSearch"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/entity/resolve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Resolve a named candidate to a canonical cross-product entity
         * @description Added 2026-12 (Universal Graph Intelligence API). K-12 has no live local
         *     entity-resolution engine (its own `App\Domain\Graph\Enrichment\*` is `@deprecated` dead
         *     code) — this gateway is a thin cross-product proxy to Enterprise Brain's real resolver
         *     (`EntityResolver`/`ConfidenceScorer`), called server-to-server via a short-lived service
         *     JWT (`App\Support\CrossProductJwt`, never a client-supplied credential). `confidence` here
         *     is a REAL number (EB's own `ConfidenceScorer` score), unlike `graph.search`/`graph.traverse`
         *     above — entity resolution genuinely is a probabilistic claim.
         *
         *     `data.result` is `{status, matched, candidates}`. `status` is EB's own enum
         *     (`matched_existing`, `merged_duplicate`, `ambiguous_match`, `new_entity`) — passed through
         *     verbatim, never force-fitted into a smaller set. `matched`/each candidate is
         *     `{node: {entity, id}, confidence, explanation, provenance}` — `provenance` is honestly
         *     `null` today (EB's candidate source, the Neo4j sync outbox, keeps no original provenance
         *     for an already-projected node). If EB cannot be reached, `data.result.status` is
         *     `"unavailable"` with an explanation — never a fabricated match.
         *
         *     **Hosts.** G2G answers the same contract via its own `EbGraphQueryClient`
         *     (`POST /api/ai/v1/entities/resolve`). EB answers it directly
         *     (`POST /api/v1/graph-intelligence/{tenantId}/entities/resolve`, gated `permission:update`
         *     since it persists a resolution decision).
         */
        post: operations["entityResolve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/evidence/retrieve": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Retrieve subject-scoped structured evidence
         * @description Added 2026-12 (Universal Graph Intelligence API). Subject-scoped structured evidence
         *     from `ai_evidence` (native `confidence`/provenance columns) — deliberately NOT the
         *     RAG/document-chunk evidence contract behind this product's own `/ask`-style endpoint,
         *     which stays exactly where it is and is out of this contract. Not available to student
         *     accounts — evidence names real students, staff and their results.
         *
         *     `data.result` is `{subject, items, count}`. An item is `{id, kind, summary, confidence,
         *     verified, is_generated, observed_at, provenance: {source_type, source_table,
         *     source_service}, explanation}`. `confidence` is a real number (or `null` when the store
         *     has none for that row) — never fabricated.
         *
         *     **Hosts.** G2G's backing table (`competency_evidence`) has NO native confidence column —
         *     its `GET /api/ai/v1/evidence` always returns `confidence: null` and surfaces the real
         *     `verification` status in `explanation` instead; a known, documented gap, not papered over.
         *     EB answers from `hpbrain_evidence` (also a native `confidence`/`provenance json` column),
         *     `POST /api/v1/graph-intelligence/{tenantId}/evidence`.
         */
        post: operations["evidenceRetrieve"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/graph/reason": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Run pattern/root-cause/future-risk detectors for one subject
         * @description The 6th Universal Graph Intelligence API capability. Runs a fixed set of
         *     `SignalDetector` implementations LIVE for one subject (a student or this
         *     institute) and returns their findings — never persists to `ai_signals`/
         *     `ai_cases`, so every finding is `governed: false, persisted: false`: a live
         *     read, not a stored recommendation. Not available to student accounts — it
         *     reaches named students' own records.
         *
         *     Tenant/teacher isolation is enforced before any detector runs: a `student`
         *     subject outside the caller's assigned classes, or a `sub_institute` subject
         *     that is not the caller's own tenant, both come back as
         *     `{findings: [], restricted: true, reason: "..."}` rather than a 403 — the
         *     caller made a well-formed request, it is just scoped to nothing they may see.
         *
         *     `data.result` is `{subject, findings, restricted, reason}`. A finding is
         *     `{signal_key, domain, score, severity, confidence, headline, narrative,
         *     graph_path, evidence, governed, persisted}` — see the `Finding` schema.
         *     There is no single top-level `confidence`; each finding carries its own.
         *
         *     **Hosts.** K-12 only as of this rollout. G2G and EB have no equivalent yet —
         *     see `docs/graph-intelligence-mcp-tools.md`'s "A known, documented gap: `graph.reason` is K-12
         *     only today" section.
         */
        post: operations["graphReason"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/signals": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Query open opportunity and gap signals
         * @description Lists open signals for the tenant, optionally filtered by signal key, minimum
         *     severity and subject. This is a read; it is a `POST` only so the envelope travels in the body.
         *     Not available to student accounts: a signal names a person and a risk.
         *
         *     `data.result` is `{signals, count, has_more}`. A signal is `{id (signal:<n>), signal_key, subject
         *     {entity, id, label}, severity, score, confidence, status, detected_at}`. The detector's own
         *     `components` and `context` are not returned. Only `open` signals are listed (not `cased` or
         *     `resolved`), newest-highest score first. `min_severity` is a floor on the ladder
         *     low, moderate, high, critical; any other value is `422` rather than silently meaning "all".
         *
         *     **Hosts.** The contract is the same on every gateway; what a signal describes depends on the host. The K-12
         *     gateway lists the per-subject signals above. The G2G gateway (hosted by the G2G application, Option B) lists its
         *     findings about groups of people or records (competency and learning gaps, capability development, attendance,
         *     certification expiry and so on): `signal_key` is a detector id such as `cross.learning_capability_gap`, `subject`
         *     is `null` (and `input.subject` is `422`), `score` and `confidence` are `null`, and each signal also carries
         *     `domain`, `category`, `title`, `what_happened`, `why_it_matters`, `suggested_action`, `confidence_basis`,
         *     `evidence` and `coverage`. Its ladder maps `info` to `low` and `attention` to `moderate`. An unknown or
         *     unauthorised `signal_key` answers `200` with no signals, never with everything. Which signals a caller sees
         *     follows the profile and data scope of the token's service account. Max `limit` is 100 there.
         */
        post: operations["signals"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/workflows": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Start an orchestrated workflow
         * @description Starts a named workflow, or hands a free-text goal to the orchestrator, and returns a
         *     job. Track it with `GET /jobs/{job_id}`. Not available to student accounts.
         *
         *     A **named workflow** runs through the same engine as the in-app action, which checks the caller's role
         *     and the workflow's entry conditions (`403` with the engine's own reason if either refuses), and runs
         *     until it finishes, fails or reaches a human gate. So the job in the `202` may already be `completed`,
         *     `failed` or `awaiting_approval`; the call does not return until the workflow has gone as far as it
         *     will. A **goal** is queued for the orchestrator's supervisor and answers `queued`; it starts when the
         *     supervisor next runs. Give exactly one of `workflow_key` and `goal`. A caller cannot supply a task list.
         *
         *     Send `Idempotency-Key` so a retry cannot start the work twice.
         */
        post: operations["startWorkflow"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/jobs/{job_id}": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * Get the status and result of a job
         * @description Works for every kind of job. A job is visible only to the tenant and product that
         *     created it; any other caller, and an id that never existed, gets the same `404`. Not available to
         *     student accounts. Any staff user of the tenant may read a job its product created.
         *
         *     Status comes from the engine each time it is read. Workflow run status maps as: pending is
         *     `queued`; running and approved are `running`; awaiting_approval, completed and cancelled map to the
         *     same name; failed, timed_out and rejected are `failed`. A job's `result` holds references and a
         *     summary, never an engine's step output; its `error` carries only a code and a fixed sentence.
         *     `progress.steps_total` is the number of steps in the workflow's definition, and some of them may be
         *     skipped by branching.
         */
        get: operations["getJob"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/jobs/{job_id}/cancel": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Cancel a queued or running job
         * @description No request body and no envelope: the token says who and which tenant (a token that lists several
         *     tenants names one in `X-Tenant-Id`). Only work that has not started can be cancelled: a workflow waiting
         *     on an approval (its pending approval is closed with it), or a goal still in the queue. A workflow that is
         *     mid-step, a goal the supervisor has taken, and any finished job answer `409`; they run to their end.
         */
        post: operations["cancelJob"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/jobs/{job_id}/approval": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Decide a pending approval on a job
         * @description Resolves the human gate on a job in `awaiting_approval`. The body is exactly
         *     `{approval_id, decision, comment?}`, not the request envelope (a token that lists several tenants names
         *     one in `X-Tenant-Id`).
         *
         *     **Only a signed-in user's token can decide**; a product service token gets `403`, because the decision is
         *     audited as a person's. The approval must belong to this job (`404` otherwise). An approval assigned to a
         *     person is that person's alone; one for a role is for that role or an administrator; one with neither is
         *     open to any staff user of the tenant (`403` otherwise). Repeating a decision already recorded is
         *     harmless; the opposite decision, or an expired approval, is `409`. Approving resumes the workflow before
         *     the call returns. Rejecting ends the job as `failed` with error code `approval_rejected`; the reviewer's
         *     comment is kept in the approval record and is not part of the job.
         */
        post: operations["decideJobApproval"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/models": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /**
         * List models and the recommended model for a task
         * @description Models usable by the calling tenant. When `capability` is given, `recommended` names the model the
         *     router would pick and the ordered fallbacks, and each model says whether a working credential exists
         *     for it. Readiness comes from cached verdicts; this call never asks a provider anything. No credential,
         *     key preview or key id is ever returned.
         */
        get: operations["listModels"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export interface webhooks {
    "job.updated": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * A job changed status
         * @description Sent to the webhook endpoint registered for the product (never to a URL taken from a
         *     request). The body is signed with HMAC-SHA256 in `X-Intelligence-Signature`, with a
         *     timestamp in `X-Intelligence-Timestamp`. Receivers must reject stale timestamps and
         *     treat delivery as at-least-once, using `event_id` to de-duplicate.
         */
        post: {
            parameters: {
                query?: never;
                header?: never;
                path?: never;
                cookie?: never;
            };
            requestBody: {
                content: {
                    "application/json": {
                        event_id: string;
                        /** @enum {string} */
                        event: "job.completed" | "job.failed" | "job.awaiting_approval" | "job.cancelled";
                        /** Format: date-time */
                        occurred_at: string;
                        trace_id: string;
                        job: components["schemas"]["Job"];
                    };
                };
            };
            responses: {
                /** @description Acknowledged */
                "2XX": {
                    headers: {
                        [name: string]: unknown;
                    };
                    content?: never;
                };
            };
        };
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export interface components {
    schemas: {
        /**
         * @description Calling product. Must equal the product in a service token.
         * @enum {string}
         */
        Product: "k12" | "g2g" | "eb";
        /** @description The minimum needed to apply role rules and personalise. No names, contact details or other personal data. */
        UserContext: {
            user_id: string;
            /** @enum {string} */
            role: "student" | "staff" | "admin" | "system";
            /** @description BCP 47 tag, for example en, hi, gu. */
            locale?: string;
            academic_year?: string;
            term_id?: string;
        };
        RequestOptions: {
            /**
             * @description Return a job instead of waiting. Always true for /workflows.
             * @default false
             */
            async?: boolean;
            /** @default true */
            include_sources?: boolean;
            /** @description Language of generated text; defaults to user_context.locale. */
            language?: string;
        };
        RequestEnvelope: {
            /** @description Must be within the scope of the token. K-12 uses the institute id. */
            tenant_id: string;
            product: components["schemas"]["Product"];
            /** @description Calling module, for example fees, pal, exam_assessment, competency. */
            module: string;
            user_context: components["schemas"]["UserContext"];
            /** @description What is being asked. Drives model routing and policy. */
            task_type: string;
            /** @description Optional on send (the gateway generates one); always present in the response. */
            trace_id?: string;
            options?: components["schemas"]["RequestOptions"];
        };
        EntityRef: {
            /** @description Entity key, for example student, employee. */
            entity: string;
            id: string;
        };
        RecommendInput: {
            /** @description Omit to get the best pick across the school. `entity` is `student` for pal, exam_assessment and engagement, `curriculum` for curriculum_planning, and any entity key for fees. `id` must be a positive whole number. */
            subject?: components["schemas"]["EntityRef"];
            /** @description Academic year. Accepted for every module; not needed by next_best_action today. */
            syear?: string;
            /**
             * @description Validated, but at most one recommendation is returned today.
             * @default 10
             */
            limit?: number;
            /** @description Narrows a per-subject answer, so it needs `subject`. Only `pal` has filters. */
            filters?: {
                /** @description pal only. With subject_id, lets the engine fall back to a real-time coherence-map suggestion. */
                standard_id?: number;
                /** @description pal only. A teaching subject, not input.subject. */
                subject_id?: number;
            };
        };
        GenerateInput: components["schemas"]["GenerateTemplateInput"] | components["schemas"]["GenerateCompletionInput"];
        GenerateTemplateInput: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            mode: "template";
            template_key: string;
            purpose: string;
            variables?: {
                [key: string]: unknown;
            };
            subject?: components["schemas"]["EntityRef"];
            case_id?: number;
        };
        GenerateCompletionInput: {
            /**
             * @description discriminator enum property added by openapi-typescript
             * @enum {string}
             */
            mode: "completion";
            /** @description An AI capability key. Defaults to generative_ai. Not the product module. */
            capability?: string;
            messages: {
                /** @enum {string} */
                role: "system" | "user" | "assistant";
                content: string;
            }[];
            /**
             * @description Ask for a JSON object.
             * @default false
             */
            json?: boolean;
            max_tokens?: number;
            temperature?: number;
        };
        GraphQueryInput: {
            entity: string;
            id: string;
            path?: string[];
            relations?: string[];
            /** @default 2 */
            max_depth?: number;
            /** @default 50 */
            limit?: number;
        };
        GraphSearchInput: {
            /** @description Free-text search term. Omit for a sample of nodes. */
            term?: string;
            /** @description Optional node-label filter. An unknown label is silently dropped, never a 422. */
            labels?: string[];
            /** @default 30 */
            limit?: number;
        };
        EntityResolveInput: {
            /** @description The graph label/entity type to resolve against, e.g. Person, Organization. */
            label: string;
            candidate: {
                name: string;
                external_id?: string;
                domain_context?: string;
                attributes?: {
                    [key: string]: unknown;
                };
            };
        };
        EvidenceRetrieveInput: {
            subject_entity_key: string;
            subject_id: string;
            kind?: string;
            /** @default 50 */
            limit?: number;
        };
        GraphReasonInput: {
            subject: {
                /** @enum {string} */
                entity: "student" | "sub_institute";
                id: string;
            };
            /** @description Restrict to detectors in this domain only. Omitted means every applicable detector. */
            domain?: string;
        };
        /**
         * @description One detector's result, live and unpersisted. The shared shape this and any
         *     future product's own `reason`-equivalent capability targets.
         */
        Finding: {
            signal_key?: string;
            domain?: string;
            score?: number | null;
            severity?: string;
            confidence?: number | null;
            headline?: string;
            narrative?: string;
            graph_path?: Record<string, never>[] | null;
            evidence?: Record<string, never>[];
            governed?: boolean;
            persisted?: boolean;
        };
        /**
         * @description How one item's data was derived. `source_type` is always present; the rest are present only
         *     when that source type has them (a `table` row has `source_table`, a `service` computation has
         *     `source_service`, neither is guessed).
         */
        Provenance: {
            /** @enum {string} */
            source_type: "table" | "service" | "sql" | "graph" | "unknown";
            source_table?: string | null;
            source_service?: string | null;
        };
        SignalsInput: {
            signal_key?: string;
            /**
             * @description Signals at this severity or above.
             * @enum {string}
             */
            min_severity?: "low" | "moderate" | "high" | "critical";
            subject?: components["schemas"]["EntityRef"];
            /** @default 50 */
            limit?: number;
        };
        /** @description Give `workflow_key` to run a named workflow, or `goal` to let the orchestrator plan one. Exactly one is required. */
        WorkflowInput: {
            workflow_key?: string;
            goal?: string;
            subject?: components["schemas"]["EntityRef"];
            input?: {
                [key: string]: unknown;
            };
            max_agents?: number;
        } & (unknown | unknown);
        Source: {
            /** @enum {string} */
            type: "graph_node" | "graph_path" | "record" | "document" | "rule" | "signal";
            /** @description Stable reference the caller can resolve in its own product. */
            ref: string;
            label?: string;
            score?: number;
        };
        ModelUsed: {
            provider: string;
            model: string;
            /** @description True if the first-choice provider failed and another answered. */
            fallback_used?: boolean;
        };
        Usage: {
            input_tokens?: number;
            output_tokens?: number;
            latency_ms?: number;
            estimated_cost_usd?: number;
        };
        ResultData: {
            /** @description The answer. Shape depends on the endpoint and task_type. */
            result: unknown;
            /** @description Null when the engine gives no confidence. */
            confidence?: number | null;
            sources?: components["schemas"]["Source"][];
            /** @description Null when no model served the call (graph, rules, signals). */
            model_used?: components["schemas"]["ModelUsed"] | null;
            usage?: components["schemas"]["Usage"];
            /**
             * @description True when the output must pass a human approval gate before it takes effect.
             * @default false
             */
            requires_approval?: boolean;
        };
        ResponseBase: {
            success: boolean;
            message: string;
            trace_id: string;
        };
        ResultResponse: components["schemas"]["ResponseBase"] & {
            /** @constant */
            success?: true;
            data: components["schemas"]["ResultData"];
            errors?: null;
        };
        RecommendResponse: components["schemas"]["ResultResponse"] & {
            data?: {
                result?: {
                    /** @description False when there is nothing to recommend. */
                    available?: boolean;
                    /** @description Why nothing was returned; null when available. */
                    reason?: string | null;
                    recommendations?: {
                        /** @description `recommendation:<id>` or `case:<id>`; the two tables do not share ids. */
                        id: string;
                        action: string;
                        /** @description Not produced by the current engines; absent today. */
                        rationale?: string;
                        priority: number;
                        confidence?: number | null;
                        /** @description Always false for a case. */
                        requires_approval?: boolean;
                        /**
                         * @description A case is an open case with no governed recommendation yet.
                         * @enum {string}
                         */
                        kind?: "recommendation" | "case";
                        /** @description low, medium, high or critical; null for a case. */
                        risk_level?: string | null;
                        status?: string | null;
                        subject?: components["schemas"]["EntityRef"];
                    }[];
                };
            };
        };
        GenerateResponse: components["schemas"]["ResultResponse"] & {
            data?: {
                result?: {
                    text?: string;
                    /** @description Template mode: the output parsed against the template's schema, when it has one. */
                    structured?: Record<string, never> | unknown[] | null;
                    /** @description Present for template mode; identifies the stored output for the review step. */
                    output_id?: string;
                    /** @description True when the template requires a person to review the output before it is used. */
                    needs_review?: boolean;
                    /** @description Template mode only; always true. Badge the text as AI-generated. */
                    is_generated?: boolean;
                };
            };
        };
        /** @enum {string} */
        JobStatus: "queued" | "running" | "awaiting_approval" | "completed" | "failed" | "cancelled";
        Job: {
            job_id: string;
            /** @enum {string} */
            kind: "workflow" | "generate";
            status: components["schemas"]["JobStatus"];
            /** Format: date-time */
            created_at: string;
            /** Format: date-time */
            updated_at: string;
            progress?: {
                current_step?: string;
                steps_done?: number;
                steps_total?: number;
            };
            awaiting_approval?: {
                approval_id?: string;
                summary?: string;
                required_role?: string;
            } | null;
            /** @description Present when status is completed. */
            result?: components["schemas"]["ResultData"] | null;
            /** @description Present when status is failed. Safe message only. */
            error?: {
                code?: string;
                message?: string;
            } | null;
        };
        JobResponse: components["schemas"]["ResponseBase"] & {
            data: components["schemas"]["Job"];
            errors?: null;
        };
        JobAcceptedResponse: components["schemas"]["JobResponse"];
        ModelInfo: {
            provider: string;
            model: string;
            label?: string;
            max_output_tokens?: number | null;
            /** @description Null when the model has not been priced. */
            input_cost_per_1k_usd?: number | null;
            output_cost_per_1k_usd?: number | null;
            /** @description Present only when `capability` was given. True when the provider holds a working credential for this tenant. */
            available?: boolean;
        };
        ModelsResponse: components["schemas"]["ResponseBase"] & {
            data: {
                models: components["schemas"]["ModelInfo"][];
                /** @description Present when `capability` or a known `task_type` was given. */
                recommended?: {
                    primary?: components["schemas"]["ModelInfo"];
                    fallbacks?: components["schemas"]["ModelInfo"][];
                    reason?: string;
                } | null;
                /** @description The AI capability the list was resolved for, from `capability` or from `task_type`; null when neither was sent. */
                capability?: string | null;
            };
            errors?: null;
        };
        /** @enum {string} */
        ErrorCode: "invalid_request" | "unauthenticated" | "forbidden" | "tenant_mismatch" | "product_mismatch" | "not_found" | "conflict" | "validation_failed" | "rate_limited" | "quota_exceeded" | "engine_unavailable" | "provider_unavailable" | "internal_error";
        ErrorResponse: {
            /** @constant */
            success: false;
            /** @description Safe for display. Never a stack trace or provider message. */
            message: string;
            code: components["schemas"]["ErrorCode"];
            data?: null;
            /** @description Field-level validation errors keyed by field name. */
            errors?: {
                [key: string]: unknown;
            } | null;
            trace_id: string;
        };
    };
    responses: {
        /** @description Malformed request (code `invalid_request`) */
        BadRequest: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorResponse"];
            };
        };
        /** @description Missing, invalid or expired token (code `unauthenticated`) */
        Unauthenticated: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorResponse"];
            };
        };
        /** @description Role or tenant not permitted (codes `forbidden`, `tenant_mismatch`, `product_mismatch`) */
        Forbidden: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorResponse"];
            };
        };
        /** @description No such resource in the caller's tenant (code `not_found`) */
        NotFound: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorResponse"];
            };
        };
        /** @description Idempotency key reused with a different body, or the job is not in a state that allows this (code `conflict`) */
        Conflict: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorResponse"];
            };
        };
        /** @description The body failed validation; field errors are in `errors` (code `validation_failed`) */
        ValidationFailed: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorResponse"];
            };
        };
        /** @description Rate limit or tenant quota reached (codes `rate_limited`, `quota_exceeded`) */
        RateLimited: {
            headers: {
                /** @description Seconds until the call may be retried. */
                "Retry-After"?: number;
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorResponse"];
            };
        };
        /** @description An engine or model provider could not answer (codes `engine_unavailable`, `provider_unavailable`). Safe to retry with backoff. */
        EngineUnavailable: {
            headers: {
                [name: string]: unknown;
            };
            content: {
                "application/json": components["schemas"]["ErrorResponse"];
            };
        };
    };
    parameters: {
        /**
         * @description For requests with no body (every GET). Names which tenant to act for when the token covers more than
         *     one. Required in that case; optional when the token lists exactly one. It only ever chooses among the
         *     tenants the token allows: any other value is `403 tenant_mismatch`.
         */
        TenantIdHeader: string;
        /**
         * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
         *     present, must match. The value is always echoed in the response.
         */
        TraceIdHeader: string;
        /**
         * @description Makes a retry of `POST /workflows` safe: 8 to 128 characters of letters, digits, dot, dash, underscore or colon.
         *     The key is scoped to the tenant and the product. A retry with the same key and the same request returns the job
         *     already started (status `202`, header `Idempotent-Replay: true`) and starts nothing. The same key with a different
         *     request is `409 conflict`. A start that was refused (`403`, `422`) does not use the key up. A key is kept for as
         *     long as its job is. `POST /generate` accepts the header and ignores it for now.
         */
        IdempotencyKey: string;
        JobId: string;
    };
    requestBodies: never;
    headers: {
        /** @description The correlation id of the call. */
        TraceId: string;
    };
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    recommend: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input: components["schemas"]["RecommendInput"];
                };
            };
        };
        responses: {
            /** @description Recommendations */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["RecommendResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            502: components["responses"]["EngineUnavailable"];
        };
    };
    generate: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
                /**
                 * @description Makes a retry of `POST /workflows` safe: 8 to 128 characters of letters, digits, dot, dash, underscore or colon.
                 *     The key is scoped to the tenant and the product. A retry with the same key and the same request returns the job
                 *     already started (status `202`, header `Idempotent-Replay: true`) and starts nothing. The same key with a different
                 *     request is `409 conflict`. A start that was refused (`403`, `422`) does not use the key up. A key is kept for as
                 *     long as its job is. `POST /generate` accepts the header and ignores it for now.
                 */
                "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input: components["schemas"]["GenerateInput"];
                };
            };
        };
        responses: {
            /** @description Generated output */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["GenerateResponse"];
                };
            };
            /** @description Accepted as a job (`options.async` was true) */
            202: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobAcceptedResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            502: components["responses"]["EngineUnavailable"];
        };
    };
    graphQuery: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input: components["schemas"]["GraphQueryInput"];
                };
            };
        };
        responses: {
            /** @description Graph traversal result */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResultResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            502: components["responses"]["EngineUnavailable"];
        };
    };
    graphSearch: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input: components["schemas"]["GraphSearchInput"];
                };
            };
        };
        responses: {
            /** @description Search results */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResultResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            502: components["responses"]["EngineUnavailable"];
        };
    };
    entityResolve: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input: components["schemas"]["EntityResolveInput"];
                };
            };
        };
        responses: {
            /** @description Entity resolution result */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResultResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            502: components["responses"]["EngineUnavailable"];
        };
    };
    evidenceRetrieve: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input: components["schemas"]["EvidenceRetrieveInput"];
                };
            };
        };
        responses: {
            /** @description Evidence items */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResultResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
        };
    };
    graphReason: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input: components["schemas"]["GraphReasonInput"];
                };
            };
        };
        responses: {
            /** @description Findings for this subject, or a restricted result */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResultResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
        };
    };
    signals: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input?: components["schemas"]["SignalsInput"];
                };
            };
        };
        responses: {
            /** @description Signals */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ResultResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
        };
    };
    startWorkflow: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
                /**
                 * @description Makes a retry of `POST /workflows` safe: 8 to 128 characters of letters, digits, dot, dash, underscore or colon.
                 *     The key is scoped to the tenant and the product. A retry with the same key and the same request returns the job
                 *     already started (status `202`, header `Idempotent-Replay: true`) and starts nothing. The same key with a different
                 *     request is `409 conflict`. A start that was refused (`403`, `422`) does not use the key up. A key is kept for as
                 *     long as its job is. `POST /generate` accepts the header and ignores it for now.
                 */
                "Idempotency-Key"?: components["parameters"]["IdempotencyKey"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": components["schemas"]["RequestEnvelope"] & {
                    input: components["schemas"]["WorkflowInput"];
                };
            };
        };
        responses: {
            /** @description Job accepted */
            202: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    /** @description URL of the job */
                    Location?: string;
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobAcceptedResponse"];
                };
            };
            400: components["responses"]["BadRequest"];
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["ValidationFailed"];
            429: components["responses"]["RateLimited"];
            502: components["responses"]["EngineUnavailable"];
        };
    };
    getJob: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
                /**
                 * @description For requests with no body (every GET). Names which tenant to act for when the token covers more than
                 *     one. Required in that case; optional when the token lists exactly one. It only ever chooses among the
                 *     tenants the token allows: any other value is `403 tenant_mismatch`.
                 */
                "X-Tenant-Id"?: components["parameters"]["TenantIdHeader"];
            };
            path: {
                job_id: components["parameters"]["JobId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Job */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobResponse"];
                };
            };
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            429: components["responses"]["RateLimited"];
        };
    };
    cancelJob: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
                /**
                 * @description For requests with no body (every GET). Names which tenant to act for when the token covers more than
                 *     one. Required in that case; optional when the token lists exactly one. It only ever chooses among the
                 *     tenants the token allows: any other value is `403 tenant_mismatch`.
                 */
                "X-Tenant-Id"?: components["parameters"]["TenantIdHeader"];
            };
            path: {
                job_id: components["parameters"]["JobId"];
            };
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Job after the cancel request */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobResponse"];
                };
            };
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
        };
    };
    decideJobApproval: {
        parameters: {
            query?: never;
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
                /**
                 * @description For requests with no body (every GET). Names which tenant to act for when the token covers more than
                 *     one. Required in that case; optional when the token lists exactly one. It only ever chooses among the
                 *     tenants the token allows: any other value is `403 tenant_mismatch`.
                 */
                "X-Tenant-Id"?: components["parameters"]["TenantIdHeader"];
            };
            path: {
                job_id: components["parameters"]["JobId"];
            };
            cookie?: never;
        };
        requestBody: {
            content: {
                "application/json": {
                    approval_id: string;
                    /** @enum {string} */
                    decision: "approve" | "reject";
                    comment?: string;
                };
            };
        };
        responses: {
            /** @description Job after the decision */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["JobResponse"];
                };
            };
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            404: components["responses"]["NotFound"];
            409: components["responses"]["Conflict"];
            422: components["responses"]["ValidationFailed"];
        };
    };
    listModels: {
        parameters: {
            query?: {
                /**
                 * @description An AI capability key (for example `generative_ai`, `recruitment_ai`), as the AI Providers console
                 *     ranks providers. Restricts the list to models able to serve it, marks each `available`, and fills
                 *     `recommended`. This is not the calling product module.
                 */
                capability?: string;
                /**
                 * @description Resolved to a capability through the gateway's task table (`config/intelligence.php`, `task_capabilities`),
                 *     so `generate_questions` ranks the Assessment AI providers. An explicit `capability` wins when both are
                 *     sent. A `task_type` the table does not know is a 422 that lists the known ones.
                 */
                task_type?: string;
            };
            header?: {
                /**
                 * @description Correlation id. If absent the gateway generates one. `trace_id` in the body, when
                 *     present, must match. The value is always echoed in the response.
                 */
                "X-Trace-Id"?: components["parameters"]["TraceIdHeader"];
                /**
                 * @description For requests with no body (every GET). Names which tenant to act for when the token covers more than
                 *     one. Required in that case; optional when the token lists exactly one. It only ever chooses among the
                 *     tenants the token allows: any other value is `403 tenant_mismatch`.
                 */
                "X-Tenant-Id"?: components["parameters"]["TenantIdHeader"];
            };
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description Models */
            200: {
                headers: {
                    "X-Trace-Id": components["headers"]["TraceId"];
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ModelsResponse"];
                };
            };
            401: components["responses"]["Unauthenticated"];
            403: components["responses"]["Forbidden"];
            429: components["responses"]["RateLimited"];
        };
    };
}
