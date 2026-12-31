# Teacher training deck agent

Teacher Workspace > Generate content > Teacher Presentation is written by the agent in the Laravel backend, not by Gamma.

## Flow
1. The drawer asks which scope: Whole chapter or Single concept (plus optional teaching objective and language).
2. `POST /api/lms/gamma-content-master` (content_type `Teacher training presentation`, `scope`, `concept_id`, `teaching_objective`, `language`).
   The controller answers at once: a stored deck of the same scope is reused; otherwise `GenerateTeacherTrainingJob` is queued (`ai_docs` pool) and the response is `202 { pending: true }`.
3. The job calls `ContentGenerationService::generateTeacherTraining` -> `TeacherTrainingDeckService`:
   a fixed slide plan, written in several model calls. A single-concept deck is the 18-slide structure Teacher Workspace has always used (objectives, why the pedagogy must match, concept snapshot, prerequisites, pedagogy in practice, application and misconceptions, differentiation, teacher role, assessment design, 40-minute lesson plan, digital tools, challenges, reflection, action plan, design activity, feedback). A whole-chapter deck is 5 framing slides, 2 slides per concept (snapshot, pedagogy in practice) and 7 chapter-level slides (differentiation, teacher role, assessment design, lesson sequence, tools and challenges, reflection and action plan, feedback). Each reply must give exactly the planned slides with the planned titles, in order, and every concept slide must carry its concept; otherwise it is asked for again once, then rejected. Facts come only from the chapter text (`document_extractions.md_content`); concept intelligence shapes the teaching.
4. Checks before storing: every slide has a title and a `Source:` line, at most 90 body words, at most 7 bullets, no emoji or inline style, concept names only from the chapter, every concept covered, and the deck has strategy, example, activity and assessment blocks. A slide that fails is asked for once more with the reasons; a deck that still fails is not stored. Numbers that do not appear in the chapter text are returned as warnings.
5. The deck is stored as an editable `.pptx` in `content_master` (category `Teacher training presentation`, `concept_id` null for a chapter deck). The drawer polls `GET /api/lms/teacher-training-status` and reloads when it is stored.

## Configuration
- `CLAUDE_TEACHER_TRAINING_AGENT=false` restores the old Gamma path without a deploy.
- Queue pool, retries and backoff are the study-document ones (`config/ai_queue.php`, `docs`).
- A chapter with no extracted textbook text is refused with a clear message.

## Known limits
- The teacher preview is the final factual review: the checks prove structure, coverage and sources, not truth.
- The "Intelligence options" ticks do not apply to this deck; it always uses all concept intelligence.
- Generate again on a scope that already has a deck reuses it; `replace: true` writes a new one and hides the old.
