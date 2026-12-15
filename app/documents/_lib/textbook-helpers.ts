import { formatBytes } from './expand-upload';
import type {
  Coverage,
  CoverageStatus,
  ReviewChapter,
  ReviewConcept,
  ReviewSubtopic,
  ReviewTopic,
  StoredTree,
  TextbookRow,
  TextbookStage,
  TextbookSummary,
} from './textbook-schemas';

export type {
  Coverage,
  CoverageStatus,
  ReviewChapter,
  ReviewConcept,
  ReviewSubtopic,
  ReviewTopic,
  StoredChapter,
  StoredConcept,
  StoredTopic,
  StoredTree,
  TextbookApproveResult,
  TextbookReview,
  TextbookRow,
  TextbookStage,
  TextbookSummary,
} from './textbook-schemas';

export const TEXTBOOK_STAGE_LABEL: Record<TextbookStage, string> = {
  upload_pending: 'Upload pending',
  uploaded: 'Uploaded',
  queued: 'Queued',
  extracting_text: 'Extracting text',
  running_ocr: 'Processing OCR',
  matching_chapters: 'Matching chapters',
  extracting_topics: 'Extracting topics',
  extracting_concepts: 'Extracting concepts',
  ready_for_review: 'Ready for review',
  storing: 'Storing in database',
  completed: 'Completed',
  failed: 'Failed',
};

const WORKING = 'bg-amber-50 text-amber-800';

export const TEXTBOOK_STAGE_BADGE: Record<TextbookStage, string> = {
  upload_pending: 'bg-slate-100 text-slate-700',
  uploaded: 'bg-slate-100 text-slate-700',
  queued: 'bg-slate-100 text-slate-700',
  extracting_text: WORKING,
  running_ocr: WORKING,
  matching_chapters: WORKING,
  extracting_topics: WORKING,
  extracting_concepts: WORKING,
  ready_for_review: 'bg-indigo-50 text-indigo-700',
  storing: WORKING,
  completed: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
};

/** Stages in which the server is still working, so the list keeps polling quickly. */
export function isTextbookBusy(stage: TextbookStage): boolean {
  return stage !== 'ready_for_review' && stage !== 'completed' && stage !== 'failed';
}

/** The server's flags decide; a flag is ignored while the textbook is busy or in the wrong state. */
export function canRetryTextbook(row: Pick<TextbookRow, 'stage' | 'can_retry'>): boolean {
  return row.can_retry && !isTextbookBusy(row.stage);
}

export function canCancelTextbook(row: Pick<TextbookRow, 'stage' | 'can_cancel'>): boolean {
  return row.can_cancel && isTextbookBusy(row.stage);
}

export function canReviewTextbook(row: Pick<TextbookRow, 'stage' | 'can_review'>): boolean {
  return row.can_review && (row.stage === 'ready_for_review' || row.stage === 'completed' || row.stage === 'failed');
}

/** "about 4 min" / "about 1 h 5 min"; only for an estimate the server chose to send. */
export function formatEta(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  if (min < 60) return `about ${min} min`;
  return `about ${Math.floor(min / 60)} h ${min % 60} min`;
}

export function textbookProgressText(row: TextbookRow): string | null {
  if (!isTextbookBusy(row.stage)) return null;
  const pct = row.progress_percent !== null ? `${row.progress_percent}%` : null;
  const batch = row.extraction?.batch;
  if (batch && row.total_pages && row.processed_pages !== null) {
    const done = Math.min(row.processed_pages, row.total_pages);
    return `Page ${done} of ${row.total_pages} · part ${Math.min(batch.completed + 1, batch.total)} of ${batch.total}${pct ? ` · ${pct}` : ''}`;
  }
  if (row.total_pages && row.processed_pages !== null) {
    const done = Math.min(row.processed_pages, row.total_pages);
    return `Page ${done} of ${row.total_pages}${pct ? ` · ${pct}` : ''}`;
  }
  return pct;
}

