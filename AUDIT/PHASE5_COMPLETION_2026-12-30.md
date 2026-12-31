# Phase 5 completion report: lesson planning and timetable (2026-12-30)

Status: L1 to L4 done in code and tested locally. Not committed or deployed. No live data written.

## Changes

| Item | Before | After |
|---|---|---|
| L1 two planners, different counts | The term planner estimated its own period count and stretched or shrank chapters to fill the term | A chapter with its own lesson plan keeps that count; only other chapters share the rest. A shortfall and the unscheduled chapters are reported on the term plan |
| L2 scheduling, homework, student view | Code committed, but its scheduling tests are not in the repository | Four new tests cover scheduling, recording, homework and the student timetable |
| L3 manual scheduling for an unmapped user | The screens sent the signed-in user as teacher and the server rejected administrators | The three scheduling screens have a teacher picker |
| L4 plan waits for all 18 sections | Any empty section blocked the plan | Only six mandatory sections block: overview, knowledge, objectives, outcomes, pedagogy, assessment blueprint. The rest are optional and the plan is labelled an incomplete draft |

The list of mandatory sections is an academic judgement made during implementation. It is `mandatory_sections` in `config/lessonplans.php`; please confirm or change it.

Existing term plans change only when regenerated. Approved and hand-edited chapter plans are untouched.

Database changes: none. Migrations: none.

## Tests

| Test | Result |
|---|---|
| Term planner distribution (new) | 3 passed |
| Lesson schedule flow (new) | 4 passed |
| Mandatory sections (new), with the other lesson planning unit tests | 32 passed |
| Lesson planning feature tests | 10 passed |
| Lesson plan generation, recovery, without valid intelligence (isolated) | 54, 9 and 11 passed with the timetable watcher off |
| Frontend type check | Passed |
| Frontend tests | 2,191 of 2,192 passed |

The one frontend failure is in `packages/intelligence-client` (the client has no method list entry for three operations in its OpenAPI file). That package is unchanged by this work.

Lint errors that remain in `LessonIntelligencePanel.tsx` and the course master lesson plan page were there before this phase.

## Not verified

- No browser check of the teacher picker or the shortfall message.
- The deployed server's commit, flags and lesson plan worker (L2) have not been checked.

## Deployment readiness

Ready to deploy with the other phases. Scheduling on the server needs `LESSON_PLAN_AUTO_SCHEDULE` set as intended and a running lesson plan worker.
