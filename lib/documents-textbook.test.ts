import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { IdmsApi, type PdfExtractionPreviewPage } from '../app/documents/_lib/idms-api';
import { NONE_SELECTED_MESSAGE, pageContent, pageContentMessage, toggleExpanded } from '../app/documents/_lib/extraction-pages';
import {
  CHAPTER_STORAGE_LABEL,
  COVERAGE_LABEL,
  TEXTBOOK_STAGE_BADGE,
  TEXTBOOK_STAGE_LABEL,
  textbookRetryKind,
  buildReviewEdits,
  setIntelligenceDecision,
  canCancelTextbook,
  canRetryTextbook,
  canReviewTextbook,
  countIncluded,
  isFullyCovered,
  isTextbookBusy,
  numText,
  treeTotals,
  unmappedChapters,
  validateTextbookFiles,
  type DraftChapter,
  type ReviewChapter,
  type StoredTree,
  type TextbookStage,
} from '../app/documents/_lib/textbook-helpers';
import { approveValidated, emptyNameKeys, patchConcept, patchTopic, reorderConcept, reorderTopic } from '../app/documents/_lib/textbook-draft';
import { reviewConceptSchema, reviewTopicSchema, textbookApprovalPlanSchema, textbookRowSchema, textbookReviewSchema, parseResponse } from '../app/documents/_lib/textbook-schemas';
import { storedChapterFor, treeFromReviewChapter } from '../app/documents/_lib/textbook-tree';

function page(n: number, patch: Partial<PdfExtractionPreviewPage> = {}): PdfExtractionPreviewPage {
  return {
    page_number: n, status: 'ok', review_required: false, languages: ['en'], ocr_languages: [],
    selected_text: `text ${n}`, markdown: `# md ${n}`, tables: [], review_regions: [], warnings: [], ...patch,
  };
}

function concept(key: string, patch: Record<string, unknown> = {}) {
  return {
    key, name: `Concept ${key}`, description: null, definition: null, kind: 'definition', page: 3, pages: [3], content: null, printed_pages: null, intelligence: null,
    evidence: 'a quote', confidence: 0.9, match: { status: 'new' as const, existing_concept_id: null, score: null },
    included: true, needs_review: false, flags: [], approved: false, stored: false, stored_id: null, dirty_vs_db: false, ...patch,
  };
}

function chapter(): ReviewChapter {
  const coverage = {
    pages: 5, topics: 1, subtopics: 1, concepts: 2, matched_topics: 0, new_topics: 1, matched_concepts: 0, new_concepts: 2,
    review_items: 1, ready_concepts: 0, pending_concepts: 1, approved: 0, stored: 0, status: 'partial' as const, flags: [],
  };
  const topicMatch = { status: 'new' as const, existing_topic_id: null, score: null };
  return {
    key: 'c1', printed_number: '1', name: 'Matter', pages: { from: 1, to: 5, count: 5 },
    mapping: { chapter_id: null, chapter_name: null, status: 'unmatched', score: null, candidates: [], reason: null },
    skip: false, own_chapter_id: null, coverage, database: null, intelligence_coverage: null, flagged: [],
    topics: [{
      key: 't1', name: 'States', page: 1, evidence: 'q', content: null, match: topicMatch, included: true, approved: false, stored: false, stored_id: null, dirty_vs_db: false, needs_review: false, flags: [],
      concepts: [concept('k1')],
      subtopics: [{ key: 's1', name: 'Solids', page: 2, evidence: 'q', content: null, match: topicMatch, included: true, approved: false, stored: false, stored_id: null, dirty_vs_db: false, needs_review: false, flags: [], concepts: [concept('k2', { needs_review: true })] }],
    }],
  };
}

