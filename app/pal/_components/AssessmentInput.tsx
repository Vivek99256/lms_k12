'use client';

/**
 * A question answered without its key: the server says what to ask for (`LearnerPaper`) and marks what comes back.
 * Used where the H5P players cannot be, because they need the correct answers in the browser to run.
 */

import { useState } from 'react';
import type { QuestionResult } from '@/components/h5p/players/types';
import { Textarea } from '@/components/ui/textarea';
import { sanitizeHtml } from '@/lib/security/sanitize-html';
import { composedStem } from '@/lib/h5p/question-bank-h5p-map';
import type { LearnerInput, PalExamQuestion } from '@/lib/pal/exam-answers';

const FIELD = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-indigo-500';

export function AssessmentInput({
  question,
  input,
  onResult,
}: {
  question: PalExamQuestion;
  input: LearnerInput;
  onResult: (result: QuestionResult | null) => void;
}) {
  const [choice, setChoice] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [marked, setMarked] = useState<number[]>([]);

  const report = (response: string, extra: Partial<QuestionResult> = {}) =>
    onResult(
      response.trim() === ''
        ? null
        : {
            questionId: Number(question.questionId),
            score: null,
            maxScore: null,
            correct: null,
            durationSeconds: 0,
            response,
            ...extra,
          }
    );

  const setValue = (key: string, value: string) => {
    const next = { ...values, [key]: value };
    setValues(next);
    if (input.kind === 'blanks') {
      const answers = Array.from({ length: input.count }, (_, i) => next[String(i)] ?? '');
      report(answers.some((a) => a.trim() !== '') ? answers.join(', ') : '', { answers });
    } else if (input.kind === 'pairs') {
      const answers = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== ''));
      report(
        Object.entries(answers)
          .map(([left, right]) => `${left} - ${right}`)
          .join('; '),
        { answers }
      );
    }
  };

  const radios = (options: Array<{ id: string; label: string }>, onPick: (id: string) => void) => (
    <div className="space-y-2">
      {options.map((option) => (
        <label
          key={option.id}
          className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 px-4 py-3 text-sm has-[:checked]:border-indigo-400 has-[:checked]:bg-indigo-50"
        >
          <input
            type="radio"
            name={`question-${question.questionId}`}
            checked={choice === option.id}
            onChange={() => {
              setChoice(option.id);
              onPick(option.id);
            }}
            className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
          />
          <span
            className="min-w-0 flex-1 [&_img]:max-w-full"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(option.label) }}
          />
        </label>
      ))}
    </div>
  );

  return (
    <div className="space-y-3">
      <div
        className="whitespace-pre-line text-base font-medium text-slate-900 [&_img]:max-w-full"
        dangerouslySetInnerHTML={{
          __html: sanitizeHtml(
            // Assertion and reason are stored beside the stem; without them there is nothing to judge.
            composedStem({ id: Number(question.questionId), question: question.questionText, assertion: question.assertion, reason: question.reason })
          ),
        }}
      />

      {input.kind === 'choice' &&
        radios(
          question.options.map((option) => ({ id: option.id, label: option.answer })),
          (id) => report(id, { choiceIds: [Number(id)] })
        )}

      {input.kind === 'boolean' &&
        radios(
          [
            { id: 'True', label: 'True' },
            { id: 'False', label: 'False' },
          ],
          (id) => report(id)
        )}

      {input.kind === 'text' && (
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input
            type="text"
            aria-label="Your answer"
            className={`${FIELD} w-full max-w-sm`}
            onChange={(event) => report(event.target.value, { answers: [event.target.value] })}
          />
          {input.unit}
        </label>
      )}

      {input.kind === 'longtext' && (
        <Textarea aria-label="Your answer" rows={5} onChange={(event) => report(event.target.value)} />
      )}

      {input.kind === 'blanks' && (
        <>
          {input.bank.length > 0 && <p className="text-xs text-slate-500">Words to use: {input.bank.join(', ')}</p>}
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: input.count }, (_, i) => (
              <input
                key={i}
                type="text"
                aria-label={`Blank ${i + 1}`}
                placeholder={`Blank ${i + 1}`}
                className={`${FIELD} w-44`}
                onChange={(event) => setValue(String(i), event.target.value)}
              />
            ))}
          </div>
        </>
      )}

      {input.kind === 'pairs' && (
        <div className="space-y-2">
          {input.lefts.map((left) => (
            <label key={left} className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <span>{left}</span>
              <select
                className={`${FIELD} sm:w-72`}
                value={values[left] ?? ''}
                onChange={(event) => setValue(left, event.target.value)}
              >
                <option value="">Choose a match</option>
                {input.rights.map((right) => (
                  <option key={right} value={right}>
                    {right}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}

      {input.kind === 'words' && (
        <div className="flex flex-wrap gap-1.5">
          {input.words.map((word, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={marked.includes(i)}
              className="rounded-md border border-slate-200 px-1.5 py-0.5 text-sm focus-visible:ring-2 focus-visible:ring-indigo-500 aria-pressed:border-indigo-500 aria-pressed:bg-indigo-100"
              onClick={() => {
                const next = marked.includes(i) ? marked.filter((m) => m !== i) : [...marked, i].sort((a, b) => a - b);
                setMarked(next);
                const answers = next.map((m) => input.words[m].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
                report(answers.join(', '), { answers });
              }}
            >
              {word}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
