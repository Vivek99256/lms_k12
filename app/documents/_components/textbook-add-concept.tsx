'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

const FIELD =
  'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50';

export interface NewConceptFields {
  name: string;
  description: string;
  definition: string;
  evidence: string;
}

/**
 * Adds a concept by hand to a topic. Needed when the textbook text of a topic is too thin for a concept to be derived, so a topic
 * is never stuck without one. The new concept starts unapproved and is then edited and approved like any other.
 */
export function TextbookAddConcept({
  topicName,
  empty,
  disabledReason,
  onAdd,
}: {
  topicName: string;
  /** True when the topic has no concept at all (the form opens by itself). */
  empty: boolean;
  /** Why adding is unavailable right now (for example unsaved edits), or null. */
  disabledReason: string | null;
  onAdd: (fields: NewConceptFields) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<NewConceptFields>({ name: '', description: '', definition: '', evidence: '' });
  const set = (k: keyof NewConceptFields, v: string) => setFields((f) => ({ ...f, [k]: v }));

  async function submit() {
    if (fields.name.trim() === '') return;
    setBusy(true);
    const ok = await onAdd(fields);
    setBusy(false);
    if (ok) {
      setFields({ name: '', description: '', definition: '', evidence: '' });
      setOpen(false);
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={disabledReason !== null} onClick={() => setOpen(true)}>
          <Plus className="size-4" aria-hidden="true" /> Add concept
        </Button>
        {disabledReason && <span className="text-[11px] text-slate-500">{disabledReason}</span>}
      </div>
    );
  }
  return (
    <fieldset className="space-y-2 rounded border border-indigo-200 bg-indigo-50/40 p-3" aria-label={`Add a concept to ${topicName}`}>
      <legend className="px-1 text-xs font-semibold text-slate-900">
        {empty ? 'This topic has no concept yet. Add one' : 'Add a concept'}
      </legend>
      <label className="block text-[11px] font-medium text-slate-700">
        Concept name
        <input className={`${FIELD} mt-1`} maxLength={191} value={fields.name} onChange={(e) => set('name', e.target.value)} disabled={busy} />
      </label>
      <label className="block text-[11px] font-medium text-slate-700">
        Description (optional)
        <textarea className={`${FIELD} mt-1`} rows={2} maxLength={4000} value={fields.description} onChange={(e) => set('description', e.target.value)} disabled={busy} />
      </label>
      <label className="block text-[11px] font-medium text-slate-700">
        Definition (optional)
        <textarea className={`${FIELD} mt-1`} rows={2} maxLength={4000} value={fields.definition} onChange={(e) => set('definition', e.target.value)} disabled={busy} />
      </label>
      <label className="block text-[11px] font-medium text-slate-700">
        Quote from the textbook (optional; the topic heading is used if left empty)
        <textarea className={`${FIELD} mt-1`} rows={2} maxLength={4000} value={fields.evidence} onChange={(e) => set('evidence', e.target.value)} disabled={busy} />
      </label>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || fields.name.trim() === '' || disabledReason !== null} onClick={() => void submit()}>
          {busy ? <Spinner size="sm" /> : <Plus className="size-4" aria-hidden="true" />} Add concept
        </Button>
        {!empty && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </Button>
        )}
        {disabledReason && <span className="self-center text-[11px] text-slate-500">{disabledReason}</span>}
      </div>
    </fieldset>
  );
}
