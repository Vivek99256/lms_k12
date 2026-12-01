'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, Loader2, Pencil, Sparkles, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatBytes } from '@/lib/image-library/view';
import {
  ImageLibraryApi,
  type ImageDetail,
  type ImageFacets,
  type ReviewAction,
} from '../_lib/image-library-api';
import { ImageEditForm } from './image-edit-form';
import { Chip, LicenceChip, NoPicture, StatusChip } from './image-library-parts';

function formatWhen(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {children}
    </section>
  );
}

const ACTION_TEXT: Record<string, string> = {
  ingested: 'Added',
  approved: 'Approved',
  rejected: 'Rejected',
  needs_fix: 'Sent back for fixes',
  edited: 'Edited',
  archived: 'Removed',
  takedown: 'Taken down',
  verified: 'Verified',
  restored: 'Restored',
};

/**
 * One picture in full: the preview, what it is said to show, how it may be used, who checked it, and the actions a reviewer has.
 *
 * Keyed on the picture id by its parent, so opening another picture remounts it; there is no reset-on-id effect.
 */
export function ImageDetailDrawer({
  id,
  facets,
  typeLabels,
  onClose,
  onChanged,
}: {
  id: number;
  facets: ImageFacets | null;
  typeLabels: Record<string, string>;
  onClose: () => void;
  /** The picture was changed, so the list behind the drawer should reload. */
  onChanged: () => void;
}) {
  const [picture, setPicture] = useState<ImageDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [mapChecked, setMapChecked] = useState(false);
  const [busy, setBusy] = useState<ReviewAction | null>(null);
  const [copied, setCopied] = useState(false);

  // Loaded once per picture: the parent remounts this drawer when the id changes, so there is nothing to reset.
  useEffect(() => {
    let cancelled = false;
    ImageLibraryApi.get(id)
      .then((loaded) => {
        if (!cancelled) setPicture(loaded);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The picture could not be loaded.');
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const act = async (action: ReviewAction) => {
    setBusy(action);
    setError(null);
    try {
      setPicture(await ImageLibraryApi.review(id, action, { note: note.trim() || undefined, mapBoundaryVerified: mapChecked }));
      setNote('');
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That could not be done.');
    } finally {
      setBusy(null);
    }
  };

  const copyCredit = async () => {
    if (!picture?.attribution) return;
    try {
      await navigator.clipboard.writeText(picture.attribution);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copying is blocked in this browser. Select the credit line and copy it by hand.');
    }
  };

  const awaitingReview = picture && (picture.status === 'candidate' || picture.status === 'quarantine');

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="dialog" aria-modal="true" aria-label="Picture details">
      <button type="button" className="flex-1 cursor-default" onClick={onClose} aria-label="Close details" tabIndex={-1} />
      <div className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold leading-tight text-slate-900">{picture?.title ?? 'Picture'}</h2>
            {picture && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <LicenceChip card={picture} />
                <StatusChip status={picture.status} />
                {picture.accuracy_status === 'teacher_verified' && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    Teacher verified
                  </span>
                )}
                {picture.accuracy_status === 'ai_checked' && (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500" title="An AI looked at this picture beside its topic and thought it worth a teacher's time. This is not a review.">
                    <Sparkles className="size-3" aria-hidden="true" />
                    AI-checked, not yet reviewed
                  </span>
                )}
                {picture.is_duplicate && <Chip tone="warn" title="Looks the same as a picture already in the library">Possible duplicate</Chip>}
              </div>
            )}
          </div>
          <button type="button" onClick={onClose} className="shrink-0 text-slate-400 hover:text-slate-600" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        {error && <div role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        {!picture && !error && (
          <div className="flex flex-1 items-center justify-center py-16">
            <Loader2 className="size-6 animate-spin text-indigo-600" aria-label="Loading" />
          </div>
        )}

        {picture && (
          <div className="mt-4 space-y-5">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              {picture.preview_url ? (
                // eslint-disable-next-line @next/next/no-img-element -- the library's own signed or CDN URL
                <img src={picture.preview_url} alt={picture.alt_text || picture.title} className="max-h-[360px] w-full object-contain" />
              ) : (
                <NoPicture className="h-56 w-full" />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {picture.url && (
                <a href={picture.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-700 hover:underline">
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Open full size
                </a>
              )}
              {picture.is_own && !editing && (
                <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                  <Pencil className="mr-1 size-3.5" />
                  Edit details
                </Button>
              )}
            </div>

            {editing ? (
              <ImageEditForm
                picture={picture}
                facets={facets}
                onCancel={() => setEditing(false)}
                onSaved={(updated) => {
                  setPicture(updated);
                  setEditing(false);
                  onChanged();
                }}
              />
            ) : (
              <>
                <Section title="What it shows">
                  <p className="text-sm text-slate-800">{picture.alt_text || <span className="text-slate-400">No alt text yet. Add one so people can find it.</span>}</p>
                  {picture.teaches && <p className="text-sm text-slate-600"><span className="font-medium">Teaches: </span>{picture.teaches}</p>}
                  {picture.long_description && <p className="whitespace-pre-line text-sm text-slate-600">{picture.long_description}</p>}
                </Section>

                <Section title="Curriculum">
                  {picture.curriculum.length === 0 ? (
                    <p className="text-sm text-slate-400">Not linked to a topic yet.</p>
                  ) : (
                    <ul className="space-y-1 text-sm text-slate-700">
                      {picture.curriculum.map((c, index) => (
                        <li key={`${c.topic_id}-${c.chapter_id}-${index}`}>
                          {[c.standard ? `Std ${c.standard}` : null, c.subject, c.topic ?? c.chapter].filter(Boolean).join(' › ')}
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section title="Details">
                  <dl className="grid grid-cols-[110px_1fr] gap-y-1 text-sm">
                    <dt className="text-slate-500">Kind</dt>
                    <dd className="text-slate-800">{picture.image_type ? typeLabels[picture.image_type] ?? picture.image_type : '—'}</dd>
                    <dt className="text-slate-500">Size</dt>
                    <dd className="text-slate-800">
                      {picture.width && picture.height ? `${picture.width} × ${picture.height} px` : '—'} · {picture.format.toUpperCase()} · {formatBytes(picture.byte_size)}
                    </dd>
                    <dt className="text-slate-500">Used</dt>
                    <dd className="text-slate-800">{picture.usage_count === 0 ? 'Not used yet' : `${picture.usage_count} ${picture.usage_count === 1 ? 'time' : 'times'}`}</dd>
                    {picture.keywords_en.length > 0 && (
                      <>
                        <dt className="text-slate-500">Search words</dt>
                        <dd className="flex flex-wrap gap-1">{picture.keywords_en.map((k) => <Chip key={k}>{k}</Chip>)}</dd>
                      </>
                    )}
                  </dl>
                </Section>

                <Section title="Rights and credit">
                  {picture.rights_note && <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">{picture.rights_note}</p>}
                  <p className="text-sm text-slate-700">
                    {picture.allow_deck ? 'Can go in decks.' : 'Not cleared for decks.'} {picture.allow_video ? 'Can go in videos.' : 'Not cleared for videos.'}
                  </p>
                  {picture.provenance && (
                    <p className="text-xs text-slate-500">
                      Licence: {picture.provenance.license_code}
                      {picture.provenance.license_reason ? ` (${picture.provenance.license_reason})` : ''}
                      {picture.provenance.unmodified_only ? ' · use unmodified' : ''}
                    </p>
                  )}
                  {picture.attribution && (
                    <div className="flex items-start gap-2 rounded border border-slate-200 bg-slate-50 p-2">
                      <p className="min-w-0 flex-1 break-words text-xs text-slate-700">{picture.attribution}</p>
                      <Button size="xs" variant="outline" onClick={() => void copyCredit()} aria-label="Copy credit line">
                        <Copy className="mr-1 size-3" />
                        {copied ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                  )}
                  {picture.source_url && (
                    <a href={picture.source_url} target="_blank" rel="noopener noreferrer" className="break-all text-xs text-indigo-700 hover:underline">
                      Source: {picture.source_url}
                    </a>
                  )}
                </Section>
              </>
            )}

            {picture.is_own && !editing && (
              <Section title="Review">
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add a note (optional)"
                  aria-label="Review note"
                  maxLength={1000}
                  className="min-h-16 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                />
                {awaitingReview && picture.image_type === 'map' && (
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" checked={mapChecked} onChange={(e) => setMapChecked(e.target.checked)} className="mt-0.5" />
                    I checked that India&apos;s external boundary on this map follows Survey of India.
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  {awaitingReview && (
                    <>
                      <Button size="sm" disabled={busy !== null} onClick={() => void act('approve')} className="bg-emerald-600 text-white hover:bg-emerald-700">
                        {busy === 'approve' && <Loader2 className="mr-1 size-3.5 animate-spin" />}
                        Approve
                      </Button>
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void act('needs_fix')}>Needs fixing</Button>
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void act('reject')} className="text-red-700">Reject</Button>
                    </>
                  )}
                  {picture.status === 'active' && (
                    <>
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void act('archive')}>Remove from library</Button>
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void act('takedown')} className="text-red-700">Take down everywhere</Button>
                    </>
                  )}
                </div>
                {awaitingReview && <p className="text-xs text-slate-500">Approving lists the picture to every school that can see it, so check the picture, its alt text and its licence first.</p>}
              </Section>
            )}

            {picture.history.length > 0 && (
              <Section title="History">
                <ul className="space-y-1 text-xs text-slate-600">
                  {picture.history.map((h, index) => (
                    <li key={`${h.at}-${index}`}>
                      <span className="font-medium text-slate-800">{ACTION_TEXT[h.action] ?? h.action}</span> by {h.by} · {formatWhen(h.at)}
                      {h.note ? ` · ${h.note}` : ''}
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        )}

        {picture && !picture.is_own && <p className="mt-4 text-xs text-slate-500">Shared by the platform library. Only its owner can change it.</p>}
      </div>
    </div>
  );
}
