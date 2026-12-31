'use client';

import { friendlyError } from '@/lib/user-messages';

import { sanitizeHtml } from '@/lib/security/sanitize-html';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowRight, Check, X } from 'lucide-react';
import {
  h5pContextQuery,
  hasH5pContext,
  postH5pXapiStatement,
  readH5pContext,
  type H5pContext,
} from '../../data/h5p';
import { trueFalseApi, type H5pTrueFalse } from '../../data/h5p-content-types';
import {
  drawTrueFalsePaper,
  isCorrectAnswer,
  newAttemptSeed,
  scoreTrueFalseAttempt,
  statementFeedback,
  trueFalseFeedback,
  type DrawnQuestion,
  type TrueFalseAnswer,
  type TrueFalseAttemptResult,
} from '@/lib/h5p/true-false';
import type { QuestionResult as PlayerQuestionResult } from '@/components/h5p/players/types';
import { H5pPageHeader, InlineBanner, MissingContextNotice } from '../../components/shared';
import {
  PlayerSkeleton,
  PrimaryAction,
  ProgressRail,
  ResultScreen,
  RetryAction,
  SecondaryAction,
  StartScreen,
  StreakBadge,
  Verdict,
  deriveAchievements,
  encouragement,
} from '../../components/game';

/**
 * True/false — player.
 *
 * THE PAPER IS DRAWN ONCE PER ATTEMPT, from a seed held in state, and the seed
 * is what makes a reload mid-attempt return the same ten statements rather
 * than a fresh ten. Re-drawing on render would change the questions under the
 * learner on every re-render, which on a pool type looks exactly like the
 * activity losing their answers.
 *
 * TWO WAYS TO ANSWER, AND THEY ARE A REAL PEDAGOGICAL CHOICE, not a setting to
 * skim past:
 *
 *   - INSTANT (`auto_check`): the answer is marked the moment it is chosen.
 *     The learner commits, which is the point of a recap.
 *   - ON CHECK: True and False are a selection the learner can change until
 *     they press Check. Right for a considered question.
 *
 * `confirmCheck` is honoured for the second, because an author who turned it
 * on did so for an activity with no retry, where the press is final.
 *
 * WHY `answer === null` AND NOT `!answer`. A correct answer of `false` is
 * falsy. Treating it as "unanswered" would mark every false statement wrong
 * and silently halve the class's marks — the single most likely bug in this
 * type, and the reason `lib/h5p/true-false.ts` has a test named after it.
 */

interface Attempt {
  seed: number;
  paper: DrawnQuestion[];
  answers: TrueFalseAnswer[];
  index: number;
  startedAt: number;
  finishedAt: number | null;
}

function newAttempt(item: H5pTrueFalse): Attempt {
  const seed = newAttemptSeed();

  return {
    seed,
    paper: drawTrueFalsePaper(
      (item.questions ?? []).map((question) => ({
        id: question.id,
        question_text: question.question_text,
        correct_answer: Boolean(question.correct_answer),
        feedback_correct: question.feedback_correct,
        feedback_incorrect: question.feedback_incorrect,
        explanation: question.explanation,
        media_image: question.media_image,
        media_alt: question.media_alt,
      })),
      { randomize_questions: item.randomize_questions, questions_to_ask: item.questions_to_ask },
      seed
    ),
    answers: [],
    index: 0,
    startedAt: Date.now(),
    finishedAt: null,
  };
}

/** Outside the component: the clock is read only when a button is pressed. */
const secondsSince = (startedAt: number) => (Date.now() - startedAt) / 1000;

