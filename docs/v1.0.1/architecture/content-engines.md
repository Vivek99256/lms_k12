---
title: Content generation engines
description: Video, voice, maths (edu-core) and PDF engines added in v1.0.1 — what they are, how they are invoked, and their maturity.
---

# Content generation engines

Last updated: 2026-12-14
Applies to: frontend commit `ec076cd7` (baseline for v1.0.0 was `8fe500dc`)

> **New in v1.0.1.** None of the folders described here existed at the v1.0.0 baseline.

## 1. Summary for non-technical readers

Scholar can now turn an approved chapter plan into a narrated teaching video, and turn uploaded textbook PDFs into structured curriculum data. This is done by four standalone "engines" that run on the server. Teachers never use them directly. They see the results inside the course master (video generation) and the document library (curriculum extraction).

| Engine | What it does | Maturity |
|---|---|---|
| `video-engine/` | Renders a chapter video (MP4) from a plan and narration timings | Legacy templates: production path. V2 visual engine: behind a feature flag. Cinematic 3D, science and motion styles: experimental |
| `voice-engine/` | Local text-to-speech narration (English, Hindi, Gujarati) with word timings | Phase 1, behind feature flags; Hindi and Gujarati need native review |
| `edu-core/` | Exact maths (fractions, equations, step checking) and spoken-maths text | Phase 1, behind feature flags |
| `pdf-engine/` | Text extraction plus offline OCR (eng/guj/hin) from PDFs | Steps 1–5 implemented; Laravel queue integration (step 6) not verifiable from this repo |
| `video-3d-poc/` | Proof of concept for 3D scenes | Historical POC; superseded by `video-engine/src/cinematic3d` |

## 2. How the engines relate to the Next.js app

None of the engines is part of the Next.js build.
- The root `tsconfig.json` excludes all five folders.
- The root `eslint.config.mjs` ignores four of them. `video-3d-poc` is not in the ignore list.

Each engine has its own `package.json` and lockfile, except `voice-engine` (Node `.mjs` plus Python) and `edu-core` (dependency-free ESM). The Laravel backend runs the engines as command-line programs. The Next.js app only calls Laravel HTTP APIs.

```mermaid
flowchart LR
  subgraph Browser["Next.js app (browser)"]
    VG["Video generation workspace<br/>components/videoGeneration/*"]
    DL["Document library<br/>app/documents/*"]
  end
  subgraph Laravel["Laravel backend (next_lms_erp)"]
    VAPI["/api/lms/video-generation/*"]
    DAPI["/api/v1/documents/*"]
    Q[["Queue jobs<br/>(RenderVideoJob → VideoRenderer → EngineBridge)"]]
  end
  subgraph Engines["Server-side CLIs (this repo, outside the Next build)"]
    VE["video-engine<br/>scripts/render.mjs"]
    VO["voice-engine<br/>analyze.mjs + render.py"]
    EC["edu-core<br/>bin/math-verify.mjs"]
    PE["pdf-engine<br/>bin/pdf-engine.mjs"]
  end
  VG --> VAPI --> Q
  DL --> DAPI --> Q
  Q --> VO --> VE
  Q --> EC
  Q --> PE
  VE -.imports.-> EC
  VO -.lazy import.-> EC
  VE --> S[("Object storage<br/>(DigitalOcean Spaces)")]
```

The Laravel side of this diagram (`RenderVideoJob`, `VideoRenderer`, `EngineBridge`, `MathVerifier`) is taken from `video-3d-poc/PLAN-lms-integration.md` and `docs/video-generation-master-prompt.md`. It was not verified against the backend repository.

## 3. Video generation pipeline

```mermaid
sequenceDiagram
  actor T as Teacher
  participant UI as VideoGenerationWorkspace
  participant L as Laravel video-generation API
  participant V as voice-engine
  participant R as video-engine
  T->>UI: Configure chapter video (visualStyle, examples, practice)
  UI->>L: POST generate-plan
  L-->>UI: Plan (draft)
  T->>UI: Review and approve plan
  UI->>L: POST approve-plan, then render
  L->>V: analyze.mjs + render.py (narration, word timings)
  L->>R: render.mjs --manifest (PROGRESS / STAGE / DONE lines)
  R-->>L: MP4
  T->>UI: Publish / unpublish / discard
  UI->>L: POST publish
```

### 3.1 Frontend

| Item | Path |
|---|---|
| Workspace UI | `components/videoGeneration/VideoGenerationWorkspace.tsx`, `VideoConfigStep.tsx`, `VideoProjectStep.tsx`, `VideoHistoryPanel.tsx`, `SourceReadinessPanel.tsx` |
| API client | `lib/videoGeneration/api.ts` → `${API_BASE_URL}/api/lms/video-generation/…` (`generate-plan`, `projects/{id}`, `projects/{id}/plan`, `approve-plan`, `render`, `retry-plan`, `reopen-plan`, `publish`, `unpublish`, `discard`, `history?chapter_id=`) |
| Mounted in | `app/course-master/[courseId]/chapters/page.tsx` |
| Tests | `lib/videoGeneration/readiness.test.ts`, `projectStep.dom.test.tsx` |