describe('extraction page content', () => {
  const pages = [page(1), page(2, { markdown: undefined }), page(3, { selected_text: '', markdown: '' })];

  it('shows only the selected page and never falls back to the whole document', () => {
    assert.deepEqual(pageContent(pages, 1, 'markdown'), { state: 'ok', text: '# md 1' });
    assert.deepEqual(pageContent(pages, 1, 'text'), { state: 'ok', text: 'text 1' });
    assert.equal(pageContent(pages, null, 'markdown').state, 'none_selected');
    assert.equal(pageContent(pages, null, 'text').state, 'none_selected');
    assert.equal(pageContent(pages, 99, 'text').state, 'unknown_page');
  });

  it('reports a missing per-page markdown instead of showing other content', () => {
    assert.equal(pageContent(pages, 2, 'markdown').state, 'missing');
    assert.equal(pageContent(pages, 2, 'text').state, 'ok');
    assert.equal(pageContent(pages, 3, 'markdown').state, 'empty');
    assert.match(pageContentMessage({ state: 'missing' }, 'markdown') ?? '', /not available/);
  });

  it('uses the required message when no page is selected', () => {
    assert.equal(pageContentMessage({ state: 'none_selected' }, 'text'), 'Select a page in Pages & Tables to see its content.');
    assert.equal(NONE_SELECTED_MESSAGE, 'Select a page in Pages & Tables to see its content.');
  });

  it('expands one page at a time and collapses the same page on a second click', () => {
    assert.equal(toggleExpanded(null, 4), 4);
    assert.equal(toggleExpanded(4, 4), null);
    assert.equal(toggleExpanded(4, 5), 5);
  });
});

describe('textbook stage helpers', () => {
  const stages = Object.keys(TEXTBOOK_STAGE_LABEL) as TextbookStage[];

  it('labels every stage and gives it a badge', () => {
    assert.equal(stages.length, 15);
    for (const s of stages) assert.ok(TEXTBOOK_STAGE_LABEL[s] && TEXTBOOK_STAGE_BADGE[s].includes('bg-'));
    assert.equal(TEXTBOOK_STAGE_LABEL.running_ocr, 'Processing OCR');
    assert.equal(TEXTBOOK_STAGE_LABEL.storing, 'Storing in database');
    assert.equal(TEXTBOOK_STAGE_LABEL.partially_stored, 'Partially stored');
    assert.equal(TEXTBOOK_STAGE_LABEL.changes_pending, 'Changes pending');
    assert.equal(TEXTBOOK_STAGE_LABEL.fully_stored, 'Fully stored');
    assert.equal(CHAPTER_STORAGE_LABEL.partially_stored, 'Partially stored');
  });

  it('is busy only while the server is working', () => {
    for (const s of ['upload_pending', 'uploaded', 'queued', 'extracting_text', 'running_ocr', 'matching_chapters', 'extracting_topics', 'extracting_concepts', 'storing'] as const) {
      assert.equal(isTextbookBusy(s), true, s);
    }
    for (const s of ['ready_for_review', 'partially_stored', 'changes_pending', 'fully_stored', 'completed', 'failed'] as const) {
      assert.equal(isTextbookBusy(s), false, s);
    }
  });

  it('allows retry, cancel and review only in the right state', () => {
    assert.equal(canRetryTextbook({ stage: 'failed', can_retry: true }), true);
    assert.equal(canRetryTextbook({ stage: 'queued', can_retry: true }), false);
    assert.equal(canRetryTextbook({ stage: 'failed', can_retry: false }), false);
    assert.equal(canCancelTextbook({ stage: 'extracting_text', can_cancel: true }), true);
    assert.equal(canCancelTextbook({ stage: 'completed', can_cancel: true }), false);
    assert.equal(canReviewTextbook({ stage: 'ready_for_review', can_review: true }), true);
    assert.equal(canReviewTextbook({ stage: 'partially_stored', can_review: true }), true);
    assert.equal(canReviewTextbook({ stage: 'changes_pending', can_review: true }), true);
    assert.equal(canReviewTextbook({ stage: 'fully_stored', can_review: true }), true);
    assert.equal(canReviewTextbook({ stage: 'extracting_text', can_review: true }), false);
    assert.equal(canReviewTextbook({ stage: 'ready_for_review', can_review: false }), false);
  });

  it('shows a chapter as covered only when the server says covered', () => {
    assert.equal(isFullyCovered({ status: 'covered' }), true);
    for (const s of ['partial', 'needs_attention', 'not_extracted'] as const) assert.equal(isFullyCovered({ status: s }), false);
    assert.equal(COVERAGE_LABEL.needs_attention, 'Needs attention');
  });

  it('shows a dash for unknown counts', () => {
    assert.equal(numText(null), '–');
    assert.equal(numText(0), '0');
  });
});

