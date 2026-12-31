# Phase 9 completion: mastery and personalised learning

Date: 30 December 2026. Nothing is committed, deployed or applied to the live database. No AI calls were made.

## How the existing algorithm was analysed

Mastery is Bayesian knowledge tracing replayed from `pal_learning_evidence`. It only read right or wrong (`score >= 0.5`). All 738 question responses in the live ledger are exactly 0 or 1.

So part marks are now weighted: the update mixes the "right" and "wrong" outcomes by the share of marks earned. For 0 and 1 the result is identical to before, so no existing mastery value changes. This replaces the proposed 50% threshold.

## Done

| Item | What changed |
|---|---|
| Q6 / U6 Marks do not update mastery | The quiz hand-off now also serves online exams and approved, published scan sheets. Each run adds, corrects or removes evidence, then replays |
| Final marks only | Answers waiting to be marked give nothing; a sheet that is not approved and published gives nothing and takes back what it gave |
| School isolation | Only concepts belonging to the school of the paper are counted (about 4% of tagged live questions point at another school's concept and are skipped) |
| Re-marked homework | Homework marked again is now re-read. A mark a teacher entered is not replaced |
| Backfill and rollback | `php artisan pal:exam-mastery` (dry run by default), `--apply`, `--remove` |

Checks: quiz tests (10) pass before and after the new migration, exam tests (2) pass, `PalMasteryLadderTest` and lesson planning tests (10) pass. Run on a throwaway local database only.

## Not covered

- Assignments and other homework that store only a total: without question-level marks there is no concept to credit.
- Career Intelligence subject evidence still counts only `right` and `wrong`, so part-marked written answers are left out of it.
- No dry run against live data: it needs the new migration there.

## Switched off until you approve

`PAL_MASTERY_FROM_EXAMS` is `false`, so saving marks does not yet move mastery. Order to enable:

1. Run migration `2026_12_30_000003_add_source_to_quiz_mastery_evidence.php` (needs the earlier quiz evidence table).
2. `php artisan pal:exam-mastery --source=online_exam` and `--source=scan_sheet` (dry run), review the counts.
3. Run again with `--apply`.
4. Set `PAL_MASTERY_FROM_EXAMS=true`.

`/pal/review` (P2-C) also still needs its menu migration.
