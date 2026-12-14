# pdf-engine CLI and job contract (Step 5)

The engine is a file-in / file-out process. Laravel (or any caller) starts it, reads **stdout** as NDJSON events, and reads the result JSON from the output path. The engine keeps no job database, makes no network calls and never fetches a URL.

Requires **Node 20.16 or later** (tested on Node 24 / Windows 10). Linux verification is pending (see README).

## Command

```
node bin/pdf-engine.mjs extract --input <file.pdf> --output <file.json> [options]
node bin/pdf-engine.mjs describe        # exit codes, error codes, stages as JSON
node bin/pdf-engine.mjs --help          # usage on stderr
```

| Option | Meaning |
|---|---|
| `--input`, `--output` | required; output must end `.json` |
| `--markdown <path.md>` | also write Markdown |
| `--file-name` | original upload name (stored in `source.fileName`) |
| `--job-id` | caller id, echoed in every event and in `doc.job.id` (`[A-Za-z0-9._-]{1,128}`) |
| `--language auto\|hi\|gu\|en\|hi,en` | default `auto`; teachers never choose |
| `--ocr-mode smart\|auto\|verify\|force\|off` | default `smart` |
| `--max-bytes`, `--max-pages`, `--page-limit-mode reject\|truncate` | default reject over-long documents |
| `--page-timeout-ms`, `--doc-timeout-ms` | timeouts |
| `--password-env NAME` / `--password-file P` / `--password-stdin` | passwords are never an argument |
| `--cancel-file P` | cancel when the file appears (the portable mechanism; works on Windows) |
| `--partial-on-abort` | write a labelled partial result when cancelled or timed out |
| `--allowed-root D` (repeatable) | input and output must be inside; symlinks are resolved |
| `--overwrite` | replace existing outputs (default: refuse) |
| `--error-file P` | also write the error object to a file |
| `--config F` | JSON defaults (no passwords) |
| `--progress ndjson\|none`, `--heartbeat-ms N`, `--log-level` | reporting |

## Streams

* **stdout**: only NDJSON. Every line has `v:1`, `jobId`, `ts`, `elapsedMs`, `type`. Types: `started`, `progress`, `heartbeat`, and exactly one terminal `result` or `error`, always last.
* **stderr**: JSON diagnostics (no document text, no passwords, no file contents).
* OCR engine chatter is captured and never reaches stdout.

## Exit codes

| Code | Outcome | Retry class |
|---|---|---|
| 0 | completed | - |
| 10 | partial (some pages not processed or cut by the page limit) | caller decides; output is labelled `partial` |
| 2 | usage / bad option | no |
| 3 | invalid input (missing, not a PDF, corrupt, empty, too large, too many pages, password needed or wrong, path not allowed, URL refused) | no |
| 4 | cancelled | no |
| 5 | timeout | yes |
| 6 | output error (exists, invalid path, write failed) | `output_write_failed` yes, others no |
| 1 | unexpected | yes (message is fixed text; details only on stderr in debug) |

`node bin/pdf-engine.mjs describe` prints the full table of error codes with `retryable`.

## Progress

Stages (real work only): `validating_pdf`, `analyzing_pages`, `extracting_text`, `performing_ocr`, `verifying_text_layers`, `finalizing_output`, `completed`, `failed`, `cancelled`. Table extraction runs inside `extracting_text` and is not a separate stage, because it has no separately measurable progress. `describe` lists the exact set. Each progress event carries `stage, totalPages, processedPages, currentPage, method, percent, elapsedMs, warningCount`. `percent` reaches 100 only on `completed`.

## Result and verification

The `result` event and `doc.job` state: `outcome`, `technicalStatus`, `complete`, `contentVerified`, `verification {level, fullyVerified, reviewRequiredPages, reviewRegions, unresolved, notProcessedPages}`, `retryable`, `resources {peakRssMB, cpuUserMs, cpuSystemMs, wallMs}`, output paths and SHA-256.

**Technical completion is not content verification.** `contentVerified` is `false` unless `doc.integrity.level === 'verified'`; curriculum review and approval stay in Laravel.

