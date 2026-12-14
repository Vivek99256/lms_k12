// Document-level answer to "how much of this can be trusted as it stands?". A document with unresolved items can never look fully verified.
const NON_EMPTY = (p) => p.status === 'ok' && p.pageStatus !== 'empty';

export function pageTrust(p) {
  const e = p.extraction;
  if (!e) return 'text_layer_unchecked';                 // no OCR comparison was made for this page
  if (e.status === 'ocr_failed') return 'failed';
  if (e.reviewRequired) return 'review_required';
  if (e.method === 'ocr') return 'ocr_single_source';    // scanned: there is no second source to compare with
  // The text layer was shown to be wrong and OCR took its place: the page text now rests on OCR alone, with no agreeing second source.
  if (e.source === 'ocr' && e.status === 'ocr_selected') return 'ocr_single_source';
  if (e.verified === false) return 'text_layer_unverified';
  if (e.method === 'text_layer+ocr_regions') return 'text_layer_with_regions';
  return 'verified';
}

export function buildIntegrity(pages, octx) {
  const ok = pages.filter(NON_EMPTY);
  const by = {};
  for (const p of ok) (by[pageTrust(p)] ??= []).push(p.pageNumber);
  const reviewRegions = ok.flatMap((p) => (p.regions || []).filter((r) => r.reviewRequired).map((r) => ({ page: p.pageNumber, region: r.id, status: r.status })));
  const failed = pages.filter((p) => p.status === 'failed' || p.status === 'not_processed').map((p) => p.pageNumber);
  const unresolved = ok.flatMap((p) => (p.warnings || []).filter((w) => ['review_required', 'region_conflict', 'region_uncertain_text', 'ocr_failed', 'ocr_timeout', 'ocr_cancelled', 'ocr_document_timeout'].includes(w.code)).map((w) => ({ page: p.pageNumber, code: w.code })));
  const n = (k) => (by[k] || []).length;
  let level = 'verified';
  const reasons = [];
  if (n('review_required') || n('failed') || reviewRegions.length || failed.length) { level = 'needs_review'; reasons.push('Some pages or regions have unresolved disagreements, failed OCR or were not processed.'); }
  else if (n('text_layer_unchecked') || n('text_layer_unverified') || n('ocr_single_source') || n('text_layer_with_regions')) {
    level = 'partially_verified';
    if (n('text_layer_unchecked') + n('text_layer_unverified')) reasons.push('Some text-layer pages were not compared with the rendered page.');
    if (n('ocr_single_source')) reasons.push('Some pages exist only as OCR (scans): there is no second source to compare with.');
    if (n('text_layer_with_regions')) reasons.push('Picture regions were added by OCR to pages whose text layer was not compared as a whole.');
  }
  const lv = octx?.opts?.latinVerification;
  return {
    level, fullyVerified: level === 'verified', reasons,
    pages: by, reviewRegions, unresolved, notProcessed: failed,
    latinVerification: lv ? { policy: lv.policy, sampleRate: lv.sampleRate, escalated: octx.escalated || null } : null,
    note: 'OCR confidence is not accuracy. "verified" means the text layer and an independent OCR reading agree; it is never inferred from sampling.',
  };
}
