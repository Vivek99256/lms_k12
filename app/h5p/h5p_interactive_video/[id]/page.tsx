'use client';

import { friendlyError } from '@/lib/user-messages';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { CheckCircle2, Clock, Lock } from 'lucide-react';
import {
  completeVideo,
  fetchVideo,
  formatSeconds,
  hasH5pContext,
  h5pContextQuery,
  readH5pContext,
  submitVideoAnswer,
  type H5pInteractiveVideo,
} from '../../data/h5p';
import {
  EmptyState,
  H5pPageHeader,
  InlineBanner,
  LoadingState,
  MissingContextNotice,
} from '../../components/shared';
import { InteractiveVideoPlayer } from '../components/interactive-video-player';
import type { InteractiveVideoPlayerHandle } from '../components/types';

/**
 * Interactive video player page — mirrors Laravel `GET /h5p/h5p_interactive_video/{id}`.
 * `?mode=assessment` makes every interaction mandatory; the default is practice.
 */

const TYPE_LABELS: Record<string, string> = {
  multiple_choice: 'Multiple choice',
  true_false: 'True or false',
  text_input: 'Info card',
  fill_blanks: 'Fill in the blanks',
  drag_words: 'Drag the words',
  match_pairs: 'Match pairs',
};

const TYPE_BADGE_CLASSES: Record<string, string> = {
  multiple_choice: 'bg-indigo-50 text-indigo-700',
  true_false: 'bg-amber-50 text-amber-700',
  text_input: 'bg-teal-50 text-teal-700',
  fill_blanks: 'bg-violet-50 text-violet-700',
  drag_words: 'bg-sky-50 text-sky-700',
  match_pairs: 'bg-rose-50 text-rose-700',
};

function truncateQuestion(question: string | null): string {
  const text = question ?? '';
  return text.length > 100 ? `${text.slice(0, 100)}…` : text;
}

function InteractiveVideoPlayerContent() {
  const params = useParams<{ id: string }>();
  const videoId = params?.id;
  const searchParams = useSearchParams();
  const ctx = useMemo(() => readH5pContext(new URLSearchParams(searchParams?.toString())), [searchParams]);
  const mode = searchParams?.get('mode') === 'assessment' ? 'assessment' : 'practice';

  const [video, setVideo] = useState<H5pInteractiveVideo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [answered, setAnswered] = useState<ReadonlySet<number>>(new Set());
  const [finalScore, setFinalScore] = useState<{ correct: number; scored: number } | null>(null);
  const [completionError, setCompletionError] = useState('');
  const playerRef = useRef<InteractiveVideoPlayerHandle | null>(null);
  // One attempt per page load. The server groups a learner's answers by it; it carries no authority of its own.
  const registrationRef = useRef<string | null>(null);
  const getRegistration = (): string => {
    registrationRef.current ??= globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    return registrationRef.current;
  };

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
        if (!cancelled) setVideo(loaded);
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

  const interactions = useMemo(() => video?.interactions ?? [], [video]);
  const contextQuery = h5pContextQuery(ctx);
  // Learners get questions without answer keys; the server grades, records and scores for them.
  const serverGraded = video?.server_graded === true;

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto">
        <H5pPageHeader
          title={video?.title || 'Interactive video'}
          description={
            mode === 'assessment'
              ? 'Assessment: answer every question to finish the video'
              : 'Watch the video — questions appear at the marked times'
          }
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
          <EmptyState title="Interactive video not found" />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">
              {video.video_path ? (
                <InteractiveVideoPlayer
                  ref={playerRef}
                  src={video.video_path}
                  interactions={interactions}
                  mode={mode}
                  finalScore={finalScore}
                  grader={
                    serverGraded
                      ? async ({ interaction, selected }) => {
                          if (typeof interaction.id !== 'number') throw new Error('This question can’t be checked.');
                          const graded = await submitVideoAnswer(video.id, ctx, {
                            interactionId: interaction.id,
                            answer: selected,
                            registration: getRegistration(),
                            mode,
                          });
                          return { correct: graded.correct, correctKey: graded.correctAnswer };
                        }
                      : undefined
                  }
                  onAnswer={({ index }) => setAnswered((prev) => new Set(prev).add(index))}
                  onComplete={() => {
                    if (!serverGraded) return;
                    setCompletionError('');
                    completeVideo(video.id, ctx, { registration: getRegistration(), mode })
                      .then((result) => setFinalScore({ correct: result.correct, scored: result.scored }))
                      .catch((err: unknown) =>
                        setCompletionError(friendlyError(err, 'We couldn’t save your result. Please try again.'))
                      );
                  }}
                />
              ) : (
                <p className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
                  No video file available.
                </p>
              )}
              {completionError ? <InlineBanner kind="error" message={completionError} /> : null}
              {mode === 'assessment' ? (
                <p className="mt-3 flex items-center gap-2 text-xs font-medium text-slate-600">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Questions can&apos;t be skipped and you can&apos;t skip ahead until each one is answered.
                </p>
              ) : null}
            </div>

            <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Interactions ({interactions.length})</h2>
              {interactions.length === 0 ? (
                <p className="text-xs text-slate-500">This video has no interactions.</p>
              ) : (
                <div className="grid gap-2">
                  {interactions.map((interaction, index) => {
                    const type = String(interaction.interaction_type ?? 'multiple_choice');
                    return (
                      <button
                        key={interaction.id ?? index}
                        type="button"
                        onClick={() => playerRef.current?.goToInteraction(index)}
                        className="h5p-focusable rounded-xl border border-slate-200 p-3 text-left transition hover:border-indigo-200 hover:bg-indigo-50/40"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4f46e5]">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {formatSeconds(Number(interaction.time ?? 0))}
                          </span>
                          {answered.has(index) ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-label="Answered" />
                          ) : null}
                        </span>
                        <span className="mt-1 block text-xs text-slate-700">
                          {truncateQuestion(interaction.question)}
                        </span>
                        <span
                          className={`mt-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            TYPE_BADGE_CLASSES[type] ?? 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {TYPE_LABELS[type] ?? type}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function InteractiveVideoPlayerPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading interactive video…" />}>
      <InteractiveVideoPlayerContent />
    </Suspense>
  );
}
