import type { PdfExtractionStatus, PdfExtractionSummary } from './idms-api';

export const EXTRACTION_STATUS_LABEL: Record<PdfExtractionStatus, string> = {
  queued: 'Queued',
  processing: 'Extracting',
  completed: 'Extracted',
  needs_review: 'Needs review',
  partial: 'Partial',
  failed: 'Extraction failed',
  cancelled: 'Cancelled',
};

export const EXTRACTION_STATUS_BADGE: Record<PdfExtractionStatus, string> = {
  queued: 'bg-slate-100 text-slate-700',
  processing: 'bg-amber-50 text-amber-800',
  completed: 'bg-indigo-50 text-indigo-700',
  needs_review: 'bg-amber-50 text-amber-800',
  partial: 'bg-orange-50 text-orange-800',
  failed: 'bg-red-50 text-red-700',
  cancelled: 'bg-slate-100 text-slate-600',
};

const STAGE_LABELS: Record<string, string> = {
  queued: 'Waiting for worker',
  validating_pdf: 'Validating PDF',
  analyzing_pages: 'Analyzing pages',
  extracting_text: 'Extracting text',
  performing_ocr: 'Performing OCR',
  verifying_text_layers: 'Verifying text layers',
  finalizing_output: 'Finalizing output',
  completed: 'Extraction completed',
  partial: 'Partially extracted',
  failed: 'Extraction failed',
  cancelled: 'Cancelled',
};

export function extractionStageLabel(stage: string | null | undefined): string {
  if (!stage) return 'Processing';
  return STAGE_LABELS[stage] ?? stage.replace(/_/g, ' ');
}

export function isExtractionActive(ext: PdfExtractionSummary | null | undefined): boolean {
  return ext?.status === 'queued' || ext?.status === 'processing';
}

export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Strip dangerous HTML/script constructs from raw extracted text/Markdown before rendering.
 * Rendered exclusively inside plain React text nodes (never innerHTML), so scripts cannot execute.
 */
export function sanitizeExtractedText(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/\u0000/g, '')
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/<\s*style[^>]*>[\s\S]*?<\s*\/\s*style\s*>/gi, '');
}
