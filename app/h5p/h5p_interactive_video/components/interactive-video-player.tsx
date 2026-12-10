'use client';

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Maximize, Minimize, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import {
  TIME_EPSILON,
  clampSeek,
  formatClock,
  frontierTime,
  interactionSeconds,
  nextDue,
  summarize,
  type InteractionOutcome,
  type PlayerMode,
} from '@/lib/h5p/interactive-video';
import { gradeInteraction } from '@/lib/h5p/interactive-video-kinds';
import { InteractionOverlay, type OverlayState } from './interaction-overlay';
import { VideoResults } from './video-results';
import { VideoTimeline } from './video-timeline';
import { useFullscreen } from './use-fullscreen';
import type { AuthoringHooks, InteractiveVideoPlayerHandle, PlayerInteraction } from './types';

/**
 * Reusable interactive video player.
 *
 * Learner use: pauses at each interaction's timestamp and shows it inside the
 * player. `mode="assessment"` makes every interaction mandatory (no skipping,
 * no seeking past an unanswered one). Teacher use (`authoring`): no
 * auto-pausing, markers are selectable and draggable.
 */

interface ActiveInteraction extends OverlayState {
  index: number;
}

export interface InteractiveVideoPlayerProps {
  src: string;
  interactions: readonly PlayerInteraction[];
  mode?: PlayerMode;
  authoring?: AuthoringHooks;
  onAnswer?: (event: { index: number; interaction: PlayerInteraction; selected: string; correct: boolean }) => void;
  /** Fires once the learner reaches the end screen (after the last question is resolved). */
  onComplete?: () => void;
  onDuration?: (seconds: number) => void;
  /**
   * Learners: the server grades the answer and reveals the correct key afterwards, so the browser never holds
   * the key. When absent (teacher preview) the player grades locally from the interaction's own key.
   */
  grader?: (event: {
    index: number;
    interaction: PlayerInteraction;
    selected: string;
  }) => Promise<{ correct: boolean | null; correctKey: string | null }>;
  /** The score the server computed; replaces the locally counted one on the end screen. */
  finalScore?: { correct: number; scored: number } | null;
  ref?: Ref<InteractiveVideoPlayerHandle>;
}

