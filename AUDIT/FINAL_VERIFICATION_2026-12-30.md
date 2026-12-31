# Final verification and approvals needed

Date: 30 December 2026. All ten phases have code in place. **Nothing is committed, pushed, deployed or applied to the live database**, so nothing is live yet.

## Checks

| Check | Result |
|---|---|
| Typecheck | Pass |
| `npm test` | 2198 of 2199. The failure is older, in `packages/intelligence-client` |
| Question generation tests | 367 of 367 |
| Lesson planning tests | 32 unit, 10 feature pass |
| Video tests | 123 pass |
| LMS and mastery tests | 17 (5 skipped), 22, 30 pass |
| Document tests | 240 run: 64 skipped and 14 errors. All 14 are in `PdfBatchCheckpointIsolatedTest` (test cleanup fails when its setup does not run; that file was not changed) |
| Lint | Changed files have the same error count as before this work; new files are clean. The repository as a whole still has 4,615 older errors |

Older failures that remain in study deck, course presentation and AI provider tests were there before this work. No browser testing and no real AI run were done.

## Needs your approval, in this order

1. Browser check of the new screens: curriculum, teacher picker, lesson shortfall, practical review, class weak concepts, training progress, video rewrite, exam blueprint, marking queue, report-card panel.
2. Commit, then deploy backend and frontend.
3. Run migrations by path (never all at once). From this round: `2026_12_30_000001`, `000002`, `000003`, `100000` (answer review menu), `110000` (H5P final answers).
4. Restart queue workers and apply `deploy/supervisor-other-queues.conf`.
5. Concept Intelligence backfill (`lms:intelligence-backfill`), after reviewing its dry run.
6. Exam mastery: dry run, apply, then `PAL_MASTERY_FROM_EXAMS=true`.
7. Provider settings: a working non-Gemini fallback key, and paid runs to prove generation, video and failed-scene rewrite.
8. Video server: ffmpeg, renderer, voice runtime, private storage; separate approval before existing files are changed.

## Decisions waiting for you

- Confirm the six mandatory lesson plan sections.
- Hide the four template-text rows of school 1 (content ids 64110, 64111, 64096, 64097).
- A holding store for failed questions (a new table).
- Textbook figure reuse rights.
- Copy `C:\vivek work\backups\teacher-resource-scripts-2026-12-30.tar.gz` to another machine.
