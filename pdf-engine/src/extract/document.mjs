// Document-level post-pass: repeated headers/footers, page numbers, title and heading levels, quality summary, final status.
const PAGE_NUM = /^\W*(page\s*)?([\p{Nd}]{1,4}|[ivxlcdm]{1,6})(\s*(of|\/|-)\s*[\p{Nd}]{1,4})?\W*$/iu;
const norm = (t) => t.toLowerCase().replace(/[\p{Nd}]+/gu, '#').replace(/\s+/g, ' ').trim();

export function finalizeDocument(pages) {
  const done = pages.filter((p) => p.status === 'ok');
  const byId = new Map();
  for (const p of done) for (const b of p.blocks) byId.set(b.id, b);

  // headers / footers / page numbers
  const groups = new Map();
  for (const p of done) for (const m of p.margin) {
    const b = byId.get(m.id); if (!b || !b.text) continue;
    const key = `${m.zone}|${norm(b.text)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ b, page: p.pageNumber, y: m.y, zone: m.zone });
  }
  const textPages = done.filter((p) => p.blocks.some((b) => b.type !== 'figure')).length;
  for (const [key, list] of groups) {
    const text = list[0].b.text;
    const isNum = PAGE_NUM.test(text.trim()) && text.length <= 24;
    const pagesSeen = new Set(list.map((l) => l.page)).size;
    const stableY = Math.max(...list.map((l) => l.y)) - Math.min(...list.map((l) => l.y)) <= 4;
    if (isNum) list.forEach((l) => { l.b.type = 'page_number'; l.b.confidence = 0.9; });
    else if (stableY && ((textPages >= 3 && pagesSeen >= Math.max(2, Math.ceil(textPages * 0.5))) || (textPages === 2 && pagesSeen === 2))) {
      list.forEach((l) => { l.b.type = list[0].zone === 'top' ? 'header' : 'footer'; l.b.confidence = 0.85; });
    }
    void key;
  }
  for (const p of done) delete p.margin;
  for (const p of pages) delete p.margin;

  // title + heading levels from the sizes actually used in THIS document
  const heads = done.flatMap((p) => p.blocks.filter((b) => b.type === 'heading'));
  if (heads.length) {
    const maxSize = Math.max(...heads.map((h) => h.fontSize));
    const top = heads.filter((h) => h.fontSize === maxSize);
    const first = done[0]?.blocks.find((b) => b.type === 'heading');
    let hasTitle = false;
    if (first && first.fontSize === maxSize && top.length <= 2 && first.page === done[0].pageNumber && heads.some((h) => h !== first)) { first.type = 'title'; first.level = 1; hasTitle = true; }
    const keys = [...new Set(heads.filter((h) => h.type === 'heading').map((h) => `${h.fontSize}|${h.bold ? 1 : 0}`))]
      .sort((a, b) => { const [sa, ba] = a.split('|').map(Number), [sb, bb] = b.split('|').map(Number); return sb - sa || bb - ba; });
    for (const h of heads) if (h.type === 'heading') h.level = Math.min(6, keys.indexOf(`${h.fontSize}|${h.bold ? 1 : 0}`) + (hasTitle ? 2 : 1));
  }
}

export function summarize(pages, totalPages, pdfWarnings) {
  const ok = pages.filter((p) => p.status === 'ok');
  const failed = pages.filter((p) => p.status === 'failed').map((p) => p.pageNumber);
  const skipped = pages.filter((p) => p.status === 'not_processed').map((p) => p.pageNumber);
  const ocr = ok.filter((p) => p.ocr.required && !p.ocr.performed).map((p) => p.pageNumber); // still needing OCR
  const review = ok.filter((p) => p.extraction?.reviewRequired).map((p) => p.pageNumber);
  const ocrDone = ok.filter((p) => p.ocr.performed).map((p) => p.pageNumber);
  const empty = ok.filter((p) => p.pageStatus === 'empty').map((p) => p.pageNumber);
  const scripts = { latin: 0, gujarati: 0, devanagari: 0, other: 0 };
  let chars = 0, words = 0, scoreSum = 0, scored = 0;
  for (const p of ok) {
    chars += p.quality.charCount; words += p.quality.wordCount;
    for (const k of Object.keys(scripts)) scripts[k] += p.language.scripts[k] || 0;
    if (p.pageStatus !== 'empty') { scoreSum += p.quality.score; scored++; }
  }
  let status;
  if (!ok.length) status = 'failed';
  else if (failed.length || skipped.length) status = 'partial';
  else if (ocr.length) status = 'completed_needs_ocr';
  else if (review.length) status = 'completed_needs_review';
  else status = 'completed';
  const score = scored ? +(scoreSum / scored).toFixed(2) : 0;
  const warnings = [...pdfWarnings, ...pages.flatMap((p) => p.warnings || [])];
  const indicUnverified = ok.filter((p) => p.quality.textLayer?.reliability === 'structural_checks_passed' && p.extraction?.status !== 'verified' && p.extraction?.status !== 'verified_with_differences' && p.extraction?.source !== 'ocr').map((p) => p.pageNumber);
  if (indicUnverified.length) warnings.push({ code: 'indic_text_mapping_unverified', message: 'Gujarati/Hindi text on these pages passed the structural checks only. A valid-looking but wrong character mapping can be detected only by comparing with the rendered page (OCR verification).', pages: indicUnverified });
  const summary = {
    status,
    stats: { totalPages, processedPages: ok.length, failedPages: failed, notProcessedPages: skipped, ocrRequiredPages: ocr, emptyPages: empty, ...(ocrDone.length || review.length ? { ocrPages: ocrDone, reviewRequiredPages: review } : {}), characters: chars, words, tables: ok.reduce((a, p) => a + p.tables.length, 0), figures: ok.reduce((a, p) => a + p.figures.length, 0) },
    quality: { score, level: !scored ? 'none' : score >= 0.85 && !ocr.length ? 'good' : score >= 0.6 ? 'fair' : 'poor', scripts, languageGuess: [...new Set(ok.flatMap((p) => p.language.languageGuess))], pagesNeedingOcrFraction: ok.length ? +(ocr.length / ok.length).toFixed(3) : 0 },
    warnings,
  };
  return summary;
}
