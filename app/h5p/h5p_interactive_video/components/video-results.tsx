'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Eye, Info, Minus, RotateCcw, Trophy, X } from 'lucide-react';
import { parseInteractionOptions } from '../../data/h5p';
import { Celebration, useCountUp } from '../../components/game';
import { formatClock, interactionSeconds, type InteractionOutcome } from '@/lib/h5p/interactive-video';
import { describeAnswer, describeCorrect, infoTitle, isTypedKind } from '@/lib/h5p/interactive-video-kinds';
import type { PlayerInteraction } from './types';

/**
 * The learning summary shown when the video ends: an animated score, three
 * counts, and a scrollable, filterable review of every question. The header,
 * score and footer stay put; only the list scrolls. A row expands to show
 * what the learner submitted and the correct answer (when the server has
 * revealed it), and can open the question again in the player.
 */

const TYPE_NAME: Record<string, string> = {
  multiple_choice: 'Multiple choice',
  true_false: 'True or false',
  text_input: 'Info card',
  fill_blanks: 'Fill in the blanks',
  drag_words: 'Drag the words',
  match_pairs: 'Match pairs',
};

type RowState = 'correct' | 'wrong' | 'skipped' | 'info';
type Filter = 'all' | 'correct' | 'wrong' | 'skipped';

const STATE_TEXT: Record<RowState, string> = { correct: 'Correct', wrong: 'Incorrect', skipped: 'Not answered', info: 'Viewed' };
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'correct', label: 'Correct' },
  { id: 'wrong', label: 'Incorrect' },
  { id: 'skipped', label: 'Skipped' },
];

// Circle geometry for the score ring (r = 34 in a 80 x 80 box).
const RING_R = 34;
const RING_C = 2 * Math.PI * RING_R;

function rowState(item: PlayerInteraction, outcome: InteractionOutcome | undefined): RowState {
  if (item.interaction_type === 'text_input') return 'info';
  if (!outcome || outcome.skipped) return 'skipped';
  return outcome.correct === true ? 'correct' : 'wrong';
}

function headline(percent: number): { title: string; detail: string } {
  if (percent >= 90) return { title: 'Outstanding!', detail: 'You have clearly understood this video.' };
  if (percent >= 80) return { title: 'Great work!', detail: 'You answered nearly everything correctly.' };
  if (percent >= 60) return { title: 'Good job!', detail: 'Review the ones you missed to lock it in.' };
  if (percent >= 40) return { title: 'Nice effort', detail: 'Go through the mistakes below and try again.' };
  return { title: 'Keep practising', detail: 'Review the answers below, then watch again.' };
}

/** What the learner picked, as text, for the expanded row. */
function submittedText(item: PlayerInteraction, outcome: InteractionOutcome | undefined): string {
  if (!outcome || outcome.selected === null) return '';
  if (isTypedKind(item.interaction_type)) return describeAnswer(item, outcome.selected);
  return labelFor(item, outcome.selected);
}

function correctText(item: PlayerInteraction, outcome: InteractionOutcome | undefined): string {
  const key = outcome?.correctKey ?? item.correct_answer;
  if (key === null || key === undefined || key === '') return '';
  return isTypedKind(item.interaction_type) ? describeCorrect(item, String(key)) : labelFor(item, String(key));
}

function labelFor(item: PlayerInteraction, key: string): string {
  const label = parseInteractionOptions(item).find((option) => option.key === key)?.label ?? key;
  return item.interaction_type === 'true_false' && label ? label.charAt(0).toUpperCase() + label.slice(1) : label;
}

