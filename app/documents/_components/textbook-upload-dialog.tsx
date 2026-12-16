'use client';

import { useRef, useState } from 'react';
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

/** Standard, subject and year are inherited from the curriculum on the server; they are shown, never chosen. */
export function TextbookUploadDialog({
  curriculum,
  limits,
  onClose,
  onUploaded,
}: {
  curriculum: CurriculumRow;
  /** The server's own limits; null when it sent none. */
  limits: TextbookLimits | null;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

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
        await IdmsApi.uploadDocument(file, 'organization', 'textbook', { parentDocumentId: curriculum.id });
        done += 1;
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) failed.push(`${file.name}: this file is already attached to this curriculum.`);
        else failed.push(`${file.name}: ${e instanceof Error ? e.message : 'the upload did not complete'}.`);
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

  const standard = curriculum.standard !== null && curriculum.standard !== '' ? `Standard ${curriculum.standard}` : '–';

  return (
    <Dialog open onOpenChange={(open) => !open && !uploading && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Upload textbook</DialogTitle>
          <DialogDescription>
            The textbook is attached to {curriculum.title} and uses its standard, subject and year.
          </DialogDescription>
        </DialogHeader>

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

        <div>
          <input
            ref={input}
            id="textbook-files"
            type="file"
            multiple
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
            You can choose several.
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
            {files.length > 1 ? `Upload ${files.length} textbooks` : 'Upload textbook'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
