'use client';

import { useState } from 'react';
import { Check, Lightbulb, RotateCcw, Sparkles, X } from 'lucide-react';
import { parseInteractionOptions } from '../../data/h5p';
import { DragWordsBody, FillBlanksBody, MatchPairsBody } from '../../h5p_interactive_video/components/interaction-bodies';
import {
  countBlanks,
  describeCorrect,
  gradeInteraction,
  isComplete,
  isTypedKind,
  parsePairOptions,
} from '@/lib/h5p/interactive-video-kinds';
import { toPlayerInteraction, type ScenarioBlockData } from '@/lib/h5p/scenario-hotspots';

/** What the learner has done with one question block. */
export interface AnswerView {
  /** An option key, or for the typed kinds a JSON array in a string. */
  selected: string | null;
  result: 'correct' | 'wrong' | null;
  /** Per blank / pair, once answered. */
  details: boolean[];
  /** The answer key, once the server (or the teacher's own preview) has revealed it. */
  revealed: string | null;
  feedback: string | null;
  pending: boolean;
  error: string;
}

export const EMPTY_ANSWER: AnswerView = { selected: null, result: null, details: [], revealed: null, feedback: null, pending: false, error: '' };

const TONES = ['a', 'b', 'c', 'd'] as const;
const LONG_OPTION_CHARS = 42;

/**
 * One question inside a popup. It reuses the interactive video's answer areas (fill in the blanks, drag the words,
 * match pairs), grading helpers and option/feedback styles, and adds what a hotspot needs: a hint, the teacher's
 * own feedback text, and -- in exploration -- a way to try again.
 *
 * Presentation only. Whether an answer is right is decided by the server for learners (the key is not even in
 * `block`), and locally only for the teacher's own preview, where `block.correct_answer` is present.
 */
