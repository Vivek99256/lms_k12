'use client';

import { useMemo, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { parseInteractionOptions } from '../../data/h5p';
import { parsePairOptions, parseTextList, splitSentence } from '@/lib/h5p/interactive-video-kinds';
import type { PlayerInteraction } from './types';

/**
 * The answer areas of the three typed-answer question kinds. Each one is
 * controlled by a JSON array in a string (see lib/h5p/interactive-video-kinds)
 * so the player's selection state, the server call and the review all treat
 * every kind the same way.
 */

export interface BodyProps {
  interaction: PlayerInteraction;
  /** The current answer, a JSON array in a string, or null before anything was entered. */
  value: string | null;
  /** Answered, being checked, or leaving: nothing can change. */
  locked: boolean;
  answered: boolean;
  /** Per blank / pair, once answered. */
  details: boolean[];
  onChange: (value: string) => void;
  /** Enter in the last field submits when the answer is complete. */
  onEnter?: () => void;
}

function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function listOf(value: string | null, length: number): string[] {
  const parsed = parseTextList(value) ?? [];
  return Array.from({ length }, (_unused, index) => parsed[index] ?? '');
}

const markClass = (answered: boolean, details: boolean[], index: number) =>
  answered ? (details[index] ? 'is-correct' : 'is-wrong') : '';

/* ---------------------------------------------------------------- fill in the blanks */

export function FillBlanksBody({ interaction, value, locked, answered, details, onChange, onEnter }: BodyProps) {
  const parts = splitSentence(interaction.question);
  const blanks = parts.length - 1;
  const values = listOf(value, blanks);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  return (
    <p className="h5p-iv-sentence">
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {index < blanks ? (
            <span className="h5p-iv-blankwrap">
              <input
                ref={(node) => {
                  inputs.current[index] = node;
                }}
                type="text"
                value={values[index]}
                readOnly={locked}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-label={`Blank ${index + 1} of ${blanks}`}
                size={Math.max(7, values[index].length + 1)}
                maxLength={80}
                onChange={(event) => onChange(JSON.stringify(values.map((v, i) => (i === index ? event.target.value : v))))}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  if (index < blanks - 1) inputs.current[index + 1]?.focus();
                  else onEnter?.();
                }}
                className={`h5p-iv-blank-input h5p-focusable ${markClass(answered, details, index)}`}
              />
              {answered ? (
                <span className="h5p-iv-blank-mark" aria-hidden="true">
                  {details[index] ? <Check className="h5p-iv-check h-3 w-3" strokeWidth={3} /> : <X className="h-3 w-3" strokeWidth={3} />}
                </span>
              ) : null}
            </span>
          ) : null}
        </span>
      ))}
    </p>
  );
}

/* ---------------------------------------------------------------- drag the words */

