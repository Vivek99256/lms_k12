'use client';

import { useId, useMemo, useState } from 'react';
import type { MatchPair } from '@/lib/h5p/question-bank-h5p-map';
import { plainText } from '@/lib/h5p/true-false';
import type { PlayerProps } from './types';

/**
 * Match the following as a test question: choose the partner of each item.
 *
 * The memory game cannot be used to assess, because it only ends once every pair has been matched, so every
 * finished attempt is "right". This records what was chosen; the server marks it from the stored pairs.
 */
export function MatchPairsPlayer({ question, pairs, onResult }: PlayerProps & { pairs: MatchPair[] }) {
  const baseId = useId();
  const [chosen, setChosen] = useState<Record<string, string>>({});
  // A stable order that does not follow the left column.
  const choices = useMemo(
    () => Array.from(new Set(pairs.map((pair) => pair.right))).sort((a, b) => a.localeCompare(b)),
    [pairs]
  );

  const choose = (left: string, right: string) => {
    const next = { ...chosen, [left]: right };
    setChosen(next);
    if (pairs.some((pair) => !next[pair.left])) return;

    const score = pairs.filter((pair) => next[pair.left] === pair.right).length;
    onResult?.({
      questionId: Number(question.id),
      score,
      maxScore: pairs.length,
      correct: score === pairs.length,
      durationSeconds: 0,
      response: pairs.map((pair) => `${pair.left} - ${next[pair.left]}`).join('; '),
      answers: next,
    });
  };

  return (
    <fieldset className="space-y-3">
      <legend className="whitespace-pre-line text-sm font-medium">{plainText(question.question)}</legend>
      {pairs.map((pair, index) => (
        <div key={pair.left} className="flex flex-wrap items-center gap-3">
          <label htmlFor={`${baseId}-${index}`} className="min-w-48 flex-1 text-sm">
            {pair.left}
          </label>
          <select
            id={`${baseId}-${index}`}
            value={chosen[pair.left] ?? ''}
            onChange={(event) => choose(pair.left, event.target.value)}
            className="min-w-56 rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="" disabled>
              Choose a match
            </option>
            {choices.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        </div>
      ))}
    </fieldset>
  );
}
