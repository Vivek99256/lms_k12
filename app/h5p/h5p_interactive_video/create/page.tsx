'use client';

import { friendlyError } from '@/lib/user-messages';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { createVideo, h5pContextQuery, hasH5pContext, readH5pContext } from '../../data/h5p';
import { H5pPageHeader, InlineBanner, LoadingState, MissingContextNotice } from '../../components/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  findDuplicateTimes,
  hasErrors,
  rowToInput,
  sortRowsByTime,
  validateRow,
  type InteractionRow,
} from '@/lib/h5p/interactive-video-authoring';
import { InteractionStudio } from '../components/interaction-studio';

/**
 * Interactive video create — mirrors Laravel `GET /h5p/h5p_interactive_video/create`.
 * The teacher plays the uploaded video and adds interactions at the playhead.
 */

const VIDEO_EXTENSIONS = ['mp4', 'mov', 'avi', 'mkv', 'webm'];
const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const VIDEO_ACCEPT =
  'video/mp4,video/quicktime,video/x-msvideo,video/x-matroska,video/webm,.mp4,.mov,.avi,.mkv,.webm';

function validateVideoFile(file: File): string {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!VIDEO_EXTENSIONS.includes(ext)) {
    return 'Invalid file type. Allowed: mp4, mov, avi, mkv, webm.';
  }
  if (file.size >= MAX_VIDEO_BYTES) {
    return 'The video must be smaller than 500MB.';
  }
  return '';
}

function InteractiveVideoCreateContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const ctx = useMemo(() => readH5pContext(new URLSearchParams(searchParams?.toString())), [searchParams]);

  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const previewUrlRef = useRef('');
  const [rows, setRows] = useState<InteractionRow[]>([]);
  const [duration, setDuration] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    []
  );

  const contextQuery = h5pContextQuery(ctx);
  const returnTo = searchParams?.get('return_to') || null;

  const applyPreview = (nextFile: File | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const url = nextFile ? URL.createObjectURL(nextFile) : '';
    previewUrlRef.current = url;
    setPreviewUrl(url);
    // The old video's length no longer applies to the new file.
    setDuration(0);
  };

  const handleFileChange = (selected: File | null) => {
    if (!selected) {
      setFile(null);
      setFileError('');
      applyPreview(null);
      return;
    }
    const message = validateVideoFile(selected);
    if (message) {
      setFile(null);
      setFileError(message);
      applyPreview(null);
      return;
    }
    setFile(selected);
    setFileError('');
    applyPreview(selected);
  };

  const handleSubmit = async () => {
    setError('');

    let valid = true;
    if (!title.trim()) {
      setTitleError('Title is required.');
      valid = false;
    } else {
      setTitleError('');
    }
    if (!file) {
      setFileError((prev) => prev || 'A video file is required.');
      valid = false;
    }
    if (rows.length === 0) {
      setError('Add at least one interaction: play the video and add one at the moment you want it to appear.');
      valid = false;
    }

    const duplicates = findDuplicateTimes(rows);
    const validatedRows = rows.map((row) => {
      const errors = validateRow(row, duration);
      if (duplicates.has(row.uid) && !errors.time) errors.time = 'Another interaction uses this exact time.';
      if (hasErrors(errors)) valid = false;
      return { ...row, errors };
    });
    setRows(validatedRows);

    if (!valid || !file) return;

    setSaving(true);
    try {
      const result = await createVideo(ctx, {
        title: title.trim(),
        interactions: sortRowsByTime(validatedRows).map(rowToInput),
        videoFile: file,
      });
      router.push(`/h5p/h5p_interactive_video?${h5pContextQuery(ctx, { flash: result.message })}`);
    } catch (err: unknown) {
      setError(friendlyError(err, 'We couldn’t create video. Please try again.'));
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto">
        <H5pPageHeader
          title="Add interactive video"
          description="Upload a video, then add timed questions or info cards while it plays"
          ctx={ctx}
          backHref={returnTo ?? `/h5p/h5p_interactive_video?${contextQuery}`}
        />

        {!hasH5pContext(ctx) ? (
          <MissingContextNotice />
        ) : (
          <>
            <InlineBanner kind="error" message={error} onDismiss={() => setError('')} />

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid content-start gap-1.5">
                  <Label htmlFor="video-title" className="text-slate-700">
                    Title <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="video-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={255}
                    placeholder="e.g. Photosynthesis explained"
                    disabled={saving}
                  />
                  {titleError ? <p className="text-xs text-red-600">{titleError}</p> : null}
                </div>

                <div className="grid content-start gap-1.5">
                  <Label htmlFor="video-file" className="text-slate-700">
                    Video file <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="video-file"
                    type="file"
                    accept={VIDEO_ACCEPT}
                    onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                    disabled={saving}
                    className="h-auto py-1.5"
                  />
                  <p className="text-xs text-slate-500">
                    MP4 or WebM plays in every browser. Maximum size 500MB.
                  </p>
                  {fileError ? <p className="text-xs text-red-600">{fileError}</p> : null}
                </div>
              </div>
            </div>

            <div className="mt-5">
              <InteractionStudio
                src={previewUrl || null}
                rows={rows}
                setRows={setRows}
                saving={saving}
                duration={duration}
                onDuration={setDuration}
              />
            </div>

            <div className="mt-5 flex justify-end">
              <Button
                type="button"
                onClick={handleSubmit}
                disabled={saving}
                className="bg-[#4f46e5] text-white hover:bg-[#4338ca]"
                size="lg"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Uploading…
                  </>
                ) : (
                  'Save video'
                )}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function InteractiveVideoCreatePage() {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <InteractiveVideoCreateContent />
    </Suspense>
  );
}