export function VideoResults(props: {
  items: readonly PlayerInteraction[];
  outcomes: ReadonlyMap<number, InteractionOutcome>;
  scored: number;
  correct: number;
  onReview: (index: number) => void;
  onWatchAgain: () => void;
}) {
  const { items, outcomes, scored, correct, onReview, onWatchAgain } = props;
  const percent = scored > 0 ? Math.round((correct / scored) * 100) : null;

  const rows = useMemo(
    () => items.map((item, index) => ({ item, index, state: rowState(item, outcomes.get(index)) })),
    [items, outcomes]
  );
  const wrong = rows.filter((row) => row.state === 'wrong').length;
  const skipped = rows.filter((row) => row.state === 'skipped').length;
  const infoViewed = rows.filter((row) => row.state === 'info' && outcomes.get(row.index) && !outcomes.get(row.index)?.skipped).length;

  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<number | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const visible = rows.filter((row) => filter === 'all' || row.state === filter);

  // Count the score up from zero once the card is on screen.
  const [started, setStarted] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setStarted(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const shownPercent = useCountUp(started ? (percent ?? 0) : 0, 1000);

  const choose = (next: Filter) => {
    setFilter(next);
    setOpen(null);
    listRef.current?.scrollTo({ top: 0 });
  };

  const note = percent !== null ? headline(percent) : null;
  const ringTone = percent === null ? 'a' : percent >= 80 ? 'good' : percent >= 50 ? 'ok' : 'low';

  return (
    <div
      role="dialog"
      aria-label="Video complete"
      className="h5p-iv-scrim absolute inset-0 z-20 flex items-center justify-center overflow-hidden p-2 sm:p-3"
    >
      <div className="h5p-iv-wrap relative max-h-full w-full max-w-[480px]">
        <div className="h5p-iv-card h5p-iv-sheet">
          <div className="h5p-iv-head">
            <span className="h5p-iv-head__icon h5p-iv-trophy" aria-hidden="true">
              <Trophy className="h-4 w-4" />
            </span>
            <p className="h5p-iv-head__title">Learning summary</p>
            <p className="h5p-iv-head__count tabular-nums">
              {items.length} {items.length === 1 ? 'interaction' : 'interactions'}
            </p>
          </div>

          <div className="h5p-iv-sum">
            {percent !== null && note ? (
              <div className="h5p-iv-score">
                <div className={`h5p-iv-ring is-${ringTone}`} role="img" aria-label={`Score ${correct} of ${scored}, ${percent} percent`}>
                  <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden="true">
                    <circle cx="40" cy="40" r={RING_R} className="h5p-iv-ring__track" />
                    <circle
                      cx="40"
                      cy="40"
                      r={RING_R}
                      className="h5p-iv-ring__bar"
                      strokeDasharray={RING_C}
                      style={{ ['--h5p-ring-to' as string]: RING_C * (1 - percent / 100) }}
                    />
                  </svg>
                  <span className="h5p-iv-ring__label tabular-nums" aria-hidden="true">
                    {shownPercent}
                    <span className="h5p-iv-ring__pct">%</span>
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{note.title}</p>
                  <p className="mt-0.5 text-xs h5p-iv-muted">{note.detail}</p>
                  <p className="mt-1 text-xs font-semibold tabular-nums">
                    {correct} of {scored} {scored === 1 ? 'question' : 'questions'} correct
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm font-semibold">You viewed every interaction.</p>
            )}

            {scored > 0 ? (
              <div className="h5p-iv-stats">
                {[
                  { key: 'correct', label: 'Correct', value: correct, Icon: Check },
                  { key: 'wrong', label: 'Incorrect', value: wrong, Icon: X },
                  { key: 'skipped', label: 'Not answered', value: skipped, Icon: Minus },
                ].map(({ key, label, value, Icon }, index) => (
                  <div key={key} className={`h5p-iv-stat is-${key}`} style={{ animationDelay: `${index * 80 + 200}ms` }}>
                    <span className="h5p-iv-stat__icon" aria-hidden="true">
                      <Icon className="h-3.5 w-3.5" strokeWidth={3} />
                    </span>
                    <span className="h5p-iv-stat__num tabular-nums">{value}</span>
                    <span className="h5p-iv-stat__label">{label}</span>
                  </div>
                ))}
              </div>
            ) : null}
            {infoViewed > 0 ? (
              <p className="h5p-iv-infonote">
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                {infoViewed} info {infoViewed === 1 ? 'card' : 'cards'} viewed. Not part of the score.
              </p>
            ) : null}

            <div className="h5p-iv-tabs" role="tablist" aria-label="Filter questions">
              {FILTERS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  onClick={() => choose(tab.id)}
                  className={`h5p-iv-tab h5p-focusable ${filter === tab.id ? 'is-active' : ''}`}
                >
                  {tab.label}
                  <span className="tabular-nums">
                    {tab.id === 'all' ? rows.length : tab.id === 'correct' ? correct : tab.id === 'wrong' ? wrong : skipped}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <ul key={filter} ref={listRef} className="h5p-iv-results" aria-label="Your answers">
            {visible.length === 0 ? <li className="h5p-iv-results__empty">Nothing here. Try another filter.</li> : null}
            {visible.map(({ item, index, state }, position) => {
              const outcome = outcomes.get(index);
              const type = String(item.interaction_type ?? 'multiple_choice');
              const text = type === 'text_input' ? infoTitle(item.options) || item.question : item.question;
              const isOpen = open === index;
              const submitted = submittedText(item, outcome);
              const right = correctText(item, outcome);
              const panel = `result-panel-${index}`;
              return (
                <li key={item.id ?? index} className="h5p-iv-result-slot" style={{ animationDelay: `${Math.min(position, 8) * 40}ms` }}>
                  <div className={`h5p-iv-result is-${state} ${isOpen ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panel}
                      onClick={() => setOpen(isOpen ? null : index)}
                      className="h5p-iv-result__row h5p-focusable"
                    >
                      <span className="h5p-iv-result__icon" aria-hidden="true">
                        {state === 'correct' ? (
                          <Check className="h-3.5 w-3.5" strokeWidth={3} />
                        ) : state === 'wrong' ? (
                          <X className="h-3.5 w-3.5" strokeWidth={3} />
                        ) : (
                          <Minus className="h-3.5 w-3.5" strokeWidth={3} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="h5p-iv-result__meta">
                          <span className="tabular-nums">{formatClock(interactionSeconds(item))}</span>
                          <span aria-hidden="true">·</span>
                          <span>{TYPE_NAME[type] ?? 'Question'}</span>
                        </span>
                        <span className="h5p-iv-result__text">{text}</span>
                      </span>
                      <span className="h5p-iv-result__state">{STATE_TEXT[state]}</span>
                      <ChevronDown className="h5p-iv-result__chevron h-4 w-4" aria-hidden="true" />
                    </button>
                    <div id={panel} className="h5p-iv-result__panel" aria-hidden={!isOpen}>
                      <div className="h5p-iv-result__panel-inner">
                        {type === 'text_input' ? (
                          <p className="text-xs h5p-iv-muted">{item.question}</p>
                        ) : (
                          <dl className="h5p-iv-answers">
                            {submitted ? (
                              <div>
                                <dt>Your answer</dt>
                                <dd className={state === 'wrong' ? 'is-wrong' : state === 'correct' ? 'is-correct' : ''}>{submitted}</dd>
                              </div>
                            ) : (
                              <div>
                                <dt>Your answer</dt>
                                <dd>Not answered</dd>
                              </div>
                            )}
                            {right && state !== 'correct' ? (
                              <div>
                                <dt>Correct answer</dt>
                                <dd className="is-correct">{right}</dd>
                              </div>
                            ) : null}
                          </dl>
                        )}
                        <button
                          type="button"
                          tabIndex={isOpen ? 0 : -1}
                          disabled={state === 'skipped'}
                          onClick={() => onReview(index)}
                          className="h5p-iv-linkbtn h5p-focusable"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Review in video at {formatClock(interactionSeconds(item))}
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="h5p-iv-foot">
            {wrong > 0 ? (
              <button type="button" onClick={() => choose('wrong')} className="h5p-iv-ghostbtn h5p-focusable">
                Review mistakes
              </button>
            ) : (
              <span className="text-xs h5p-iv-muted">Select a question to see your answer.</span>
            )}
            <button
              type="button"
              onClick={onWatchAgain}
              className="h5p-iv-primary h5p-iv-cta h5p-focusable inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Watch again
            </button>
          </div>
        </div>
        <Celebration show={percent !== null && percent >= 80} pieces={16} />
      </div>
    </div>
  );
}