## Output JSON Contract (Schema 1.2.0)

The JSON file written to `--output` preserves the full `scholar.pdf-extraction` v1.2.0 document plus `doc.job`:

| Top-level field | Contents |
|---|---|
| `schema` / `engine` | `{ name: "scholar.pdf-extraction", version: "1.2.0" }` and `{ name: "scholar-pdf-engine", version, pdfjs }` |
| `status` | `completed` \| `completed_needs_review` \| `completed_needs_ocr` \| `partial` \| `failed` |
| `source` | `fileName`, `bytes`, `sha256`, `pdfVersion`, `metadata`, `encrypted` |
| `stats` | `totalPages`, `processedPages`, `failedPages`, `notProcessedPages`, `ocrRequiredPages`, `emptyPages`, `ocrPages`, `reviewRequiredPages`, `characters`, `words`, `tables`, `figures` |
| `quality` | `score`, `level`, `scripts`, `languageGuess`, `pagesNeedingOcrFraction` |
| `ocr` | Document OCR summary (`mode`, `dpi`, `concurrency`, `pages`, `languages`, `requestedLanguages`, `meanConfidence`, `failedPages`, `ocrMs`, `textLayerSelectedPages`, `ocrSelectedPages`) |
| `integrity` | `level` (`verified` \| `partially_verified` \| `needs_review`), `fullyVerified`, `reasons`, `pages` (by trust bucket), `reviewRegions`, `unresolved`, `notProcessed`, `latinVerification` |
| `logicalTables` | Cross-page linked table groups (`id`, `tableIds`, `pages`, `columns`, `header`, `headerRepeated`, `confidence`, `reasons`, `warnings`, `rowCount`, `reviewRequired?`) |
| `paragraphLinks` | Cross-column / cross-page linked paragraph fragments (`from`, `to`, `confidence`, `reasons`) |
| `warnings` | Document and page extraction warnings (`code`, `message`, optional `page`/`pages`/`bbox`) |
| `pages[]` | Per-page records: `pageNumber`, `status`, `width`, `height`, `extraction` (method, source, status, verified, reviewRequired, routing), `textLayer` (untouched original), `ocrResult` (when OCR ran), `selected` (`{ source, text }`), `text`, `blocks[]` (with `page`, `bbox`, `method`, `readingOrder`), `tables[]` (with `rows`, `cells[].bbox`, `continuedFrom`, `continuesOn`), `figures[]`, `regions[]`, `language` (`scripts`, `languageGuess`), `warnings[]`; or `status: "not_processed"` + `reason` |
| `job` | Job metadata added by `runJob`: `id`, `outcome`, `exitCode`, `complete`, `technicalStatus`, `contentVerified`, `verification`, `retryable`, `finishedAt`, `resources`, `interface` |

## Reusable worker interface (`runJob`)

`src/job/run-job.mjs` exports `runJob(req, { onEvent, signal, log })` around `extractPdf()`. Both `bin/pdf-engine.mjs` (local CLI) and a future authenticated internal HTTP worker share `runJob()` so validation, progress events, timeouts, cancellation, and atomic file commits behave identically. See `docs/HTTP-WORKER-DESIGN.md` for the HTTP worker design and security requirements (not implemented in Step 5).

## File safety

Input is never modified or deleted. Output is staged in a hidden `.pdf-engine-*` directory next to the target (same filesystem), Markdown is committed before JSON, and the JSON file is the commit marker. An existing file is never replaced without `--overwrite` (atomic no-clobber link). Failed, cancelled or timed-out jobs write nothing unless `--partial-on-abort`, and then `doc.job.outcome` says so. The staging directory is removed on success, failure and cancel; it can remain only after SIGKILL, and a caller may delete stale `.pdf-engine-*` directories.

## Cancellation

* Graceful: SIGINT/SIGTERM (a second signal exits 4 at once), or `--cancel-file`.
* On Windows `child.kill()` ends a process abruptly, so Laravel should create the cancel file and allow a few seconds before killing.
* A watchdog stops the job at `doc-timeout + 5 s` and force-exits 10 s later.
