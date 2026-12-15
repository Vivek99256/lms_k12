'use client';

/**
 * What the Admission / Transport / Inventory Action Agent has done, and what it has left for a person.
 *
 * Read straight from the action ledger the backend keeps (`ai_audit_logs`, one line per action and one more per decision):
 *   - COMPLETED         the agent did it itself (a work item queued to the person responsible, a drafted message). It
 *                       touches no official record and sends nothing.
 *   - PENDING APPROVAL  prepared in full but NOT done. Only an administrator can approve or reject it, here.
 *   - APPROVED/REJECTED the decision, who made it and when.
 *
 * Nothing here is a default: with no ledger line yet it says so. Approving releases the item to the named role; the agents
 * still do not change an official record.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ClipboardCheck, Loader2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';

import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';
import {
  decidePipelineAction,
  getPipelineActions,
  type LedgerAction,
  type LedgerActions,
  type PipelineModule,
} from '@/lib/ai-pipeline/module-agent-pipeline-client';

type Filter = 'all' | LedgerAction['status'];

const STATUS: Record<LedgerAction['status'], { label: string; cls: string }> = {
  completed: { label: 'Completed by the agent', cls: 'bg-emerald-100 text-emerald-800' },
  pending_approval: { label: 'Pending approval', cls: 'bg-amber-100 text-amber-900' },
  approved: { label: 'Approved', cls: 'bg-sky-100 text-sky-800' },
  rejected: { label: 'Rejected', cls: 'bg-slate-200 text-slate-700' },
};

const PRIORITY: Record<string, string> = { high: 'bg-red-100 text-red-800', medium: 'bg-amber-100 text-amber-900', low: 'bg-slate-100 text-slate-700' };

function ctx() {
  const s = readModuleWorkspaceSession();
  return { token: s.token ?? undefined, instituteId: s.instituteId ?? undefined, academicYear: s.academicYear ?? undefined, baseUrl: s.baseUrl ?? undefined };
}

function when(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function PipelineActionsPanel({ module, label }: { module: PipelineModule; label: string }) {
  const [data, setData] = useState<LedgerActions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('pending_approval');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await getPipelineActions(module, ctx()));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the actions.');
    } finally {
      setLoading(false);
    }
  }, [module]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const rows = useMemo(() => (data?.actions ?? []).filter((a) => filter === 'all' || a.status === filter), [data, filter]);

  async function decide(a: LedgerAction, decision: 'approve' | 'reject') {
    setBusy(a.action_id);
    setFlash(null);
    try {
      await decidePipelineAction(module, ctx(), a.action_id, decision);
      setFlash(decision === 'approve' ? 'Approved and released to the person responsible. No record was changed.' : 'Rejected. Nothing will be done.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The decision could not be recorded.');
    } finally {
      setBusy(null);
    }
  }

  const c = data?.counts;
  const tab = (key: Filter, text: string, n?: number) => (
    <button
      key={key}
      type="button"
      onClick={() => setFilter(key)}
      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${filter === key ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}
    >
      {text}
      {n !== undefined ? ` (${n})` : ''}
    </button>
  );

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white px-5 py-5" aria-label={`${label} agent actions`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-950">
            <ClipboardCheck className="h-4 w-4" aria-hidden /> {label} actions — what the agents did and what is waiting
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />
            Completed work needs no authority. Anything else is prepared and stays pending until an administrator decides. The agents never change an official record or send a message.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {flash && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{flash}</p>}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {tab('pending_approval', 'Pending approval', c?.pending_approval)}
        {tab('completed', 'Completed by the agent', c?.completed)}
        {tab('approved', 'Approved', c?.approved)}
        {tab('rejected', 'Rejected', c?.rejected)}
        {tab('all', 'All', c?.total)}
      </div>

      {loading && !data && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </p>
      )}
      {data && rows.length === 0 && !error && (
        <p className="rounded-lg border border-dashed border-slate-200 px-4 py-3 text-sm text-slate-500">
          {data.counts.total === 0 ? `No ${label} action has been recorded for this institute yet. Start the agents and the Action Agent's work will appear here.` : 'No action in this list.'}
        </p>
      )}

      <ul className="space-y-2">
        {rows.map((a) => {
          const st = STATUS[a.status];
          const isOpen = open === a.action_id;
          return (
            <li key={a.action_id} className="rounded-xl border border-slate-200 px-4 py-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <button type="button" onClick={() => setOpen(isOpen ? null : a.action_id)} className="flex min-w-0 flex-1 items-start gap-2 text-left">
                  <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-5 text-slate-900">{a.title}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${st.cls}`}>{st.label}</span>
                      <span className={`rounded-full px-2 py-0.5 font-semibold ${PRIORITY[a.priority] ?? PRIORITY.low}`}>{a.priority}</span>
                      <span>For: {a.owner}</span>
                      <span>Due {a.due}</span>
                      <span>Prepared {when(a.created_at ?? a.first_seen)}</span>
                    </span>
                  </span>
                </button>
                {a.status === 'pending_approval' && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={busy === a.action_id}
                      onClick={() => void decide(a, 'approve')}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      {busy === a.action_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Approve
                    </button>
                    <button
                      type="button"
                      disabled={busy === a.action_id}
                      onClick={() => void decide(a, 'reject')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-60"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                )}
              </div>

              {isOpen && (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
                  <p><b>What the agent did:</b> {a.result}</p>
                  {a.detail && <p><b>Why:</b> {a.detail}</p>}
                  {a.steps.length > 0 && (
                    <div>
                      <b>Suggested way:</b>
                      <ul className="ml-4 list-disc">{a.steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
                    </div>
                  )}
                  {a.draft && <p className="rounded-lg bg-slate-50 px-3 py-2 italic text-slate-700"><b className="not-italic">Draft (not sent):</b> {a.draft}</p>}
                  <p className="text-slate-500">
                    Prepared by {a.prepared_by} · run <span className="font-mono">{a.run_id?.slice(0, 8)}</span> · official record changed: <b>{a.official_record_changed ? 'yes' : 'no'}</b> · message sent: <b>{a.message_sent ? 'yes' : 'no'}</b>
                  </p>
                  {a.decided_by_name && (
                    <p className="text-slate-600">
                      <b>{a.status === 'approved' ? 'Approved' : 'Rejected'}</b> by {a.decided_by_name} on {when(a.decided_at)}
                      {a.note ? ` — “${a.note}”` : ''}
                    </p>
                  )}
                  <p className="text-slate-500">History: {a.history.map((h) => `${h.status.replace('_', ' ')} (${when(h.at)})`).join(' → ')}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
