import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  EXTRACTION_STATUS_BADGE,
  EXTRACTION_STATUS_LABEL,
  extractionStageLabel,
  formatShortDateTime,
  isExtractionActive,
  sanitizeExtractedText,
} from '../app/documents/_lib/extraction-helpers';
import { IdmsApi, type PdfExtractionSummary } from '../app/documents/_lib/idms-api';

function makeSummary(status: PdfExtractionSummary['status']): PdfExtractionSummary {
  return {
    job_uuid: '11111111-1111-4111-8111-111111111111',
    version_number: 1,
    status,
    stage: status,
    detection_source: 'auto_detected',
    total_pages: 4,
    processed_pages: 2,
    current_page: 2,
    progress_percent: 50,
    warning_count: 0,
    technical_status: status === 'completed' ? 'completed' : null,
    content_verified: false,
    integrity_level: 'clean',
    has_raw_preview: status === 'completed' || status === 'needs_review' || status === 'partial',
    is_partial: status === 'partial',
    attempts: 1,
    max_attempts: 3,
    error_code: null,
    retryable: false,
    can_cancel: status === 'queued' || status === 'processing',
    can_retry: status === 'failed' || status === 'cancelled' || status === 'partial',
    cancel_requested: false,
    failure_reason: null,
    language_guess: ['en'],
    ocr_languages: [],
    tables_count: 0,
    review_regions_count: 0,
    review_required_pages: [],
    not_processed_pages: [],
    last_heartbeat_at: '2026-12-11T10:00:10Z',
    started_at: '2026-12-11T10:00:00Z',
    finished_at: status === 'queued' || status === 'processing' ? null : '2026-12-11T10:00:15Z',
    updated_at: '2026-12-11T10:00:15Z',
  };
}

describe('extraction-helpers', () => {
  it('maps every durable extraction status to human labels and badge classes', () => {
    const statuses: PdfExtractionSummary['status'][] = [
      'queued',
      'processing',
      'completed',
      'needs_review',
      'partial',
      'failed',
      'cancelled',
    ];
    for (const s of statuses) {
      assert.ok(EXTRACTION_STATUS_LABEL[s].length > 0);
      assert.ok(EXTRACTION_STATUS_BADGE[s].includes('bg-'));
    }
  });

  it('formats known and custom stages cleanly', () => {
    assert.equal(extractionStageLabel('performing_ocr'), 'Performing OCR');
    assert.equal(extractionStageLabel('verifying_text_layers'), 'Verifying text layers');
    assert.equal(extractionStageLabel('custom_worker_stage'), 'custom worker stage');
    assert.equal(extractionStageLabel(null), 'Processing');
  });

  it('detects active vs terminal extraction states', () => {
    assert.equal(isExtractionActive(makeSummary('queued')), true);
    assert.equal(isExtractionActive(makeSummary('processing')), true);
    assert.equal(isExtractionActive(makeSummary('completed')), false);
    assert.equal(isExtractionActive(makeSummary('needs_review')), false);
    assert.equal(isExtractionActive(makeSummary('partial')), false);
    assert.equal(isExtractionActive(makeSummary('failed')), false);
    assert.equal(isExtractionActive(makeSummary('cancelled')), false);
    assert.equal(isExtractionActive(null), false);
  });

  it('sanitizes script/style tags and null bytes from extracted text without stripping normal curriculum symbols', () => {
    const raw = 'Unit 1: Fractions < 1/2 & > 0\u0000<script>alert(1)</script><style>body{}</style>\n| Col A | Col B |';
    const clean = sanitizeExtractedText(raw);
    assert.equal(clean.includes('\u0000'), false);
    assert.equal(/<script/i.test(clean), false);
    assert.equal(/<style/i.test(clean), false);
    assert.ok(clean.includes('Unit 1: Fractions < 1/2 & > 0'));
    assert.ok(clean.includes('| Col A | Col B |'));
  });

  it('handles missing or invalid dates safely', () => {
    assert.equal(formatShortDateTime(null), '—');
    assert.equal(formatShortDateTime('not-a-date'), 'not-a-date');
  });
});

describe('IdmsApi extraction endpoints', () => {
  it('calls the expected tenant-scoped extraction routes cleanly', async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    const origFetch = globalThis.fetch;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : undefined,
      });
      return new Response(JSON.stringify({ status: 1, data: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      const empty = await IdmsApi.getExtractionStatusBatch([]);
      assert.deepEqual(empty.data, {});
      assert.equal(calls.length, 0);

      await IdmsApi.getExtractionStatusBatch([12, 34, -1]);
      await IdmsApi.getExtractionPreview(12, 2);
      await IdmsApi.cancelExtraction(12);
      await IdmsApi.retryExtraction(12);
      await IdmsApi.updateDocumentType(12, 'curriculum');

      assert.equal(calls.length, 5);
      assert.ok(calls[0].url.endsWith('/api/v1/documents/extractions/status?ids=12,34'));
      assert.ok(calls[1].url.endsWith('/api/v1/documents/12/extraction?version=2'));
      assert.ok(calls[2].url.endsWith('/api/v1/documents/12/extraction/cancel'));
      assert.equal(calls[2].method, 'POST');
      assert.ok(calls[3].url.endsWith('/api/v1/documents/12/extraction/retry'));
      assert.equal(calls[3].method, 'POST');
      assert.ok(calls[4].url.endsWith('/api/v1/documents/12'));
      assert.equal(calls[4].method, 'PATCH');
      assert.equal(calls[4].body, JSON.stringify({ declared_type: 'curriculum' }));
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