export const COVERAGE_LABEL: Record<CoverageStatus, string> = {
  covered: 'Covered',
  partial: 'Partly covered',
  needs_attention: 'Needs attention',
  not_extracted: 'Not extracted',
};

export const COVERAGE_BADGE: Record<CoverageStatus, string> = {
  covered: 'bg-emerald-50 text-emerald-700',
  partial: 'bg-amber-50 text-amber-800',
  needs_attention: 'bg-red-50 text-red-700',
  not_extracted: 'bg-slate-100 text-slate-700',
};

/** A chapter is shown as fully covered only when the server says so. */
export function isFullyCovered(coverage: Pick<Coverage, 'status'>): boolean {
  return coverage.status === 'covered';
}

/** "–" when the server has no number; never a made-up zero. */
export function numText(value: number | null | undefined): string {
  return value === null || value === undefined ? '–' : String(value);
}

export const MAPPING_LABEL: Record<ReviewChapter['mapping']['status'], string> = {
  matched: 'Matched',
  suggested: 'Suggested match',
  unmatched: 'Not matched',
  skipped: 'Skipped',
  manual: 'Chosen by reviewer',
};

// ---------------------------------------------------------------------------
// Upload validation (PDF only, same size cap as the other uploads)
// ---------------------------------------------------------------------------

/** Size limit text for the dialog, from the server's own limit (a textbook can be far larger than other uploads). */
export function limitText(bytes: number): string {
  return formatBytes(bytes);
}

export interface TextbookUploadCheck {
  accepted: File[];
  errors: string[];
}

/** maxBytes is the server limit; null when the server sent none, in which case only the server checks the size. */
export function validateTextbookFiles(files: File[], maxBytes: number | null): TextbookUploadCheck {
  const accepted: File[] = [];
  const errors: string[] = [];
  for (const f of files) {
    const isPdf = f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf';
    if (!isPdf) {
      errors.push(`${f.name}: only PDF files can be uploaded as a textbook.`);
    } else if (f.size === 0) {
      errors.push(`${f.name}: the file is empty (0 bytes).`);
    } else if (maxBytes !== null && f.size > maxBytes) {
      errors.push(`${f.name}: the file is ${formatBytes(f.size)}, which is over the ${limitText(maxBytes)} limit.`);
    } else {
      accepted.push(f);
    }
  }
  return { accepted, errors };
}

// ---------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------

export interface ItemCounts {
  topics: number;
  subtopics: number;
  concepts: number;
}

/** Counts of the items in a review chapter that are still included, for the live dialog totals. */
export function countIncluded(topics: ReviewTopic[]): ItemCounts {
  const out: ItemCounts = { topics: 0, subtopics: 0, concepts: 0 };
  for (const t of topics) {
    if (!t.included) continue;
    out.topics += 1;
    out.concepts += t.concepts.filter((c) => c.included).length;
    for (const s of t.subtopics) {
      if (!s.included) continue;
      out.subtopics += 1;
      out.concepts += s.concepts.filter((c) => c.included).length;
    }
  }
  return out;
}

export function countAllConcepts(topic: ReviewTopic | ReviewSubtopic): number {
  const own = topic.concepts.length;
  const nested = 'subtopics' in topic ? topic.subtopics.reduce((n, s) => n + s.concepts.length, 0) : 0;
  return own + nested;
}

/** Totals of the stored tree; these come from the database, not from the extraction. */
export function treeTotals(tree: StoredTree): ItemCounts & { chapters: number } {
  return tree.chapters.reduce(
    (acc, ch) => ({
      chapters: acc.chapters + 1,
      topics: acc.topics + ch.topics,
      subtopics: acc.subtopics + ch.subtopics,
      concepts: acc.concepts + ch.concepts,
    }),
    { chapters: 0, topics: 0, subtopics: 0, concepts: 0 },
  );
}

export function hasAnyTotals(s: TextbookSummary | null): boolean {
  return s !== null && Object.values(s).some((v) => v !== null);
}