`fetchChapterVideoHistory` accepts 404/501 responses because the phase 2 history endpoints may not be deployed yet.

### 3.2 `video-engine/`

- **Technology:** TypeScript and React 19, Remotion 4.0.548, three 0.186.1, @react-three/fiber. Blender plates are optional (`scripts/blender_plate.py`).
- **Entry point:** `scripts/render.mjs --manifest --public --out [--frames-dir --scope --chunk --concurrency]`.
  - Writes line-based progress: `PROGRESS n`, `STAGE`, `RESUME`, `RETRY`, `PORT`, `DONE`, `ERROR`.
  - Exit codes: 3 for an unsupported template, 4 for a bad WAV file, 5 for a busy port.
  - Renders are resumable through a hashed frame store (`frame-store.mjs`, `render-loop.mjs`, `render-guard.mjs`, `encode.mjs`).
- **Template gate:** `src/templates/registry.ts` lists 17 legacy templates plus `scene_v2` and `math_model`. Laravel's `config/video_visuals.php` is expected to mirror this list.
- **Visual styles** (`src/schema.ts`): `animated_visual_explanation`, `diagram_whiteboard`, `hybrid_2d_3d`, `cinematic_video_explanation`, `cinematic_3d_experimental`.
- **V2 visual engine** (`src/v2/`, specs in `V2-SPEC.md` and `V2-COMPONENTS.md`):
  - A component registry with packs for maths, board, diagrams and three.
  - Runtime for layout, camera, captions, QA scan and render gate.
  - Indic handwriting support.
  - Enabled by the backend flag `VIDEO_VISUAL_ENGINE_V2_ENABLED` and by `params.version === 2`.
  - Imports `edu-core` by relative path, so **both folders must be deployed side by side**.
- **Cinematic 3D** (`src/cinematic3d/`): a deterministic plan-to-Three.js compiler. `scripts/direct.mjs` is the "director stage" CLI. It is experimental.
- **Science and motion styles** (`src/science/`, `src/motion/`): separate entry points, gated by `VIDEO_SCIENCE_STYLE=1` and `VIDEO_MOTION_SAMPLES=1`. The science style is not wired into Laravel.
- **Tests:** 57 test files under `node --test`. `src/science/science.test.ts` and `src/lib/beat-items.test.ts` are not in the engine's `npm test` list.

### 3.3 `voice-engine/`

- **What it is:** local TTS with no external API. It uses Indic Tiny TTS ONNX models on onnxruntime, with Praat PSOLA prosody through parselmouth.
- **Commands:**
  - `node analyze.mjs input.json plan.json`
  - `python -I render.py plan.json out --voice --base-speed`
  - `check.py [--language]`
- **Models:** `models.json` lists en-IN, hi-IN and gu-IN (CC-BY-4.0). The weights are not committed; set `VOICE_MODEL_DIR`.
- **Feature flags:** `VIDEO_VOICE_MULTILINGUAL_ENABLED` and `VIDEO_MATH_SPEECH_ENABLED`. With both off, English output must stay byte-identical to the legacy goldens.

### 3.4 `edu-core/`

Dependency-free ESM for Node 20+:
- `math/`: rational arithmetic, parse, eval, polynomials, tri-state `verify`, maths span detection, spoken maths, and lexicons for en, hi and gu.
- `lang/`: language adapters.
- `narration/prepare.mjs`: turns display text into spoken text.

`bin/math-verify.mjs` reads a JSON envelope on stdin. Supported request types are `evaluate`, `equals`, `steps`, `solve`, `analyse` and `scan_text`. It exits with code 2 for a malformed envelope. Laravel's `MathVerifier` calls it when `VIDEO_MATH_VERIFY_ENABLED` is on.

## 4. Curriculum PDF extraction

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> extracting_text
  extracting_text --> running_ocr
  running_ocr --> validating
  extracting_text --> validating
  validating --> awaiting_review
  awaiting_review --> storing_data: Approve
  storing_data --> completed
  extracting_text --> failed
  running_ocr --> failed
  validating --> failed
