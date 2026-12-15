# Cinematic 3D: optimization and LMS integration plan

Status: PLAN ONLY. No production file was changed and no video was generated for this document. Everything below is read from the existing code (read-only) or measured in the phase 3 POC. Figures marked "estimate" are not yet proven.

## 1. What the existing implementation gives us (read, not assumed)

Pipeline today (Laravel `app/Services/VideoGeneration`, Remotion `lms_k12/video-engine`, UI `lms_k12/components/videoGeneration`):

1. `POST lms/video-generation/generate-plan` creates a `lms_video_projects` row (config JSON) and queues `GenerateVideoPlanJob`.
2. `PlanGenerator`: outline (1 call) -> author scenes in chunks -> `PlanValidator` -> up to N batched repair rounds -> `FactVerifier` (small check models) -> plan with usage meter and checkpoint/resume. Each scene already holds: `narration`, `source_refs` (textbook quotes, validated), `visual {template, params, description, animation_sequence[{at_sentence, action}]}`, `on_screen_text`, `voice_direction {pace, tone, emphasis[], pauses[]}`, `concept_ids`, `outcome_codes`.
3. Teacher edits narration, approves (`approve-plan`).
4. `RenderVideoJob` -> `VideoRenderer`: gate (`PlanValidator::visuals`) -> local Indic TTS per scene, cached (real audio length, sentence and word timings) -> manifest -> `EngineBridge` runs `node scripts/render.mjs`, reads `PROGRESS n` -> subtitles from the same timings -> poster -> `VideoStore` into `content_master` -> status `ready` -> teacher previews -> `publish`.
5. The engine renders one full-video pass; a scene whose template has no renderer blocks the render (exit 3), it is never drawn as something else.

Findings that shape the plan:
- **A style hook already exists.** `config.visualStyle` is validated in `VideoGenerationController::configRules`, stored in the project, written into the manifest by `VideoRenderer`, typed in `video-engine/src/schema.ts` and offered in `components/videoGeneration/VideoConfigStep.tsx` / `lib/videoGeneration/types.ts`. Four values exist (`animated_visual_explanation`, `diagram_whiteboard`, `hybrid_2d_3d`, `cinematic_video_explanation`). The existing "cinematic" style is CSS-3D templates; ours is real WebGL, so it needs a new, distinct value: `cinematic_3d_experimental`.
- **The plan already contains most of what my POC asked the model to invent**: template + params, a per-sentence animation sequence, emphasis words, and textbook-grounded quotes that are already validated and fact-checked. The POC re-derived all of that with an extra 106 calls.
- **Real timings exist before rendering** (sentence AND word times from the local TTS), so animation can be tied to words, not only sentences.
- Standard / Subject / Chapter selection, progress, preview, publish, retry, discard, tenant isolation and RBAC are all in place and need no change.
- `config` and `plan` are JSON columns: **no migration is needed** for a style value, cached specs or a 3D usage summary.
- Caution: project 3 (chapter 8593, style `cinematic_video_explanation`) is in state `rendering` in the shared database. The work below must not alter existing styles, templates or in-flight projects.

## 2. Why phase 3 was expensive, and how it is removed

Where the 93 validation errors came from, and the mechanism that makes each class impossible or free:

| Error class (count) | Cause | Removal |
|---|---|---|
| camera (48), motion density (14) | model had to place camera keys and events by hand | camera and motion are generated locally from the sentence/word timeline (shot grammar), never asked of the model |
| overlap (4), out of stage (1), shape/range (4) | model chose coordinates and sizes | a local layout solver places objects (row, ring, stack, path, grid, radial) from roles; the model never writes coordinates |
| unknown field (3), bad id/enum (9) | free-form JSON | schema-constrained output (Gemini `responseSchema` with enums); deterministic snapping of near-miss names to the nearest valid one |
| other (10), concept coverage | semantic gaps | the only class that may need a model call, batched once per chapter |

Result: roughly 80% of the errors can no longer occur, and the repair loop (which re-sent the whole conversation, about 25K tokens per scene) disappears.