describe('textbook upload validation', () => {
  it('accepts PDFs and explains every rejection', () => {
    const ok = new File(['x'], 'book.pdf', { type: 'application/pdf' });
    const doc = new File(['x'], 'book.docx');
    const empty = new File([], 'empty.pdf');
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 51 * 1024 * 1024 });
    const res = validateTextbookFiles([ok, doc, empty, big], 50 * 1024 * 1024);
    assert.deepEqual(res.accepted, [ok]);
    assert.equal(res.errors.length, 3);
    assert.match(res.errors[0], /only PDF/);
    assert.match(res.errors[1], /empty/);
    assert.match(res.errors[2], /over the 50.0 MB limit/);
  });
});

describe('server size limit', () => {
  it('uses the server limit, not a fixed one, and leaves size to the server when none was sent', () => {
    const big = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 120 * 1024 * 1024 });
    assert.equal(validateTextbookFiles([big], 200 * 1024 * 1024).accepted.length, 1);
    assert.equal(validateTextbookFiles([big], 100 * 1024 * 1024).accepted.length, 0);
    assert.equal(validateTextbookFiles([big], null).accepted.length, 1);
  });
});

describe('textbook retry kind', () => {
  const ext = (status: string) => ({ status }) as never;
  it('picks rebuild, review or extraction retry from the failure', () => {
    assert.equal(textbookRetryKind({ stage: 'failed', can_retry: true, can_review: true, extraction: ext('completed') }), 'review');
    assert.equal(textbookRetryKind({ stage: 'failed', can_retry: true, can_review: false, extraction: ext('completed') }), 'rebuild');
    assert.equal(textbookRetryKind({ stage: 'failed', can_retry: true, can_review: false, extraction: ext('needs_review') }), 'rebuild');
    assert.equal(textbookRetryKind({ stage: 'failed', can_retry: true, can_review: false, extraction: ext('failed') }), 'extraction');
    assert.equal(textbookRetryKind({ stage: 'failed', can_retry: false, can_review: false, extraction: null }), null);
    assert.equal(textbookRetryKind({ stage: 'completed', can_retry: true, can_review: true, extraction: null }), null);
  });
});

