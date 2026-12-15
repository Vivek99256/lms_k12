# Chapter video generation: master prompt (fully automated)

Reusable, machine-independent prompt. Paste the fenced block into Claude Code opened in the `lms_k12` frontend repo,
with the Laravel repo `next_lms_erp` added as a working directory. Fill in only the four values in the `INPUTS` block.
Everything else uses the existing system defaults.

What this prompt relies on (checked in the code, 2026-12-14):
- Pipeline: `next_lms_erp/app/Services/VideoGeneration/*`, jobs `GenerateVideoPlanJob` and `RenderVideoJob`,
  `api/lms/VideoGenerationController`, `config/video_generation.php`, `config/video_visuals.php`, table `lms_video_projects`.
- Engines: `lms_k12/video-engine` (Remotion) and `lms_k12/voice-engine` (local voice, no paid voice key), found through
  `VIDEO_ENGINE_DIR` / `VOICE_ENGINE_DIR` or as siblings of the backend folder.
- Storage: `VideoStore::store()` writes the `content_master` row, keeps the `video_data` blob, uploads the MP4 to the
  publish disk under `public/lms_content_file/` and sets `url` from `video_generation.publish_url`. The row is created
  hidden. `lms_video_projects.content_master_id` links the project to the row.
- No single artisan command runs plan, approve, render and store (the web flow needs a queue worker and a teacher
  clicking approve). The prompt therefore drives the same services from one throwaway script in the scratchpad.

---

