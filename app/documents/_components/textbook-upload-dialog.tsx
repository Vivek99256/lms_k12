'use client';

import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/result/toast';
import { ApiError, IdmsApi } from '@/app/documents/_lib/idms-api';
import { formatBytes } from '@/app/documents/_lib/curriculum-helpers';
import { limitText, validateTextbookFiles } from '@/app/documents/_lib/textbook-helpers';
import type { CurriculumRow } from '@/app/documents/_lib/curriculum-helpers';
import type { TextbookLimits } from '@/app/documents/_lib/textbook-schemas';

/**
 * Uploads full textbooks or single-chapter PDFs, either linked to a stored curriculum (inheriting its target)
 * or standalone with optional standard and subject selection.
 */
export function TextbookUploadDialog({
  curriculum,
  limits,
  chapters,
  onClose,
  onUploaded,
}: {
  curriculum?: CurriculumRow | null;
  /** The server's own limits; null when it sent none. */
  limits: TextbookLimits | null;
  chapters: Array<{ id: number; name: string }>;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [mode, setMode] = useState<'textbook' | 'chapter'>('textbook');
  const [chapterId, setChapterId] = useState('');
  const [standardId, setStandardId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [standards, setStandards] = useState<Array<{ id: number; name: string }>>([]);
  const [subjects, setSubjects] = useState<Array<{ id: number; name: string }>>([]);
  const [existingChapters, setExistingChapters] = useState<Array<{ id: number; name: string }>>([]);
  const [targetError, setTargetError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (curriculum) return;
    let cancelled = false;
    void IdmsApi.getTextbookTargets(standardId ? Number(standardId) : undefined, subjectId ? Number(subjectId) : undefined)
      .then((res) => {
        if (cancelled) return;
        setStandards(res.data.standards);
        setSubjects(res.data.subjects);
        setExistingChapters(res.data.chapters ?? []);
        setTargetError(null);
      })
      .catch((e) => {
        if (!cancelled) {
          setTargetError(e instanceof Error ? e.message : 'Standards and subjects could not be loaded.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [curriculum, standardId, subjectId]);

  function pick(list: FileList | null) {
    const check = validateTextbookFiles(Array.from(list ?? []), limits?.max_upload_bytes ?? null);
    setFiles(check.accepted);
    setErrors(check.errors);
  }

  async function upload() {
    setUploading(true);
    const failed: string[] = [];
    let done = 0;
    for (const file of files) {
      try {
        await IdmsApi.uploadDocument(file, 'organization', 'textbook', curriculum
          ? {
              parentDocumentId: curriculum.id,
              ...(mode === 'chapter' && chapterId ? { singleChapterId: Number(chapterId) } : {}),
            }
          : {
              ...(standardId ? { standardId: Number(standardId) } : {}),
              ...(subjectId ? { subjectId: Number(subjectId) } : {}),
              ...(mode === 'chapter' && chapterId ? { singleChapterId: Number(chapterId) } : {}),
            });
        done += 1;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          failed.push(curriculum
            ? `${file.name}: this file is already attached to this curriculum.`
            : `${file.name}: this textbook is already in your library.`);
        } else {
          failed.push(`${file.name}: ${e instanceof Error ? e.message : 'the upload did not complete'}.`);
        }
      }
    }
    setUploading(false);
    if (done > 0) {
      toast.success(done === 1 ? 'Textbook uploaded' : `${done} textbooks uploaded`, 'Each one is read in the background.');
      onUploaded();
    }
    if (failed.length === 0) onClose();
    else {
      setErrors(failed);
      setFiles([]);
    }
  }

  const standard = curriculum && curriculum.standard !== null && curriculum.standard !== '' ? `Standard ${curriculum.standard}` : '–';

  return (
    <Dialog open onOpenChange={(open) => !open && !uploading && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload textbook</DialogTitle>
          <DialogDescription>
            {curriculum
              ? `The textbook is attached to ${curriculum.title} and uses its standard, subject and year.`
              : 'Upload a single-chapter or multi-chapter PDF textbook. Chapters, topics, concepts and 18-section Concept Intelligence are extracted offline for review before storing.'}
          </DialogDescription>
        </DialogHeader>

        {curriculum ? (
          <dl className="grid grid-cols-3 gap-2 rounded border border-slate-200 bg-slate-50 p-3 text-xs">
            <div>
              <dt className="text-slate-500">Standard</dt>
              <dd className="font-medium text-slate-900">{standard}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Subject</dt>
              <dd className="font-medium text-slate-900">{curriculum.subject ?? '–'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Year</dt>
              <dd className="font-medium text-slate-900">{curriculum.academic_year ?? '–'}</dd>
            </div>
          </dl>
        ) : (
          <div className="grid gap-3 rounded border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              Standard (optional)
              <select
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-2 text-sm"
                value={standardId}
                onChange={(e) => {
                  setStandardId(e.target.value);
                  setSubjectId('');
                  setChapterId('');
                }}
                disabled={uploading}
              >
                <option value="">Choose standard (or set later in review)</option>
                {standards.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Subject (optional)
              <select
                className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-2 text-sm disabled:bg-slate-100"
                value={subjectId}
                onChange={(e) => {
                  setSubjectId(e.target.value);
                  setChapterId('');
                }}
                disabled={uploading || !standardId}
              >
                <option value="">Choose subject</option>
                {subjects.map((sub) => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
              </select>
            </label>
            {targetError && <p className="sm:col-span-2 text-xs text-red-700">{targetError}</p>}
          </div>
        )}

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700">What are you uploading?</p>
          <div className="flex gap-2">
            <Button type="button" variant={mode === 'textbook' ? 'default' : 'outline'} size="sm" onClick={() => setMode('textbook')} disabled={uploading}>Full textbook</Button>
            <Button type="button" variant={mode === 'chapter' ? 'default' : 'outline'} size="sm" onClick={() => setMode('chapter')} disabled={uploading}>Single chapter PDF</Button>
          </div>
          {curriculum && mode === 'chapter' && (
            <label className="block text-xs font-medium text-slate-700">
              Curriculum chapter (optional)
              <select className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-2 text-sm" value={chapterId} onChange={(event) => setChapterId(event.target.value)} disabled={uploading}>
                <option value="">Detect the chapter from the PDF (review before storing)</option>
                {chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{chapter.name}</option>)}
              </select>
              <span className="mt-1 block text-slate-600">
                {chapters.length === 0 ? 'No chapter exists for this standard and subject yet. ' : ''}
                Without a chosen chapter the title is read from the PDF. You can correct it in review, and a chapter is created only after you approve and store it (an existing chapter with the same title is reused).
              </span>
            </label>
          )}
          {!curriculum && mode === 'chapter' && (
            <div className="space-y-1.5">
              {standardId && subjectId && (
                <label className="block text-xs font-medium text-slate-700">
                  Existing chapter (optional)
                  <select
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-2 text-sm"
                    value={chapterId}
                    onChange={(event) => setChapterId(event.target.value)}
                    disabled={uploading}
                  >
                    <option value="">Auto-match chapter name from PDF (or choose manually in review)</option>
                    {existingChapters.map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>{chapter.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <p className="text-xs text-slate-600">
                The extracted topics, concepts and 18-section Concept Intelligence will be linked to the matching chapter (no duplicate chapter created); if auto-matching is uncertain, you can select the exact chapter in Review.
              </p>
            </div>
          )}
        </div>

        <div>
          <input
            ref={input}
            id="textbook-files"
            type="file"
            multiple={mode === 'textbook'}
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => pick(e.target.files)}
          />
          <Button variant="outline" onClick={() => input.current?.click()} disabled={uploading}>
            <Upload className="size-4" /> Choose PDF files
          </Button>
          <p className="mt-1.5 text-xs text-slate-600">PDF only.{' '}
            {limits
              ? `Up to ${limitText(limits.max_upload_bytes)} per file${limits.max_pages ? ` and ${limits.max_pages} pages` : ''}.`
              : 'The server checks the size limit when you upload.'}{' '}
            {mode === 'textbook' ? 'You can choose several.' : 'Choose one PDF for the selected chapter.'}
          </p>
          {limits?.limited_by_server && limits.configured_max_upload_bytes && (
            <p className="mt-1 text-xs text-amber-800" role="status">
              The application allows {limitText(limits.configured_max_upload_bytes)} per file, but this server currently accepts {limitText(limits.max_upload_bytes)}. Ask your administrator to raise the PHP upload limits to upload larger books.
            </p>
          )}
        </div>

        {files.length > 0 && (
          <ul className="space-y-1 text-xs text-slate-800">
            {files.map((f) => (
              <li key={`${f.name}-${f.size}`} className="flex justify-between gap-2">
                <span className="truncate">{f.name}</span>
                <span className="text-slate-500">{formatBytes(f.size)}</span>
              </li>
            ))}
          </ul>
        )}
        {errors.length > 0 && (
          <div className="space-y-1" role="alert">
            {errors.map((m) => (
              <InlineMessage key={m} type="error" text={m} />
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={uploading}>
            Cancel
          </Button>
          <Button onClick={() => void upload()} disabled={files.length === 0 || uploading}>
            {uploading ? <Spinner size="sm" /> : <Upload className="size-4" />}
            {mode === 'chapter' ? 'Upload chapter PDF' : files.length > 1 ? `Upload ${files.length} textbooks` : 'Upload textbook'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
