# Phase 10 completion: missing inputs, unused data and testing

Date: 30 December 2026. Nothing is committed, deployed or applied to the live database. No AI calls were made.

## Done

| Item | What changed |
|---|---|
| Revision, remedial and activities ignored outcomes and competencies | Outcomes, competencies and the checked textbook wording of each concept now go into the writer prompts, only when the chapter has them |
| Practical activity ignored Concept Intelligence | Common mistakes and everyday uses of each concept are added to the prompt. Activities generated earlier are not marked out of date |
| Question-to-outcome links unused (U1) | The paper preview shows how many learning outcome codes the paper tests out of those in scope |
| Weak-concept picker (correction to Phase 6) | It read `lms_concept_mastery`, which is empty on the live database, so it would never have shown anything. It now reads the practice ledger (`pal_concept_mastery`) first |
| Missing test classes (N-3) | Rebuilt `tests/Unit/QuestionGeneration/Support`. The suite runs 367 of 367 (before: 252 errors) |
| Defect found by those tests | H5P duplicate check treated `-24` and `24` as the same option and rejected valid maths questions. Fixed |
| Out-of-date tests | H5P tests now expect DeepSeek, which the code uses on purpose; one test used a format that now exists; line endings handled |

## Findings closed without a change

| Item | Reason |
|---|---|
| Goal mapping (U2) | Already reaches lesson plans through the curriculum repository (Phase 4). No report screen was added |
| AI reasoning (U4) | Kept for display only. It is not one of the mandatory lesson plan sections |
| AI reasoning, CI index, chapter crosswalk, H5P and uploaded files | Left unused, as the roadmap proposed |

## Not done

- One continuous run from textbook upload to remediation was not written. The stages are tested separately.
- Page numbers are not sent with the textbook wording: concepts store no page for it.
- Study decks and teacher training do not yet receive the textbook wording (they already receive the chapter text).
- The same minus-sign problem probably exists in duplicate detection for question titles (`ContentLanguage::normaliseQuestion`). It was read in code, not tested or changed, because changing it affects how stored questions are matched.
- No screen was checked in a browser.
