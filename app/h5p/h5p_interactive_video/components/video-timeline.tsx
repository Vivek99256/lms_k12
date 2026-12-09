'use client';

import { useRef } from 'react';
import { Check, X } from 'lucide-react';
import {
  END_GUARD_SECONDS,
  formatClock,
  interactionSeconds,
  roundTenths,
  type InteractionOutcome,
} from '@/lib/h5p/interactive-video';
import type { AuthoringHooks, PlayerInteraction } from './types';

/**
 * Seek bar with one marker per interaction. Markers show the learner's
 * progress (answered, correct, wrong, skipped) and, for teachers, can be
 * dragged to a new time.
 */

const TYPE_COLOR: Record<string, string> = {
  multiple_choice: 'var(--h5p-accent)',
  true_false: 'var(--h5p-warning)',
  text_input: 'var(--h5p-reward)',
  fill_blanks: 'var(--h5p-accent-deep)',
  drag_words: 'var(--h5p-ink-muted)',
  match_pairs: 'var(--h5p-warning)',
};

const TYPE_NAME: Record<string, string> = {
  multiple_choice: 'Multiple choice',
  true_false: 'True or false',
  text_input: 'Info card',
  fill_blanks: 'Fill in the blanks',
  drag_words: 'Drag the words',
  match_pairs: 'Match pairs',
};

function markerState(outcome: InteractionOutcome | undefined): 'pending' | 'correct' | 'wrong' | 'done' | 'skipped' {
  if (!outcome) return 'pending';
  if (outcome.skipped) return 'skipped';
  if (outcome.correct === true) return 'correct';
  if (outcome.correct === false) return 'wrong';
  return 'done';
}

export function VideoTimeline(props: {
  duration: number;
  time: number;
  items: readonly PlayerInteraction[];
  outcomes: ReadonlyMap<number, InteractionOutcome>;
  locked: boolean;
  /** The marker whose question is open; it pulses. */
  activeIndex?: number | null;
  authoring?: AuthoringHooks;
  onSeek: (seconds: number) => void;
  onMarkerActivate: (index: number) => void;
}) {
  const { duration, time, items, outcomes, locked, activeIndex, authoring, onSeek, onMarkerActivate } = props;
  const trackRef = useRef<HTMLDivElement | null>(null);
  const scrubbingRef = useRef(false);
  const dragRef = useRef<{ index: number; startX: number; moved: boolean } | null>(null);

  const secondsAt = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || duration <= 0) return 0;
    const fraction = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return fraction * duration;
  };

  const pct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;

  return (
    <div ref={trackRef} className="relative h-9 touch-none select-none">
      <div
        role="slider"
        tabIndex={locked ? -1 : 0}
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${formatClock(time)} of ${formatClock(duration)}`}
        aria-disabled={locked}
        className="h5p-focusable absolute inset-0 cursor-pointer rounded-lg"
        onPointerDown={(event) => {
          if (locked || duration <= 0) return;
          scrubbingRef.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          onSeek(secondsAt(event.clientX));
        }}
        onPointerMove={(event) => {
          if (scrubbingRef.current && !locked) onSeek(secondsAt(event.clientX));
        }}
        onPointerUp={() => {
          scrubbingRef.current = false;
        }}
        onPointerCancel={() => {
          scrubbingRef.current = false;
        }}
        onKeyDown={(event) => {
          if (locked || duration <= 0) return;
          const step = event.shiftKey ? 10 : 5;
          if (event.key === 'ArrowRight') onSeek(time + step);
          else if (event.key === 'ArrowLeft') onSeek(time - step);
          else if (event.key === 'Home') onSeek(0);
          else if (event.key === 'End') onSeek(duration);
          else return;
          event.preventDefault();
        }}
      >
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/25">
          <div
            className="h-full rounded-full h5p-iv-fill"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white h5p-iv-fill shadow"
          style={{ left: `${pct}%` }}
        />
      </div>

      <div className="pointer-events-none absolute inset-0">
        {duration > 0
          ? items.map((item, index) => {
              const at = interactionSeconds(item);
              if (at > duration) return null;
              const type = String(item.interaction_type ?? 'multiple_choice');
              const state = markerState(outcomes.get(index));
              const selected = authoring?.selectedIndex === index;
              const fill =
                state === 'correct' || state === 'done'
                  ? 'var(--h5p-success)'
                  : state === 'wrong'
                    ? 'var(--h5p-danger)'
                    : (TYPE_COLOR[type] ?? 'var(--h5p-accent)');
              const stateText =
                state === 'pending'
                  ? 'not answered'
                  : state === 'skipped'
                    ? 'skipped'
                    : state === 'wrong'
                      ? 'answered incorrectly'
                      : 'completed';
              return (
                <button
                  key={item.id ?? index}
                  type="button"
                  disabled={locked && !authoring}
                  title={`${TYPE_NAME[type] ?? type} at ${formatClock(at, true)}`}
                  aria-label={`${TYPE_NAME[type] ?? type} at ${formatClock(at)}, ${authoring ? 'drag to move' : stateText}`}
                  className={`h5p-focusable pointer-events-auto absolute top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ${
                    authoring ? 'cursor-grab active:cursor-grabbing' : ''
                  }`}
                  style={{ left: `${(at / duration) * 100}%` }}
                  onPointerDown={
                    authoring
                      ? (event) => {
                          event.stopPropagation();
                          event.currentTarget.setPointerCapture(event.pointerId);
                          dragRef.current = { index, startX: event.clientX, moved: false };
                        }
                      : undefined
                  }
                  onPointerMove={
                    authoring
                      ? (event) => {
                          const drag = dragRef.current;
                          if (!drag || drag.index !== index) return;
                          if (Math.abs(event.clientX - drag.startX) > 3) drag.moved = true;
                          if (drag.moved) {
                            const limit = Math.max(0, duration - END_GUARD_SECONDS);
                            authoring.onMove(index, Math.min(limit, roundTenths(secondsAt(event.clientX))));
                          }
                        }
                      : undefined
                  }
                  onPointerUp={
                    authoring
                      ? () => {
                          const moved = dragRef.current?.moved;
                          dragRef.current = null;
                          if (moved) authoring.onMoveEnd?.();
                          else onMarkerActivate(index);
                        }
                      : undefined
                  }
                  onClick={authoring ? undefined : () => onMarkerActivate(index)}
                  onKeyDown={
                    authoring
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onMarkerActivate(index);
                          }
                        }
                      : undefined
                  }
                >
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full border-2 border-white text-white shadow ${
                      selected ? 'h5p-iv-marker--selected' : ''} ${activeIndex === index ? 'h5p-iv-marker--active' : ''
                    }`}
                    style={{ backgroundColor: fill, opacity: state === 'skipped' ? 0.55 : 1 }}
                  >
                    {state === 'correct' || state === 'done' ? (
                      <Check className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
                    ) : state === 'wrong' ? (
                      <X className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" />
                    ) : null}
                  </span>
                </button>
              );
            })
          : null}
      </div>
    </div>
  );
}
