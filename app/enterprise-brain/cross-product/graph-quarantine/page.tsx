'use client';

/**
 * Enterprise Brain -> Cross-Product Review -> Graph Quarantine.
 *
 * Reviews entities the Enrichment Engine (centralized in hpbrain_backend, "EB")
 * found but would not merge into the shared Knowledge Graph automatically. This
 * screen calls EB for real, through this app's own server-side proxy routes
 * under /api/graph-quarantine/* — never lib/brain/graphEnrichmentClient.ts
 * directly from here, and never with a NEXT_PUBLIC_ env var, both of which
 * would ship the shared cross-product secret to every signed-in browser. The
 * proxy mints a 60-second service JWT per request after checking this caller
 * is an admin of the tenant being reviewed; see app/api/graph-quarantine/_lib/auth.ts.
 *
 * Deliberately not built on ScreenView/useBrainResource: those are for the
 * registry-driven screens that read this repo's own local `/api/brain/*`
 * clone (fetchScreen). This screen's data comes from a different backend
 * entirely, so it fetches for itself, the same way knowledge/graph/page.tsx
 * does — reusing the shared Card/HeroHeader/LoadingState/ErrorState look
 * rather than the registry machinery underneath ScreenView.
 *
 * EB's database has a live incident as of this writing, so every call here
 * can legitimately fail — that renders as the same honest ErrorState a
 * network problem would, not a crash, and is expected until EB's side is
 * fully live again.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, GitMerge, Loader2, ShieldAlert, X } from 'lucide-react';

import { buildSessionContext, createAuthHeaders } from '@/lib/erp-client';
import { BRAIN_ROOT } from '@/lib/brain/navigation';
import { canSeeInternalView } from '@/lib/session/internal-access';
import { Card, cellText, ErrorState, HeroHeader, humaniseKey, LoadingState, Pill } from '../../_components/primitives';

/**
 * The client-side "does the button show" check only — this repo's own
 * canonical admin-role convention (lib/session/internal-access.ts), written
 * specifically to replace three drifted copies of "is this person an admin"
 * (DashboardShell's own Enterprise Brain gating among them), so this screen
 * reuses it rather than writing a fourth. The actual enforcement lives
 * server-side, in requireQuarantineAdmin (app/api/graph-quarantine/_lib/auth.ts),
 * and runs again — independently — before any cross-product token is minted.
 */

/** Keys shown as the record's own identity/status line; everything else renders generically.
 *  `candidates` and `provenance` are listed here too — not to hide them, but because
 *  confidenceOf()/sourceOf() below render them as their own labeled pills instead of letting
 *  them fall into the generic extras dump. */
const KNOWN_KEYS = [
  'id', 'quarantine_id', 'uuid', 'entity_label', 'label', 'name', 'entity_type', 'status', 'reason',
  'created_at', 'candidates', 'provenance',
];

function fieldOf(record: unknown, ...keys: string[]): string {
  if (!record || typeof record !== 'object') return '';
  const obj = record as Record<string, unknown>;
  for (const key of keys) {
    const value = obj[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value);
  }
  return '';
}

function idOf(record: unknown): string {
  return fieldOf(record, 'id', 'quarantine_id', 'uuid');
}

/**
 * `candidates` and `provenance` are DB JSON columns read through the plain query builder
 * (QuarantineRepository has no Eloquent casts), so they arrive here as JSON-encoded text, not
 * already-parsed values — same reason cellText() in primitives.tsx unwraps JSON-shaped strings.
 */
