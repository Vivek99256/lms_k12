'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, UploadCloud, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  IMAGE_MIME_TYPES,
  LICENCE_CHOICES,
  formatBytes,
  parseList,
  titleFromFileName,
  validateImageFile,
} from '@/lib/image-library/view';
import { ImageLibraryApi, type ImageDetail, type ImageFacets, type ImageFields } from '../_lib/image-library-api';
import { CurriculumPicker, NO_CURRICULUM, type CurriculumValue } from './image-library-parts';

const INPUT = 'h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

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
 * Add one picture. Everything the server needs to list it properly is asked for here: what it is, how it may be used
 * (licence), and which topic it teaches. The licence choices are the ones the server's LicenseGate recognises; anything else
 * is held for review rather than refused, and the dialog says so.
 */
export function ImageUploadDialog({
  isOpen,
  onClose,
  facets,
  onUploaded,
}: {
  isOpen: boolean;
  onClose: () => void;
  facets: ImageFacets | null;
  onUploaded: (picture: ImageDetail, message: string) => void;
}) {
  const canPublish = facets?.can_publish_to_platform ?? false;
  const fileInput = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [visibility, setVisibility] = useState<'platform' | 'tenant_private'>('tenant_private');
  const [licence, setLicence] = useState('own work');
  const [otherLicence, setOtherLicence] = useState('');
  const [creator, setCreator] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [imageType, setImageType] = useState('');
  const [style, setStyle] = useState('');
  const [altText, setAltText] = useState('');
  const [keywords, setKeywords] = useState('');
  const [curriculum, setCurriculum] = useState<CurriculumValue>(NO_CURRICULUM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A blob URL holds the picture in memory until it is revoked.
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL can only be made in the browser, from the chosen file
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!isOpen) return null;

  const reset = () => {
    setFile(null);
    setPreviewUrl(null);
    setTitle('');
    setVisibility('tenant_private');
    setLicence('own work');
    setOtherLicence('');
    setCreator('');
    setSourceUrl('');
    setImageType('');
    setStyle('');
    setAltText('');
    setKeywords('');
    setCurriculum(NO_CURRICULUM);
    setError(null);
  };

  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const choose = (picked: File | null) => {
    if (!picked) return;
    const problem = validateImageFile(picked);
    if (problem) {
      setError(problem);
      setFile(null);
      setPreviewUrl(null);
      return;
    }
    setError(null);
    setFile(picked);
    if (!title.trim()) setTitle(titleFromFileName(picked.name));
  };

  const licenceChoices = LICENCE_CHOICES.filter((c) => !c.platformOnly || (canPublish && visibility === 'platform'));
  const chosenLicence = LICENCE_CHOICES.find((c) => c.value === licence);
  const licenceCode = licence === '__other__' ? otherLicence.trim() : licence;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) return setError('Choose a picture first.');
    if (!title.trim()) return setError('Give the picture a title.');
    if (!licenceCode) return setError('Say what licence the picture is under.');

    const fields: ImageFields = {
      title: title.trim(),
      license_code: licenceCode,
      visibility,
      creator: creator.trim(),
      source_url: sourceUrl.trim(),
      image_type: imageType,
      style,
      alt_text: altText.trim(),
      keywords_en: parseList(keywords),
    };
    const { standard_id, subject_id, chapter_id, topic_id } = curriculum;
    if (standard_id || subject_id || chapter_id || topic_id) {
      fields.alignments = [{ ...(standard_id && { standard_id }), ...(subject_id && { subject_id }), ...(chapter_id && { chapter_id }), ...(topic_id && { topic_id }) }];
    }

    setBusy(true);
    setError(null);
    try {
      const result = await ImageLibraryApi.upload(file, fields);
      reset();
      onUploaded(result.data, result.message);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The picture could not be uploaded.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="image-upload-title">
      <form onSubmit={submit} className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <button type="button" onClick={close} className="absolute right-4 top-4 text-slate-400 hover:text-slate-600" aria-label="Close">
          <X className="size-5" />
        </button>
        <h2 id="image-upload-title" className="text-xl font-bold text-slate-900">Add a picture</h2>
        <p className="mt-1 text-sm text-slate-500">
          Describe it well: the title, alt text and topic are what teachers and agents search by.
        </p>

        {error && <div role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <div className="mt-4 grid gap-5 md:grid-cols-[240px_1fr]">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                choose(e.dataTransfer.files?.[0] ?? null);
              }}
              className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:border-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              aria-label={file ? 'Choose a different picture' : 'Choose a picture'}
            >
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local blob preview of the chosen file
                <img src={previewUrl} alt="Preview of the chosen picture" className="h-full w-full object-contain" />
              ) : (
                <span className="flex flex-col items-center gap-1 text-sm">
                  <UploadCloud className="size-7" aria-hidden="true" />
                  Choose or drop a picture
                </span>
              )}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept={IMAGE_MIME_TYPES.join(',')}
              className="sr-only"
              onChange={(e) => {
                choose(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
            <p className="text-xs text-slate-500">
              {file ? `${file.name} · ${formatBytes(file.size)}` : 'JPEG, PNG or WebP, up to 20 MB. Large, sharp pictures work best on slides and video.'}
            </p>
          </div>

          <div className="space-y-3">
            <Field label="Title">
              <input className={INPUT} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} required />
            </Field>

            <Field label="Alt text" hint={`Say what it shows, in one sentence. ${altText.length}/250`}>
              <input className={INPUT} value={altText} onChange={(e) => setAltText(e.target.value)} maxLength={250} />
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

            <Field label="Search words" hint="Separate with commas, for example: heart, atrium, blood flow">
              <input className={INPUT} value={keywords} onChange={(e) => setKeywords(e.target.value)} />
            </Field>
          </div>
        </div>

        <fieldset className="mt-5 grid gap-3 rounded-lg border border-slate-200 p-4 md:grid-cols-2">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Rights</legend>
          {canPublish && (
            <div className="md:col-span-2">
              <span className="text-xs font-semibold text-slate-700">Who can see it</span>
              <div className="mt-1 flex flex-wrap gap-4 text-sm text-slate-700">
                <label className="flex items-center gap-2">
                  <input type="radio" name="visibility" checked={visibility === 'tenant_private'} onChange={() => { setVisibility('tenant_private'); if (licence.startsWith('Publisher')) setLicence('own work'); }} />
                  Only our school
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" name="visibility" checked={visibility === 'platform'} onChange={() => setVisibility('platform')} />
                  Every school (shared library, reviewed first)
                </label>
              </div>
            </div>
          )}
          <Field label="Licence" hint={chosenLicence?.hint}>
            <select className={INPUT} value={licence} onChange={(e) => setLicence(e.target.value)}>
              {licenceChoices.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </Field>
          {licence === '__other__' ? (
            <Field label="Licence text">
              <input className={INPUT} value={otherLicence} onChange={(e) => setOtherLicence(e.target.value)} maxLength={191} placeholder="e.g. CC BY 2.0" />
            </Field>
          ) : (
            <Field label="Creator" hint="Who made it. Shown in the credit line.">
              <input className={INPUT} value={creator} onChange={(e) => setCreator(e.target.value)} maxLength={255} />
            </Field>
          )}
          <Field label="Source link" hint="Where it came from, if it came from the web.">
            <input className={INPUT} value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} maxLength={2048} inputMode="url" />
          </Field>
          {licence === '__other__' && (
            <Field label="Creator">
              <input className={INPUT} value={creator} onChange={(e) => setCreator(e.target.value)} maxLength={255} />
            </Field>
          )}
        </fieldset>

        <fieldset className="mt-4 rounded-lg border border-slate-200 p-4">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Which topic does it teach? (optional)</legend>
          <div className="max-w-sm">
            <CurriculumPicker value={curriculum} onChange={setCurriculum} scope={visibility === 'platform' ? 'platform' : 'mine'} />
          </div>
        </fieldset>

        <div className="mt-6 flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || !file} className="bg-indigo-600 text-white hover:bg-indigo-700">
            {busy ? <Loader2 className="mr-2 size-4 animate-spin" /> : <UploadCloud className="mr-2 size-4" />}
            Add picture
          </Button>
        </div>
      </form>
    </div>
  );
}
