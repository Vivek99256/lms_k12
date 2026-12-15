'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CircleHelp, Lightbulb, Lock, Pause, Sparkles, X } from 'lucide-react';
import { parseInteractionOptions } from '../../data/h5p';
import { Celebration, useReducedMotion } from '../../components/game';
import type { PlayerMode } from '@/lib/h5p/interactive-video';
import {
  countBlanks,
  describeCorrect,
  gradeInteraction,
  infoTitle,
  isComplete,
  isTypedKind,
  parsePairOptions,
} from '@/lib/h5p/interactive-video-kinds';
import { DragWordsBody, FillBlanksBody, MatchPairsBody } from './interaction-bodies';
import type { PlayerInteraction } from './types';

/**
 * The question card shown on top of the video. It lives inside the player's
 * own container (not a page-level modal) so it also shows in fullscreen.
 *
 * Presentation only: grading, the server calls and the question-trigger logic
 * all stay in the player. The one behavioural addition is a short exit
 * animation -- `onContinue` / `onSkip` run after the card has faded out, and
 * the video stays paused until they do.
 */

export interface OverlayState {
  selected: string | null;
  result: 'correct' | 'wrong' | null;
  /** Re-opened from a marker after it was already answered. */
  review: boolean;
  /** The answer is with the server for grading. */
  pending?: boolean;
  /** The correct option key, revealed by the server only after the learner submitted. */
  revealed?: string | null;
  /** Shown when the answer could not be checked; the learner can submit again. */
  error?: string;
}

const EXIT_MS = 220;
/** A label longer than this is laid out one per row so it never has to be cut. */
const LONG_OPTION_CHARS = 42;
const OPTION_TONES = ['a', 'b', 'c', 'd'] as const;

function optionLabel(raw: string, type: string | null): string {
  if (type !== 'true_false') return raw;
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
}

