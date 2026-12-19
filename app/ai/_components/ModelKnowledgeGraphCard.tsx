'use client';

/**
 * Shared Centralized Knowledge Graph (Neo4j) integration card used by BOTH
 * AI Providers (`/ai/providers`) and Model Management (`/ai/models`).
 *
 * Reuses the existing `/ai/knowledge-graph` explorer and calls
 * `/api/ai/model-intelligence/knowledge-graph/{sync-state,sync,query}`.
 * Never fabricates graph nodes or claims Neo4j sync succeeded when the backend
 * endpoint is unavailable.
 */

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Check,
  Loader2,
  Network,
  RefreshCw,
  Search,
} from 'lucide-react';

import {
  fetchKgSyncState,
  queryModelKnowledgeGraph,
  triggerKgModelSync,
  type KnowledgeGraphQueryResponse,
  type KnowledgeGraphSyncState,
} from '@/lib/intelligence/model-intelligence';
import { KG_MODEL_SCHEMA, KG_RELATIONSHIP_MAP } from '@/lib/intelligence/model-taxonomy';

function fmtCount(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? 'Not reported'
    : value.toLocaleString();
}

export function ModelKnowledgeGraphCard({
  scope,
  syncTrigger = 0,
  title = 'Centralized Knowledge Graph integration (Neo4j)',
}: {
  scope: 'providers' | 'models' | 'all';
  /** Bump this counter after a save/update/retire to refresh sync state cleanly. */
  syncTrigger?: number;
  title?: string;
}) {
  const [kgState, setKgState] = useState<KnowledgeGraphSyncState | null>(null);
  const [kgUnavailable, setKgUnavailable] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [querying, setQuerying] = useState(false);
  const [queryResult, setQueryResult] = useState<KnowledgeGraphQueryResponse | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchKgSyncState().then((res) => {
      if (cancelled) return;
      if (res.available) {
        setKgState(res.data);
        setKgUnavailable(null);
      } else {
        setKgState(null);
        setKgUnavailable(res.reason);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [syncTrigger]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    setNotice(null);
    const res = await triggerKgModelSync({ scope });
    setSyncing(false);
    if (res.available) {
      setKgState(res.data);
      setKgUnavailable(null);
      setNotice({
        kind: 'ok',
        text: `Synchronized ${scope === 'all' ? 'providers and models' : scope} with the Centralized Knowledge Graph.`,
      });
    } else {
      setNotice({ kind: 'err', text: `Knowledge Graph sync failed: ${res.reason}` });
    }
  }, [scope]);

  const handleQuery = useCallback(async () => {
    setQuerying(true);
    setNotice(null);
    const res = await queryModelKnowledgeGraph({
      entity: scope === 'providers' ? 'AIProvider' : 'AIModel',
      limit: 25,
    });
    setQuerying(false);
    if (res.available) {
      setQueryResult(res.data);
      setNotice({
        kind: 'ok',
        text: `Loaded ${res.data.nodes?.length ?? 0} node(s) and ${res.data.edges?.length ?? 0} relationship(s) from Neo4j.`,
      });
    } else {
      setQueryResult(null);
      setNotice({ kind: 'err', text: `Knowledge Graph query unavailable: ${res.reason}` });
    }
  }, [scope]);

  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Network className="size-4 text-indigo-600" />
            {title}
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            Connects AI Providers and Model Management directly to the existing LMS K12 Centralized Knowledge Graph — no duplicate graph infrastructure.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/ai/knowledge-graph"
            className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            Open Knowledge Graph
            <ArrowUpRight className="size-3.5" />
          </Link>
          <button
            type="button"
            disabled={querying}
            onClick={() => void handleQuery()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-60"
          >
            {querying ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
            Query live KG
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSync()}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {syncing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Sync to KG
          </button>
        </div>
      </div>

      {notice && (
        <p className={`mt-3 flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium ${
          notice.kind === 'ok'
            ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400'
            : 'border-destructive/30 bg-destructive/5 text-destructive'
        }`}>
          {notice.kind === 'ok' ? <Check className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
          {notice.text}
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KgStat label="Sync status" value={kgState?.status || (kgUnavailable ? 'Backend endpoint pending' : 'Unknown')} />
        <KgStat label="Last synced" value={kgState?.last_synced_at ? new Date(kgState.last_synced_at).toLocaleString() : 'Never'} />
        <KgStat label="KG entities" value={fmtCount(kgState?.entities_count)} />
        <KgStat label="KG relationships" value={fmtCount(kgState?.relationships_count)} />
      </div>

      {kgUnavailable && (
        <p className="mt-3 rounded-lg border border-dashed border-border bg-muted/20 px-3 py-2 text-[11px] text-muted-foreground">
          {kgUnavailable} Frontend auto-sync hooks and proxy routes (<code className="font-mono">/api/ai/model-intelligence/knowledge-graph/{'{sync-state,sync,query}'}</code>) are wired and ready for the Laravel Neo4j handler.
        </p>
      )}

      {/* Explicit relationship topology */}
      <div className="mt-4 space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Managed entity relationships ({KG_RELATIONSHIP_MAP.length})
        </p>
        <div className="grid gap-2 md:grid-cols-2">
          {KG_RELATIONSHIP_MAP.map((edge) => (
            <div key={`${edge.from}-${edge.relationship}-${edge.to}`} className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs">
              <p className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <span className="rounded bg-card px-1.5 py-0.5 font-semibold text-foreground ring-1 ring-border">{edge.from}</span>
                <ArrowRight className="size-3 text-muted-foreground" />
                <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 font-semibold text-indigo-700 dark:text-indigo-300">{edge.relationship}</span>
                <ArrowRight className="size-3 text-muted-foreground" />
                <span className="rounded bg-card px-1.5 py-0.5 font-semibold text-foreground ring-1 ring-border">{edge.to}</span>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">{edge.description}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-muted-foreground">
          <span className="font-semibold uppercase tracking-wide">Entity labels:</span>
          {KG_MODEL_SCHEMA.entities.map((entity) => (
            <span key={entity} className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
              {entity}
            </span>
          ))}
        </div>
      </div>

      {/* Live query results when returned by Neo4j backend */}
      {queryResult && (queryResult.nodes?.length || queryResult.edges?.length) ? (
        <div className="mt-4 rounded-lg border border-border bg-muted/10 p-3 text-xs">
          <p className="font-semibold text-foreground">
            Live KG snapshot: {queryResult.nodes?.length ?? 0} nodes · {queryResult.edges?.length ?? 0} relationships
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(queryResult.nodes ?? []).slice(0, 20).map((node) => (
              <span key={node.id} className="rounded-md bg-card px-2 py-0.5 font-mono text-[11px] text-foreground ring-1 ring-border">
                {node.label}: {node.name || node.id}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function KgStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-bold tabular-nums text-foreground">{value}</p>
    </div>
  );
}