### 2.1 New design: compile, do not generate
1. **Plan data in, scene graph out.** A deterministic compiler turns each approved plan scene (template, params, narration sentences, emphasis words, concept ids) into a v2 scene graph using a library of reusable 3D motifs (section 3.1). No model call is needed for a scene whose template maps cleanly.
2. **ONE batched "director" call per chapter** for judgement only: for every scene it returns a compact choice (motif, hero props from the library, the visual analogy in one sentence, which words to emphasise). Input is a compact table (about 350 tokens per scene), output is schema-constrained. Estimate: 1 call, about 10K tokens in, 5K out for a 22-scene chapter.
3. **Deterministic autofix** after compile: snap names, clamp ranges, nudge overlaps, insert camera keys and motion beats at gaps, fill `covers` from the evidence trace, choose transitions by rule. Only semantic failures (a concept with no visual, an unsupported claim) go to **at most one batched repair call** for the whole chapter, sending only the failing scenes plus their errors.
4. **Cache** every result by hash(narration, template, params, concept ids, engine version) in the project work dir (same place as audio). A retry, re-render or edited single scene re-calls nothing for unchanged scenes. The same checkpoint pattern as `PlanCheckpoint` is reused.
5. **No provider churn.** Use the model chain the plan stage already resolved for this key; remember per day which models returned a daily-quota error so they are not called again (the POC lost many calls to repeated 429/503 on the same exhausted models).

### 2.2 Budget (estimate, to be proven on the test matrix)

| Measure | Phase 3 POC | Target per 22-scene chapter |
|---|---|---|
| Model calls for 3D direction | 106 | 1 director + at most 1 repair (usually 1) |
| Prompt tokens | 560K | under 40K |
| First-pass validity | 1 of 22 scenes | at least 95% (the compiler cannot emit invalid structure) |
| Validation errors reaching a model | 93 | only semantic ones, expected under 10 |

Prefer free and local: compiler, layout, camera, guide, autofix and validation are local code; the only model use is the one batched call on the key and chain that already exist. A local LLM is not practical on this hardware (4-core CPU, no GPU), so I do not propose one. For mapping step text to a prop or motif I will use a local keyword/synonym table first (free, instant), with an optional small local embedding model only if the table's measured hit rate is poor.

## 3. Educational quality

### 3.1 Motif library (reusable 3D modules, no per-chapter code)
Mapped from the 16 existing plan templates and from abstract-concept classes, so abstract ideas become diagrams, analogies and simulations instead of labelled shapes:

| Plan template / concept class | 3D motif |
|---|---|
| process_flow, cycle | steps as props on a 3D path or ring, flow particles between them, current step lights up on its sentence |
| comparison, before/after | split stage or balance scale, each side built from its items; difference highlighted |
| model_simplification | detailed object morphs into its simple model while details fade; "kept" items stay lit |
| whiteboard_sort | funnel / two bins, items fly into keep or ignore |
| cause_effect | domino or chain reaction with arrows |
| timeline | camera travels along a track; each event appears as a prop at its date |
| graph_trend, data | existing chart module (curve, bars, band), drawn progressively |
| equation_walkthrough | equation built from 3D term tiles; each term links to its meaning/unit |
| labeled_diagram | the object with parts exploded and labelled, camera visits each part |
| experiment_demo | lab bench with apparatus, step by step, with a live simulation where one exists |
| real_life_example, animated_illustration | the actual scenario as a scene (props library), guide interacts |
| misconception_fix | wrong version collapses, correct version assembles |
| relationships (branches, networks, "connects to") | node-and-link network or tree that grows, with props on nodes |
| quantities and units (standard units) | ruler / scale comparisons with real objects |
| uncertainty, change, motion | simulations: projectile, free fall, pendulum, orbit, chaotic ensemble |
| knowledge_check, recap | question with 3D option objects; recap as a returning camera tour |

New motifs are added as reviewed code, never generated code. Generic labelled shapes become a lint failure (a scene where most objects are unnamed primitives with labels is rejected by the compiler and routed to the repair call).

### 3.2 Less static, in sync with the narration
- **Motion budget enforced by construction**: every sentence gets at least one beat; the compiler also adds idle life (character breathing and gaze, drifting camera, particle flows) so no stretch looks like a held photograph. Acceptance: static-pair share at or below 20% (POC: 48%; manual POC: 9.9%), measured on the output video.
- **Word-level sync**: the plan's `voice_direction.emphasis` words are located in the real TTS word timings, and a pulse, highlight, gesture or camera push is fired on that word. Pauses from `voice_direction.pauses` become camera settles and gesture holds.
- **Camera grammar** instead of random keys: establish, push in on the subject, cutaway to the example, pull back to the takeaway; motion kind chosen by sentence intent (question, fact, example, conclusion).
- **Character**: sentence intent drives pose and face; walk between slots, spring blending, visemes from loudness plus spectral hint (already built); add more gesture variety (counting, comparing left/right, presenting, shrug, lean-in), eyebrow/eye shape per emotion, and anti-repetition (the same expression cannot repeat twice in a row).
- **Transitions**: rule-based from what changes between scenes (iris, wipe, fade, camera-through); motif-aware entrances.
- **Narration**: unchanged engine (local Indic TTS, en-IN voices, pace/tone/pauses from `voice_direction`). I will add automatic checks only: sentence length against the standard's reading level, questions under 14 words, pauses actually applied. Voice tuning is out of scope unless you want it.

