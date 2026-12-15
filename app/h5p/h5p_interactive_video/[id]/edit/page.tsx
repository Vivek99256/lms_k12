'use client';

import { friendlyError } from '@/lib/user-messages';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import {
  fetchVideo,
  h5pContextQuery,
  hasH5pContext,
  readH5pContext,
  updateVideo,
  type H5pInteractiveVideo,
} from '../../../data/h5p';
import { H5pPageHeader, InlineBanner, LoadingState, MissingContextNotice } from '../../../components/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  findDuplicateTimes,
  hasErrors,
  interactionToRow,
  rowToInput,
  sortRowsByTime,
  validateRow,
  type InteractionRow,
} from '@/lib/h5p/interactive-video-authoring';
import { InteractionStudio } from '../../components/interaction-studio';

/**
 * Interactive video edit — mirrors Laravel `GET /h5p/h5p_interactive_video/{id}/edit`.
 * Saving replaces the full set of interactions for the video (as the API does).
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

function InteractiveVideoEditContent() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const videoId = params?.id;
  const searchParams = useSearchParams();
  const ctx = useMemo(() => readH5pContext(new URLSearchParams(searchParams?.toString())), [searchParams]);

  const [video, setVideo] = useState<H5pInteractiveVideo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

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

  useEffect(() => {
    let cancelled = false;
    if (!videoId || !hasH5pContext(ctx)) {
      queueMicrotask(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }
    queueMicrotask(() => {
      if (!cancelled) {
        setLoading(true);
        setLoadError('');
      }
    });
    fetchVideo(videoId, ctx)
      .then((loaded) => {
        if (cancelled) return;
        setVideo(loaded);
        setTitle(loaded.title ?? '');
        setRows(sortRowsByTime((loaded.interactions ?? []).map(interactionToRow)));
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(friendlyError(err, 'We couldn’t load video. Please try again.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [videoId, ctx]);

  const contextQuery = h5pContextQuery(ctx);

  const applyPreview = (nextFile: File | null) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const url = nextFile ? URL.createObjectURL(nextFile) : '';
    previewUrlRef.current = url;
    setPreviewUrl(url);
    // The previous video's length no longer applies to the new file.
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
    if (!video) return;
    setError('');

    let valid = true;
    if (!title.trim()) {
      setTitleError('Title is required.');
      valid = false;
    } else {
      setTitleError('');
    }
    if (fileError) valid = false;
    if (rows.length === 0) {
      setError('Keep at least one interaction on the video.');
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

    if (!valid) return;

    setSaving(true);
    try {
      await updateVideo(video.id, ctx, {
        title: title.trim(),
        interactions: sortRowsByTime(validatedRows).map(rowToInput),
        videoFile: file,
        existingVideoPath: video.video_path ?? '',
      });
      router.push(`/h5p/h5p_interactive_video?${h5pContextQuery(ctx, { flash: 'Video updated successfully' })}`);
    } catch (err: unknown) {
      setError(friendlyError(err, 'We couldn’t update video. Please try again.'));
      setSaving(false);
    }
  };

  const src = previewUrl || video?.video_path || null;

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto">
        <H5pPageHeader
          title="Edit interactive video"
          description={video?.title ?? undefined}
          ctx={ctx}
          backHref={`/h5p/h5p_interactive_video?${contextQuery}`}
        />

        {!hasH5pContext(ctx) ? (
          <MissingContextNotice />
        ) : loading ? (
          <LoadingState label="Loading video…" />
        ) : loadError ? (
          <InlineBanner kind="error" message={loadError} />
        ) : !video ? (
          <InlineBanner kind="error" message="Interactive video not found." />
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
                    disabled={saving}
                  />
                  {titleError ? <p className="text-xs text-red-600">{titleError}</p> : null}
                </div>

                <div className="grid content-start gap-1.5">
                  <Label htmlFor="video-file" className="text-slate-700">
                    Replace video (optional)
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
                    Leave empty to keep the current video. MP4 or WebM plays in every browser. Maximum size 500MB.
                  </p>
                  {fileError ? <p className="text-xs text-red-600">{fileError}</p> : null}
                </div>
              </div>
            </div>

            <div className="mt-5">
              <InteractionStudio
                src={src}
                rows={rows}
                setRows={setRows}
                saving={saving}
                duration={duration}
                onDuration={setDuration}
              />
              <p className="mt-3 text-xs text-slate-500">Saving replaces the full set of interactions for this video.</p>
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
                    Saving…
                  </>
                ) : (
                  'Save changes'
                )}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function InteractiveVideoEditPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading…" />}>
      <InteractiveVideoEditContent />
    </Suspense>
  );
}
