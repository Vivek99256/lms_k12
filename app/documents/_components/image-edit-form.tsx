'use client';

import { useState } from 'react';
import { Loader2, Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { parseList } from '@/lib/image-library/view';
import { ImageLibraryApi, type ImageDetail, type ImageFacets, type ImageFields } from '../_lib/image-library-api';
import { CurriculumPicker, NO_CURRICULUM, type CurriculumValue } from './image-library-parts';

const INPUT = 'w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

type Link = NonNullable<ImageFields['alignments']>[number];

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

/**
 * Edit what a picture is said to be: its words, its kind, and which topics it teaches. The licence ledger is deliberately
 * not editable here; changing a licence re-runs the server's licence check, so it stays a separate, visible step.
 */
export function ImageEditForm({
  picture,
  facets,
  onSaved,
  onCancel,
}: {
  picture: ImageDetail;
  facets: ImageFacets | null;
  onSaved: (updated: ImageDetail) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(picture.title);
  const [caption, setCaption] = useState(picture.caption ?? '');
  const [altText, setAltText] = useState(picture.alt_text ?? '');
  const [teaches, setTeaches] = useState(picture.teaches ?? '');
  const [longDescription, setLongDescription] = useState(picture.long_description ?? '');
  const [imageType, setImageType] = useState(picture.image_type ?? '');
  const [style, setStyle] = useState(picture.style ?? '');
  const [keywords, setKeywords] = useState(picture.keywords_en.join(', '));
  const [links, setLinks] = useState<Array<Link & { label: string }>>(
    picture.curriculum.map((c) => ({
      standard_id: c.standard_id ?? undefined,
      subject_id: c.subject_id ?? undefined,
      chapter_id: c.chapter_id ?? undefined,
      topic_id: c.topic_id ?? undefined,
      concept_id: c.concept_id ?? undefined,
      label: [c.subject, c.topic ?? c.chapter].filter(Boolean).join(' › ') || 'Curriculum link',
    })),
  );
  const [adding, setAdding] = useState<CurriculumValue>(NO_CURRICULUM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addLink = () => {
    if (!adding.topic_id && !adding.chapter_id && !adding.subject_id) return;
    setLinks((current) => [
      ...current,
      {
        ...(adding.standard_id && { standard_id: adding.standard_id }),
        ...(adding.subject_id && { subject_id: adding.subject_id }),
        ...(adding.chapter_id && { chapter_id: adding.chapter_id }),
        ...(adding.topic_id && { topic_id: adding.topic_id }),
        label: 'New link (saved when you press Save)',
      },
    ]);
    setAdding(NO_CURRICULUM);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return setError('The picture needs a title.');
    setBusy(true);
    setError(null);
    try {
      const updated = await ImageLibraryApi.update(picture.id, {
        title: title.trim(),
        caption: caption.trim(),
        alt_text: altText.trim(),
        teaches: teaches.trim(),
        long_description: longDescription.trim(),
        image_type: imageType,
        style,
        keywords_en: parseList(keywords),
        alignments: links.map((link) => ({
          standard_id: link.standard_id,
          subject_id: link.subject_id,
          chapter_id: link.chapter_id,
          topic_id: link.topic_id,
          concept_id: link.concept_id,
        })),
      });
      onSaved(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The changes could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-3">
      {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <Field label="Title">
        <input className={INPUT} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} required />
      </Field>
      <Field label="Alt text" hint={`What it shows, in one sentence. ${altText.length}/250`}>
        <input className={INPUT} value={altText} onChange={(e) => setAltText(e.target.value)} maxLength={250} />
      </Field>
      <Field label="Caption">
        <input className={INPUT} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={255} />
      </Field>
      <Field label="What it teaches" hint="For example: the learner can name the four chambers of the heart.">
        <input className={INPUT} value={teaches} onChange={(e) => setTeaches(e.target.value)} />
      </Field>
      <Field label="Full description" hint="For a labelled diagram or chart: describe the values, labels and relationships, so someone who cannot see it still learns from it.">
        <textarea className={`${INPUT} min-h-24`} value={longDescription} onChange={(e) => setLongDescription(e.target.value)} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Kind of picture">
          <select className={INPUT} value={imageType} onChange={(e) => setImageType(e.target.value)}>
            <option value="">Not sure</option>
            {(facets?.image_types ?? []).map((t) => (
              <option key={t.key} value={t.key}>{t.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Style">
          <select className={INPUT} value={style} onChange={(e) => setStyle(e.target.value)}>
            <option value="">Not sure</option>
            {(facets?.styles ?? []).map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Search words" hint="Separate with commas.">
        <input className={INPUT} value={keywords} onChange={(e) => setKeywords(e.target.value)} />
      </Field>

      <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Topics it teaches</legend>
        {links.length === 0 && <p className="text-xs text-slate-500">Not linked to a topic yet.</p>}
        <ul className="space-y-1">
          {links.map((link, index) => (
            <li key={`${link.topic_id ?? link.chapter_id ?? link.subject_id}-${index}`} className="flex items-center gap-2 rounded bg-slate-50 px-2 py-1 text-sm text-slate-700">
              <span className="min-w-0 flex-1 truncate">{link.label}</span>
              <button type="button" onClick={() => setLinks((c) => c.filter((_, i) => i !== index))} className="text-slate-400 hover:text-red-600" aria-label={`Remove link ${link.label}`}>
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <CurriculumPicker value={adding} onChange={setAdding} scope={picture.visibility === 'platform' ? 'platform' : 'mine'} />
        <Button type="button" size="sm" variant="outline" onClick={addLink} disabled={!adding.subject_id && !adding.chapter_id && !adding.topic_id}>
          <Plus className="mr-1 size-3.5" />
          Link to this topic
        </Button>
      </fieldset>

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy} className="bg-indigo-600 text-white hover:bg-indigo-700">
          {busy && <Loader2 className="mr-2 size-4 animate-spin" />}
          Save changes
        </Button>
      </div>
    </form>
  );
}