/** Statements are stored as HTML, because H5P stores them so. */
function Html({ html, className }: { html: string; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />;
}

/**
 * A row supplied by the caller instead of fetched by id.
 *
 * This is what makes the player embeddable. The route below still loads by id
 * from the URL, but a caller that already HAS the row -- the question bank
 * library, which builds one in memory from a bank question and never saves it
 * -- hands it over directly and skips the fetch entirely. `embedded` drops the
 * page header, because an embedding surface has its own.
 *
 * Nothing downstream of here knows the difference: the row shape is identical,
 * so scoring, feedback, solutions and xAPI behave exactly as they do for a
 * saved activity.
 */
export interface PreloadedTrueFalse {
  item: H5pTrueFalse;
  ctx: H5pContext;
  embedded?: boolean;
  /**
   * Fired once, where this player already reports completion over xAPI.
   *
   * It is how a module other than the H5P library uses this player: PAL needs
   * the score to advance its state machine and homework needs it to record an
   * attempt. The player still persists nothing itself -- the caller decides.
   */
  onResult?: (result: PlayerQuestionResult) => void;
  /**
   * False when the caller marks the answer itself and the row carries no key: each pick is reported at once through
   * `onResult`, can be changed, and no verdict or score is shown. Defaults to true.
   */
  instantFeedback?: boolean;
}

function TrueFalsePlayerContent({ preloaded }: { preloaded?: PreloadedTrueFalse }) {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const searchParams = useSearchParams();
  const routeCtx: H5pContext = useMemo(
    () => readH5pContext(new URLSearchParams(searchParams?.toString())),
    [searchParams]
  );
  const ctx = preloaded?.ctx ?? routeCtx;
  const contextQuery = h5pContextQuery(ctx);

  const [fetched, setFetched] = useState<H5pTrueFalse | null>(null);
  const [loading, setLoading] = useState(!preloaded);
  const [error, setError] = useState('');

  // Derived rather than copied into state: a preloaded row can change between
  // renders (the library previews a different question), and state seeded once
  // would keep showing the first one.
  const item = preloaded?.item ?? fetched;

  // Seeded straight from `preloaded`, not the derived `item` above, and only
  // in the lazy initializer -- never from an effect. A caller that embeds
  // this player hands the row over synchronously (it is built in memory, not
  // fetched), so there is no async gap where `attempt` would need to catch up
  // after the first render. This is what skips this type's own intro card for
  // an embedded caller that already drew its own "Question X of Y" chrome
  // around it -- PAL, the question bank quiz, the library's live preview. The
  // standalone `/h5p/h5p_true_false/[id]` route (no `preloaded`) still starts
  // on the intro, which is the one place a library preview of "N statements,
  // pass mark X%" is the point.
  const [attempt, setAttempt] = useState<Attempt | null>(() =>
    preloaded?.embedded && preloaded.item ? newAttempt(preloaded.item) : null
  );
  /** What the learner has picked but not yet committed. Only used on-check. */
  const [selected, setSelected] = useState<boolean | null>(null);
  /** True once this statement is marked, whichever way it got there. */
  const [checked, setChecked] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  /**
   * The run of correct answers, and the longest run this attempt.
   *
   * Held in state rather than derived from `attempt.answers`, because the
   * answers are indexed by their position in the pool while a streak is about
   * the order they were ASKED in. Deriving it would mean re-walking the paper
   * on every render to recover an ordering the commit already knew.
   */
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  /** How many attempts have been finished, for the "passed first time" badge. */
  const [attemptCount, setAttemptCount] = useState(0);

  // --- load ----------------------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    // The caller supplied the row; there is nothing to fetch and no id to
    // fetch it by.
    if (preloaded) return;

    if (!hasH5pContext(ctx) || !id) {
      queueMicrotask(() => {
        if (!cancelled) setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    trueFalseApi
      .get(id, ctx)
      .then((data) => {
        if (!cancelled) setFetched(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(friendlyError(err, 'We couldn’t load this activity. Please try again.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ctx, id, preloaded]);

  // --- scoring -------------------------------------------------------------

  const result: TrueFalseAttemptResult | null =
    item && attempt
      ? scoreTrueFalseAttempt(attempt.paper, attempt.answers, {
          points_per_question: item.points_per_question,
          pass_percentage: item.pass_percentage,
        })
      : null;

  const finish = useCallback(
    (finished: Attempt) => {
      if (!item) return;

      const done = { ...finished, finishedAt: Date.now() };
      setAttempt(done);
      setAttemptCount((n) => n + 1);

      const scored = scoreTrueFalseAttempt(done.paper, done.answers, {
        points_per_question: item.points_per_question,
        pass_percentage: item.pass_percentage,
      });

      void postH5pXapiStatement({
        objectId: `true_false:${item.id}`,
        verb: 'completed',
        ctx,
        success: scored.passed,
        response: `${scored.score}/${scored.maxScore}`,
        durationSeconds: (done.finishedAt - done.startedAt) / 1000,
      });

      preloaded?.onResult?.({
        questionId: Number(item.id),
        score: scored.score,
        maxScore: scored.maxScore,
        correct: scored.passed,
        durationSeconds: (done.finishedAt - done.startedAt) / 1000,
        response: `${scored.score}/${scored.maxScore}`,
      });
    },
    [item, ctx, preloaded]
  );

  // --- actions -------------------------------------------------------------

  const start = () => {
    if (!item) return;
    setAttempt(newAttempt(item));
    setSelected(null);
    setChecked(false);
    setShowSolution(false);
    setStreak(0);
    setBestStreak(0);
  };

  /** Record an answer and mark it. Shared by both answering modes. */
  const commit = (from: Attempt, given: boolean) => {
    if (!item) return;

    const entry = from.paper[from.index];
    const correct = isCorrectAnswer(entry.question, given);

    const answers = [...from.answers];
    answers[entry.index] = given;

    setAttempt({ ...from, answers });
    setSelected(given);
    setChecked(true);

    const run = correct ? streak + 1 : 0;
    setStreak(run);
    if (run > bestStreak) setBestStreak(run);

    void postH5pXapiStatement({
      objectId: `true_false:${item.id}`,
      verb: 'answered',
      ctx,
      success: correct,
      response: given ? 'true' : 'false',
    });
  };

  const pick = (given: boolean) => {
    if (!item || !attempt || attempt.finishedAt !== null || checked) return;

    if (preloaded?.instantFeedback === false) {
      setSelected(given);
      preloaded.onResult?.({
        questionId: Number(item.id),
        score: null,
        maxScore: null,
        // Relative to the row's own answer, which lets the caller recover what was picked. Never shown.
        correct: isCorrectAnswer(attempt.paper[attempt.index].question, given),
        durationSeconds: secondsSince(attempt.startedAt),
        response: given ? 'true' : 'false',
      });
    } else if (item.auto_check) {
      commit(attempt, given);
    } else {
      // Not committed yet — the learner may change their mind until Check.
      setSelected(given);
    }
  };

  const check = () => {
    if (!item || !attempt || selected === null || checked) return;

    if (item.confirm_check_dialog && !window.confirm('Check this answer? You will not be able to change it.')) {
      return;
    }

    commit(attempt, selected);
  };

  const advance = () => {
    if (!attempt) return;

    setSelected(null);
    setChecked(false);

    const next = { ...attempt, index: attempt.index + 1 };
    if (next.index >= next.paper.length) {
      finish(next);
    } else {
      setAttempt(next);
    }
  };

  const retry = () => {
    if (!item) return;
    if (item.confirm_retry_dialog && !window.confirm('Start again? Your answers will be cleared.')) return;
    start();
  };

  // --- render --------------------------------------------------------------

  const body = () => {
    if (!item) return null;

    const pool = item.questions ?? [];

    if (pool.length === 0) {
      return (
        <div className="h5p-surface p-8 text-center">
          <p className="text-sm text-[color:var(--h5p-ink-muted)]">This activity has no statements yet.</p>
        </div>
      );
    }

    // Finished.
    if (attempt && attempt.finishedAt !== null && result) {
      const message = trueFalseFeedback(result.percentage, item.feedback_bands);

      return (
        <ResultScreen
          score={result.score}
          maxScore={result.maxScore}
          percentage={result.percentage}
          passed={result.passed}
          passLabel={`Pass mark is ${item.pass_percentage}%`}
          summary={
            <>
              {result.correctCount} of {result.questionCount} correct
              {result.answeredCount < result.questionCount
                ? ` · ${result.questionCount - result.answeredCount} not answered`
                : ''}
            </>
          }
          message={message}
          facts={[
            { icon: 'gauge', label: 'Score', value: `${Math.round(result.percentage)}%` },
            ...(bestStreak >= 2
              ? [{ icon: 'zap' as const, label: 'Best run', value: `${bestStreak} in a row` }]
              : []),
          ]}
          achievements={deriveAchievements({
            percentage: result.percentage,
            passed: result.passed,
            bestStreak,
            firstTry: attemptCount <= 1,
          })}
          actions={
            <>
              {item.enable_retry ? (
                <RetryAction
                  onClick={retry}
                  label={
                    item.questions_to_ask > 0 && item.questions_to_ask < pool.length
                      ? 'Try a new set of statements'
                      : 'Try again'
                  }
                />
              ) : null}

              {item.enable_show_solution ? (
                <SecondaryAction onClick={() => setShowSolution((on) => !on)} ariaExpanded={showSolution}>
                  {showSolution ? 'Hide solution' : 'Show solution'}
                </SecondaryAction>
              ) : null}
            </>
          }
        >
          {showSolution ? <Solution attempt={attempt} /> : null}
        </ResultScreen>
      );
    }

    // In progress.
    if (attempt) {
      const entry = attempt.paper[attempt.index];
      const feedback = checked && selected !== null ? statementFeedback(entry.question, selected) : null;

      return (
        // No `h5p-surface` (border, shadow, its own rounded card) when
        // embedded -- PAL and the question bank quiz already draw ONE
        // bordered container around the whole run; a bordered, shadowed box
        // for every statement inside it would nest a card inside a card,
        // exactly the "small widget" look a full assessment layout is not
        // supposed to have. The standalone route keeps it, where this IS the
        // only surface on the page.
        <div
          className={`h5p-stage ${
            preloaded?.embedded ? 'p-4 sm:p-5' : 'h5p-surface p-5 sm:p-8'
          }`}
        >
          {/*
            An embedded caller (PAL, the question bank quiz) already draws its
            own overall "Question X of N" counter and progress bar around
            every question in its run. This activity's own counter is almost
            always "Statement 1 of 1" in that context, because a bank
            question is built as a one-item set -- a second, smaller,
            contradicting progress readout right next to the caller's real
            one. Shown only for a genuine standalone multi-statement set (not
            embedded).
          */}
          {!preloaded?.embedded && item.show_progress ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium tabular-nums text-[color:var(--h5p-ink-muted)]">
                  Statement {attempt.index + 1} of {attempt.paper.length}
                </p>
                <StreakBadge streak={streak} best={bestStreak} />
              </div>
              <ProgressRail
                value={attempt.index}
                max={attempt.paper.length}
                label="Statements answered"
                className="mt-2"
              />
            </>
          ) : null}

          {/*
            Both `mt-5` below clear whatever rendered directly above them --
            the progress block, or nothing when embedded and it is hidden.
            Margin against nothing is just dead space, which is exactly the
            "too much gap above the question" this is fixing.
          */}
          {entry.question.media_image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={entry.question.media_image}
              alt={entry.question.media_alt ?? ''}
              className={`max-h-64 w-full rounded-xl object-contain ring-1 ring-slate-200 ${
                !preloaded?.embedded && item.show_progress ? 'mt-5' : ''
              }`}
            />
          ) : null}

          <Html
            html={entry.question.question_text}
            className={`block text-lg font-semibold leading-snug text-slate-900 ${
              entry.question.media_image || (!preloaded?.embedded && item.show_progress) ? 'mt-5' : ''
            }`}
          />

          <div className="mt-5 grid grid-cols-2 gap-3" role="group" aria-label="True or false">
            {[true, false].map((value) => {
              const picked = selected === value;
              const isRight = entry.question.correct_answer === value;

              // The state classes are mutually exclusive and resolved in
              // h5p.css. What the player decides is WHICH state this is.
              const state = checked
                ? isRight
                  ? 'is-correct'
                  : picked
                    ? 'is-wrong'
                    : 'is-dimmed'
                : picked
                  ? 'is-picked'
                  : '';

              return (
                <button
                  key={String(value)}
                  type="button"
                  onClick={() => pick(value)}
                  disabled={checked}
                  aria-pressed={picked}
                  className={`h5p-option h5p-tappable h5p-focusable h5p-target items-center justify-center py-5 text-base font-semibold ${state}`}
                >
                  {/* Marked by an icon as well as by colour — colour alone is
                      not an accessible signal. */}
                  {checked && isRight ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                  {checked && picked && !isRight ? <X className="h-4 w-4" aria-hidden="true" /> : null}
                  {value ? 'True' : 'False'}
                </button>
              );
            })}
          </div>

          {!checked && item.enable_check_button && !item.auto_check && preloaded?.instantFeedback !== false ? (
            <PrimaryAction onClick={check} disabled={selected === null} className="mt-4">
              Check
            </PrimaryAction>
          ) : null}

          {feedback ? (
            <div className="mt-5">
              <Verdict
                correct={feedback.correct}
                message={feedback.message || encouragement(feedback.correct, attempt.index)}
              />

              <PrimaryAction onClick={advance} className="mt-4" autoFocus>
                {attempt.index + 1 >= attempt.paper.length ? 'See your result' : 'Next statement'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </PrimaryAction>
            </div>
          ) : null}
        </div>
      );
    }

    // Start screen.
    const asked = item.questions_to_ask > 0 ? Math.min(item.questions_to_ask, pool.length) : pool.length;

    return (
      <StartScreen
        title={item.title}
        description={item.task_description}
        facts={[
          {
            icon: 'target',
            label: 'Statements',
            value: asked < pool.length ? `${asked} of ${pool.length}` : String(asked),
          },
          { icon: 'gauge', label: 'Pass mark', value: `${item.pass_percentage}%` },
        ]}
        onStart={start}
      />
    );
  };

  // The standalone content route reads best at a constrained, article-like
  // width. An embedded caller (PAL, the question bank quiz) has already
  // chosen its own width -- a full assessment layout, in PAL's case -- and
  // capping this player to `max-w-2xl` inside it would put a small centred
  // box back in the middle of a page that caller deliberately made wide.
  return (
    <div className={preloaded?.embedded ? '' : 'p-4 sm:p-6'}>
      <div className={preloaded?.embedded ? '' : 'mx-auto'}>
        {preloaded?.embedded ? null : (
        <H5pPageHeader
          title={item?.title || 'True or false'}
          description={item?.description || undefined}
          ctx={ctx}
          backHref={`/h5p/h5p_true_false?${contextQuery}`}
        />
        )}

        {!hasH5pContext(ctx) ? (
          <MissingContextNotice />
        ) : loading ? (
          <PlayerSkeleton lines={2} label="Loading activity" />
        ) : error ? (
          <InlineBanner kind="error" message={error} />
        ) : (
          body()
        )}
      </div>
    </div>
  );
}

/**
 * The solution list, in the order this attempt asked them.
 *
 * Only the statements that were DRAWN appear. Showing the whole pool would
 * hand a learner the answers to questions they have not been asked yet, which
 * on a pool type is the difference between a solution and an answer key.
 */
function Solution({ attempt }: { attempt: Attempt }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="text-sm font-semibold text-slate-900">Solution</h2>

      <ol className="mt-3 space-y-3">
        {attempt.paper.map((entry) => {
          const given = attempt.answers[entry.index] ?? null;
          const correct = isCorrectAnswer(entry.question, given);

          return (
            <li key={entry.question.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0 text-xs font-semibold tabular-nums text-slate-400">
                  {entry.index + 1}
                </span>
                <Html
                  html={entry.question.question_text}
                  className="min-w-0 flex-1 text-sm font-medium text-slate-900"
                />
              </div>

              <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-700">
                <Check className="h-3.5 w-3.5 shrink-0" />
                {entry.question.correct_answer ? 'True' : 'False'}
              </p>

              {given !== null && !correct ? (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-red-600">
                  <X className="h-3.5 w-3.5 shrink-0" />
                  You answered {given ? 'true' : 'false'}
                </p>
              ) : null}

              {given === null ? <p className="mt-1 text-xs text-slate-500">You did not answer this one.</p> : null}

              {entry.question.explanation ? (
                <p className="mt-2 text-xs text-slate-600">{entry.question.explanation}</p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * The player as a component, for a caller that already holds the row.
 *
 * The Suspense boundary stays, because the body still calls `useSearchParams`
 * even when it does not read it -- hooks cannot be conditional, and an
 * unwrapped `useSearchParams` opts the whole embedding route into client-side
 * rendering.
 */
export function TrueFalsePlayer({ item, ctx, embedded, onResult, instantFeedback }: PreloadedTrueFalse) {
  // Memoised, because this object is the load effect's dependency. Passing a
  // fresh one each render re-ran that effect on every render, and its cleanup
  // then cancelled the setup the previous run had just scheduled.
  const preloaded = useMemo(
    () => ({ item, ctx, embedded, onResult, instantFeedback }),
    [item, ctx, embedded, onResult, instantFeedback]
  );

  return (
    <Suspense fallback={<PlayerSkeleton lines={2} label="Loading activity" />}>
      <TrueFalsePlayerContent preloaded={preloaded} />
    </Suspense>
  );
}

export default function TrueFalsePlayerPage() {
  return (
    <Suspense fallback={<PlayerSkeleton lines={2} label="Loading activity" />}>
      <TrueFalsePlayerContent />
    </Suspense>
  );
}