export function InteractiveVideoPlayer({
  src,
  interactions,
  mode = 'practice',
  authoring,
  onAnswer,
  onComplete,
  onDuration,
  grader,
  finalScore,
  ref,
}: InteractiveVideoPlayerProps) {
  const isAuthor = Boolean(authoring);
  // Authors scrub freely; the assessment lock only applies to learners.
  const effectiveMode: PlayerMode = isAuthor ? 'practice' : mode;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { isFullscreen, isPseudo, toggle: toggleFullscreen } = useFullscreen(containerRef);

  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState('');
  const [outcomes, setOutcomes] = useState<ReadonlyMap<number, InteractionOutcome>>(() => new Map());
  const [active, setActive] = useState<ActiveInteraction | null>(null);

  // Mirrors for the animation-frame loop and event handlers, which must see
  // current values without being re-created every render.
  const itemsRef = useRef(interactions);
  const modeRef = useRef(effectiveMode);
  const authorRef = useRef(isAuthor);
  const durationRef = useRef(0);
  const outcomesRef = useRef<ReadonlyMap<number, InteractionOutcome>>(outcomes);
  const activeRef = useRef<ActiveInteraction | null>(null);
  const lastTimeRef = useRef(-1);
  const hintTimerRef = useRef<number | null>(null);
  const callbacksRef = useRef({ onAnswer, onComplete, onDuration, grader });

  useEffect(() => {
    itemsRef.current = interactions;
    modeRef.current = effectiveMode;
    authorRef.current = isAuthor;
    callbacksRef.current = { onAnswer, onComplete, onDuration, grader };
  });

  useEffect(
    () => () => {
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    },
    []
  );

  const showHint = useCallback((message: string) => {
    setHint(message);
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setHint(''), 2600);
  }, []);

  const commitOutcome = useCallback((index: number, outcome: InteractionOutcome | null) => {
    const next = new Map(outcomesRef.current);
    if (outcome) next.set(index, outcome);
    else next.delete(index);
    outcomesRef.current = next;
    setOutcomes(next);
  }, []);

  const updateActive = useCallback((next: ActiveInteraction | null) => {
    activeRef.current = next;
    setActive(next);
  }, []);

  const resume = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.ended || (video.duration > 0 && video.currentTime >= video.duration - 0.05)) {
      setEnded(true);
      return;
    }
    void video.play().catch(() => undefined);
  }, []);

  const openInteraction = useCallback(
    (index: number, snapTo?: number) => {
      const video = videoRef.current;
      if (!video || !itemsRef.current[index]) return;
      video.pause();
      if (snapTo !== undefined) {
        // Land exactly on the timestamp instead of wherever the frame loop caught us.
        video.currentTime = snapTo;
        lastTimeRef.current = snapTo;
        setTime(snapTo);
      }
      const outcome = outcomesRef.current.get(index);
      if (outcome && !outcome.skipped) {
        updateActive({
          index,
          selected: outcome.selected,
          result: outcome.correct === true ? 'correct' : outcome.correct === false ? 'wrong' : null,
          review: true,
          revealed: outcome.correctKey ?? null,
        });
      } else {
        updateActive({ index, selected: null, result: null, review: false });
      }
    },
    [updateActive]
  );

  /** One step of the playback watcher: open whatever is now due. */
  const step = useCallback(
    (curr: number) => {
      const prev = lastTimeRef.current;
      if (!authorRef.current && !activeRef.current) {
        const due = nextDue({
          prev,
          curr,
          items: itemsRef.current,
          resolved: new Set(outcomesRef.current.keys()),
          mode: modeRef.current,
        });
        if (due) {
          openInteraction(due.index, due.snapTo);
          return;
        }
      }
      lastTimeRef.current = curr;
      setTime((previous) => (Math.abs(previous - curr) >= 0.1 ? curr : previous));
    },
    [openInteraction]
  );

  // requestAnimationFrame rather than `timeupdate` (about 4 per second): a
  // question must pause the video on its timestamp, not up to 250 ms late.
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const loop = () => {
      const video = videoRef.current;
      if (!video) return;
      step(video.currentTime);
      frame = window.requestAnimationFrame(loop);
    };
    frame = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(frame);
  }, [playing, step]);

  const seek = useCallback(
    (target: number) => {
      const video = videoRef.current;
      if (!video || activeRef.current) return;
      const total = video.duration || durationRef.current;
      const landed = clampSeek({
        target,
        duration: total,
        items: itemsRef.current,
        resolved: new Set(outcomesRef.current.keys()),
        mode: modeRef.current,
      });
      if (modeRef.current === 'assessment' && target > landed + 0.05) {
        showHint('Answer this question to keep watching.');
      }
      video.currentTime = landed;
      lastTimeRef.current = landed;
      setTime(landed);
      setEnded(false);
      if (modeRef.current === 'assessment' && !authorRef.current) {
        const due = nextDue({
          prev: landed,
          curr: landed,
          items: itemsRef.current,
          resolved: new Set(outcomesRef.current.keys()),
          mode: 'assessment',
        });
        if (due) openInteraction(due.index, due.snapTo);
      }
    },
    [openInteraction, showHint]
  );

  const activateMarker = useCallback(
    (index: number) => {
      const video = videoRef.current;
      const item = itemsRef.current[index];
      if (!video || !item || activeRef.current) return;
      const at = interactionSeconds(item);
      if (authorRef.current) {
        video.pause();
        video.currentTime = at;
        lastTimeRef.current = at;
        setTime(at);
        authoring?.onSelect(index);
        return;
      }
      const resolvedHere = outcomesRef.current.has(index);
      if (modeRef.current === 'assessment' && !resolvedHere) {
        const frontier = frontierTime(itemsRef.current, new Set(outcomesRef.current.keys()));
        if (frontier !== null && at > frontier) {
          showHint('Answer the earlier question first.');
          return;
        }
      }
      openInteraction(index, at);
    },
    [authoring, openInteraction, showHint]
  );

  const actionsRef = useRef({ seek, activateMarker });
  useEffect(() => {
    actionsRef.current = { seek, activateMarker };
  });

  useImperativeHandle(
    ref,
    () => ({
      getCurrentTime: () => videoRef.current?.currentTime ?? 0,
      getDuration: () => videoRef.current?.duration || durationRef.current,
      seek: (seconds: number) => actionsRef.current.seek(seconds),
      pause: () => videoRef.current?.pause(),
      goToInteraction: (index: number) => actionsRef.current.activateMarker(index),
    }),
    []
  );

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || activeRef.current) return;
    if (video.paused) {
      if (video.ended) {
        seek(0);
      }
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  };

  const handleEnded = () => {
    setPlaying(false);
    setEnded(true);
    const total = durationRef.current;
    if (authorRef.current || total <= 0) return;
    const due = nextDue({
      prev: total - 0.01,
      curr: total,
      items: itemsRef.current,
      resolved: new Set(outcomesRef.current.keys()),
      mode: modeRef.current,
    });
    if (due) openInteraction(due.index, Math.min(due.snapTo, total));
  };

  /** Another unanswered interaction sharing this exact time opens next, instead of being skipped over. */
  const openSameTimeNext = (index: number): boolean => {
    const at = interactionSeconds(itemsRef.current[index]);
    const next = itemsRef.current.findIndex(
      (item, i) => i !== index && !outcomesRef.current.has(i) && Math.abs(interactionSeconds(item) - at) < TIME_EPSILON
    );
    if (next < 0) return false;
    openInteraction(next, at);
    return true;
  };

  const handleSelect = (key: string) => {
    const current = activeRef.current;
    if (!current || current.result || current.pending) return;
    updateActive({ ...current, selected: key, error: undefined });
  };

  const handleSubmit = () => {
    const current = activeRef.current;
    const interaction = current ? itemsRef.current[current.index] : undefined;
    if (!current || !interaction || current.selected === null || current.result || current.pending) return;

    const remoteGrader = callbacksRef.current.grader;
    if (remoteGrader) {
      const { index, selected } = current;
      updateActive({ ...current, pending: true, error: undefined });
      remoteGrader({ index, interaction, selected })
        .then((graded) => {
          commitOutcome(index, { selected, correct: graded.correct, skipped: false, correctKey: graded.correctKey });
          const latest = activeRef.current;
          if (latest && latest.index === index) {
            updateActive({
              ...latest,
              pending: false,
              result: graded.correct === true ? 'correct' : graded.correct === false ? 'wrong' : null,
              revealed: graded.correctKey,
            });
          }
          callbacksRef.current.onAnswer?.({ index, interaction, selected, correct: graded.correct === true });
        })
        .catch(() => {
          const latest = activeRef.current;
          if (latest && latest.index === index) {
            updateActive({
              ...latest,
              pending: false,
              error: 'We couldn’t check your answer. Check your connection and submit again.',
            });
          }
        });
      return;
    }

    // Teacher preview: the keys are here, so grade locally with the same rules the server applies.
    const correct = gradeInteraction(interaction, current.selected, interaction.correct_answer).correct === true;
    commitOutcome(current.index, { selected: current.selected, correct, skipped: false });
    updateActive({ ...current, result: correct ? 'correct' : 'wrong' });
    callbacksRef.current.onAnswer?.({ index: current.index, interaction, selected: current.selected, correct });
  };

  const handleContinue = () => {
    const current = activeRef.current;
    if (!current) return;
    const interaction = itemsRef.current[current.index];
    if (!current.review && interaction?.interaction_type === 'text_input') {
      commitOutcome(current.index, { selected: null, correct: null, skipped: false });
    }
    updateActive(null);
    if (!current.review && !openSameTimeNext(current.index)) resume();
  };

  const handleSkip = () => {
    const current = activeRef.current;
    if (!current || current.pending || modeRef.current === 'assessment') return;
    commitOutcome(current.index, { selected: null, correct: null, skipped: true });
    updateActive(null);
    if (!openSameTimeNext(current.index)) resume();
  };

  const handleWatchAgain = () => {
    // Assessment answers are final; practice starts clean.
    if (effectiveMode === 'practice') {
      const fresh = new Map<number, InteractionOutcome>();
      outcomesRef.current = fresh;
      setOutcomes(fresh);
    }
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    lastTimeRef.current = -1;
    setEnded(false);
    void video.play().catch(() => undefined);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const current = activeRef.current;
    if (current) {
      if (event.key === 'Escape' && modeRef.current === 'practice') {
        event.preventDefault();
        if (current.result || current.review) handleContinue();
        else handleSkip();
      }
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('button, [role="slider"], input, select, textarea')) return;
    const video = videoRef.current;
    if (!video) return;
    if (event.key === ' ' || event.key === 'k') togglePlay();
    else if (event.key === 'ArrowRight') seek(video.currentTime + 5);
    else if (event.key === 'ArrowLeft') seek(video.currentTime - 5);
    else if (event.key === 'f') toggleFullscreen();
    else if (event.key === 'm') video.muted = !video.muted;
    else return;
    event.preventDefault();
  };

  const summary = summarize(interactions, outcomes);
  const activeItem = active ? interactions[active.index] : undefined;
  const showSummary = ended && !active && !isAuthor && interactions.length > 0;

  // Completion is reported when the end screen appears, i.e. after a question that sits on the last frame is resolved.
  useEffect(() => {
    if (showSummary) callbacksRef.current.onComplete?.();
  }, [showSummary]);
  const shownScored = finalScore ? finalScore.scored : summary.scored;
  const shownCorrect = finalScore ? finalScore.correct : summary.correct;

  const iconButton =
    'h5p-tappable h5p-focusable flex h-9 w-9 items-center justify-center rounded-lg text-white hover:bg-white/10 disabled:opacity-40';

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label="Interactive video player"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`flex flex-col overflow-hidden bg-black text-white outline-none h5p-iv-player ${
        isFullscreen ? 'h-full w-full' : 'rounded-2xl'
      } ${isPseudo ? 'fixed inset-0 z-[60] h-dvh w-screen' : ''}`}
    >
      {/* On a phone the 16:9 frame is too short for a question card, so it grows while one is open. */}
      <div
        className={`relative bg-black ${
          isFullscreen ? 'min-h-0 flex-1' : `aspect-video w-full ${active ? 'h5p-iv-stage--question' : showSummary ? 'h5p-iv-stage--question h5p-iv-stage--summary' : ''}`
        }`}
      >
        <video
          key={src}
          ref={videoRef}
          src={src}
          playsInline
          preload="metadata"
          disablePictureInPicture
          className="h-full w-full object-contain"
          onClick={togglePlay}
          onLoadedMetadata={(event) => {
            const total = event.currentTarget.duration;
            durationRef.current = Number.isFinite(total) ? total : 0;
            setDuration(durationRef.current);
            setFailed(false);
            callbacksRef.current.onDuration?.(durationRef.current);
          }}
          onDurationChange={(event) => {
            const total = event.currentTarget.duration;
            if (Number.isFinite(total) && total > 0) {
              durationRef.current = total;
              setDuration(total);
            }
          }}
          onPlay={() => {
            setPlaying(true);
            setEnded(false);
          }}
          onPause={() => setPlaying(false)}
          onSeeked={(event) => {
            lastTimeRef.current = event.currentTarget.currentTime;
            setTime(event.currentTarget.currentTime);
          }}
          onTimeUpdate={(event) => {
            if (!playing) setTime(event.currentTarget.currentTime);
          }}
          onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
          onEnded={handleEnded}
          onError={() => setFailed(true)}
        />

        {failed ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 p-6 text-center text-sm">
            This video can&apos;t be played in your browser. MP4 (H.264) and WebM play everywhere; other formats
            such as AVI and MKV often don&apos;t.
          </div>
        ) : null}

        {!playing && !active && !ended && !failed && duration > 0 ? (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Play video"
            className="h5p-tappable h5p-focusable absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white"
          >
            <Play className="h-6 w-6" fill="currentColor" />
          </button>
        ) : null}

        {hint ? (
          <p
            role="status"
            className="absolute inset-x-3 bottom-3 z-10 mx-auto w-fit max-w-full rounded-lg bg-black/80 px-3 py-1.5 text-center text-xs font-semibold"
          >
            {hint}
          </p>
        ) : null}

        {active && activeItem ? (
          <InteractionOverlay
            key={active.index}
            interaction={activeItem}
            position={active.index + 1}
            total={interactions.length}
            mode={effectiveMode}
            state={active}
            onSelect={handleSelect}
            onSubmit={handleSubmit}
            onContinue={handleContinue}
            onSkip={handleSkip}
          />
        ) : null}

        {showSummary ? (
          <VideoResults
            items={interactions}
            outcomes={outcomes}
            scored={shownScored}
            correct={shownCorrect}
            onReview={activateMarker}
            onWatchAgain={handleWatchAgain}
          />
        ) : null}
      </div>

      <div className="bg-neutral-900 px-3 pb-2 pt-1 sm:px-4">
        <VideoTimeline
          duration={duration}
          time={time}
          items={interactions}
          outcomes={outcomes}
          locked={Boolean(active)}
          activeIndex={active?.index ?? null}
          authoring={authoring}
          onSeek={seek}
          onMarkerActivate={activateMarker}
        />
        <div className="flex flex-wrap items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={togglePlay}
            disabled={Boolean(active) || failed}
            aria-label={playing ? 'Pause' : 'Play'}
            className={iconButton}
          >
            {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </button>
          <span className="text-xs tabular-nums text-white/80">
            {formatClock(time, isAuthor)} / {formatClock(duration)}
          </span>
          <span className="ml-auto flex items-center gap-1 sm:gap-2">
            {!isAuthor && interactions.length > 0 ? (
              <span className="text-xs font-semibold tabular-nums text-white/80">
                {effectiveMode === 'assessment' ? 'Assessment · ' : ''}
                {summary.completed} of {summary.total} done
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => {
                if (videoRef.current) videoRef.current.muted = !videoRef.current.muted;
              }}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className={iconButton}
            >
              {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className={iconButton}
            >
              {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
