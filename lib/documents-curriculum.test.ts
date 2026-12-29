import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CURRICULUM_STAGE_LABEL,
  canReviewCurriculum,
  choicesQuery,
  countText,
  listCountText,
  formatBytes,
  isCurriculumBusy,
  progressText,
  retryKind,
  hasStoredCurriculum,
  type CurriculumRow,
} from '../app/documents/_lib/curriculum-helpers';

function row(patch: Partial<CurriculumRow> = {}): CurriculumRow {
  return {
    id: 66, title: 'SocialScience_SecP1IX_2026-27', file_name: 'SocialScience_SecP1IX_2026-27.pdf', size: 332616,
    uploaded_at: '2026-12-11T17:06:37+05:30', academic_year: '2026-27', standard: 9, subject: 'Social Science',
    processing_status: 'ready_for_review', processing_error: null, stage: 'awaiting_review', curriculum_status: 'detected',
    extraction: null, curriculum: { goals: 9, themes: 16, outcomes: 95, hours: 125, unmapped_outcomes: 31, needs_review: 6, stored: null, pending: 120 }, textbook: null, error: null, duplicate_of: null,
    ...patch,
  };
}

describe('curriculum tab helpers', () => {
  it('labels every stage in sentence case', () => {
    for (const label of Object.values(CURRICULUM_STAGE_LABEL)) {
      assert.equal(label.replace('OCR', 'ocr'), label.charAt(0).toUpperCase() + label.slice(1).replace('OCR', 'ocr').toLowerCase());
    }
    assert.equal(CURRICULUM_STAGE_LABEL.awaiting_review, 'Awaiting review');
  });

  it('keeps polling only while the server is working', () => {
    assert.equal(isCurriculumBusy('extracting_text'), true);
    assert.equal(isCurriculumBusy('storing_data'), true);
    assert.equal(isCurriculumBusy('awaiting_review'), false);
    assert.equal(isCurriculumBusy('completed'), false);
    assert.equal(isCurriculumBusy('failed'), false);
  });

  it('shows a dash, not zero, for counts the server does not have yet', () => {
    assert.equal(countText(null), '–');
    assert.equal(countText(0), '0');
    assert.equal(listCountText(0), '–');
    assert.equal(listCountText(null), '–');
    assert.equal(listCountText(52), '52');
    assert.equal(hasStoredCurriculum(row()), false);
    assert.equal(hasStoredCurriculum(row({ stage: 'partially_stored' })), true);
    assert.equal(hasStoredCurriculum(row({ stage: 'completed' })), true);
  });

  it('offers retry for the failed part: storing when the structure was read, extraction when the read failed', () => {
    assert.equal(retryKind(row({ curriculum_status: 'store_failed', stage: 'failed' })), 'storing');
    assert.equal(retryKind(row({ curriculum_status: 'structure_failed', stage: 'failed' })), 'extraction');
    assert.equal(retryKind(row({ stage: 'failed', curriculum_status: null, extraction: { can_retry: true } as CurriculumRow['extraction'] })), 'extraction');
    assert.equal(retryKind(row({ stage: 'failed', curriculum_status: null, extraction: { can_retry: false } as CurriculumRow['extraction'] })), null);
    assert.equal(retryKind(row()), null);
  });

  it('lets a reviewer open a document awaiting review, completed, or whose storing failed', () => {
    assert.equal(canReviewCurriculum(row()), true);
    assert.equal(canReviewCurriculum(row({ stage: 'failed', curriculum_status: 'store_failed' })), true);
    assert.equal(canReviewCurriculum(row({ stage: 'extracting_text', curriculum_status: null })), false);
  });

  it('reports page progress from the extraction while it runs', () => {
    const extraction = { total_pages: 14, processed_pages: 6, progress_percent: 42 } as CurriculumRow['extraction'];
    assert.equal(progressText(row({ stage: 'extracting_text', extraction })), 'Page 6 of 14 · 42%');
    assert.equal(progressText(row({ stage: 'awaiting_review', extraction })), null);
    assert.equal(progressText(row({ stage: 'storing_data', extraction })), 'Saving to the database');
  });

  it('sends only the choices the reviewer made', () => {
    assert.equal(choicesQuery({}), '');
    assert.equal(choicesQuery({ standard_id: 42, subject_id: 4064, period_minutes: 40 }), 'standard_id=42&subject_id=4064&period_minutes=40');
  });

  it('formats sizes', () => {
    assert.equal(formatBytes(332616), '325 KB');
    assert.equal(formatBytes(512), '512 B');
  });
});