describe('review edit diff', () => {
  it('is empty when nothing changed', () => {
    const ch = chapter();
    assert.deepEqual(buildReviewEdits([ch], [ch]), { chapters: [] });
  });

  it('sends only what changed, with merge and move targets', () => {
    const orig = chapter();
    let draft: DraftChapter[] = [orig];
    draft = patchConcept(draft, 'c1', 'k1', { name: 'Renamed', approved: true, move_to_topic_key: 't2' });
    draft = patchConcept(draft, 'c1', 'k2', { included: false });
    draft = patchTopic(draft, 'c1', 't1', { merge_into: 't9' });
    draft = [{ ...draft[0], skip: true, mapping: { ...draft[0].mapping, chapter_id: 12, status: 'manual' } }];
    const edits = buildReviewEdits([orig], draft);
    assert.deepEqual(edits, {
      chapters: [{
        key: 'c1', chapter_id: 12, skip: true,
        topics: [{
          key: 't1', merge_into: 't9',
          concepts: [{ key: 'k1', name: 'Renamed', approved: true, move_to_topic_key: 't2' }],
          subtopics: [{ key: 's1', concepts: [{ key: 'k2', included: false }] }],
        }],
      }],
    });
  });

  it('never sends evidence or page numbers', () => {
    const orig = chapter();
    const draft = patchConcept([orig], 'c1', 'k1', { name: 'X' });
    assert.ok(!JSON.stringify(buildReviewEdits([orig], draft)).includes('evidence'));
    assert.ok(!JSON.stringify(buildReviewEdits([orig], draft)).includes('"page"'));
  });

  it('sends topic and subtopic approval like concept approval', () => {
    const orig = chapter();
    const draft = patchTopic([orig], 'c1', 't1', { approved: true });
    assert.deepEqual(buildReviewEdits([orig], draft), { chapters: [{ key: 'c1', topics: [{ key: 't1', approved: true }] }] });
  });

  it('flags unmatched, unskipped chapters and empty included names', () => {
    const ch = chapter();
    assert.deepEqual(unmappedChapters([ch]), ['Matter']);
    assert.deepEqual(unmappedChapters([{ ...ch, skip: true }]), []);
    assert.deepEqual(unmappedChapters([{ ...ch, mapping: { ...ch.mapping, chapter_id: 4, status: 'manual' } }]), []);
    assert.deepEqual([...emptyNameKeys(patchConcept([ch], 'c1', 'k1', { name: '  ' }))], ['k1']);
  });

  it('approves only validated concepts', () => {
    const out = approveValidated([chapter()]);
    assert.equal(out[0].topics[0].concepts[0].approved, true);
    assert.equal(out[0].topics[0].subtopics[0].concepts[0].approved, false);
    assert.equal(out[0].topics[0].approved, true);
    assert.equal(out[0].topics[0].subtopics[0].approved, true);
  });

  it('does not approve a concept whose topic still needs review', () => {
    const ch = patchTopic([chapter()], 'c1', 't1', { needs_review: true, approved: false });
    const out = approveValidated(ch);
    assert.equal(out[0].topics[0].approved, false);
    assert.equal(out[0].topics[0].concepts[0].approved, false);
  });

  it('emits topic_order and concept_order when topics or concepts are reordered', () => {
    const base = chapter();
    const t2 = { ...base.topics[0], key: 't2', name: 'Gases', concepts: [concept('k3'), concept('k4')] };
    const orig: ReviewChapter = { ...base, topics: [base.topics[0], t2] };
    let draft: DraftChapter[] = [orig];
    draft = reorderTopic(draft, 'c1', 't2', -1);
    draft = reorderConcept(draft, 'c1', 't2', 'k4', -1);
    assert.deepEqual(buildReviewEdits([orig], draft), {
      chapters: [{
        key: 'c1',
        topic_order: ['t2', 't1'],
        topics: [{ key: 't2', concept_order: ['k4', 'k3'] }],
      }],
    });
  });
});

describe('counts and tree', () => {
  it('counts only included items', () => {
    const ch = chapter();
    assert.deepEqual(countIncluded(ch.topics), { topics: 1, subtopics: 1, concepts: 2 });
    const draft = patchConcept([ch], 'c1', 'k2', { included: false });
    assert.deepEqual(countIncluded(draft[0].topics), { topics: 1, subtopics: 1, concepts: 1 });
  });

  it('totals the stored tree and pairs it with a review chapter by mapped chapter id', () => {
    const tree: StoredTree = {
      chapters: [
        { chapter_id: 7, name: 'A', topics: 2, subtopics: 1, concepts: 5, textbook_topics: 2, textbook_concepts: 5, topic_list: [], outcomes: [], outcome_suggestions: [] },
        { chapter_id: 8, name: 'B', topics: 1, subtopics: 0, concepts: 3, textbook_topics: 1, textbook_concepts: 3, topic_list: [], outcomes: [], outcome_suggestions: [] },
      ],
    };
    assert.deepEqual(treeTotals(tree), { chapters: 2, topics: 3, subtopics: 1, concepts: 8 });
    const ch = { ...chapter(), mapping: { ...chapter().mapping, chapter_id: 8 } };
    assert.equal(storedChapterFor(ch, tree.chapters)?.name, 'B');
    assert.equal(storedChapterFor(chapter(), tree.chapters), null);
    const t = treeFromReviewChapter(chapter());
    assert.equal(t[0].subtopics[0].concepts[0].name, 'Concept k2');
  });
});

