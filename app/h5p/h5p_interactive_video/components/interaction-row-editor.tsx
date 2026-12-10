'use client';

import { Crosshair, Play, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  MAX_INFO_CHARS,
  MAX_PAIRS,
  MAX_QUESTION_CHARS,
  resetForType,
  rowSeconds,
  type InteractionRow,
  validateRow,
} from '@/lib/h5p/interactive-video-authoring';
import { parseMarkup } from '@/lib/h5p/interactive-video-kinds';
import { formatClock, parseTimeToSeconds, roundTenths } from '@/lib/h5p/interactive-video';
import type { VideoInteractionType } from '../../data/h5p';

/**
 * One interaction in the teacher's list: a one-line summary when collapsed,
 * the full form when selected.
 */

const TYPE_OPTIONS: Array<{ value: VideoInteractionType; label: string }> = [
  { value: 'multiple_choice', label: 'Multiple choice' },
  { value: 'true_false', label: 'True or false' },
  { value: 'text_input', label: 'Info card' },
  { value: 'fill_blanks', label: 'Fill in the blanks' },
  { value: 'drag_words', label: 'Drag the words' },
  { value: 'match_pairs', label: 'Match pairs' },
];

const NATIVE_SELECT_CLASS =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50';

const ICON_BUTTON_CLASS =
  'h5p-focusable inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40';

function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

