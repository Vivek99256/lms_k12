'use client';

import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { SourceBadge } from '@/app/documents/_components/curriculum-source-badge';
import { STATUS_LABEL, recordStatus, type Decision, type RecordStatus, type SourceType } from '@/lib/documents/curriculum-data';

/** Passed to every tab: what the reviewer can do, all of it saved on the server as review state, not stored yet. */
export interface ReviewActions {
  busy: boolean;
  decide: (keys: string[], decision: 'approved' | 'rejected' | 'pending') => void;
  edit: (key: string, fields: Record<string, string | number | null>) => void;
  openPage: (page: number | null) => void;
  /** Removes a record the reviewer added by hand; any other record is rejected instead. */
  remove?: (key: string) => void;
  readOnly: boolean;
}

const MANUAL_KEY = /^(cg:MG-|comp:MC-|lo:man:|theme:man:)/;

const PILL: Record<string, string> = {
  extracted: 'bg-slate-100 text-slate-700',
  needs_review: 'bg-amber-50 text-amber-800',
  ai_needs_review: 'bg-fuchsia-50 text-fuchsia-800',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-700',
  explicitly_mapped: 'bg-emerald-50 text-emerald-700',
  derived_needs_review: 'bg-amber-50 text-amber-800',
  manually_mapped: 'bg-indigo-50 text-indigo-700',
  unmapped: 'bg-slate-100 text-slate-600',
};

export function StatusPill({ status }: { status: string }) {
  return <span className={`inline-flex whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${PILL[status] ?? PILL.extracted}`}>{STATUS_LABEL[status] ?? status}</span>;
}

export function RecordPill({ r }: { r: { decision: Decision; review_status: RecordStatus; edited?: boolean; source_type?: SourceType; derivation_rule?: string | null } }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {r.source_type && <SourceBadge type={r.source_type} rule={r.derivation_rule} pending={r.decision === null && r.review_status === 'needs_review'} />}
      <StatusPill status={recordStatus(r)} />
      {r.edited && <span className="text-[11px] text-indigo-700">edited</span>}
    </span>
  );
}

export function PageLink({ page, actions }: { page: number | null; actions: ReviewActions }) {
  if (page === null) return <span className="text-slate-400">–</span>;
  return (
    <button
      type="button"
      onClick={() => actions.openPage(page)}
      className="rounded px-1 tabular-nums text-indigo-700 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
      aria-label={`Open page ${page} of the PDF`}
    >
      {page}
    </button>
  );
}

export function DecisionButtons({
  keys,
  decision,
  actions,
  flagged,
}: {
  keys: string[];
  decision: Decision;
  actions: ReviewActions;
  flagged?: boolean;
}) {
  if (actions.readOnly) return null;
  // An approved, unchanged record has nothing left to decide: its buttons return only when an edit sends it back for review.
  const manual = Boolean(actions.remove) && keys.length === 1 && MANUAL_KEY.test(keys[0]);
  if (decision === 'approved') {
    return manual ? <Button size="sm" variant="outline" disabled={actions.busy} onClick={() => actions.remove?.(keys[0])}>Remove</Button> : <span className="text-xs text-slate-500">Approved</span>;
  }
  return (
    <div className="flex gap-1">
      <Button size="sm" variant="outline" disabled={actions.busy} onClick={() => actions.decide(keys, 'approved')} title={flagged ? 'This record was flagged; check it before approving' : undefined}>
        <Check className="size-3.5" /> Approve
      </Button>
      <Button size="sm" variant={decision === 'rejected' ? 'destructive' : 'outline'} disabled={actions.busy} onClick={() => actions.decide(keys, decision === 'rejected' ? 'pending' : 'rejected')} aria-pressed={decision === 'rejected'}>
        <X className="size-3.5" /> Reject
      </Button>
      {actions.remove && keys.length === 1 && MANUAL_KEY.test(keys[0]) && (
        <Button size="sm" variant="outline" disabled={actions.busy} onClick={() => actions.remove?.(keys[0])}>Remove</Button>
      )}
    </div>
  );
}

/** Text with an Edit button; saving sends the new wording as a review edit (the PDF's own text stays as evidence). */
export function EditableText({
  value,
  field,
  recordKey,
  actions,
  multiline = true,
}: {
  value: string;
  field: string;
  recordKey: string;
  actions: ReviewActions;
  multiline?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  if (!editing) {
    return (
      <div className="flex items-start gap-1">
        <span className="min-w-0 flex-1">{value}</span>
        {!actions.readOnly && (
          <button
            type="button"
            aria-label="Edit"
            className="shrink-0 rounded p-1 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
            onClick={() => {
              setDraft(value);
              setEditing(true);
            }}
          >
            <Pencil className="size-3.5" />
          </button>
        )}
      </div>
    );
  }
  const save = () => {
    if (draft.trim() !== '' && draft.trim() !== value) actions.edit(recordKey, { [field]: draft.trim() });
    setEditing(false);
  };
  return (
    <div className="space-y-1">
      {multiline ? (
        <textarea className="w-full rounded border border-slate-300 px-2 py-1 text-sm" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Edited text" />
      ) : (
        <input className="w-full rounded border border-slate-300 px-2 py-1 text-sm" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Edited text" />
      )}
      <div className="flex gap-1">
        <Button size="sm" onClick={save} disabled={actions.busy || draft.trim() === ''}>Save</Button>
        <Button size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
      </div>
    </div>
  );
}
