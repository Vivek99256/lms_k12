'use client';

import { useEffect, useRef } from 'react';

import { Button } from '@/components/ui/button';

/** Row selection shared by the review tabs. Selecting only marks rows; it never approves, rejects or stores anything. */
export interface Selection {
  selected: Set<string>;
  toggle: (key: string) => void;
  /** Select (on) or deselect (off) exactly these keys; other selections are untouched. */
  setMany: (keys: string[], on: boolean) => void;
  /** Deselect exactly these keys (one tab's records); other tabs keep their selection. */
  clearKeys: (keys: string[]) => void;
  /** Deselect everything, in every tab. */
  clearAll: () => void;
}

/**
 * Header checkbox for the rows a tab currently shows (after its filters): checked when all are selected, indeterminate when
 * some are, unchecked when none. One click selects them all; another click deselects them.
 */
export function SelectAllCheckbox({ keys, selection, label }: { keys: string[]; selection: Selection; label: string }) {
  // `keys` are only the records still waiting for a decision (pending or changed since approval): approved, unchanged ones are left alone.
  const ref = useRef<HTMLInputElement>(null);
  const picked = keys.filter((k) => selection.selected.has(k)).length;
  const all = keys.length > 0 && picked === keys.length;
  const some = picked > 0 && !all;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = some;
  }, [some]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      aria-checked={some ? 'mixed' : all}
      checked={all}
      disabled={keys.length === 0}
      onChange={() => selection.setMany(keys, !all)}
    />
  );
}

/**
 * Selected count for one tab, with its own Clear selection. `own` is every record of this tab's kind (selected rows hidden by a
 * filter still count and stay selected); `shown` is what the tab shows now. Other tabs' selections are not touched.
 */
export function SelectionBar({ own, shown, selection, noun }: { own: string[]; shown: string[]; selection: Selection; noun: string }) {
  const inTab = own.filter((k) => selection.selected.has(k)).length;
  const inView = shown.filter((k) => selection.selected.has(k)).length;
  const total = selection.selected.size;
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600" role="status" aria-live="polite">
      <span><b className="tabular-nums text-slate-900">{inView}</b> of {shown.length} {noun} selected{inTab > inView ? ` (${inTab - inView} more hidden by the filters)` : ''}</span>
      <span className="text-slate-500">· <b className="tabular-nums text-slate-900">{total}</b> selected across all tabs</span>
      <Button size="sm" variant="outline" disabled={inTab === 0} onClick={() => selection.clearKeys(own)}>Clear selection</Button>
      <span className="text-slate-500">Selecting does not approve, reject or store anything. Use Approve selected or Reject selected.</span>
    </div>
  );
}