export function InteractionRowEditor(props: {
  row: InteractionRow;
  number: number;
  selected: boolean;
  duration: number;
  saving: boolean;
  videoReady: boolean;
  onSelect: () => void;
  onChange: (updater: (row: InteractionRow) => InteractionRow) => void;
  onRemove: () => void;
  onJumpToTime: () => void;
  onSetToPlayhead: () => void;
  /** Re-sort the list after the teacher edits a time by hand. */
  onTimeCommitted: () => void;
}) {
  const { row, number, selected, duration, saving, videoReady } = props;
  const seconds = rowSeconds(row);
  const typeLabel = TYPE_OPTIONS.find((option) => option.value === row.type)?.label ?? row.type;
  const hasProblem = Object.values(row.errors).some(Boolean);

  const handleTimeBlur = () => {
    props.onChange((current) => {
      if (!current.time.trim()) return { ...current, errors: { ...current.errors, time: validateRow(current, duration).time } };
      const parsed = parseTimeToSeconds(current.time);
      if (parsed === null) return { ...current, errors: { ...current.errors, time: validateRow(current, duration).time } };
      const normalized = { ...current, time: formatClock(roundTenths(parsed), true) };
      return { ...normalized, errors: { ...normalized.errors, time: validateRow(normalized, duration).time } };
    });
    props.onTimeCommitted();
  };

  return (
    <div
      id={`interaction-${row.uid}`}
      className={`min-w-0 rounded-xl border ${
        selected ? 'border-indigo-300 bg-indigo-50/30' : hasProblem ? 'border-red-200' : 'border-slate-200'
      }`}
    >
      <div className="flex items-center gap-2 p-2.5">
        <button
          type="button"
          onClick={props.onSelect}
          aria-expanded={selected}
          className="h5p-focusable flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left"
        >
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-700">
            {seconds === null ? '—' : formatClock(seconds, true)}
          </span>
          <span className="shrink-0 text-[11px] font-semibold text-slate-500">
            {number}. {typeLabel}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-slate-600">
            {(row.type === 'text_input' && row.title.trim()) || row.question.trim() || 'No text yet'}
          </span>
        </button>
        <button
          type="button"
          onClick={props.onJumpToTime}
          disabled={!videoReady || seconds === null}
          className={ICON_BUTTON_CLASS}
          title="Jump to this time"
          aria-label="Jump to this time"
        >
          <Play className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={props.onSetToPlayhead}
          disabled={!videoReady || saving}
          className={ICON_BUTTON_CLASS}
          title="Set this interaction to the current video time"
          aria-label="Set to current video time"
        >
          <Crosshair className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={props.onRemove}
          disabled={saving}
          className={`${ICON_BUTTON_CLASS} hover:bg-red-50 hover:text-red-600`}
          title="Delete interaction"
          aria-label="Delete interaction"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {hasProblem && !selected ? (
        <p className="px-4 pb-2.5 text-xs text-red-600">
          {row.errors.time ?? row.errors.question ?? row.errors.options ?? row.errors.correct ?? row.errors.pairs}
        </p>
      ) : null}

      {selected ? (
        <div className="grid gap-3 border-t border-slate-200 p-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label className="text-slate-700">
                Time <span className="text-red-500">*</span>
              </Label>
              <Input
                value={row.time}
                onChange={(e) =>
                  props.onChange((r) => ({ ...r, time: e.target.value, errors: { ...r.errors, time: undefined } }))
                }
                onBlur={handleTimeBlur}
                placeholder="e.g. 0:15 or 1:30.5"
                disabled={saving}
                aria-invalid={Boolean(row.errors.time)}
              />
              {row.errors.time ? (
                <p className="text-xs text-red-600">{row.errors.time}</p>
              ) : (
                <p className="text-xs text-slate-500">Minutes:seconds. Or use the crosshair to take the video time.</p>
              )}
            </div>

            <div className="grid gap-1.5">
              <Label className="text-slate-700">Type</Label>
              <select
                value={row.type}
                onChange={(e) => {
                  const type = e.target.value as VideoInteractionType;
                  props.onChange((r) => resetForType(r, type));
                }}
                disabled={saving}
                className={NATIVE_SELECT_CLASS}
              >
                {TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <InteractionFields row={row} saving={saving} onChange={props.onChange} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The editable fields of one question, without the time and type controls. Shared with the scenario popup
 * studio so the two screens cannot drift apart on what a valid question looks like.
 */
export function InteractionFields(props: {
  row: InteractionRow;
  saving: boolean;
  onChange: (updater: (row: InteractionRow) => InteractionRow) => void;
}) {
  const { row, saving } = props;
  return (
    <>
          {row.type === 'text_input' ? (
            <div className="grid gap-1.5">
              <Label className="text-slate-700">Title</Label>
              <Input
                value={row.title}
                onChange={(e) => props.onChange((r) => ({ ...r, title: e.target.value }))}
                maxLength={120}
                placeholder="A short heading (optional)"
                disabled={saving}
              />
            </div>
          ) : null}

          <div className="grid gap-1.5">
            <Label className="text-slate-700">
              {row.type === 'text_input'
                ? 'Content'
                : row.type === 'fill_blanks' || row.type === 'drag_words'
                  ? 'Sentence'
                  : row.type === 'match_pairs'
                    ? 'Instruction'
                    : 'Question'}{' '}
              <span className="text-red-500">*</span>
            </Label>
            {row.type === 'text_input' || row.type === 'fill_blanks' || row.type === 'drag_words' ? (
              <Textarea
                value={row.question}
                onChange={(e) =>
                  props.onChange((r) => ({ ...r, question: e.target.value, errors: { ...r.errors, question: undefined, correct: undefined } }))
                }
                maxLength={row.type === 'text_input' ? MAX_INFO_CHARS : MAX_QUESTION_CHARS}
                rows={row.type === 'text_input' ? 4 : 3}
                placeholder={
                  row.type === 'text_input'
                    ? 'The fact or note to show. The student can also type a note of their own.'
                    : 'The *Sun* is a *star*.'
                }
                disabled={saving}
                aria-invalid={Boolean(row.errors.question)}
              />
            ) : (
              <Input
                value={row.question}
                onChange={(e) =>
                  props.onChange((r) => ({ ...r, question: e.target.value, errors: { ...r.errors, question: undefined } }))
                }
                maxLength={MAX_QUESTION_CHARS}
                placeholder={row.type === 'match_pairs' ? 'For example: Match each planet with its fact' : 'The question to ask at this time'}
                disabled={saving}
                aria-invalid={Boolean(row.errors.question)}
              />
            )}
            {row.type === 'fill_blanks' || row.type === 'drag_words' ? (
              <p className="text-xs text-slate-500">
                Put each answer between asterisks; it becomes a blank.
                {row.type === 'fill_blanks' ? ' Separate accepted answers with a slash: *colour/color*.' : ''}{' '}
                Blanks found: <span className="font-semibold tabular-nums">{parseMarkup(row.question).answers.length}</span>
              </p>
            ) : null}
            {row.errors.question ? <p className="text-xs text-red-600">{row.errors.question}</p> : null}
            {row.errors.correct && (row.type === 'fill_blanks' || row.type === 'drag_words') ? (
              <p className="text-xs text-red-600">{row.errors.correct}</p>
            ) : null}
          </div>

          {row.type === 'drag_words' ? (
            <div className="grid gap-1.5">
              <Label className="text-slate-700">Extra words</Label>
              <Input
                value={row.extraWords}
                onChange={(e) => props.onChange((r) => ({ ...r, extraWords: e.target.value }))}
                placeholder="Wrong words to mix in, separated by commas"
                disabled={saving}
              />
              <p className="text-xs text-slate-500">The student sees the answers and these words together, shuffled.</p>
            </div>
          ) : null}

          {row.type === 'match_pairs' ? (
            <div className="grid gap-2">
              {row.pairs.map((pair, pairIndex) => (
                <div key={pairIndex} className="flex items-center gap-2">
                  <Input
                    value={pair.left}
                    onChange={(e) =>
                      props.onChange((r) => ({
                        ...r,
                        pairs: r.pairs.map((p, i) => (i === pairIndex ? { ...p, left: e.target.value } : p)),
                        errors: { ...r.errors, pairs: undefined },
                      }))
                    }
                    placeholder={`Term ${pairIndex + 1}`}
                    disabled={saving}
                    aria-label={`Term ${pairIndex + 1}`}
                  />
                  <span aria-hidden="true" className="text-slate-400">
                    =
                  </span>
                  <Input
                    value={pair.right}
                    onChange={(e) =>
                      props.onChange((r) => ({
                        ...r,
                        pairs: r.pairs.map((p, i) => (i === pairIndex ? { ...p, right: e.target.value } : p)),
                        errors: { ...r.errors, pairs: undefined },
                      }))
                    }
                    placeholder={`Match ${pairIndex + 1}`}
                    disabled={saving}
                    aria-label={`Match ${pairIndex + 1}`}
                  />
                  {row.pairs.length > 2 ? (
                    <button
                      type="button"
                      onClick={() => props.onChange((r) => ({ ...r, pairs: r.pairs.filter((_, i) => i !== pairIndex) }))}
                      disabled={saving}
                      className={ICON_BUTTON_CLASS}
                      title="Remove pair"
                      aria-label="Remove pair"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
              {row.errors.pairs ? <p className="text-xs text-red-600">{row.errors.pairs}</p> : null}
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => props.onChange((r) => ({ ...r, pairs: [...r.pairs, { left: '', right: '' }] }))}
                  disabled={saving || row.pairs.length >= MAX_PAIRS}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add pair
                </Button>
              </div>
            </div>
          ) : null}

          {row.type === 'multiple_choice' ? (
            <div className="grid gap-2">
              {row.options.map((option, optionIndex) => (
                <div key={optionIndex} className="flex items-center gap-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-600">
                    {optionLetter(optionIndex)}
                  </span>
                  <Input
                    value={option}
                    onChange={(e) =>
                      props.onChange((r) => ({
                        ...r,
                        options: r.options.map((o, oi) => (oi === optionIndex ? e.target.value : o)),
                        errors: { ...r.errors, options: undefined },
                      }))
                    }
                    placeholder={`Option ${optionLetter(optionIndex)}`}
                    disabled={saving}
                  />
                  {optionIndex >= 4 ? (
                    <button
                      type="button"
                      onClick={() =>
                        props.onChange((r) => {
                          const options = r.options.filter((_, oi) => oi !== optionIndex);
                          const correctIndex = Number(r.correct);
                          let correct = r.correct;
                          if (correctIndex === optionIndex + 1) correct = '';
                          else if (correctIndex > optionIndex + 1) correct = String(correctIndex - 1);
                          return { ...r, options, correct };
                        })
                      }
                      disabled={saving}
                      className={ICON_BUTTON_CLASS}
                      title="Remove option"
                      aria-label="Remove option"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
              {row.errors.options ? <p className="text-xs text-red-600">{row.errors.options}</p> : null}
              <div className="flex flex-wrap items-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => props.onChange((r) => ({ ...r, options: [...r.options, ''] }))}
                  disabled={saving}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add option
                </Button>
                <div className="grid min-w-40 gap-1.5">
                  <Label className="text-slate-700">
                    Correct answer <span className="text-red-500">*</span>
                  </Label>
                  <select
                    value={row.correct}
                    onChange={(e) =>
                      props.onChange((r) => ({ ...r, correct: e.target.value, errors: { ...r.errors, correct: undefined } }))
                    }
                    disabled={saving}
                    className={NATIVE_SELECT_CLASS}
                  >
                    <option value="">Select…</option>
                    {row.options.map((_, optionIndex) => (
                      <option key={optionIndex} value={String(optionIndex + 1)}>
                        Option {optionLetter(optionIndex)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {row.errors.correct ? <p className="text-xs text-red-600">{row.errors.correct}</p> : null}
            </div>
          ) : null}

          {row.type === 'true_false' ? (
            <div className="grid gap-1.5">
              <Label className="text-slate-700">
                Correct answer <span className="text-red-500">*</span>
              </Label>
              <div className="flex items-center gap-5">
                {[
                  { value: '1', label: 'True' },
                  { value: '2', label: 'False' },
                ].map((choice) => (
                  <label key={choice.value} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="radio"
                      name={`tf-correct-${row.uid}`}
                      value={choice.value}
                      checked={row.correct === choice.value}
                      onChange={() =>
                        props.onChange((r) => ({ ...r, correct: choice.value, errors: { ...r.errors, correct: undefined } }))
                      }
                      disabled={saving}
                      className="h-4 w-4 accent-[#4f46e5]"
                    />
                    {choice.label}
                  </label>
                ))}
              </div>
              {row.errors.correct ? <p className="text-xs text-red-600">{row.errors.correct}</p> : null}
            </div>
          ) : null}
    </>
  );
}