### 3.3 Validation against the chapter's textbook and Concept Intelligence
Every visual element must trace to evidence, or it is removed:
1. Each scene graph carries `evidence`: concept ids, `source_refs` quotes and outcome codes from the already validated plan scene.
2. **Label whitelist**: on-screen words must come from the narration, concept names, definitions or `on_screen_text` of that scene (local check).
3. **Numbers**: a number in a visual must appear in the narration or sources (the existing `PlanValidator` number logic is reused).
4. **Simulations**: parameters come from textbook-stated values; otherwise the sim is marked illustrative and an on-screen "illustrative" tag is shown. Exaggerated drag (as in the POC) is labelled, never silent.
5. **Visual claims** (for example "A is larger than B") are generated from the compiled graph as plain sentences and passed through the existing `FactVerifier` with the check models, batched into the same fact-check pass: no additional pipeline, at most one extra batched call.
6. Results are stored in the plan's validation report so the teacher sees them next to the plan.

## 4. LMS integration (experimental style, existing workflow preserved)

Teacher flow does not change: choose Standard, Subject, Chapter -> config step (new option "Cinematic 3D (experimental)") -> plan generated by the existing `PlanGenerator` -> teacher reviews/edits/approves -> render -> preview -> publish. The 3D director runs inside the render job, after approval, so no model call is spent on a plan that is never approved and the narration is final.

| Layer | Change (all additive) |
|---|---|
| Backend config | `cinematic_3d_experimental` added to `visualStyle` rule in `VideoGenerationController`; env flag `VIDEO_CINEMATIC_3D_ENABLED` (default off) hides/blocks it; engine GL/quality settings added to `config/video_generation.php` |
| Plan stage | `PlanGenerator` treats the new style like the existing hybrid style for narration (the plan text and grounding rules are unchanged); visual `template` and `params` still come from the existing catalogue, so grounding, validation and fact check are reused as is |
| Director stage | new `Cinematic3d/` service group: `DirectorRequest` (compact table), `DirectorStage` (one call via the existing `PlanCompleter`, stage `direct`, usage metered), `SpecCache` (work dir). Usage and issues stored in `plan.cinematic3d` (JSON, no migration) |
| Compiler + validator | TypeScript in `video-engine/scripts/direct.mjs` reusing the POC `types.ts`, `validate2.ts`, `solve.ts` as the single source of truth (no PHP port to drift). Laravel calls it like `EngineBridge` calls render; it returns the compiled specs and a list of semantic issues |
| Renderer | `ChapterVideo` gains a 3D scene wrapper selected by `visualStyle`; the render gate keeps its rule: no silent fallback. Policy to decide with you: a scene that cannot be compiled either blocks the render (strict, like today) or uses the existing 2D template and says so in the report (recommended for an experimental style) |
| Progress | stages "Directing 3D scenes", "Rendering scene 3 of 12 (cached)" through the existing `PROGRESS n` protocol and `progress_stage` |
| Caching | per-scene muted segments keyed by spec + timing + quality + engine hash; final concat + audio + mux; existing resumability preserved |
| Frontend | add the option to `lib/videoGeneration/types.ts` and `VideoConfigStep.tsx` with an "experimental" note and the flag; no other screen changes |
| Publishing/preview | unchanged: MP4 into `content_master`, VTT/SRT from the same timings, same signed media routes |

Compatibility rules: existing four styles keep the exact code path; engine unit tests for old templates stay green; a contract test confirms the PHP template catalogue and engine registry still match; in-flight and published projects (for example project 3) are never touched; the flag defaults off.

No specs are read from POC JSON files. Specs are produced per project from the plan, stored in that project's work dir, and invalidated by hash. The POC folder stays only as a test bed and reference.

## 5. Performance on existing hardware (no paid GPU)