export function InteractionOverlay(props: {
  interaction: PlayerInteraction;
  position: number;
  total: number;
  mode: PlayerMode;
  state: OverlayState;
  /** An option key, or for the typed kinds a JSON array in a string. */
  onSelect: (key: string) => void;
  onSubmit: () => void;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const { interaction, position, total, mode, state, onSelect, onSubmit, onContinue, onSkip } = props;
  const isInfo = interaction.interaction_type === 'text_input';
  const answered = state.result !== null;
  const typed = isTypedKind(interaction.interaction_type);
  const options = isInfo || typed ? [] : parseInteractionOptions(interaction);
  const correctKey = String(state.revealed ?? interaction.correct_answer ?? '');
  const expectedCount =
    interaction.interaction_type === 'match_pairs'
      ? parsePairOptions(interaction.options).left.length
      : countBlanks(interaction.question);
  const marks = answered && typed ? gradeInteraction(interaction, state.selected, correctKey) : null;
  const canSubmit = typed
    ? isComplete(interaction.interaction_type, state.selected, expectedCount)
    : state.selected !== null;
  const title = isInfo ? infoTitle(interaction.options) : '';
  const [note, setNote] = useState('');
  const correctLabel = options.find((option) => option.key === correctKey)?.label ?? correctKey;
  const reduced = useReducedMotion();
  const singleColumn = options.some((option) => option.label.length > LONG_OPTION_CHARS);

  // Fade the card out, then hand control back to the player (which resumes the video).
  const [leaving, setLeaving] = useState(false);
  const exitTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (exitTimer.current !== null) window.clearTimeout(exitTimer.current);
    },
    []
  );
  const leaveThen = useCallback(
    (action: () => void) => {
      if (leaving) return;
      if (reduced) {
        action();
        return;
      }
      setLeaving(true);
      exitTimer.current = window.setTimeout(action, EXIT_MS);
    },
    [leaving, reduced]
  );

  // Move focus into the card so keyboard users land on it when the video
  // pauses, and the primary action is one Enter away on an info card.
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    (isInfo ? primaryRef.current : typed ? null : firstOptionRef.current)?.focus({ preventScroll: true });
  }, [isInfo, typed, interaction]);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!answered) return;
    primaryRef.current?.focus({ preventScroll: true });
    // On a short frame the options can fill the card; keep the feedback in view.
    feedbackRef.current?.scrollIntoView({ block: 'nearest' });
  }, [answered]);

  const bodyProps = {
    interaction,
    value: state.selected,
    locked: answered || Boolean(state.pending) || leaving,
    answered,
    details: marks?.details ?? [],
    onChange: onSelect,
    onEnter: () => {
      if (canSubmit && !answered && !state.pending) onSubmit();
    },
  };

  const primaryClass = 'h5p-iv-primary h5p-iv-cta h5p-focusable rounded-xl px-5 py-2.5 text-sm font-semibold';
  const closing = state.review || answered;

  return (
    <div
      role="dialog"
      aria-label={isInfo ? 'Information' : 'Question'}
      className={`h5p-iv-scrim absolute inset-0 z-20 flex items-center justify-center overflow-hidden p-2 sm:p-3 ${
        leaving ? 'is-leaving' : ''
      }`}
    >
      <span className="h5p-iv-paused" role="status">
        <Pause className="h-3 w-3" aria-hidden="true" fill="currentColor" />
        Video paused
      </span>

      <div className="h5p-iv-wrap relative max-h-full w-full max-w-[420px]">
        <div className={`h5p-iv-card h5p-iv-sheet ${leaving ? 'is-leaving' : ''}`}>
          <div className="h5p-iv-head">
            <span className="h5p-iv-head__icon" aria-hidden="true">
              {isInfo ? <Lightbulb className="h-4 w-4" /> : <CircleHelp className="h-4 w-4" />}
            </span>
            <p className="h5p-iv-head__title">{isInfo ? 'Good to know' : 'Quick knowledge check'}</p>
            <p className="h5p-iv-head__count tabular-nums">
              {isInfo ? 'Info' : 'Question'} {position} of {total}
            </p>
            {state.review ? (
              <button
                type="button"
                onClick={() => leaveThen(onContinue)}
                aria-label="Close"
                className="h5p-tappable h5p-focusable rounded-lg p-1 h5p-iv-muted"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <div
            className="h5p-iv-progress"
            role="progressbar"
            aria-label="Question progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={answered ? position : position - 1}
          >
            {Array.from({ length: total }, (_, index) => (
              <span
                key={index}
                className={`h5p-iv-seg ${
                  index < position - 1
                    ? 'is-done'
                    : index === position - 1
                      ? answered || isInfo
                        ? 'is-done is-current'
                        : 'is-current'
                      : ''
                }`}
              />
            ))}
          </div>

          <div className="h5p-iv-body">
            {isInfo ? (
              <>
                {title ? <p className="h5p-iv-info-title">{title}</p> : null}
                <p className="h5p-iv-question h5p-iv-info-text">{interaction.question}</p>
                <label className="h5p-iv-note">
                  <span className="h5p-iv-note__label">Your note (only you see it)</span>
                  <textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={500}
                    rows={2}
                    placeholder="Write what you want to remember"
                    className="h5p-iv-note__input h5p-focusable"
                  />
                </label>
              </>
            ) : typed ? (
              <>
                {interaction.interaction_type === 'match_pairs' ? (
                  <p className="h5p-iv-question">{interaction.question}</p>
                ) : null}
                <p className="h5p-iv-hint">
                  {interaction.interaction_type === 'fill_blanks'
                    ? 'Type the missing words.'
                    : interaction.interaction_type === 'drag_words'
                      ? 'Drag each word into its blank, or tap a word and then a blank.'
                      : 'Tap a term, then its match.'}
                </p>
                {interaction.interaction_type === 'fill_blanks' ? (
                  <FillBlanksBody {...bodyProps} />
                ) : interaction.interaction_type === 'drag_words' ? (
                  <DragWordsBody {...bodyProps} />
                ) : (
                  <MatchPairsBody {...bodyProps} />
                )}
              </>
            ) : (
              <p className="h5p-iv-question">{interaction.question}</p>
            )}

            {!isInfo ? (
              <div
                role="radiogroup"
                aria-label="Answer options"
                className={`h5p-iv-opts ${singleColumn ? 'is-single' : ''}`}
              >
                {options.map((option, index) => {
                  const picked = state.selected === option.key;
                  const isCorrect = option.key === correctKey;
                  const stateClass = answered
                    ? isCorrect
                      ? 'is-correct'
                      : picked
                        ? 'is-wrong'
                        : 'is-dimmed'
                    : picked
                      ? 'is-picked'
                      : '';
                  return (
                    // The entrance animation lives on this wrapper so a state change on the button
                    // (picked, correct, wrong) can never replay it.
                    <div
                      key={option.key}
                      className="h5p-iv-opt-slot"
                      style={{ animationDelay: `${Math.min(index, 5) * 55 + 90}ms` }}
                    >
                      <button
                        ref={index === 0 ? firstOptionRef : undefined}
                        type="button"
                        role="radio"
                        aria-checked={picked}
                        disabled={answered || state.pending || leaving}
                        onClick={() => onSelect(option.key)}
                        className={`h5p-iv-opt h5p-iv-opt--${OPTION_TONES[index % 4]} h5p-focusable ${stateClass} ${
                          answered ? 'is-locked' : ''
                        }`}
                      >
                        <span className="h5p-iv-opt__marker" aria-hidden="true">
                          {answered && isCorrect ? (
                            <Check className="h5p-iv-check h-3.5 w-3.5" strokeWidth={3} />
                          ) : answered && picked ? (
                            <X className="h-3.5 w-3.5" strokeWidth={3} />
                          ) : (
                            String.fromCharCode(65 + index)
                          )}
                        </span>
                        <span className="h5p-iv-opt__text">{optionLabel(option.label, interaction.interaction_type)}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}

            <div ref={feedbackRef} aria-live="polite">
              {state.error ? <p className="h5p-iv-feedback is-wrong">{state.error}</p> : null}
              {state.result === 'correct' ? (
                <div className="h5p-iv-feedback is-correct">
                  <span className="h5p-iv-feedback__icon" aria-hidden="true">
                    <Check className="h5p-iv-check h-4 w-4" strokeWidth={3} />
                  </span>
                  <p>
                    <strong>Excellent! That&apos;s correct.</strong>
                  </p>
                </div>
              ) : null}
              {state.result === 'wrong' ? (
                <div className="h5p-iv-feedback is-wrong">
                  <span className="h5p-iv-feedback__icon" aria-hidden="true">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <p>
                    <strong>Good try!</strong> The correct answer is{' '}
                    <span className="font-semibold">
                      {typed
                        ? describeCorrect(interaction, correctKey)
                        : optionLabel(correctLabel, interaction.interaction_type)}
                    </span>
                    .
                  </p>
                </div>
              ) : null}
            </div>
          </div>

          <div className="h5p-iv-foot">
            <span className="h5p-iv-foot__aside">
              {!closing && mode === 'assessment' ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold h5p-iv-muted">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Required
                </span>
              ) : !closing && mode !== 'assessment' ? (
                <button
                  type="button"
                  onClick={() => leaveThen(onSkip)}
                  disabled={state.pending}
                  className="h5p-tappable h5p-focusable rounded-lg px-2 py-1 text-xs font-semibold h5p-iv-muted"
                >
                  Skip
                </button>
              ) : null}
            </span>
            {isInfo ? (
              <button ref={primaryRef} type="button" onClick={() => leaveThen(onContinue)} className={primaryClass}>
                {state.review ? 'Close' : 'Got it, continue'}
              </button>
            ) : answered ? (
              <button ref={primaryRef} type="button" onClick={() => leaveThen(onContinue)} className={primaryClass}>
                {state.review ? 'Close' : 'Continue'}
              </button>
            ) : (
              <button
                ref={primaryRef}
                type="button"
                onClick={onSubmit}
                disabled={!canSubmit || state.pending}
                className={primaryClass}
              >
                {state.pending ? 'Checking…' : 'Check answer'}
              </button>
            )}
          </div>
        </div>
        {/* A short burst of confetti on a fresh correct answer only; never when re-opening a marker. */}
        <Celebration show={state.result === 'correct' && !state.review} pieces={14} />
      </div>
    </div>
  );
}
