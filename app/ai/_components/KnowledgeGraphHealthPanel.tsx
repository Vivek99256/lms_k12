'use client';

/**
 * The "Health" tab of the Centralized Knowledge Graph (Epic 6, Shared Graph
 * Intelligence). Reads the new `/ai/knowledge-graph/health/*` family next_lms_erp
 * is adding in parallel — a sibling of the `/knowledge-graph/browser/*` family
 * `CentralizedKnowledgeGraphExplorer` already calls, same `IntelligenceContext`,
 * same `lib/intelligence/client.ts`.
 *
 * That backend work's own migration has not run yet (an unrelated live DB
 * incident), so `neo4j_available: false` and an empty proposals list are the
 * correct, current answer — this panel renders that as an honest "unavailable"
 * state rather than blank or crashing, the same way the Explorer's own
 * `not-mapped` state already does for a submodule with no graph mapping.
 *
 * Approve/reject/apply/rollback are admin-only, using this repo's own
 * canonical client-side admin check (lib/session/internal-access.ts) — the
 * same one that already gates DashboardShell's Enterprise Brain menu and the
 * Shared Context trace in ChatbotPanel, rather than a new check invented here.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, GitBranch, Loader2, RefreshCw, RotateCcw, ServerCrash, X } from 'lucide-react';

import {
  applyKnowledgeGraphHealthProposal,
  approveKnowledgeGraphHealthProposal,
  fetchKnowledgeGraphHealthDashboard,
  rejectKnowledgeGraphHealthProposal,
  rollbackKnowledgeGraphHealthProposal,
  type IntelligenceContext,
  type KnowledgeGraphHealthDashboard,
  type KnowledgeGraphHealthProposal,
} from '@/lib/intelligence/client';
import { canSeeInternalView } from '@/lib/session/internal-access';

type ProposalAction = 'approve' | 'reject' | 'apply' | 'rollback';

function gradeTone(grade: string | null | undefined, dark: boolean): string {
  const letter = (grade || '').trim().charAt(0).toUpperCase();
  if (letter === 'A') return dark ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (letter === 'B') return dark ? 'border-sky-400/30 bg-sky-400/10 text-sky-300' : 'border-sky-200 bg-sky-50 text-sky-700';
  if (letter === 'C') return dark ? 'border-amber-400/30 bg-amber-400/10 text-amber-300' : 'border-amber-200 bg-amber-50 text-amber-700';
  if (letter === 'D' || letter === 'F') return dark ? 'border-rose-400/30 bg-rose-400/10 text-rose-300' : 'border-rose-200 bg-rose-50 text-rose-700';
  return dark ? 'border-white/15 bg-white/5 text-slate-300' : 'border-slate-200 bg-slate-50 text-slate-600';
}

function statusTone(status: string, dark: boolean): string {
  if (status === 'applied' || status === 'approved') return dark ? 'text-emerald-300' : 'text-emerald-600';
  if (status === 'rejected' || status === 'rolled_back') return dark ? 'text-rose-300' : 'text-rose-600';
  return dark ? 'text-slate-300' : 'text-slate-600';
}

export default function KnowledgeGraphHealthPanel({
  session,
  dark,
}: {
  session: IntelligenceContext;
  dark: boolean;
}) {
  const isAdmin = useMemo(() => canSeeInternalView(), []);

  const [dashboard, setDashboard] = useState<KnowledgeGraphHealthDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    fetchKnowledgeGraphHealthDashboard(session)
      .then((data) => setDashboard(data))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'The health scan could not be loaded.'))
      .finally(() => setLoading(false));
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(proposal: KnowledgeGraphHealthProposal, action: ProposalAction) {
    const id = String(proposal.id);
    setBusyProposalId(id);
    setNotice(null);
    try {
      const fn =
        action === 'approve'
          ? approveKnowledgeGraphHealthProposal
          : action === 'reject'
            ? rejectKnowledgeGraphHealthProposal
            : action === 'apply'
              ? applyKnowledgeGraphHealthProposal
              : rollbackKnowledgeGraphHealthProposal;
      const updated = await fn(session, proposal.id);
      setDashboard((current) =>
        current
          ? {
              ...current,
              proposals: (current.proposals ?? []).map((row) => (String(row.id) === id ? { ...row, ...updated } : row)),
            }
          : current,
      );
      setNotice({ tone: 'ok', text: `Proposal ${action === 'rollback' ? 'rolled back' : `${action}d`}.` });
    } catch (cause) {
      setNotice({ tone: 'error', text: cause instanceof Error ? cause.message : `The proposal could not be ${action}d.` });
    } finally {
      setBusyProposalId(null);
    }
  }

  const products = dashboard?.products ?? [];
  const proposals = dashboard?.proposals ?? [];
  const neo4jAvailable = dashboard?.neo4j_available ?? false;
  const scanStatus = dashboard?.scan_status ?? null;

  const subtle = dark ? 'text-slate-400' : 'text-slate-500';
  const border = dark ? 'border-white/10' : 'border-slate-200';
  const cardBg = dark ? 'bg-white/5' : 'bg-white';

  return (
    <div className={`flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4 ${dark ? 'bg-[#0a1230]' : 'bg-slate-100'}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className={`text-sm font-semibold ${dark ? 'text-slate-100' : 'text-slate-900'}`}>Knowledge Graph Health</h2>
          <p className={`mt-0.5 text-xs ${subtle}`}>
            Quality scores, scan status and pending graph-correction proposals across products.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
            dark ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
          } disabled:opacity-60`}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {notice && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 text-xs ${
            notice.tone === 'ok'
              ? dark
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : dark
                ? 'border-rose-400/30 bg-rose-400/10 text-rose-300'
                : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading && !dashboard ? (
        <p className={`flex items-center gap-2 py-10 text-sm ${subtle}`}>
          <Loader2 className="h-4 w-4 animate-spin" /> Loading the health scan…
        </p>
      ) : error && !dashboard ? (
        <div className={`flex items-start gap-3 rounded-lg border px-4 py-4 text-sm ${dark ? 'border-rose-400/20 bg-rose-400/5 text-rose-300' : 'border-rose-200 bg-rose-50 text-rose-600'}`}>
          <ServerCrash className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">The health dashboard could not be reached.</p>
            <p className={`mt-1 ${dark ? 'text-rose-300/80' : 'text-rose-500'}`}>{error}</p>
          </div>
        </div>
      ) : (
        <>
          {/* Scan status — including the honest "unavailable" state while Neo4j cannot be reached. */}
          <div className={`rounded-lg border px-4 py-3 ${border} ${cardBg}`}>
            {neo4jAvailable ? (
              <div className="flex items-center gap-2 text-sm">
                <Check className={`h-4 w-4 ${dark ? 'text-emerald-300' : 'text-emerald-600'}`} />
                <span className={dark ? 'text-slate-200' : 'text-slate-800'}>
                  Scan {scanStatus?.status ?? 'idle'}
                  {scanStatus?.last_scan_at ? ` — last scanned ${new Date(scanStatus.last_scan_at).toLocaleString()}` : ''}
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-2 text-sm">
                <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${dark ? 'text-amber-300' : 'text-amber-600'}`} />
                <div>
                  <p className={dark ? 'text-slate-200' : 'text-slate-800'}>Knowledge Graph health scan is unavailable right now.</p>
                  <p className={`mt-0.5 text-xs ${subtle}`}>
                    {scanStatus?.message || 'Neo4j could not be reached for this scan. Scores and proposals below reflect the last time it could.'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Per-product quality scores. */}
          <div>
            <h3 className={`mb-2 text-xs font-semibold uppercase tracking-wide ${subtle}`}>Quality score by product</h3>
            {products.length === 0 ? (
              <p className={`rounded-lg border px-4 py-6 text-center text-sm ${border} ${cardBg} ${subtle}`}>
                {neo4jAvailable ? 'No product scores have been recorded yet.' : 'No scores available while the scan is unreachable.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {products.map((product) => (
                  <div key={product.product} className={`rounded-lg border px-4 py-3 ${border} ${cardBg}`}>
                    <div className="flex items-center justify-between gap-2">
                      <p className={`truncate text-sm font-medium ${dark ? 'text-slate-100' : 'text-slate-900'}`}>
                        {product.product_label || product.product}
                      </p>
                      <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-bold ${gradeTone(product.grade, dark)}`}>
                        {product.grade || '—'}
                      </span>
                    </div>
                    <p className={`mt-1 text-2xl font-semibold tabular-nums ${dark ? 'text-slate-100' : 'text-slate-900'}`}>
                      {typeof product.quality_score === 'number' ? product.quality_score.toFixed(0) : '—'}
                      <span className={`ml-1 text-xs font-normal ${subtle}`}>/ 100</span>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Proposals. */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className={`text-xs font-semibold uppercase tracking-wide ${subtle}`}>Correction proposals</h3>
              {!isAdmin && proposals.length > 0 && (
                <span className={`text-[11px] ${subtle}`}>Sign in as an admin to approve, reject, apply or roll back.</span>
              )}
            </div>
            {proposals.length === 0 ? (
              <p className={`rounded-lg border px-4 py-6 text-center text-sm ${border} ${cardBg} ${subtle}`}>
                {neo4jAvailable ? 'Nothing is waiting for review.' : 'No proposals available while the scan is unreachable.'}
              </p>
            ) : (
              <div className={`divide-y rounded-lg border ${border} ${cardBg} ${dark ? 'divide-white/10' : 'divide-slate-100'}`}>
                {proposals.map((proposal) => {
                  const id = String(proposal.id);
                  const busy = busyProposalId === id;
                  const pending = proposal.status === 'pending';
                  const approved = proposal.status === 'approved';
                  return (
                    <div key={id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <GitBranch className={`h-3.5 w-3.5 shrink-0 ${subtle}`} />
                          <p className={`truncate text-sm font-medium ${dark ? 'text-slate-100' : 'text-slate-900'}`}>
                            {proposal.title || `Proposal ${id}`}
                          </p>
                          <span className={`text-xs font-medium capitalize ${statusTone(proposal.status, dark)}`}>{proposal.status}</span>
                        </div>
                        {proposal.description && <p className={`mt-0.5 text-xs ${subtle}`}>{proposal.description}</p>}
                      </div>

                      {isAdmin && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          {pending && (
                            <>
                              <ActionButton dark={dark} tone="ok" busy={busy} label="Approve" icon={Check} onClick={() => act(proposal, 'approve')} />
                              <ActionButton dark={dark} tone="bad" busy={busy} label="Reject" icon={X} onClick={() => act(proposal, 'reject')} />
                            </>
                          )}
                          {approved && (
                            <ActionButton dark={dark} tone="ok" busy={busy} label="Apply" icon={Check} onClick={() => act(proposal, 'apply')} />
                          )}
                          {proposal.status === 'applied' && (
                            <ActionButton dark={dark} tone="neutral" busy={busy} label="Roll back" icon={RotateCcw} onClick={() => act(proposal, 'rollback')} />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ActionButton({
  dark,
  tone,
  busy,
  label,
  icon: Icon,
  onClick,
}: {
  dark: boolean;
  tone: 'ok' | 'bad' | 'neutral';
  busy: boolean;
  label: string;
  icon: typeof Check;
  onClick: () => void;
}) {
  const toneClass =
    tone === 'ok'
      ? dark
        ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300 hover:bg-emerald-400/20'
        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
      : tone === 'bad'
        ? dark
          ? 'border-rose-400/30 bg-rose-400/10 text-rose-300 hover:bg-rose-400/20'
          : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
        : dark
          ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 ${toneClass}`}
    >
      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />}
      {label}
    </button>
  );
}