export function QuestionBlockView({
  block,
  mode,
  state,
  onSelect,
  onSubmit,
  onRetry,
}: {
  block: ScenarioBlockData;
  mode: 'exploration' | 'assessment';
  state: AnswerView;
  onSelect: (value: string) => void;
  onSubmit: () => void;
  onRetry: () => void;
}) {
  const interaction = toPlayerInteraction(block);
  const typed = isTypedKind(block.block_type);
  const answered = state.result !== null;
  const options = typed ? [] : parseInteractionOptions({ interaction_type: block.block_type, options: block.options });
  const expected = block.block_type === 'match_pairs' ? parsePairOptions(block.options).left.length : countBlanks(block.question);
  const canSubmit = typed ? isComplete(block.block_type, state.selected, expected) : state.selected !== null;
  const [hintOpen, setHintOpen] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const singleColumn = options.some((option) => option.label.length > LONG_OPTION_CHARS);
  const locked = answered || state.pending;
  const marks = state.details;

  const bodyProps = { interaction, value: state.selected, locked, answered, details: marks, onChange: onSelect, onEnter: () => canSubmit && !answered && !state.pending && onSubmit() };
  const correctLabel = state.revealed === null ? '' : typed ? describeCorrect({ interaction_type: block.block_type, options: block.options }, state.revealed) : options.find((o) => o.key === state.revealed)?.label ?? '';

  return (
    <div>
      {block.block_type === 'fill_blanks' || block.block_type === 'drag_words' ? null : <p className="h5p-sc-q">{block.question}</p>}

      {typed ? (
        <>
          <p className="h5p-iv-hint">
            {block.block_type === 'fill_blanks' ? 'Type the missing words.' : block.block_type === 'drag_words' ? 'Drag each word into its blank, or tap a word and then a blank.' : 'Tap a term, then its match.'}
          </p>
          {block.block_type === 'fill_blanks' ? <FillBlanksBody {...bodyProps} /> : block.block_type === 'drag_words' ? <DragWordsBody {...bodyProps} /> : <MatchPairsBody {...bodyProps} />}
        </>
      ) : (
        <div role="radiogroup" aria-label="Answer options" className={`h5p-iv-opts ${singleColumn ? 'is-single' : ''}`}>
          {options.map((option, index) => {
            const picked = state.selected === option.key;
            const isCorrect = state.revealed !== null && option.key === state.revealed;
            // With the key hidden (assessment) a wrong pick is shown as wrong, but nothing says which one is right.
            const stateClass = answered
              ? isCorrect
                ? 'is-correct'
                : picked
                  ? state.result === 'correct'
                    ? 'is-correct'
                    : 'is-wrong'
                  : 'is-dimmed'
              : picked
                ? 'is-picked'
                : '';
            return (
              <div key={option.key} className="h5p-iv-opt-slot">
                <button
                  type="button"
                  role="radio"
                  aria-checked={picked}
                  disabled={locked}
                  onClick={() => onSelect(option.key)}
                  className={`h5p-iv-opt h5p-iv-opt--${TONES[index % 4]} h5p-focusable ${stateClass} ${answered ? 'is-locked' : ''}`}
                >
                  <span className="h5p-iv-opt__marker" aria-hidden="true">
                    {answered && (isCorrect || (picked && state.result === 'correct')) ? <Check className="h5p-iv-check h-3.5 w-3.5" strokeWidth={3} /> : answered && picked ? <X className="h-3.5 w-3.5" strokeWidth={3} /> : String.fromCharCode(65 + index)}
                  </span>
                  <span className="h5p-iv-opt__text">{block.block_type === 'true_false' ? option.label.charAt(0).toUpperCase() + option.label.slice(1) : option.label}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {block.hint && !answered ? (
        hintOpen ? (
          <p className="h5p-sc-hint" role="note">
            {block.hint}
          </p>
        ) : (
          <button type="button" onClick={() => setHintOpen(true)} className="h5p-focusable mt-2 inline-flex items-center gap-1 rounded-lg text-xs font-semibold text-[color:var(--h5p-accent)]">
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
            Show hint
          </button>
        )
      ) : null}

      <div aria-live="polite">
        {state.error ? <p className="h5p-iv-feedback is-wrong">{state.error}</p> : null}
        {state.result === 'correct' ? (
          <div className="h5p-iv-feedback is-correct">
            <span className="h5p-iv-feedback__icon" aria-hidden="true">
              <Check className="h5p-iv-check h-4 w-4" strokeWidth={3} />
            </span>
            <p>
              <strong>Correct.</strong> {state.feedback}
            </p>
          </div>
        ) : null}
        {state.result === 'wrong' ? (
          <div className="h5p-iv-feedback is-wrong">
            <span className="h5p-iv-feedback__icon" aria-hidden="true">
              <Sparkles className="h-4 w-4" />
            </span>
            <p>
              <strong>{mode === 'assessment' ? 'Answer recorded.' : 'Not quite.'}</strong> {state.feedback}
              {showAnswer && correctLabel ? (
                <>
                  {' '}
                  The correct answer is <span className="font-semibold">{correctLabel}</span>.
                </>
              ) : null}
            </p>
          </div>
        ) : null}
      </div>

      <div className="h5p-sc-actions">
        {!answered ? (
          <button type="button" onClick={onSubmit} disabled={!canSubmit || state.pending} className="h5p-sc-nav h5p-sc-nav--primary h5p-focusable h5p-target">
            {state.pending ? 'Checking…' : 'Check answer'}
          </button>
        ) : null}
        {state.result === 'wrong' && mode === 'exploration' ? (
          <>
            <button type="button" onClick={onRetry} className="h5p-sc-nav h5p-focusable h5p-target">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
            {state.revealed !== null && !showAnswer ? (
              <button type="button" onClick={() => setShowAnswer(true)} className="h5p-sc-nav h5p-focusable h5p-target">
                Show answer
              </button>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** The teacher's own preview grades locally; the same helper the interactive video preview uses. */
export function gradeLocally(block: ScenarioBlockData, answer: string): { correct: boolean | null; details: boolean[] } {
  return gradeInteraction({ interaction_type: block.block_type, options: block.options }, answer, block.correct_answer ?? null);
}