describe('response validation', () => {
  it('accepts a contract-shaped row and fills missing counts with null', () => {
    const row = parseResponse(textbookRowSchema, {
      id: 5, title: 'T', file_name: 't.pdf', size: 10, uploaded_at: null, stage: 'queued', progress_percent: null,
      processed_pages: null, total_pages: null, error: null, can_retry: false, can_cancel: true, can_review: false,
      can_download: true, extraction: null, summary: { topics: 4 },
    }, 'x');
    assert.equal(row.summary?.topics, 4);
    assert.equal(row.summary?.concepts, null);
  });

  it('rejects an unknown stage and a malformed review with a safe message', () => {
    assert.throws(() => parseResponse(textbookRowSchema, { id: 1, stage: 'bogus' }, 'the list'), /unexpected answer for the list/);
    assert.throws(() => parseResponse(textbookReviewSchema, { chapters: 'no' }, 'the review'), /Refresh and try again/);
  });

  it('retains the exact Course Master names matched to extracted topics and concepts', () => {
    const topic = reviewTopicSchema.parse({
      key: 't1', name: 'Ocean Relief', page: 26, evidence: null, content: null,
      match: { status: 'matched', existing_topic_id: 26367, existing_name: 'Introduction to ocean relief, movement of ocean water', score: 0.9 },
      included: true, approved: false, needs_review: false, flags: [], concepts: [], subtopics: [],
    });
    const concept = reviewConceptSchema.parse({
      key: 'c1', name: 'Waves', description: null, definition: null, kind: 'heading', page: 28, pages: [], evidence: null, content: null,
      printed_pages: null, intelligence: null, confidence: 0.9,
      match: { status: 'matched', existing_concept_id: 52389, existing_name: 'Waves', score: 1 },
      included: true, needs_review: false, flags: [], approved: false,
    });
    assert.equal(topic.match.existing_name, 'Introduction to ocean relief, movement of ocean water');
    assert.equal(concept.match.existing_name, 'Waves');
  });

  it('validates the proposed textbook hierarchy and item actions before approval', () => {
    const plan = textbookApprovalPlanSchema.parse({
      fingerprint: 'a'.repeat(64),
      summary: {
        add_topics: 1, update_topics: 0, hide_topics: 0, adopt_topics: 0,
        add_concepts: 1, update_concepts: 0, hide_concepts: 0, adopt_concepts: 0,
        unchanged_topics: 0, unchanged_concepts: 0,
      },
      chapters: [{
        key: 'c1', name: 'Oceans and Life', chapter_id: 7,
        topics: [{ key: 'c1-t1', name: 'Ocean Relief', parent_key: null, order: 0, action: 'add' }],
        concepts: [{ key: 'c1-t1-k1', name: 'Continental shelf', parent_key: 'c1-t1', order: 0, action: 'add' }],
      }],
    });
    assert.equal(plan.chapters[0].topics[0].name, 'Ocean Relief');
    assert.equal(plan.chapters[0].concepts[0].parent_key, 'c1-t1');
    assert.equal(plan.chapters[0].concepts[0].action, 'add');
  });
});