export function DragWordsBody({ interaction, value, locked, answered, details, onChange }: BodyProps) {
  const parts = splitSentence(interaction.question);
  const blanks = parts.length - 1;
  const bank = useMemo(() => shuffled(parseInteractionOptions({ interaction_type: 'drag_words', options: interaction.options })), [interaction.options]);
  const labelOf = (key: string) => bank.find((item) => item.key === key)?.label ?? '';
  const placed = listOf(value, blanks);
  const used = new Set(placed.filter(Boolean));

  // Tap-to-place: choose a word, then a blank. Dragging does the same in one move, for mouse and touch alike.
  const [armed, setArmed] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ key: string; x: number; y: number } | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const gesture = useRef<{ key: string; startX: number; startY: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const place = (key: string, blank: number) => {
    if (locked) return;
    onChange(JSON.stringify(placed.map((current, index) => (index === blank ? key : current === key ? '' : current))));
    setArmed(null);
  };
  const blankAt = (x: number, y: number): number | null => {
    const hit = document.elementsFromPoint(x, y).find((el) => el instanceof HTMLElement && el.dataset.blank !== undefined);
    return hit instanceof HTMLElement ? Number(hit.dataset.blank) : null;
  };

  return (
    <div>
      <p className="h5p-iv-sentence">
        {parts.map((part, index) => {
          const key = placed[index];
          return (
            <span key={index}>
              {part}
              {index < blanks ? (
                <button
                  type="button"
                  data-blank={index}
                  disabled={locked && !answered}
                  aria-label={key ? `Blank ${index + 1}: ${labelOf(key)}. Remove` : `Blank ${index + 1}, empty`}
                  onClick={() => {
                    if (locked) return;
                    if (armed) place(armed, index);
                    else if (key) onChange(JSON.stringify(placed.map((current, i) => (i === index ? '' : current))));
                  }}
                  className={`h5p-iv-dropzone h5p-focusable ${key ? 'is-filled' : ''} ${over === index ? 'is-over' : ''} ${
                    armed && !key ? 'is-ready' : ''
                  } ${markClass(answered, details, index)}`}
                >
                  {key ? labelOf(key) : ' '}
                </button>
              ) : null}
            </span>
          );
        })}
      </p>

      <div className="h5p-iv-bank" role="group" aria-label="Word bank">
        {bank.map((item) => {
          const isUsed = used.has(item.key);
          return (
            <button
              key={item.key}
              type="button"
              disabled={locked || isUsed}
              aria-pressed={armed === item.key}
              onClick={() => {
                if (suppressClick.current) {
                  suppressClick.current = false;
                  return;
                }
                const next = placed.indexOf('');
                // With nothing armed, a single tap fills the first empty blank.
                if (armed === item.key) setArmed(null);
                else if (armed === null && next >= 0 && blanks === 1) place(item.key, next);
                else setArmed(item.key);
              }}
              onPointerDown={(event) => {
                if (locked || isUsed) return;
                // A drag that ended off the chip may never deliver its click; do not let that swallow the next tap.
                suppressClick.current = false;
                gesture.current = { key: item.key, startX: event.clientX, startY: event.clientY, moved: false };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const g = gesture.current;
                if (!g) return;
                if (!g.moved && Math.hypot(event.clientX - g.startX, event.clientY - g.startY) > 6) g.moved = true;
                if (g.moved) {
                  setDrag({ key: g.key, x: event.clientX, y: event.clientY });
                  setOver(blankAt(event.clientX, event.clientY));
                }
              }}
              onPointerUp={(event) => {
                const g = gesture.current;
                gesture.current = null;
                if (!g?.moved) return;
                suppressClick.current = true;
                const target = blankAt(event.clientX, event.clientY);
                if (target !== null) place(g.key, target);
                setDrag(null);
                setOver(null);
              }}
              onPointerCancel={() => {
                gesture.current = null;
                setDrag(null);
                setOver(null);
              }}
              className={`h5p-iv-chip h5p-focusable ${armed === item.key ? 'is-armed' : ''} ${isUsed ? 'is-used' : ''} ${
                drag?.key === item.key ? 'is-dragging' : ''
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {drag ? (
        <span className="h5p-iv-ghost" aria-hidden="true" style={{ left: drag.x, top: drag.y }}>
          {labelOf(drag.key)}
        </span>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- match pairs */

const PAIR_TONES = ['a', 'b', 'c', 'd'] as const;

export function MatchPairsBody({ interaction, value, locked, answered, details, onChange }: BodyProps) {
  const { left, right } = useMemo(() => parsePairOptions(interaction.options), [interaction.options]);
  const order = useMemo(() => shuffled(right), [right]);
  const matches = listOf(value, left.length);
  const [armed, setArmed] = useState<number | null>(null);

  const assign = (leftIndex: number, rightKey: string) => {
    onChange(JSON.stringify(matches.map((current, index) => (index === leftIndex ? rightKey : current === rightKey ? '' : current))));
    setArmed(null);
  };
  const pairOfRight = (rightKey: string) => matches.indexOf(rightKey);

  return (
    <div className="h5p-iv-pairs">
      <div className="h5p-iv-pairs__col" role="group" aria-label="Terms">
        {left.map((item, index) => {
          const matched = matches[index] !== '';
          return (
            <button
              key={item.key}
              type="button"
              disabled={locked}
              aria-pressed={armed === index}
              onClick={() => {
                if (armed === index) setArmed(null);
                else {
                  if (matched) onChange(JSON.stringify(matches.map((current, i) => (i === index ? '' : current))));
                  setArmed(index);
                }
              }}
              className={`h5p-iv-pairitem h5p-focusable ${armed === index ? 'is-armed' : ''} ${
                matched ? `is-matched h5p-iv-pair--${PAIR_TONES[index % 4]}` : ''
              } ${markClass(answered, details, index)}`}
            >
              <span className="h5p-iv-pairitem__tag" aria-hidden="true">
                {index + 1}
              </span>
              <span className="min-w-0 break-words">{item.label}</span>
            </button>
          );
        })}
      </div>
      <div className="h5p-iv-pairs__col" role="group" aria-label="Matches">
        {order.map((item) => {
          const owner = pairOfRight(item.key);
          return (
            <button
              key={item.key}
              type="button"
              disabled={locked}
              onClick={() => {
                const target = armed ?? matches.findIndex((current) => current === '');
                if (target >= 0) assign(target, item.key);
              }}
              className={`h5p-iv-pairitem h5p-focusable ${owner >= 0 ? `is-matched h5p-iv-pair--${PAIR_TONES[owner % 4]}` : ''} ${
                armed !== null && owner < 0 ? 'is-ready' : ''
              } ${owner >= 0 ? markClass(answered, details, owner) : ''}`}
            >
              {owner >= 0 ? (
                <span className="h5p-iv-pairitem__tag" aria-hidden="true">
                  {owner + 1}
                </span>
              ) : null}
              <span className="min-w-0 break-words">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
