'use client';

/**
 * Enterprise Brain -> Cross-Product Review -> Relationship Recommendations.
 *
 * Reviews EB's centralized `relationship_recommendations` queue — the one place a reviewer
 * sees every AI-discovered relationship that actually reached EB, regardless of which product
 * discovered it. K-12's `kg:push-pal-relationships-to-eb` and G2G's
 * `g2g:push-competency-relationships-to-eb` both push rows here under their own tenant id,
 * side by side, never merged (`source_product` distinguishes them; see
 * lib/brain/graphEnrichmentClient.ts). Each product's own LOCAL queue (K-12's Coherence Map
 * pending-relations panel; G2G's /ai/knowledge-graph-competency-relationships) still exists
 * for reviewing a candidate before it is pushed — this screen is downstream of that, over
 * EB's own review endpoint (approve/reject/rollback), same shape as graph-quarantine's screen
 * and built on the same server-side proxy pattern under /api/relationship-recommendations/*.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Loader2, Network, RotateCcw, ShieldAlert, X } from 'lucide-react';

import { buildSessionContext, createAuthHeaders } from '@/lib/erp-client';
import { BRAIN_ROOT } from '@/lib/brain/navigation';
import { canSeeInternalView } from '@/lib/session/internal-access';
import { Card, ErrorState, HeroHeader, LoadingState, Pill } from '../../_components/primitives';

interface RelationshipRecommendationRow {
  id: string;
  tenant_id: string;
  source_product?: string;
  source_label?: string;
  target_label?: string;
  relationship_type?: string;
  discovery_method?: string | null;
  confidence?: string | number | null;
  status?: string;
  external_relationship_id?: string | null;
  evidence?: string | Record<string, unknown> | null;
  [key: string]: unknown;
}

const STATUS_TABS = [
  { label: 'Pending', value: 'PENDING_APPROVAL' },
  { label: 'Approved', value: 'APPROVED' },
  { label: 'Rejected', value: 'REJECTED' },
  { label: 'All', value: '' },
] as const;

function parseEvidence(evidence: RelationshipRecommendationRow['evidence']): Record<string, unknown> {
  if (!evidence) return {};
  if (typeof evidence === 'object') return evidence;
  try {
    const parsed = JSON.parse(evidence);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function productTone(product?: string): 'blue' | 'amber' | 'gray' {
  if (product === 'K-12') return 'blue';
  if (product === 'G2G') return 'amber';
  return 'gray';
}

export default function RelationshipRecommendationsPage() {
  const isAdmin = useMemo(() => canSeeInternalView(), []);
  const tenantId = useMemo(() => buildSessionContext().subInstituteId || '1', []);

  const [status, setStatus] = useState<string>('PENDING_APPROVAL');
  const [records, setRecords] = useState<RelationshipRecommendationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = buildSessionContext();
      const query = status ? `?status=${encodeURIComponent(status)}` : '';
      const res = await fetch(`/api/relationship-recommendations/${encodeURIComponent(tenantId)}${query}`, {
        headers: createAuthHeaders(session),
        cache: 'no-store',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(typeof body?.error === 'string' ? body.error : `The relationship queue could not be loaded (${res.status}).`);
      }
      setRecords(Array.isArray(body?.data) ? body.data : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The relationship queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [tenantId, status]);

  useEffect(() => {
    if (!isAdmin) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, isAdmin]);

  async function act(id: string, action: 'approve' | 'reject' | 'rollback') {
    setNotice(null);
    setBusyId(id);
    try {
      const session = buildSessionContext();
      const res = await fetch(`/api/relationship-recommendations/${encodeURIComponent(tenantId)}/${encodeURIComponent(id)}/${action}`, {
        method: 'POST',
        headers: createAuthHeaders(session, 'application/json'),
        body: JSON.stringify({}),
      });
      const resBody = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(typeof resBody?.error === 'string' ? resBody.error : `The record could not be ${action}d (${res.status}).`);
      }
      setNotice({ tone: 'ok', text: `Recommendation ${action === 'rollback' ? 'rolled back' : `${action}d`}.` });
      setRecords((current) => current.filter((record) => record.id !== id));
    } catch (cause) {
      setNotice({ tone: 'error', text: cause instanceof Error ? cause.message : `The record could not be ${action}d.` });
    } finally {
      setBusyId(null);
    }
  }

  if (!isAdmin) {
    return (
      <div className="pb-8">
        <HeroHeader breadcrumb="Enterprise Brain / Cross-Product Review" title="Relationship Recommendations" />
        <Card className="flex items-start gap-3 p-6">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-500" />
          <div>
            <p className="text-sm font-bold text-slate-900">Admin access required</p>
            <p className="mt-1 text-sm text-slate-500">
              Reviewing shared, cross-product relationship recommendations is limited to this organization&apos;s admins.
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="pb-8">
      <HeroHeader
        breadcrumb="Enterprise Brain / Cross-Product Review"
        title="Relationship Recommendations"
        description="AI-discovered relationships pushed to Enterprise Brain from K-12 and G2G, side by side. Approve to project into the shared graph, reject to discard, or roll back a previously approved one."
        meta={<Pill tone="blue">Institute {tenantId}</Pill>}
      />

      <div className="mb-4 flex gap-1.5">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value || 'all'}
            type="button"
            onClick={() => setStatus(tab.value)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
              status === tab.value ? 'bg-slate-900 text-white' : 'border border-gray-200 bg-white text-slate-600 hover:bg-gray-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice && (
        <div
          role="status"
          className={`mb-4 rounded-xl border px-4 py-3 text-sm ${
            notice.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading the relationship recommendation queue" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : records.length === 0 ? (
        <Card className="p-6 text-sm text-slate-500">Nothing in this bucket right now.</Card>
      ) : (
        <div className="space-y-3">
          {records.map((record) => {
            const id = String(record.id);
            const busy = busyId === id;
            const confidence = Number(record.confidence ?? 0);
            const evidence = parseEvidence(record.evidence);

            return (
              <Card key={id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {record.source_label} —{' '}
                        <span className="font-normal text-slate-500">{record.relationship_type}</span> → {record.target_label}
                      </p>
                      <Pill tone={productTone(record.source_product)}>{record.source_product ?? 'unknown'}</Pill>
                      {record.status && <Pill tone="amber">{record.status}</Pill>}
                      {Number.isFinite(confidence) && confidence > 0 && (
                        <Pill tone="gray">{Math.round(confidence * 100)}% confidence</Pill>
                      )}
                    </div>
                    {record.discovery_method && (
                      <p className="mt-1.5 text-sm text-slate-500">Discovered by {String(record.discovery_method).replace(/_/g, ' ')}.</p>
                    )}
                    {Object.keys(evidence).length > 0 && (
                      <p className="mt-2 max-w-2xl truncate text-[11px] text-slate-400" title={JSON.stringify(evidence)}>
                        {JSON.stringify(evidence)}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {record.status === 'PENDING_APPROVAL' && (
                      <>
                        <button
                          type="button"
                          onClick={() => act(id, 'approve')}
                          disabled={busy}
                          className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-60"
                        >
                          {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => act(id, 'reject')}
                          disabled={busy}
                          className="flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60"
                        >
                          {busy ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
                          Reject
                        </button>
                      </>
                    )}
                    {record.status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => act(id, 'rollback')}
                        disabled={busy}
                        className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-gray-50 disabled:opacity-60"
                      >
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                        Roll back
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <p className="mt-6 flex items-center gap-1.5 text-xs text-slate-400">
        <Network size={13} />
        <Link href={BRAIN_ROOT} className="hover:text-slate-600">
          Back to Enterprise Brain
        </Link>
      </p>
    </div>
  );
}
