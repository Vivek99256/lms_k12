'use client';

import { useEffect, useState } from 'react';
import { History, Loader2, RefreshCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/components/result/toast';
import { IdmsApi } from '@/app/documents/_lib/idms-api';
import { formatShortDateTime } from '@/app/documents/_lib/extraction-helpers';
import type { FreshOptions, TextbookVersion } from '@/app/documents/_lib/textbook-schemas';

type VersionReview = Awaited<ReturnType<typeof IdmsApi.getTextbookVersionReview>>;

/** Explicit confirmation before a complete new reading of the original PDF; the earlier version is kept. */
export function TextbookFreshDialog({
  textbookId,
  open,
  title,
  onClose,
  onStarted,
}: {
  textbookId: number;
  open: boolean;
  title: string;
  onClose: () => void;
  onStarted: (message: string) => void;
}) {
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [extractionOnly, setExtractionOnly] = useState(false);
  const [options, setOptions] = useState<FreshOptions | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    IdmsApi.getFreshOptions(textbookId)
      .then((o) => live && setOptions(o))
      .catch(() => live && setOptions(null));
    return () => {
      live = false;
    };
  }, [open, textbookId]);

  async function start() {
    setBusy(true);
    try {
      const res = await IdmsApi.freshReextractTextbook(textbookId, extractionOnly);
      onStarted(res.message ?? 'Fresh re-extraction queued.');
      setUnderstood(false);
      onClose();
    } catch (e) {
      toast.error('Fresh re-extraction did not start', e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (!v && !busy ? onClose() : undefined)}>
      <DialogContent className="flex max-h-[85vh] max-w-lg flex-col gap-3">
        <DialogHeader>
          <DialogTitle>Read “{title}” afresh from the original PDF?</DialogTitle>
          <DialogDescription>
            The PDF is read again from the start with the current reading, validation and recovery rules, and concept intelligence is generated again for the valid concepts.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>It becomes a new version of this document. The earlier version, with its edits and AI suggestions, is kept and can be opened from Versions.</li>
          <li>The new version starts empty: earlier edits, suggestions and concept keys are not carried over.</li>
          <li>Records already stored in the database, approvals and lesson plans are not changed. Nothing is stored until you review and approve the new version.</li>
          <li>If the new reading fails, the earlier version stays the working one.</li>
          <li className="font-medium text-amber-800">Unsaved edits in an open review are not saved by this. Save or close them first.</li>
        </ul>
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p>{options?.message ?? 'A normal fresh re-extraction may send requests to the paid AI provider. Choose extraction only to avoid any AI request.'}</p>
          {options?.would_use_paid_ai ? <p className="mt-1">Up to {options.max_ai_requests} AI requests per run.</p> : null}
          <label className="mt-2 flex items-start gap-2 font-medium">
            <input type="checkbox" className="mt-0.5" checked={extractionOnly} onChange={(e) => setExtractionOnly(e.target.checked)} />
            <span>Extraction only: no AI request, and concept intelligence is not started automatically.</span>
          </label>
        </div>
        </div>
        <label className="flex items-start gap-2 text-sm text-slate-800">
          <input type="checkbox" className="mt-0.5" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          <span>I understand that the PDF will be read again and the result is a new draft to review.</span>
        </label>
        <DialogFooter className="shrink-0">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Keep current version
          </Button>
          <Button disabled={!understood || busy} onClick={() => void start()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <RefreshCcw className="size-3.5" aria-hidden="true" />} Start fresh re-extraction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Every reading of a textbook with a read-only outline of any of them, for comparison. Nothing here can be edited. */
export function TextbookVersionsDialog({ textbookId, title, open, onClose }: { textbookId: number; title: string; open: boolean; onClose: () => void }) {
  const [versions, setVersions] = useState<TextbookVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  const [review, setReview] = useState<VersionReview | null>(null);
  const [loading, setLoading] = useState(false);

  /* eslint-disable react-hooks/set-state-in-effect -- load once per opening */
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setVersions(null);
    setError(null);
    setShown(null);
    setReview(null);
    IdmsApi.getTextbookVersions(textbookId)
      .then((v) => alive && setVersions(v))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : 'The versions could not be loaded.'));
    return () => {
      alive = false;
    };
  }, [open, textbookId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  async function view(id: number) {
    setShown(id);
    setReview(null);
    setLoading(true);
    try {
      setReview(await IdmsApi.getTextbookVersionReview(textbookId, id));
    } catch (e) {
      toast.error('That version could not be opened', e instanceof Error ? e.message : undefined);
      setShown(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Versions of “{title}”</DialogTitle>
          <DialogDescription>Earlier readings are kept as they were. Opening one is read only.</DialogDescription>
        </DialogHeader>
        {error && <p className="text-sm text-red-700">{error}</p>}
        {!versions && !error && <p className="text-sm text-slate-500">Loading versions…</p>}
        {versions && (
          <ul className="space-y-2">
            {versions.map((v) => (
              <li key={v.id} className="rounded-md border border-slate-200 p-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">Version {v.number}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{v.kind === 'fresh' ? 'Fresh re-extraction' : 'First reading'}</span>
                  {v.is_current && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">Working version</span>}
                  {v.abandoned && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700">Did not finish</span>}
                  <span className="text-xs text-slate-500">{formatShortDateTime(v.created_at)} · {v.status.replace(/_/g, ' ')}</span>
                  <span className="ml-auto text-xs tabular-nums text-slate-600">
                    {v.chapters ?? '–'} chapters · {v.topics ?? '–'} topics · {v.concepts ?? '–'} concepts
                  </span>
                  <Button variant="outline" size="sm" disabled={!v.readable || loading} onClick={() => void view(v.id)}>
                    {shown === v.id && loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <History className="size-3.5" aria-hidden="true" />} View
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {review && shown !== null && (
          <section aria-label="Read-only outline" className="rounded-md border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-xs font-medium text-slate-600">Read-only outline of version {versions?.find((v) => v.id === shown)?.number}</p>
            <ul className="space-y-2 text-sm">
              {review.chapters.map((ch) => (
                <li key={ch.key}>
                  <p className="font-medium text-slate-900">{ch.name}</p>
                  <ul className="ml-4 list-disc text-slate-700">
                    {ch.topics.map((t) => (
                      <li key={t.key}>
                        {t.name}
                        {!t.included ? ' (excluded)' : ''}
                        <span className="text-xs text-slate-500">
                          {' '}
                          · {t.concepts.length + t.subtopics.reduce((n, s) => n + s.concepts.length, 0)} concepts
                        </span>
                        <span className="block text-xs text-slate-500">
                          {[...t.concepts, ...t.subtopics.flatMap((s) => s.concepts)].map((c) => c.name).join(' · ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
