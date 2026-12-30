'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

const FIELD =
  'w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-50';

export interface NewTopicFields {
  name: string;
  page: string;
  evidence: string;
}

/**
 * Adds a topic by hand to a chapter, for a heading the reader missed. The topic starts unapproved and nothing stored changes
 * until a teacher approves it.
 */
export function TextbookAddTopic({
  chapterName,
  disabledReason,
  onAdd,
}: {
  chapterName: string;
  disabledReason: string | null;
  onAdd: (fields: NewTopicFields) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<NewTopicFields>({ name: '', page: '', evidence: '' });
  const set = (k: keyof NewTopicFields, v: string) => setFields((f) => ({ ...f, [k]: v }));

  async function submit() {
    if (fields.name.trim() === '') return;
    setBusy(true);
    const ok = await onAdd(fields);
    setBusy(false);
    if (ok) {
      setFields({ name: '', page: '', evidence: '' });
      setOpen(false);
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" disabled={disabledReason !== null} onClick={() => setOpen(true)}>
          <Plus className="size-4" aria-hidden="true" /> Add topic
        </Button>
        {disabledReason && <span className="text-[11px] text-slate-500">{disabledReason}</span>}
      </div>
    );
  }
  return (
    <fieldset className="space-y-2 rounded border border-indigo-200 bg-indigo-50/40 p-3" aria-label={`Add a topic to ${chapterName}`}>
      <legend className="px-1 text-xs font-semibold text-slate-900">Add a topic</legend>
      <label className="block text-[11px] font-medium text-slate-700">
        Topic name, as printed in the textbook
        <input className={`${FIELD} mt-1`} maxLength={245} value={fields.name} onChange={(e) => set('name', e.target.value)} disabled={busy} />
      </label>
      <label className="block text-[11px] font-medium text-slate-700">
        Page (optional)
        <input className={`${FIELD} mt-1`} inputMode="numeric" maxLength={4} value={fields.page} onChange={(e) => set('page', e.target.value.replace(/\D/g, ''))} disabled={busy} />
      </label>
      <label className="block text-[11px] font-medium text-slate-700">
        Quote from the textbook (optional; the topic name is used if left empty)
        <textarea className={`${FIELD} mt-1`} rows={2} maxLength={4000} value={fields.evidence} onChange={(e) => set('evidence', e.target.value)} disabled={busy} />
      </label>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || fields.name.trim() === '' || disabledReason !== null} onClick={() => void submit()}>
          {busy ? <Spinner size="sm" /> : <Plus className="size-4" aria-hidden="true" />} Add topic
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </fieldset>
  );
}
