'use client';

import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { Check } from 'lucide-react';

/**
 * A numbered hotspot on the picture. One component for the student player and the teacher's studio, so a marker never
 * looks different to the person who placed it. State is carried by classes (h5p.css resolves the colours):
 *   pulsing  attention ring until the hotspot has been read
 *   active   the one whose popup is open
 *   done     requirements met: green, with a check badge
 */
export function ScenarioMarker({
  number,
  label,
  position,
  active,
  done,
  pulsing,
  editing,
  unconfirmed,
  onClick,
  onPointerDown,
  onKeyDown,
  buttonRef,
}: {
  number: number;
  /** Accessible name, never just the number. */
  label: string;
  position: Pick<CSSProperties, 'left' | 'top'>;
  active?: boolean;
  done?: boolean;
  pulsing?: boolean;
  /** Studio: draggable. */
  editing?: boolean;
  /** Studio: position converted from legacy pixels and not yet confirmed. */
  unconfirmed?: boolean;
  onClick?: () => void;
  onPointerDown?: (event: PointerEvent<HTMLButtonElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  buttonRef?: (node: HTMLButtonElement | null) => void;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={`${label}${done ? ', completed' : ''}`}
      aria-pressed={active ? true : undefined}
      aria-expanded={editing ? undefined : Boolean(active)}
      title={label}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      style={{ left: position.left, top: position.top }}
      className={`h5p-sc-marker h5p-target ${active ? 'is-active' : ''} ${done ? 'is-done' : ''} ${
        pulsing && !done && !active ? 'is-pulsing' : ''
      } ${editing ? 'is-editing' : ''} ${unconfirmed ? 'is-unconfirmed' : ''}`}
    >
      <span aria-hidden="true">{number}</span>
      {done ? (
        <span className="h5p-sc-marker__check" aria-hidden="true">
          <Check className="h-2.5 w-2.5" strokeWidth={4} />
        </span>
      ) : null}
    </button>
  );
}
