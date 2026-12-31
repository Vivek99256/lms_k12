# Phase 4 completion report: curriculum and Concept Intelligence (2026-12-30)

Status: C1 to C3 done in code and tested locally; C4 not started. Not committed or deployed. No live data written.

## Changes

| Item | Change |
|---|---|
| C1 two curriculum stores | On the curriculum screen, approved `curriculum_*` themes and outcomes are now shown first; the `lms_curriculum` store is the fallback. A year with no approved rows is unchanged. Rollback: `CURRICULUM_REFERENCE_FIRST=false`. |
| C2 sparse Concept Intelligence | New command `lms:intelligence-backfill` (dry run unless `--apply`) fills only empty Evidence and Relationships from stored data, keeps a JSON backup per row and can restore it. **Not applied to live data.** |
| C3 unreviewed concepts | Rejected and hidden concepts are no longer used for questions, assessments, lesson content, decks, study documents or video. Flagged and low-confidence ones are still used; lesson plans now warn about them. |

Database changes: none. Migrations: none.

## Read-only figures from the live database

- 308 chapter rows with stored Concept Intelligence, 5,385 concept entries.
- A backfill would change 297 rows: Evidence for 4,950 concepts, Relationships for 4,057.
- 5,296 concepts have no rubric. These are not filled: a rubric is a judgement.
- All approved `curriculum_*` scopes found also exist in the old store (school 1), so their curriculum screen will change.
- No concept is currently marked rejected; 476 are hidden.

## Tests

| Test | Result |
|---|---|
| Concept eligibility, backfill rules, curriculum source choice (new) | 2, 1 and 1 passed |
| Curriculum chapter mapping | 18 passed (needs a synchronous lesson plan queue) |
| Assessment retry and cost, question bank plan | 17 and 6 passed |
| Study deck and course presentation files with failures | Failure counts identical with the original files |
| Curriculum API isolated test | 19 skipped (its isolated database is not set up here) |

The curriculum screen itself was not checked in a browser.

## Not done

- **C1 other readers** (curriculum context for PAL, lesson plan lookup, outcome APIs, planning agents) still read the store they read before. Lesson plan generation already uses `curriculum_*`. Outcome analytics stays on old IDs until a `legacy_outcome_id` column is approved.
- **C4 textbook figures:** not started. Publisher rights for reusing textbook figures must be confirmed first.

## Needs your approval or action

1. Apply the backfill on live data (it may trigger lesson plan updates).
2. Confirm whether textbook figures may be reused (unblocks C4).