// ---------------------------------------------------------------------------
// Review edits
// ---------------------------------------------------------------------------

export type ConceptEdit = {
  key: string;
  name?: string;
  description?: string | null;
  definition?: string | null;
  included?: boolean;
  approved?: boolean;
  move_to_topic_key?: string | null;
  merge_into?: string | null;
};

export interface TopicEdit {
  key: string;
  name?: string;
  included?: boolean;
  approved?: boolean;
  merge_into?: string | null;
  concepts?: ConceptEdit[];
  subtopics?: Array<{ key: string; name?: string; included?: boolean; approved?: boolean; concepts?: ConceptEdit[] }>;
}

export interface TextbookReviewEdits {
  chapters: Array<{ key: string; chapter_id?: number | null; skip?: boolean; topics?: TopicEdit[] }>;
}

/** Reviewer-only fields that exist while editing; evidence and page numbers stay as the server sent them. */
export type DraftConcept = ReviewConcept & { merge_into?: string | null; move_to_topic_key?: string | null };
export type DraftSubtopic = Omit<ReviewSubtopic, 'concepts'> & { concepts: DraftConcept[] };
export type DraftTopic = Omit<ReviewTopic, 'concepts' | 'subtopics'> & {
  merge_into?: string | null;
  concepts: DraftConcept[];
  subtopics: DraftSubtopic[];
};
export type DraftChapter = Omit<ReviewChapter, 'topics'> & { topics: DraftTopic[] };

function conceptEdit(orig: ReviewConcept | undefined, now: DraftConcept): ConceptEdit | null {
  const e: ConceptEdit = { key: now.key };
  let changed = false;
  if (!orig || now.name !== orig.name) { e.name = now.name; changed = true; }
  if (!orig || now.description !== orig.description) { e.description = now.description; changed = true; }
  if (!orig || now.definition !== orig.definition) { e.definition = now.definition; changed = true; }
  if (!orig || now.included !== orig.included) { e.included = now.included; changed = true; }
  if (!orig || now.approved !== orig.approved) { e.approved = now.approved; changed = true; }
  if (now.move_to_topic_key) { e.move_to_topic_key = now.move_to_topic_key; changed = true; }
  if (now.merge_into) { e.merge_into = now.merge_into; changed = true; }
  return changed ? e : null;
}

function conceptEdits(orig: ReviewConcept[], now: DraftConcept[]): ConceptEdit[] {
  const byKey = new Map(orig.map((c) => [c.key, c]));
  return now.flatMap((c) => {
    const e = conceptEdit(byKey.get(c.key), c);
    return e ? [e] : [];
  });
}

/**
 * Only what the reviewer changed, so a save never overwrites what the server did not show as edited.
 * Evidence, pages and keys are never sent as editable values.
 */