```text
ROLE
Generate ONE complete chapter video with this project's EXISTING Teacher Workspace video generation pipeline, upload it
to DigitalOcean Spaces and register it in content_master, using the existing code only. This is a fully automated run.
You plan, review, approve, render, store and verify without asking me anything in between. I will read the final report.

INPUTS (the only things I provide)
  STANDARD    = <e.g. 9>
  SUBJECT     = <e.g. Science>
  CHAPTER     = <chapter name or number>
  VIDEO_STYLE = <animated_visual_explanation | diagram_whiteboard | hybrid_2d_3d | cinematic_video_explanation>
Every other setting (voice, language, duration mode, narration tone, subtitles, real-life examples, solved examples,
practice questions) takes the existing default of VideoGenerationController / config/video_generation.php. Duration is
decided by the chapter content ("auto"). Do not ask me for any other value.

HARD PROHIBITIONS (never do these, for any reason, including testing or verification)
- No sample, demo, preview, test or partial render. No selected-scene render. Do not run video:sample, video:v2-demo,
  video:voice --scenes, scripts/render*.mjs by hand, the engine's test:recovery suite, or any other command that renders
  or voices part of a video. The FIRST render of this run is the full chapter video through RenderVideoJob.
- Do not modify application source, config, .env, engine code or database schema. Do not create chapter-specific
  templates. Do not run migrations. If a fix is needed, that is a blocker (see STOP CONDITIONS).
- Do not introduce a new storage service, paid service, queue worker, or HTTP client. Do not change the storage design.
- Do not overwrite, delete, unhide or re-store any existing video, project or content_master row.
- Do not hardcode drive letters, user folders, hosts, ports or secrets. Never print secrets: report only "set" or "not set".
- Do not bypass any validation or authorization check the controller or jobs apply.
- Temporary scripts go in the session scratchpad, never in the repo.

AUTOMATION RULES
- Never ask me to review, validate, approve or confirm the plan, the render, the upload or the database storage.
- Continue automatically through every successful stage. Before each long stage print one short status line.
- Stop only at a GENUINE BLOCKER: a failed preflight check, missing dependency, missing authorization or credential,
  a code defect, or a plan that still fails mandatory validation after the allowed repairs. Report it with the failed
  check, the evidence and the smallest fix. Do not continue with a degraded result and do not fake a stage.
- Never report success until the full video is generated, uploaded, stored AND verified (step 8).

STEP 1: LEARN THE PIPELINE FROM THE CODE
Read the frontend CLAUDE.md and BACKEND.md and the Claude memory notes about video work (verify anything a note
mentions still exists before using it). Locate the backend repo (it has artisan and config/video_generation.php). Read:
config/video_generation.php, config/video_visuals.php, VideoGenerationController (visualStyles, configRules, config
defaults, generatePlan, approvePlan, render, criticalBlock, visualBlock), VideoProject, GenerateVideoPlanJob,
RenderVideoJob, and in app/Services/VideoGeneration: PlanGenerator, PlanValidator, PlanCompleter, ChapterBrief,
VideoRenderer, VideoStore, EngineReadiness, StorageReadiness, LocalVoice, FactVerifier, MathVerifier. Confirm
VIDEO_STYLE is accepted by VideoGenerationController::visualStyles() and that the style's engine is wired in. If it is
not, that is a blocker; never substitute another style.

STEP 2: RESOLVE THE CHAPTER AND SOURCE CONTENT (read-only)
- Resolve STANDARD + SUBJECT + CHAPTER to one chapter_master.id and one sub_institute_id (school/tenant) with
  CoursePresentation\SourceLoader or read-only SQL on chapter_master joined to standard and subject. If zero or several
  match, that is a blocker: list the candidates in the report.
- Load, through the existing loaders, the textbook content (extraction), curriculum, concepts, Concept Intelligence and
  learning outcomes. Record the counts: concepts N, learning outcomes N. If the textbook text or concepts are missing, blocker.

STEP 3: PREFLIGHT (everything must pass before any model call or render)
  a. Feature on: VIDEO_GENERATION_ENABLED; backend boots; the chapter belongs to the tenant; no active project for this
     chapter (status plan_queued/render_queued/rendering), which the controller also rejects; criticalBlock/visualBlock
     conditions do not apply.
  b. Authorization: the plan credential resolves (PlanCompleter::configured($tenant)); DO Spaces key, secret, endpoint,
     region and bucket are set. Check presence only. The DB user can write lms_video_projects and content_master.
  c. Engine readiness: EngineReadiness::check(true) is ok. It covers Node, Remotion, its ffmpeg/ffprobe, the headless
     browser, Python, voice packages and voice model weights. Every listed problem is a blocker. Report missing installs
     with the exact command for this OS; do not install large downloads unless that was already part of my instruction.
  d. Storage readiness: StorageReadiness::check(true) is ok (video_data column exists, database can hold the MP4);
     lms_video_projects exists with the model's columns; enough free disk (video_generation.frames.min_free_gb).
  e. SPACES DESTINATION MUST MATCH. Required: provider DigitalOcean Spaces, bucket s3-triz, region fra1, object prefix
     public/lms_content_file/ (origin https://s3-triz.fra1.digitaloceanspaces.com/public/lms_content_file/).
     Verify from the real configuration, not from this prompt:
       - config('filesystems.disks.' . config('video_generation.publish_disk')) is an s3 disk whose bucket is s3-triz,
         region fra1 and endpoint host belongs to fra1.digitaloceanspaces.com;
       - the prefix VideoStore::publishVideo() writes to is public/lms_content_file/ (read the code);
       - config('video_generation.publish_url') host is s3-triz.fra1.digitaloceanspaces.com or its CDN edge
         s3-triz.fra1.cdn.digitaloceanspaces.com (the same bucket, which is how existing rows store their URLs).
     Any other bucket, region, prefix or host: stop with a configuration blocker and upload nothing anywhere else.
  f. Concurrency: no other render is running (projects in rendering/render_queued, engine node/chrome processes); the
     engine port range is free. Do not kill processes you did not start.
Print a preflight table (check, result, evidence). No model call, voice or render happens before it is all green.

STEP 4: GENERATE THE PLAN (existing pipeline)
Create the project exactly as VideoGenerationController::generatePlan does (new version number, status plan_queued,
config = the controller's defaults plus my VIDEO_STYLE) and run GenerateVideoPlanJob::handle in-process (no worker).
The plan must be built by the existing PlanGenerator from the loaded textbook, curriculum, concepts, Concept
Intelligence and outcomes.

STEP 5: INDEPENDENT REVIEW AND AUTOMATIC CORRECTION (you review the whole plan yourself)
Read every scene (narration, key points, source quotes, visual template and params, animation beats) and check:
  1. Coverage: every chapter concept and every learning outcome appears in a scene (report N/N for each; no padding,
     no duplicate scenes). Skipping a concept to shorten the video is a failure.
  2. Factual accuracy: each claim is supported by the textbook or curriculum text. Use FactVerifier results and your own
     reading of the source quotes; unsupported claims are failures. Extensions or verbatim textbook sentences that the
     verifier could not match are acceptable only if you confirm them against the source and list them.
  3. Mathematical accuracy: every number, formula, unit and worked step is correct (MathVerifier when enabled, plus
     your own recomputation of every solved example and answer).
  4. Learning-outcome alignment and scene sequencing: simple to hard, prerequisites first, recap and practice after the
     material they test, a clear opening and a closing summary.
  5. Narration quality: natural spoken sentences, age-appropriate, no long compound questions, no text read from
     symbols, consistent terms.
  6. Visual suitability (see step 6).
  7. PlanValidator reports 0 errors and the plan is not blocked by unsupported_visual, monotony or bad_template.
Correct problems ONLY through the existing supported mechanisms: the pipeline's repair rounds, retryPlan, and the
plan-update path that updatePlan uses (which re-validates and records a NarrationRevision). Allow at most 3 repair
cycles. Never edit around a validator, never edit the database directly, never lower a threshold. If mandatory checks
still fail after that, stop with a blocker listing each remaining issue.

STEP 6: TEMPLATE SELECTION AUDIT (dynamic, content-driven)
The planner chooses templates from config/video_visuals.php (and the v2 scene engine where the project's style and flags
use it). You verify the choice is right for the actual content and, where it is not, correct it through step 5's
mechanisms. Do not create or edit templates.
  - Map each scene's educational purpose to a suitable existing template: concept explanation, step-by-step calculation or
    equation walk-through, experiment or process or cycle, labelled diagram or structure, graph, chart or maths
    visualisation, real-life example, interactive-style explanation (prediction, question, reveal), 2D or 3D animation of
    something that really moves or has depth, solved example, practice question, summary and recap. These are examples, not
    subject limits: read the chapter and decide per concept.
  - Not one template for every concept. Report templates_used with counts, and reject plans where one template dominates
    without a content reason or where scenes are only animated text on a slide.
  - Each scene's visual must show the idea (labelled parts, the process moving, the quantity changing, the relationship
    plotted), tied to the sentences being spoken.
  - Every template used is engine_ready for this style; an unsupported template is an error, never a quiet downgrade.
Record the final templates_used table for the report.

STEP 7: AUTOMATIC APPROVAL AND FULL RENDER
- When step 5 and 6 pass, perform the same state transition as approvePlan (plan_ready to render_queued, same fields),
  immediately and without asking. Record in the report that approval was given automatically by this workflow after the
  checks passed, with the check results as evidence.
- Then run RenderVideoJob::handle() for the project from one scratchpad driver that boots the app (no queue worker,
  no other render). This runs voice generation, frame rendering, encode, durable keep, the VideoStore upload to Spaces,
  the content_master insert and read-back, exactly as the job does. Duration is whatever the approved plan needs.
- Monitor progress_percent / progress_stage and the engine STAGE lines without tight polling. On failure, read
  failed_stage and error_message; retry through the same driver (voice cache and kept frames are reused); an
  environment cause that needs no code change (disk space, a taken port) may be fixed if it needs no approval; a code
  defect is a blocker with file and line. If the store step needs more PHP memory, rerun the driver with
  php -d memory_limit=2048M.

STEP 8: AUTOMATIC FINAL VERIFICATION (from the finished video and the database; render nothing else)
  1. lms_video_projects: status ready, no failed_stage, content_master_id set to the new row, version as expected.
  2. content_master: exactly one new row; standard_id, subject_id, chapter_id and sub_institute_id match step 2; category
     Video, file_type mp4, non-empty title and size; show_hide = 0; url is on the verified Spaces host and under
     public/lms_content_file/; the subtitle URL is present and its VTT text matches the narration; video_data present
     and its bytes/md5 match the file.
  3. Spaces: the object exists at that path (HEAD returns 200, content-type video/mp4, content-length equals the file
     size); a Range request returns 206; the CDN/origin URL itself plays (first bytes decode).
  4. The MP4 (engine's ffprobe/ffmpeg): 1920x1080, 30 fps, h264 video and aac audio, duration matches the plan within
     one second, audio and video both start at 0, file size recorded, a full decode with no errors, no unplanned long
     silence or black frames. Extract and look at still frames from the finished file (start, several scenes of different
     templates, end) to judge quality: legible text, nothing clipped under captions, the visual matches the narration.
     Still frames taken from the finished video are allowed; a second video is not.
  5. Coverage: every concept and outcome from step 2 is spoken in the final scenes (N/N), and the templates actually
     used in the manifest match the plan's templates_used.
  6. No unauthorized changes: row counts and checksums of previous content_master video rows and earlier video projects
     for this chapter are unchanged; nothing was unhidden.
  If any check fails, fix it through the pipeline's own retry where possible; otherwise the status is FAILED with the
  evidence. Success requires every check to pass.

STEP 9: FINAL EXECUTION REPORT (facts only; mark anything not verified as not verified)
  Standard, subject, chapter (and chapter id, school id) / Video style
  Concepts covered N/N / Learning outcomes covered N/N / Total scenes / templates_used
  Video duration / resolution / file size
  Plan generation status / Automatic validation and approval status (with the repair cycles used)
  Full video rendering status
  Sample videos generated: 0 / Demo videos generated: 0 / Preview videos generated: 0
  DigitalOcean Spaces upload status and the verified bucket, region and prefix
  Final stored video URL / Video Project ID / Content Master ID
  Playback verification status
  Total execution time (per stage)
  Final status (SUCCESS only if step 8 fully passed) and warnings (unverified facts, extensions, repair notes)
  Repo files changed: none. Scratch scripts and work files, with their full paths.
Leave the row hidden (show_hide = 0). Do not unhide or publish it.
```

