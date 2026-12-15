'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Trash2, Upload } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { InteractionFields } from '../../h5p_interactive_video/components/interaction-row-editor';
import {
  BLOCK_LABELS,
  UPLOAD_ACCEPT,
  checkMediaUrl,
  checkUpload,
  isQuestionBlock,
  type StudioBlock,
} from '@/lib/h5p/scenario-hotspots';
import { uploadScenarioMedia, type H5pContext } from '../../data/h5p';
import { friendlyError } from '@/lib/user-messages';

/** One block of a hotspot: text, a picture, a sound, a video, or a question. Questions reuse the video editor's fields. */
export function BlockEditor({
  block,
  index,
  count,
  ctx,
  problem,
  onChange,
  onMove,
  onRemove,
}: {
  block: StudioBlock;
  index: number;
  count: number;
  ctx: H5pContext;
  problem?: string;
  onChange: (updater: (block: StudioBlock) => StudioBlock) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const media = block.kind === 'image' || block.kind === 'audio' || block.kind === 'video' ? block.kind : null;
  const question = isQuestionBlock(block.kind);
  const linkError = media && block.mediaUrl && !block.uploaded ? checkMediaUrl(media, block.mediaUrl).error : null;

  const upload = async (file: File | undefined) => {
    if (!file || !media) return;
    const refusal = checkUpload(media, file);
    if (refusal) {
      setUploadError(refusal);
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const url = await uploadScenarioMedia(ctx, media, file);
      onChange((b) => ({ ...b, mediaUrl: url, uploaded: true }));
    } catch (err: unknown) {
      setUploadError(friendlyError(err, 'We couldn’t upload that file. Please try again.'));
    } finally {
      setUploading(false);
    }
  };

  const ids = `blk-${block.uid}`;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3" aria-label={`Block ${index + 1}: ${BLOCK_LABELS[block.kind]}`}>
      <header className="mb-2 flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-800">
          {index + 1}. {BLOCK_LABELS[block.kind]}
        </h4>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move block up" className="h5p-focusable rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
            <ArrowUp className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => onMove(1)} disabled={index === count - 1} aria-label="Move block down" className="h5p-focusable rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30">
            <ArrowDown className="h-4 w-4" />
          </button>
          <button type="button" onClick={onRemove} aria-label="Delete block" className="h5p-focusable rounded-lg p-1.5 text-red-600 hover:bg-red-50">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {block.kind === 'info' ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${ids}-html`} className="text-slate-700">
            Text <span className="text-xs font-normal text-slate-400">Basic HTML is supported</span>
          </Label>
          <Textarea id={`${ids}-html`} rows={5} value={block.html} onChange={(e) => onChange((b) => ({ ...b, html: e.target.value }))} />
        </div>
      ) : null}

      {media ? (
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor={`${ids}-url`} className="text-slate-700">
              {media === 'video' ? 'Video link or file' : media === 'audio' ? 'Audio link or file' : 'Picture link or file'}
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id={`${ids}-url`}
                className="min-w-0 flex-1"
                value={block.mediaUrl}
                placeholder={media === 'video' ? 'https://… or a YouTube link' : 'https://…'}
                onChange={(e) => onChange((b) => ({ ...b, mediaUrl: e.target.value, uploaded: false }))}
              />
              <label className="h5p-focusable inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
                Upload file
                <input type="file" accept={UPLOAD_ACCEPT[media]} className="sr-only" disabled={uploading} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            </div>
            {linkError || uploadError ? <p className="text-xs text-red-600">{uploadError || linkError}</p> : null}
          </div>
          {media === 'image' ? (
            <div className="grid gap-1.5">
              <Label htmlFor={`${ids}-alt`} className="text-slate-700">Describe the picture</Label>
              <Input id={`${ids}-alt`} value={block.mediaAlt} onChange={(e) => onChange((b) => ({ ...b, mediaAlt: e.target.value }))} />
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <Label htmlFor={`${ids}-cap`} className="text-slate-700">Caption</Label>
            <Input id={`${ids}-cap`} value={block.caption} onChange={(e) => onChange((b) => ({ ...b, caption: e.target.value }))} />
          </div>
        </div>
      ) : null}

      {question && block.row ? (
        <div className="grid gap-3">
          <InteractionFields
            row={block.row}
            saving={false}
            onChange={(updater) => onChange((b) => (b.row ? { ...b, row: updater(b.row) } : b))}
          />
          <div className="grid gap-1.5">
            <Label htmlFor={`${ids}-hint`} className="text-slate-700">Hint</Label>
            <Input id={`${ids}-hint`} value={block.hint} onChange={(e) => onChange((b) => ({ ...b, hint: e.target.value }))} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`${ids}-fc`} className="text-slate-700">Feedback when correct</Label>
              <Input id={`${ids}-fc`} value={block.feedbackCorrect} onChange={(e) => onChange((b) => ({ ...b, feedbackCorrect: e.target.value }))} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${ids}-fi`} className="text-slate-700">Feedback when incorrect</Label>
              <Input id={`${ids}-fi`} value={block.feedbackIncorrect} onChange={(e) => onChange((b) => ({ ...b, feedbackIncorrect: e.target.value }))} />
            </div>
          </div>
        </div>
      ) : null}

      <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" className="h-4 w-4" checked={block.required} onChange={(e) => onChange((b) => ({ ...b, required: e.target.checked }))} />
        {question ? 'Learners must answer this before the hotspot counts as complete' : 'Learners must view this before the hotspot counts as complete'}
      </label>
      {problem ? <p className="mt-2 text-xs text-red-600">{problem}</p> : null}
    </section>
  );
}