describe('IdmsApi textbook endpoints', () => {
  it('sends parent_document_id only when asked and keeps the positional signature', async () => {
    const forms: FormData[] = [];
    const calls: { url: string; method: string; body?: string }[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : undefined });
      if (init?.body instanceof FormData) forms.push(init.body);
      const data = String(input).endsWith('/textbooks') ? [] : {};
      const extra = String(input).endsWith('/textbooks') ? { migration_pending: true, limits: { max_upload_bytes: 209715200, max_pages: 800 } } : {};
      return new Response(JSON.stringify({ status: 1, data, ...extra }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    try {
      const file = new File(['x'], 'book.pdf', { type: 'application/pdf' });
      await IdmsApi.uploadDocument(file, 'organization', 'textbook', { parentDocumentId: 66 });
      await IdmsApi.uploadDocument(file, 'organization', 'curriculum');
      assert.equal(forms[0].get('parent_document_id'), '66');
      assert.equal(forms[0].get('declared_type'), 'textbook');
      assert.equal(forms[1].get('parent_document_id'), null);

      const list = await IdmsApi.listTextbooks(66);
      assert.deepEqual(list.data, []);
      assert.equal(list.migrationPending, true);
      assert.deepEqual(list.limits, { max_upload_bytes: 209715200, max_pages: 800, configured_max_upload_bytes: null, limited_by_server: false, batch_size: null });
      assert.ok(calls[2].url.endsWith('/api/v1/documents/66/textbooks'));

      await IdmsApi.saveTextbookReview(9, { chapters: [] }).catch(() => undefined);
      assert.ok(calls[3].url.endsWith('/api/v1/documents/9/textbook/review'));
      assert.equal(calls[3].method, 'PUT');
      assert.equal(calls[3].body, JSON.stringify({ chapters: [] }));

      await IdmsApi.previewTextbookApproval(9, { approve_all_validated: true }).catch(() => undefined);
      assert.ok(calls[4].url.endsWith('/api/v1/documents/9/textbook/approve'));
      assert.equal(calls[4].method, 'POST');
      assert.equal(calls[4].body, JSON.stringify({ approve_all_validated: true, preview: true }));

      const fingerprint = 'a'.repeat(64);
      await IdmsApi.approveTextbook(9, { approve_all_validated: true, preview_fingerprint: fingerprint }).catch(() => undefined);
      assert.ok(calls[5].url.endsWith('/api/v1/documents/9/textbook/approve'));
      assert.equal(calls[5].method, 'POST');
      assert.equal(calls[5].body, JSON.stringify({ approve_all_validated: true, preview_fingerprint: fingerprint }));

      await IdmsApi.getTextbookTree(9).catch(() => undefined);
      assert.ok(calls[6].url.endsWith('/api/v1/documents/9/textbook/tree'));

      await IdmsApi.rebuildTextbook(9);
      assert.ok(calls[7].url.endsWith('/api/v1/documents/9/textbook/rebuild'));
      assert.equal(calls[7].method, 'POST');
    } finally {
      globalThis.fetch = orig;
    }
  });
});

import type { stalledMinutes } from '../app/documents/_lib/textbook-helpers';

describe('stalled textbook reading', () => {
  const beat = '2026-12-15T07:00:00.000Z';
  const at = (seconds: number) => Date.parse(beat) + seconds * 1000;
  const row = (stage: string, last: string | null) =>
    ({ stage, extraction: last === null ? null : { last_heartbeat_at: last } }) as unknown as Parameters<typeof stalledMinutes>[0];

  it('reports minutes only for a busy row whose last sign of life is old', async () => {
    const { stalledMinutes } = await import('../app/documents/_lib/textbook-helpers');
    assert.equal(stalledMinutes(row('running_ocr', beat), at(60)), null);
    assert.equal(stalledMinutes(row('running_ocr', beat), at(400)), 6);
    assert.equal(stalledMinutes(row('completed', beat), at(4000)), null);
    assert.equal(stalledMinutes(row('running_ocr', null), at(4000)), null);
  });
});

describe('large textbook batch progress', () => {
  const batch = (completed: number, eta: number | null) => ({
    size: 10, total: 5, completed, running: completed < 5 ? completed + 1 : null, failed: [], retried: 0, eta_seconds: eta,
    ranges: Array.from({ length: 5 }, (_, i) => ({ no: i + 1, start: i * 10 + 1, end: Math.min(47, (i + 1) * 10), status: i < completed ? 'completed' : 'pending', attempts: 1, error: null })),
  });
  const row = (stage: string, processed: number, b: ReturnType<typeof batch> | null) =>
    ({ stage, progress_percent: 40, processed_pages: processed, total_pages: 47, extraction: { status: 'processing', batch: b } }) as unknown as Parameters<typeof import('../app/documents/_lib/textbook-helpers').textbookProgressText>[0];

  it('names the page and the part being read', async () => {
    const { textbookProgressText } = await import('../app/documents/_lib/textbook-helpers');
    assert.equal(textbookProgressText(row('extracting_text', 20, batch(2, null))), 'Page 20 of 47 · part 3 of 5 · 40%');
    assert.equal(textbookProgressText(row('extracting_text', 20, null)), 'Page 20 of 47 · 40%');
  });

  it('keeps the part number within the total when every part is read', async () => {
    const { textbookProgressText } = await import('../app/documents/_lib/textbook-helpers');
    assert.match(textbookProgressText(row('extracting_text', 47, batch(5, null))) ?? '', /part 5 of 5/);
  });

  it('formats an estimate in minutes or hours and a row from the server keeps its batch', async () => {
    const { formatEta } = await import('../app/documents/_lib/textbook-helpers');
    assert.equal(formatEta(20), 'about 1 min');
    assert.equal(formatEta(600), 'about 10 min');
    assert.equal(formatEta(3900), 'about 1 h 5 min');
    const parsed = textbookRowSchema.parse({
      id: 1, title: 't', file_name: 'f.pdf', size: 1, uploaded_at: null, stage: 'extracting_text', progress_percent: 10, processed_pages: 5, total_pages: 47,
      error: null, can_retry: false, can_cancel: true, can_review: false, can_download: true, extraction: { status: 'processing', batch: batch(1, null) }, summary: null,
    });
    assert.equal(parsed.extraction?.batch?.total, 5);
  });
});

describe('concept intelligence in the review payload', () => {
  const base = {
    key: 'k1', name: 'Waves', description: null, definition: null, kind: 'heading', page: 28, pages: [28, 29], evidence: 'Waves', confidence: 0.9,
    match: { status: 'new', existing_concept_id: null, score: null }, included: true, needs_review: false, flags: [], approved: false,
  };
  const parse = (c: Record<string, unknown>) => {
    const ch = chapter();
    const raw = JSON.parse(JSON.stringify({ ...ch, topics: [{ ...ch.topics[0], concepts: [c], subtopics: [] }] }));
    return textbookReviewSchema.parse({
      textbook: { id: 1, title: 't', total_pages: 10 }, target: {}, chapters: [raw], chapter_options: [], read_only: false,
      totals: {},
    }).chapters[0].topics[0].concepts[0];
  };

  it('keeps content, printed pages and the 18 sections with their status and reason', () => {
    const section = (key: string, count: number) => ({ key, label: key, status: count ? 'extracted' : 'needs_ai', source: count ? 'textbook' : 'none', count, items: count ? [{ summary: 'x' }] : [], reason: count ? null : 'why', note: null, needs_review: false });
    const c = parse({
      ...base, content: 'Full text', printed_pages: [4, 5],
      intelligence: { sections: { overview: section('overview', 1), dok: section('dok', 0) }, summary: { total: 18, populated: 1, pending: 17, needs_review: 0, items: 1 }, warnings: ['w'] },
    });
    assert.equal(c.content, 'Full text');
    assert.deepEqual(c.printed_pages, [4, 5]);
    assert.equal(c.intelligence?.sections.dok.reason, 'why');
    assert.equal(c.intelligence?.summary.populated, 1);
  });

  it('still accepts a concept from before intelligence existed', () => {
    const c = parse(base);
    assert.equal(c.content, null);
    assert.equal(c.printed_pages, null);
    assert.equal(c.intelligence, null);
  });

  it('turns an item into readable text with its page reference', async () => {
    const { intelligenceItemText } = await import('../app/documents/_components/textbook-concept-intelligence');
    assert.equal(intelligenceItemText({ source_type: 'heading', source_text: 'Waves', page: 28, printed_page: 4 }), 'Waves [heading] [p.28 (printed 4)]');
    assert.equal(intelligenceItemText({ source_concept: 'Waves', target_concept: 'Tides', relation_type: 'mentions' }), 'Waves → mentions → Tides');
  });
});

describe('concept intelligence decisions in the review edits', () => {
  it('sends a teacher decision on one item and nothing else', () => {
    const orig = chapter();
    let draft: DraftChapter[] = [orig];
    const ref = 'abcdef012345';
    draft = patchConcept(draft, 'c1', 'k1', { intelligence_edits: setIntelligenceDecision(undefined, 'rubrics', ref, { decision: 'approve' }) });
    assert.deepEqual(buildReviewEdits([orig], draft), { chapters: [{ key: 'c1', topics: [{ key: 't1', concepts: [{ key: 'k1', intelligence: { rubrics: { [ref]: { decision: 'approve' } } } }] }] }] });
  });

  it('keeps reworded fields beside the decision and drops an undone item', () => {
    const ref = 'abcdef012345';
    let e = setIntelligenceDecision(undefined, 'misconceptions', ref, { fields: { correction: 'Use the textbook words.' } });
    e = setIntelligenceDecision(e, 'misconceptions', ref, { decision: 'reject' });
    assert.deepEqual(e, { misconceptions: { [ref]: { decision: 'reject', fields: { correction: 'Use the textbook words.' } } } });
    assert.deepEqual(setIntelligenceDecision(e, 'misconceptions', ref, null), {});
  });

  it('the panel shows an approved item without the review label and a rejected one struck out', async () => {
    const { intelligenceItemLabel } = await import('../app/documents/_components/textbook-concept-intelligence');
    assert.equal(intelligenceItemLabel({ review: true }), 'Requires review');
    assert.equal(intelligenceItemLabel({ provenance: 'teacher_approved' }), 'Teacher approved');
  });
});

import { storedTreeSchema } from '../app/documents/_lib/textbook-schemas';
import { treeFromStoredChapter } from '../app/documents/_lib/textbook-tree';

describe('stored tree is the whole chapter, not only this textbook', () => {
  // Shape the server sends for "Oceans and Life": curriculum topics sit beside the textbook's own.
  const raw = {
    chapters: [{
      chapter_id: 46767, name: 'Oceans and Life', topics: 5, subtopics: 0, concepts: 9, textbook_topics: 6, textbook_concepts: 5,
      topic_list: [
        { id: 26367, name: 'Introduction to ocean relief', concept_count: 4, source: 'curriculum', from_this_textbook: true, subtopics: [], concepts: [
          { id: 52389, name: 'Introduction to ocean relief', source: 'ai_content', from_this_textbook: false },
          { id: 53085, name: 'Waves', source: 'textbook', from_this_textbook: true },
        ] },
        { id: 26369, name: 'Cyclones and Tsunamis', concept_count: 1, source: 'curriculum', from_this_textbook: true, subtopics: [], concepts: [
          { id: 52391, name: 'Cyclones and Tsunamis', source: 'ai_content', from_this_textbook: false },
        ] },
      ],
      outcomes: [], outcome_suggestions: [],
    }],
  };

  it('parses source labels and keeps rows the textbook did not store', () => {
    const tree = parseResponse(storedTreeSchema, raw, 'tree');
    const ch = tree.chapters[0];
    assert.equal(ch.textbook_concepts, 5);
    assert.equal(ch.concepts, 9);
    const nodes = treeFromStoredChapter(ch);
    assert.equal(nodes[1].concepts.length, 1, 'a topic with no textbook concept still lists the concept the chapter has');
    assert.equal(nodes[1].concepts[0].source, 'ai_content');
    assert.equal(nodes[0].source, 'curriculum');
  });

  it('defaults a row from an older server to an unlabelled source and not-this-textbook', () => {
    const old = { chapters: [{ chapter_id: 1, name: 'A', topic_list: [{ id: 1, name: 'T', concepts: [{ id: 2, name: 'C' }] }] }] };
    const c = parseResponse(storedTreeSchema, old, 'tree').chapters[0].topic_list[0].concepts[0];
    assert.equal(c.source, 'other');
    assert.equal(c.from_this_textbook, false);
  });
});

import { chapterDatabaseSchema } from '../app/documents/_lib/textbook-schemas';

describe('chapter database counts from the server', () => {
  it('accepts an empty map sent as [] (found in the browser: a topic with no concepts broke the whole review)', () => {
    const db = chapterDatabaseSchema.parse({
      chapter_id: 1, topics: 1, concepts: 0, by_source: { topics: { curriculum: 1 }, concepts: [] },
      topic_list: [{ id: 5, name: 'T', source: 'curriculum', concepts: 0, concepts_by_source: [] }],
    });
    assert.deepEqual(db.by_source.concepts, {});
    assert.deepEqual(db.topic_list[0].concepts_by_source, {});
  });
});