export function buildReviewEdits(original: ReviewChapter[], draft: DraftChapter[]): TextbookReviewEdits {
  const origByKey = new Map(original.map((c) => [c.key, c]));
  const chapters: TextbookReviewEdits['chapters'] = [];

  for (const ch of draft) {
    const o = origByKey.get(ch.key);
    if (!o) continue;
    const entry: TextbookReviewEdits['chapters'][number] = { key: ch.key };
    let changed = false;
    if (ch.mapping.chapter_id !== o.mapping.chapter_id) { entry.chapter_id = ch.mapping.chapter_id; changed = true; }
    if (ch.skip !== o.skip) { entry.skip = ch.skip; changed = true; }

    const topics: TopicEdit[] = [];
    const topicByKey = new Map(o.topics.map((t) => [t.key, t]));
    for (const t of ch.topics) {
      const ot = topicByKey.get(t.key);
      if (!ot) continue;
      const te: TopicEdit = { key: t.key };
      let tChanged = false;
      if (t.name !== ot.name) { te.name = t.name; tChanged = true; }
      if (t.included !== ot.included) { te.included = t.included; tChanged = true; }
      if (t.approved !== ot.approved) { te.approved = t.approved; tChanged = true; }
      if (t.merge_into) { te.merge_into = t.merge_into; tChanged = true; }
      const ce = conceptEdits(ot.concepts, t.concepts);
      if (ce.length > 0) { te.concepts = ce; tChanged = true; }
      const subByKey = new Map(ot.subtopics.map((s) => [s.key, s]));
      const subs: NonNullable<TopicEdit['subtopics']> = [];
      for (const s of t.subtopics) {
        const os = subByKey.get(s.key);
        if (!os) continue;
        const se: NonNullable<TopicEdit['subtopics']>[number] = { key: s.key };
        let sChanged = false;
        if (s.name !== os.name) { se.name = s.name; sChanged = true; }
        if (s.included !== os.included) { se.included = s.included; sChanged = true; }
        if (s.approved !== os.approved) { se.approved = s.approved; sChanged = true; }
        const sce = conceptEdits(os.concepts, s.concepts);
        if (sce.length > 0) { se.concepts = sce; sChanged = true; }
        if (sChanged) subs.push(se);
      }
      if (subs.length > 0) { te.subtopics = subs; tChanged = true; }
      if (tChanged) topics.push(te);
    }
    if (topics.length > 0) { entry.topics = topics; changed = true; }
    if (changed) chapters.push(entry);
  }
  return { chapters };
}

export function hasEdits(edits: TextbookReviewEdits): boolean {
  return edits.chapters.length > 0;
}

/** Chapters that are unmatched, not skipped and not given a chapter by the reviewer: these block "approve all". */
export function unmappedChapters(chapters: Array<Pick<ReviewChapter, 'key' | 'name' | 'skip' | 'mapping'>>): string[] {
  return chapters
    .filter((c) => !c.skip && c.mapping.status === 'unmatched' && c.mapping.chapter_id === null)
    .map((c) => c.name);
}

/** Topics a topic can be merged into, other than itself. */
export function otherTopics(topics: Array<{ key: string; name: string }>, selfKey: string): Array<{ key: string; name: string }> {
  return topics.filter((t) => t.key !== selfKey);
}

/** What the Retry button does for a textbook, following the server's flags. */
export type TextbookRetryKind = 'rebuild' | 'review' | 'extraction';

export function textbookRetryKind(
  row: Pick<TextbookRow, 'stage' | 'can_retry' | 'can_review' | 'extraction'>,
): TextbookRetryKind | null {
  if (row.stage !== 'failed') return null;
  // Storing failed: the structure is kept, so approve again from the review dialog.
  if (row.can_review) return 'review';
  const status = row.extraction?.status;
  // The text was read but topics and concepts could not be built: read them again, not the whole PDF.
  if (status === 'completed' || status === 'needs_review') return 'rebuild';
  return row.can_retry ? 'extraction' : null;
}

/** Ids of an item and every parent that must be approved too for the item to be stored. */
export function approvalBlockedBy(topicApproved: boolean, subtopicApproved: boolean | null): string | null {
  if (!topicApproved) return 'Approve its topic first, or it will not be stored.';
  if (subtopicApproved === false) return 'Approve its subtopic first, or it will not be stored.';
  return null;
}

/** Whole minutes without a sign of life from the reading job, or null while it is still reporting. */
export function stalledMinutes(
  row: Pick<TextbookRow, 'stage' | 'extraction'>,
  nowMs: number,
  afterSeconds = 180,
): number | null {
  if (!isTextbookBusy(row.stage) || row.stage === 'uploaded' || row.stage === 'upload_pending') return null;
  const beat = row.extraction?.last_heartbeat_at;
  if (!beat) return null;
  const at = Date.parse(beat);
  if (Number.isNaN(at)) return null;
  const quiet = (nowMs - at) / 1000;
  return quiet >= afterSeconds ? Math.floor(quiet / 60) : null;
}