Measured baseline on this box (4-core i3, iGPU): existing template video 362 s for 70.7 s (5.1x real time); POC 3D 5.5x on iGPU; CPU-only (swangle) about 1.7x slower than iGPU on 3 s slices. Unknown: what the real queue worker runs on. A 12-minute chapter at 5.5x is about 65 minutes on iGPU, and about 2 to 3 hours CPU-only (estimate from the slice ratio), so the plan treats render cost as a first-class constraint.

Optimizations, each measured on the test matrix before it is kept:
1. Bundle once per engine version (cache dir) and reuse one browser for all scenes; saves about 15 s of start-up per call and per scene.
2. Per-scene segment cache (proved: 4 of 4 hits in 41 s; partial change 2 of 4 re-rendered).
3. **Adaptive quality** chosen automatically from scene count, measured GL mode and a time budget: high, then low (720p, no outlines, simpler meshes; measured saving 25 to 30%). The medium tier measured no gain and is dropped.
4. **Motion-aware frame rate**: nearly static stretches rendered at 15 fps and duplicated to 30 (estimate: up to 40% less work on calm scenes; to be measured).
5. **Hybrid 2D/3D**: labels, equations and tables as DOM text over the 3D layer (already done for labels); flat 2D panels for tables and equations instead of 3D geometry.
6. Lightweight assets: low-poly props with level of detail, instancing, no shadow maps, no downloaded models or textures.
7. Concurrency tuned from CPU count and measured memory (peak was about 1.8 GB for the render itself).
8. Optional later: render scenes in parallel on more than one worker only if you decide to add machines.

## 6. Verification and acceptance

Test matrix (chosen from your own data, subject-wise and chapter-wise): Science Std 9 (chapter 8592, baseline exists), plus three more chapters from different subjects and standards (candidates already in your system: Std 4 EVS water, a Maths chapter, a Social Science or English chapter), picked from the database with you before running.

Per chapter, recorded and compared with the plan targets:
- model calls and tokens for the director stage (target: at most 2 calls, under 40K tokens); first-pass validity (at least 95%); validation errors reaching a model
- static-pair share (at most 20%) and longest still (at most 4 s)
- concept coverage 100%; evidence trace 100% (no label or number without a source); zero generic-labelled-shape scenes
- render time and peak memory at each quality tier; cache hit and partial-invalidation behaviour
- regression: the four existing styles still generate, render, preview and publish; PHP and engine test suites; `npm run typecheck`, `lint`, `test` in `lms_k12` (per project rules)
- end-to-end: generated from the real LMS screen by selecting Standard, Subject, Chapter (this is the only sample I will produce, as you asked)

## 7. Phases (each ends with a gate where I wait for your approval)

| Phase | Content | Gate |
|---|---|---|
| A. Foundations | style value behind the flag; engine accepts the style; no behaviour change when off; regression tests | tests green, existing styles verified |
| B. Compiler and motifs | motif library, layout solver, camera grammar, guide choreography, evidence trace, autofix, with unit tests; measured on specs compiled from the existing plan of chapter 8592 (no model call) | variety, motion and static-share numbers shown to you |
| C. Director stage | one batched call with schema, caching, usage metering, repair call; compared with the 106-call baseline | calls/tokens/validity numbers shown to you |
| D. Engine integration | segment cache, bundle/browser reuse, adaptive quality, progress lines, strict-or-fallback policy | render timings on this machine |
| E. LMS wiring and frontend option | UI option, flag, end-to-end run through the real screen on the test matrix | you test from the LMS, subject-wise and chapter-wise |
| F. Cleanup | after E succeeds and is verified: dependency check (imports, paths, scripts, configs), confirm existing videos/plans/generation unaffected, then remove POC folder, hardcoded JSON and temporary scripts | your confirmation |

## 8. Open questions (defaults assumed if you do not answer)
1. What hardware runs the queue worker in your real environment (CPU-only server, or a machine like this one)? Default: assume CPU-only and keep the quality ladder.
2. Fallback policy for a scene that cannot be compiled: strict block, or use the existing 2D template and report it? Default: fall back and report (experimental style).
3. Which three extra chapters should form the test matrix? Default: I propose candidates from the database and you pick.
4. Remotion licensing for commercial use is still undecided; it does not block testing.

## 9. Not done, and will not be done without your approval
No production file edited, no migration, no new video, no change to any existing style or in-flight project, and no deletion of POC files.
