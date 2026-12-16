---
title: System architecture (v1.0.1)
description: High-level and low-level architecture of Scholar Suite as implemented at frontend commit ec076cd7.
---

# System architecture

Last updated: 2026-12-14
Generated from commit: `ec076cd7` (frontend) / `a5f9c824e` (backend)

> **New section in v1.0.1.** v1.0.0 described the products module by module. This section describes how the system is built and how it fits together, and links to the detailed pages.

## 1. What Scholar Suite is

Scholar Suite is a cloud-based, multi-tenant K–12 school platform. One deployment serves many institutes. Each institute is a tenant, identified by `sub_institute_id`. The platform has five products on a shared platform layer:

| Product | Business capability |
|---|---|
| **Scholar Core** | Institute ERP: admissions, students, attendance, timetable, fees, exams, library, hostel, transport, inventory, communication |
| **Scholar Learn** | LMS, PAL (adaptive learning), H5P interactive content, course master, video lessons |
| **Scholar CCB** | People and competency: HRIT, talent, capability intelligence, organization management |
| **Scholar Insight** | AI administration, agents and orchestration, knowledge graph, dashboards and recommendations |
| **Scholar Compass** | Career awareness and counselling |

## 2. High-level architecture

```mermaid
flowchart TB
  subgraph Clients
    WEB["Web browser"]
    MOB["Mobile app (WebView handoff)"]
  end
  subgraph Next["Next.js 16 app (this repository)"]
    PAGES["App Router pages<br/>~778 page.tsx"]
    API["Route handlers app/api<br/>~90 route.ts (thin proxies)"]
    PKG["Workspace packages<br/>ai-intelligence-core · conversational-ai-core · intelligence-client"]
    DOCS["/docs portal (versioned markdown)"]
  end
  subgraph Laravel["Laravel 12 backend (next_lms_erp, remote)"]
    REST["REST APIs<br/>routes/api.php, lms.php, fees.php, …"]
    AI["AI layer<br/>routes/ai.php (McpAuth, McpRateLimit)"]
    INT["Intelligence API v1<br/>routes/intelligence_v1.php"]
    PS["Platform services<br/>config/platform_services.php"]
    QW[["Queue workers + scheduler"]]
  end
  subgraph Data
    MY[("MySQL / MariaDB")]
    NEO[("Neo4j knowledge graph")]
    OBJ[("Object storage")]
  end
  subgraph Engines["Server-side engines (this repo, outside Next build)"]
    VE[video-engine] --- VO[voice-engine] --- EC[edu-core] --- PE[pdf-engine]
  end
  LLM["LLM providers<br/>Gemini, OpenRouter, DeepSeek, Anthropic (config/ai.php)"]
  PY["orchestrator-py (FastAPI)"]
  TS["orchestrator-ts (LangGraph.js)"]
  WEB --> PAGES --> API --> REST & AI
  PAGES -- "direct calls (some AI screens)" --> AI
  MOB --> REST
  REST & AI & INT --> MY
  AI --> NEO
  MY -- "neo4j_sync triggers" --> NEO
  AI --> LLM
  AI --> PY
  PAGES -.-> TS
  QW --> Engines --> OBJ
```

## 3. Technology stack

| Layer | Technology (version in `package.json`) |
|---|---|
| Frontend framework | Next.js 16.4.6 (App Router), React 19.2.4, TypeScript 5 (strict) |
| Styling and UI | Tailwind CSS 4, Radix UI, shadcn, Base UI, lucide-react |
| Forms and validation | react-hook-form 7, Zod 4 |
| Charts and 3D | Recharts 3, Chart.js, three 0.186 with @react-three/fiber and drei (virtual labs) |
| AI SDK | `ai` 7, `@ai-sdk/google` 4 |
| Docs portal | unified, remark and rehype, gray-matter, mermaid (lazy-loaded) |
| Backend | Laravel 12, PHP 8.2, MySQL; Neo4j |
| Engines | Remotion 4 (video), ONNX Runtime and parselmouth (voice), pdfjs-dist and tesseract.js (PDF/OCR) |
| Testing | Node built-in test runner via `tsx` (`npm test`); `npm run test:edu`; engine-level `node --test` |

## 4. Repository structure

| Folder | Contents |
|---|---|
| `app/` | App Router routes (about 104 top-level segments), `app/api` proxies, `app/_components` shared module UI (AI stack, graph kit) |
| `components/` | Design-system components, docs portal components, video generation UI |
| `contexts/`, `hooks/` | `AuthContext` and shared hooks |
| `lib/` | Clients and pure logic: `erp-client.ts`, `security/`, `agents/`, `intelligence/`, `ai/`, `docs/`, `h5p/`, `virtual-lab/`, `communication/` and others (151 `*.test.ts`) |
| `packages/` | `ai-intelligence-core` (capability registry), `conversational-ai-core`, `intelligence-client` (**new**, OpenAPI-typed SDK) |
| `video-engine/`, `voice-engine/`, `edu-core/`, `pdf-engine/` | **New** server-side engines, see [Content engines](/docs/1.0.1/architecture/content-engines) |
| `video-3d-poc/` | **New** historical proof of concept |
| `services/`, `g2g/` | G2G LMS and organization client helpers (`g2g-lms.ts`, `organization.ts`) and G2G global styles. Not to be confused with the backend's `services/orchestrator-*` |
| `public/sim-runtime/` | **New** prebuilt simulation runtime bundle |
| `docs/` | `v1/` (docs 1.0.0), `v1.0.1/` (this version), and engineering notes |
| `K-12 ERP Design System/` | Design system source (read-only) |
| `scratch/`, `AUDIT/` | Working folders; not part of the product |

## 5. Cross-cutting design rules

These are unchanged from [Architecture decisions](/docs/1.0.1/DECISIONS):
- **Thin proxies.** Next.js route handlers relay to Laravel; business logic lives in Laravel.
- **Menu-driven RBAC.** A screen appears only when a `tblmenumaster` row exists and rights rows grant access.
- **One registry per concern:**
  - AI capabilities: `packages/ai-intelligence-core/src/registry.ts`.
  - Platform services: `config/platform_services.php`.
  - Models: `config/ai.php`.
- **Tenant isolation.** Every request carries `sub_institute_id`, and the backend checks it against the token.

## 6. Detailed architecture pages

| Page | Covers |
|---|---|
| [AI agents and orchestration](/docs/1.0.1/architecture/ai-orchestration) | Pipelines, agent-control proxies, orchestration console, DevPilot, Intelligence SDK, chatbot |
| [Knowledge graph](/docs/1.0.1/architecture/knowledge-graph) | Neo4j sync, explorer, module graphs, KG settings, graph recommendations |
| [Content engines](/docs/1.0.1/architecture/content-engines) | Video, voice, edu-core, PDF extraction, H5P, data ingestion |
| [Learning, dashboards and operations](/docs/1.0.1/architecture/learning-and-operations) | PAL, LMS, role dashboards, role access, communication, reports, fees |
| [Data model changes](/docs/1.0.1/architecture/data-model-changes) | New tables, ER diagrams, Neo4j triggers |
| [Security and infrastructure](/docs/1.0.1/architecture/security-and-infrastructure) | Auth flow, guards, env vars, deployment, security findings |