function parseJsonField(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/** The best entity-resolution match's score (EntityResolver's `candidates`), shown as this
 *  quarantined record's merge confidence — there is no separate top-level confidence field. */
function confidenceOf(record: unknown): number | null {
  if (!record || typeof record !== 'object') return null;
  const candidates = parseJsonField((record as Record<string, unknown>).candidates);
  if (!Array.isArray(candidates)) return null;
  const scores = candidates
    .map((candidate) => Number((candidate as Record<string, unknown> | null)?.score))
    .filter((score) => Number.isFinite(score));
  return scores.length > 0 ? Math.max(...scores) : null;
}

/** Where this entity was extracted from (ProvenanceRecord::toArray()'s source_type/source_name) —
 *  there is no separate top-level "source" or "validation status" field on a quarantine record;
 *  `status` (pending/approved/rejected) already covers validation status and is rendered above. */
function sourceOf(record: unknown): string {
  if (!record || typeof record !== 'object') return '';
  const provenance = parseJsonField((record as Record<string, unknown>).provenance);
  if (!provenance || typeof provenance !== 'object') return '';
  const { source_type: type, source_name: name } = provenance as Record<string, unknown>;
  return [type, name].filter((part): part is string => typeof part === 'string' && part.trim() !== '').join(' · ');
}

export default function GraphQuarantinePage() {
  const isAdmin = useMemo(() => canSeeInternalView(), []);
  const tenantId = useMemo(() => buildSessionContext().subInstituteId || '1', []);

  const [records, setRecords] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [targetByRow, setTargetByRow] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = buildSessionContext();
      const res = await fetch(`/api/graph-quarantine/${encodeURIComponent(tenantId)}`, {
        headers: createAuthHeaders(session),
        cache: 'no-store',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(typeof body?.error === 'string' ? body.error : `The quarantine queue could not be loaded (${res.status}).`);
      }
      setRecords(Array.isArray(body?.data) ? body.data : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The quarantine queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    if (!isAdmin) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load, isAdmin]);

  async function act(id: string, action: 'approve' | 'reject') {
    setNotice(null);

    const body: Record<string, unknown> = {};
    if (action === 'approve') {
      const targetEntityId = (targetByRow[id] || '').trim();
      if (!targetEntityId) {
        setNotice({ tone: 'error', text: 'Enter the entity id to merge this record into before approving.' });
        return;
      }
      body.target_entity_id = targetEntityId;
    }

    setBusyId(id);
    try {
      const session = buildSessionContext();
      const res = await fetch(`/api/graph-quarantine/${encodeURIComponent(tenantId)}/${encodeURIComponent(id)}/${action}`, {
        method: 'POST',
        headers: createAuthHeaders(session, 'application/json'),
        body: JSON.stringify(body),
      });
      const resBody = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          typeof resBody?.error === 'string' ? resBody.error : `The record could not be ${action === 'approve' ? 'approved' : 'rejected'} (${res.status}).`,
        );
      }
      setNotice({ tone: 'ok', text: action === 'approve' ? 'Merged into the graph.' : 'Rejected.' });
      setRecords((current) => current.filter((record) => idOf(record) !== id));
    } catch (cause) {
      setNotice({
        tone: 'error',
        text: cause instanceof Error ? cause.message : `The record could not be ${action === 'approve' ? 'approved' : 'rejected'}.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  if (!isAdmin) {
    return (
      <div className="pb-8">
        <HeroHeader breadcrumb="Enterprise Brain / Cross-Product Review" title="Graph Quarantine" />
        <Card className="flex items-start gap-3 p-6">
          <ShieldAlert size={18} className="mt-0.5 shrink-0 text-amber-500" />
          <div>
            <p className="text-sm font-bold text-slate-900">Admin access required</p>
            <p className="mt-1 text-sm text-slate-500">
              Reviewing Knowledge Graph quarantine records can change shared, cross-product data, so this screen
              is limited to this organization&apos;s admins.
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
        title="Graph Quarantine"
        description="Entities the shared Enrichment Engine found across products but would not merge automatically. Approve to merge a record into an existing entity, or reject it — both decisions are final on the Enrichment Engine's side."
        meta={<Pill tone="blue">Institute {tenantId}</Pill>}
      />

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
        <LoadingState label="Loading the quarantine queue" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : records.length === 0 ? (
        <Card className="p-6 text-sm text-slate-500">Nothing is waiting for review right now.</Card>
      ) : (
        <div className="space-y-3">
          {records.map((record, index) => {
            const id = idOf(record) || String(index);
            const title = fieldOf(record, 'entity_label', 'label', 'name') || fieldOf(record, 'entity_type') || 'Quarantined entity';
            const subtitle = fieldOf(record, 'entity_type');
            const reason = fieldOf(record, 'reason', 'reasoning', 'note');
            const status = fieldOf(record, 'status');
            const confidence = confidenceOf(record);
            const source = sourceOf(record);
            const extras =
              record && typeof record === 'object'
                ? Object.entries(record as Record<string, unknown>).filter(([key]) => !KNOWN_KEYS.includes(key))
                : [];
            const busy = busyId === id;

            return (
              <Card key={id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-bold text-slate-900">{title}</p>
                      {subtitle && <Pill tone="gray">{subtitle}</Pill>}
                      {status && <Pill tone="amber">{status}</Pill>}
                      {confidence !== null && <Pill tone="gray">{Math.round(confidence * 100)}% confidence</Pill>}
                      {source && <Pill tone="gray">{source}</Pill>}
                    </div>
                    {reason && <p className="mt-1.5 max-w-2xl text-sm text-slate-500">{reason}</p>}
                    {extras.length > 0 && (
                      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
                        {extras.map(([key, value]) => (
                          <span key={key}>
                            {humaniseKey(key)}: <span className="text-slate-500">{cellText(value) || '—'}</span>
                          </span>
                        ))}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <input
                      value={targetByRow[id] ?? ''}
                      onChange={(event) => setTargetByRow((current) => ({ ...current, [id]: event.target.value }))}
                      placeholder="Merge into entity id…"
                      disabled={busy}
                      className="w-40 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs outline-none placeholder:text-gray-400 disabled:opacity-60"
                    />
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
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <p className="mt-6 flex items-center gap-1.5 text-xs text-slate-400">
        <GitMerge size={13} />
        <Link href={BRAIN_ROOT} className="hover:text-slate-600">
          Back to Enterprise Brain
        </Link>
      </p>
    </div>
  );
}
