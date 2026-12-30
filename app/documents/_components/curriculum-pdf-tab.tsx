'use client';

import { useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import { RawExtractionPreview } from '@/app/documents/_components/raw-extraction-preview';
import { IdmsApi } from '@/app/documents/_lib/idms-api';

/**
 * Tab 5: the original PDF and its extracted text, page by page. Clicking a page number on any record opens that page
 * here, so extracted wording can be compared with the source before approving.
 */
export function CurriculumPdfTab({ documentId, focusPage }: { documentId: number; focusPage: number | null }) {
  const [opening, setOpening] = useState(false);

  async function openOriginal() {
    setOpening(true);
    try {
      const res = await IdmsApi.getPreviewUrl(documentId);
      const url = focusPage ? `${res.preview_url}#page=${focusPage}` : res.preview_url;
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast.error('Could not open the PDF', e instanceof Error ? e.message : 'The original file could not be opened.');
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          {focusPage ? `Showing page ${focusPage} of the extraction.` : 'Pick a page below, or click a page number on any record.'}
        </p>
        <Button size="sm" variant="outline" onClick={() => void openOriginal()} disabled={opening}>
          {opening ? <Loader2 className="size-3.5 animate-spin" /> : <ExternalLink className="size-3.5" />}
          Open original PDF{focusPage ? ` at page ${focusPage}` : ''}
        </Button>
      </div>
      <RawExtractionPreview documentId={documentId} focusPage={focusPage} />
    </div>
  );
}
