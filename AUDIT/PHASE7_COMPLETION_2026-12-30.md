# Phase 7 completion report: video (2026-12-30)

Status: R6 done in code and tested locally. R7 needs the server. Not committed or deployed. No live data written, no paid AI calls, no render.

## Failure groups (read-only, live database)

| Cause | Projects |
|---|---|
| Provider busy, billing or quota, rejected key, retired model, providers paused | 9 |
| Model skipped scenes | 3 |
| Stopped by an automated run during an investigation | 2 |
| Plan could not be written (no detail) | 2 |
| Renderer (scene timing), disk full, database video-size limit | 1 each |

Most failures are provider account or server causes. Rewriting scenes does not fix those.

## Changes

| Item | Change |
|---|---|
| R6 revise only failing scenes | The plan review screen has "Rewrite failing scenes" when problems stop approval. It runs in the background, keeps passing scenes word for word, and returns the plan unchanged if the rewrite fails |
| Phase 4 regression found here | The offline video guard test failed because of the concept filter added in Phase 4. The import is now declared and allowed. The Phase 4 report did not catch this |

Database changes: none. Migrations: none.

## Tests

| Test | Result |
|---|---|
| Video generation unit tests, including the new revision failure test | 123 passed |
| Frontend type check and lint on changed files | Passed |

## Not done

- **R7:** the flag, voice runtime, renderer, user rights and one end-to-end MP4 must be checked on the server.
- A real rewrite run has not been tried; it calls Gemini.
- The disk space and database video-size failures are server settings for the host administrator.

## Deployment readiness

Ready to deploy. Needs the existing video queue worker.