```

### 4.1 `pdf-engine/`

- **Stack:** pdfjs-dist 4.10.38, tesseract.js 7 (WASM) with eng, guj and hin data, and `@napi-rs/canvas`. Requires Node ≥ 20.16.
- **CLI:** `node bin/pdf-engine.mjs extract --input --output [--markdown] [--job-id]`, with OCR mode `smart` by default. `describe` prints the CLI contract.
- **Exit codes:** 0 ok, 10 partial, 2 usage, 3 invalid input, 4 cancelled, 5 timeout, 6 output error.
- **Modules:**
  - `src/extract/`: blocks, layout, tables, continuation, indic, quality, markdown.
  - `src/ocr/`: plan, pool, region, stage, verify.
  - `src/job/run-job.mjs`: NDJSON progress, cancel file, atomic commit.
- **Not implemented:** the HTTP worker described in `pdf-engine/docs/HTTP-WORKER-DESIGN.md` is a design only.
- **Operations:** run `npm ci` on the target OS for the native canvas binary. Allow about 250 MB RSS per OCR worker.

### 4.2 Document library UI (`app/documents`)

`idms-library.tsx` now has five tabs: library, curriculum, images, question papers and audit.

| Tab | Key files | Laravel endpoints |
|---|---|---|
| Curriculum | `_components/curriculum-panel.tsx`, `curriculum-review-dialog.tsx`, `_lib/curriculum-helpers.ts` | `/api/v1/documents/curriculum`, `/documents/{id}/curriculum`, `/documents/{id}/curriculum/approve` |
| Extraction preview | `raw-extraction-preview.tsx`, `document-detail-panel.tsx`, `_lib/extraction-helpers.ts` | `/documents/extractions/status?ids=`, `/documents/{id}/extraction`, `…/cancel`, `…/retry` |
| Image library | `image-library-panel.tsx`, `topic-briefs-panel.tsx`, `_lib/image-library-api.ts` | `/api/v1/image-library`, `/assets/{id}`, `/assets/{id}/review`, `/topics/{topicId}` |
| Question papers | `question-papers-panel.tsx`, `question-paper-review.tsx`, `_lib/question-papers-api.ts` | `/question-papers/{id}`, `/retry`, `/items`, `/activate`, `/options` |

Extraction statuses are queued, processing, completed, needs_review, partial, failed and cancelled. `upload-review-modal.tsx` recognises curriculum PDFs and starts extraction in the background. Tests: `lib/documents-curriculum.test.ts` and `lib/documents-extraction.test.ts`.

## 5. Interactive content (H5P) updates

| Content type | Key files | What changed |
|---|---|---|
| Interactive video (`app/h5p/h5p_interactive_video`) | `interactive-video-player.tsx`, `interaction-studio.tsx`, `video-timeline.tsx`, `lib/h5p/interactive-video*.ts` | New interaction kinds (`fill_blanks`, `drag_words`, `match_pairs`), assessment mode, server-side grading, completion tracking |
| Scenario-based hotspots (`app/h5p/scenario_based`) | `scenario-studio.tsx`, `studio-stage.tsx`, `scenario-player.tsx`, `lib/h5p/scenario-hotspots.ts` | Popup hotspots placed by percentage coordinates, YouTube embeds via `safeMediaSrc`, HTML passed through `sanitizeHtml` |

Data layer: `app/h5p/data/h5p.ts`. It covers CRUD, media, `ai-draft`, xAPI verbs, `submitVideoAnswer` and `completeVideo`.

## 6. Data ingestion (`app/import-data`)

The fields configuration screen is now a four-step data ingestion wizard: upload, match columns, set defaults, results. New files are `SetDefaultsStep.tsx` and `RowIssuesTable.tsx`. It calls `/api/import/tables`, `/parse`, `/match-fields` and `/process`. It is not connected to `pdf-engine`, and it has no tests.

## 7. Known gaps (content engines)

| # | Gap | Evidence |
|---|---|---|
| CE-1 | `npm run stills` in `video-engine` points to a missing `scripts/stills.mjs` | `video-engine/package.json` |
| CE-2 | `video-engine/src/cinematic3d` is a near-copy of `video-3d-poc/src/v2`, so there are two copies to maintain | Diff of both folders |
| CE-3 | `video-3d-poc/gen/export_*.php` hardcodes a developer's local path | `video-3d-poc/gen/` |
| CE-4 | `video-3d-poc` is not in the root ESLint ignore list | `eslint.config.mjs` |
| CE-5 | parselmouth is GPL-3.0; the licence must be reviewed before commercial distribution | `voice-engine/README.md` |
| CE-6 | Hindi and Gujarati narration and lexicons are pending native review; speed is uncalibrated | `voice-engine/README.md`, `edu-core/` |
| CE-7 | `edu-core/tsconfig.json` relies on `video-engine/node_modules/@types` | `edu-core/tsconfig.json` |
| CE-8 | The pdf-engine HTTP worker is design only; Laravel queue wiring (step 6) is unverified | `pdf-engine/README.md` |
| CE-9 | No tests for data ingestion, image library or question papers UI | Repository search |
| CE-10 | Interaction shuffling uses `Math.random`, so the order is not reproducible | `interaction-bodies.tsx` |
