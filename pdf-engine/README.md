# pdf-engine

Server-side PDF text extraction and offline OCR (English, Gujarati, Hindi) for the curriculum/textbook pipeline.
Separate package, separate lockfile, never imported by the Next.js app (same pattern as `video-engine` / `voice-engine`).

Status: **Steps 1–5 implemented** (extraction, offline OCR, smart routing/tables, and CLI/job wrapper). Laravel queue integration is Step 6.

## Setup

    cd pdf-engine
    npm ci            # exact pinned versions; no global packages, no PATH changes
    npm test          # copies language models to resources/tessdata on first use

## What is local

| Resource | Source (all inside this package) |
|---|---|
| OCR worker + WASM core | `node_modules/tesseract.js`, `node_modules/tesseract.js-core` (loaded by `require`, no `corePath`) |
| Language models | `@tesseract.js-data/{eng,guj,hin}` `4.0.0_best_int`, copied to `resources/tessdata` (gitignored, rebuilt by `ensureTessdata()`) |
| PDF fonts / CMaps | `pdfjs-dist/standard_fonts`, `pdfjs-dist/cmaps` passed as file paths |
| Canvas | `@napi-rs/canvas` (prebuilt native binary, no Cairo/system libs) |

`langPath` MUST always be passed to tesseract.js; if it is omitted the library downloads models from a CDN. `tests/offline.test.mjs` runs everything with the network blocked and `block-network.cjs` is used as a negative control.

## Production requirements (Linux)

- Node >= 20.16 (tested on 24.18). Use the same major as the Laravel host runs for `video-engine`.
- `@napi-rs/canvas` installs a per-platform optional package. Install with `npm ci` **on the target OS/arch** (linux-x64-gnu, or `-musl` on Alpine). Do not copy a Windows `node_modules`.
- glibc >= 2.18 for the gnu build. No Poppler, Tesseract, Cairo or fontconfig needed.
- Rendering uses only the bundled pdfjs fonts (`useSystemFonts: false`) so output does not depend on host fonts. Embedded fonts in the PDF are used as is. `scripts/make-fixtures.mjs` is the only code needing system Indic fonts (Noto Sans Gujarati/Devanagari) and is not run in production.
- `npm ci --ignore-scripts` is fine; the only install script is tesseract.js's funding notice.
- Memory: plan for ~250 MB RSS per OCR worker plus one page bitmap (A4 @150 dpi ≈ 7 MB RGBA).

## Step 3 — scanned pages and OCR verification

`extractPdf(bytes, { ocr: { mode, languages, dpi, concurrency, pageTimeoutMs, docTimeoutMs, preprocess, includeWords } })`

- `mode: 'off'` (default, identical to Step 2) · `'auto'` (pages that need OCR + Indic text that only passed structural checks) · `'verify'` (every page with text) · `'force'`.
- `languages`: omit/`'auto'` to detect from the script actually read; or `'hi'`, `['gu','en']`. Unknown language -> `invalid_option`.
- Page fields added (schema 1.1.0): `extraction`, `selected`, `textLayer` (original, untouched), `ocrResult` (text, words, lines, blocks, tables, confidence, preprocessing, orientation, timing), `verification` (regions, metrics, substitution pattern, decision). Main `blocks/tables/text` come from the selected source.
- OCR confidence is the engine's score, not accuracy. Neither text is ever edited or merged; disagreement without evidence -> `review_required`.
- Tools: `scripts/make-scan-fixtures.mjs`, `scripts/eval-preprocess.mjs --exp dpi|preprocess|erase|lang`, `scripts/eval-real.mjs <pdf> <pages>`.

## Step 4 — mixed PDFs, region OCR and layout accuracy

`extractPdf(bytes, { ocr: { mode: 'smart', latinVerification: { policy, sampleRate, escalate } } })` — `smart` is the production mode: no manual choice per document.

- **Routing is per page, then per region.** A page with no usable text layer is OCR-read as a whole page. Indic text that only passed structural checks (or looks damaged) is compared with OCR. Reliable Latin text is used directly, except pages picked by the Latin policy. A text page with a picture gets *region OCR* only: the picture is rendered once, cropped, read, and what is new is merged into reading order. `page.extraction.routing` says what ran and why.
- **Latin policy** (`policy`): `sample` (default: every `1/sampleRate`-th page starting with page 1, plus every suspicious page: replacement/control characters, legacy fonts, vowel-less words, irregular case), `suspicious`, `all`, `off`. Sampling never makes the other pages "verified". It escalates to every unchecked Latin page only on a *consistent substitution pattern* (a mapping error). A plain disagreement stays a review item on that page; OCR is never chosen merely for disagreeing.
- **Nothing is merged silently.** A region keeps the text-layer text, the OCR text, the selected text, coordinates, language and status (`text_layer`, `ocr_added`, `duplicates`/`conflict`/`uncertain` → review). OCR lines that repeat the text layer are dropped as duplicates (`duplicatesDropped`); different text at the same place is a conflict with both readings kept. Doubtful low-confidence lines (and lines in a script the page never uses) are set aside, never entered as text.
- **Every block has `method`** (`text_layer`, `ocr`, `ocr_region`); every page has `regions[]` (`kind: page | ocr_region | text_layer`). Region blocks carry `regionId` and `inFigure`.
- **`doc.integrity`**: `level` (`verified` | `partially_verified` | `needs_review`), per-page trust (`verified`, `text_layer_unverified`, `text_layer_with_regions`, `ocr_single_source`, `review_required`, `failed`), `reviewRegions`, `unresolved`, `notProcessed`, and the Latin policy used. A document with unchecked, OCR-only or unresolved pages is never `verified`.
- **Tables**: unruled aligned tables now keep wrapped cells (row spacing decides row vs wrapped line) and exclude list items; ruled tables split a header band drawn as one shape into its columns, release a note box that shares the frame, recover a last row that lost its ruling lines (`inferred` cells), and shaded-box tables (NCERT learning outcomes) are rebuilt from the fills (`detection: shaded`, `ruled+shaded`). Cells with several items also carry `paragraphs`. A single bordered box, or shading strips around one text column, is a boxed paragraph, not a table.
- **Continuation links** (`doc.logicalTables`, `doc.paragraphLinks`, `continuedFrom`/`continuesOn`): tables that carry on over a page break and paragraphs cut by a column or page break are *linked*, never merged; every link has `confidence` and `reasons`, and a weak one is `reviewRequired`.
- Schema 1.2.0 (additive). Tools: `scripts/make-mixed-fixtures.mjs` (needs Edge/Chrome + Windows fonts), `scripts/eval-step4.mjs <pdf> <outDir> [--mode smart|auto|off|force] [--policy sample|all|suspicious|off]` (time, peak RSS, integrity, JSON + Markdown).

## Step 5 — CLI and reusable worker interface

- CLI entrypoint: `node bin/pdf-engine.mjs extract --input <file.pdf> --output <file.json> [--markdown <file.md>] [--job-id <id>]` (defaults to `--ocr-mode smart` and `--language auto`; stdout is NDJSON events only, stderr is structured JSON diagnostics).
- Contract discovery: `node bin/pdf-engine.mjs describe` prints the exact exit codes, error codes with `retryable` flags, stages, and defaults.
- Reusable worker core: `src/job/run-job.mjs` (`runJob`) wraps `extractPdf()` with path/signature/size/page validation, NDJSON progress, cancel-file and signal abort handling, atomic staging/commit, and resource usage reporting.
- Full specification: `docs/CLI.md` and `docs/HTTP-WORKER-DESIGN.md` (HTTP worker design/security spec only; not implemented until deployment requires it and it is approved separately).