---

## Notes for maintainers

- **Spaces host.** The required destination is bucket `s3-triz`, region `fra1`, prefix `public/lms_content_file/`. The existing
  `video_generation.publish_url` writes the CDN edge of that same bucket (`s3-triz.fra1.cdn.digitaloceanspaces.com`), which
  existing rows already use. The prompt accepts either host of that bucket and treats any other bucket, region, prefix or host
  as a blocker. It never edits config to make a check pass.
- **Styles.** The Laravel controller accepts four styles (plus `cinematic_3d_experimental` while its flag is on).
  `cinematic_science` is not wired into Laravel, so it is a blocker under this prompt.
- **Approval is automatic by design.** The validator, fact checker and maths checker still run and still block; Claude's own
  review adds to them and cannot replace them. The report records that no person approved.
- **CLI authorization.** The driver runs outside a web session, so the controller's `perm:lms.content,create` middleware does
  not apply. The prompt mirrors the other gates (feature flag, tenant ownership, credential, active-project check,
  criticalBlock/visualBlock). Running it is the operator's authorization to create and store one video for that school.
- **Not a shortcut.** A `php artisan video:generate {standard} {subject} {chapter} --style=` command doing steps 4 to 7 would
  remove the scratch driver. It is a repo change, so it is not part of this prompt.
- **Truncated brief.** This update follows the requirements as sent; nothing was run and no application code was changed.
