'use client';

/**
 * Measured Model Performance, Token Usage Analytics & Centralized Knowledge Graph
 * sync panel inside `/ai/models`.
 *
 * Reuses the existing live `fetchModuleUsage(moduleKey)` endpoint (the same API
 * `/ai/usage-cost` reads), checks `/api/ai/model-intelligence/token-usage` for
 * cross-module aggregates, and connects to the existing `/ai/knowledge-graph`
 * explorer and sync endpoints. Never fabricates token counts, latency, or costs.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  Loader2,
  RefreshCw,
} from 'lucide-react';

import {
  fetchModelTokenUsage,
  type TokenUsageSummary,
} from '@/lib/intelligence/model-intelligence';
import { fetchModuleUsage, type AiModuleUsage } from '@/lib/intelligence/ai-module';
import { fetchTemplateOptions, type TemplateModule } from '@/lib/intelligence/ai-templates';
import { ModelKnowledgeGraphCard } from './ModelKnowledgeGraphCard';
import { ModulePicker } from './ModulePicker';

interface ComparableRow {
  key: string;
  provider: string;
  model: string;
  calls: number;
  failed: number;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
  avgLatencyMs: number | null;
}

function fmtNum(v: number | null | undefined): string {
  return v === null || v === undefined || !Number.isFinite(v) ? 'Not reported' : v.toLocaleString();
}

function fmtUsd(v: number | null | undefined): string {
  return v === null || v === undefined || !Number.isFinite(v) ? 'Not reported' : `$${v.toFixed(4)}`;
}

export function ModelAnalyticsPanel({ mode }: { mode: 'performance' | 'analytics' }) {
  const [summary, setSummary] = useState<TokenUsageSummary | null>(null);
  const [summaryUnavailable, setSummaryUnavailable] = useState<string | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(true);

  const [modules, setModules] = useState<TemplateModule[]>([]);
  const [selectedModule, setSelectedModule] = useState('');
  const [moduleUsage, setModuleUsage] = useState<AiModuleUsage | null>(null);
  const [loadingModule, setLoadingModule] = useState(false);
  const [moduleError, setModuleError] = useState<string | null>(null);

  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchModelTokenUsage().then((res) => {
      if (cancelled) return;
      if (res.available) {
        setSummary(res.data);
        setSummaryUnavailable(null);
      } else {
        setSummary(null);
        setSummaryUnavailable(res.reason);
      }
      setLoadingSummary(false);
    });

    fetchTemplateOptions()
      .then((opts) => {
        if (cancelled) return;
        setModules(opts.modules);
      })
      .catch(() => {
        /* picker stays empty cleanly */
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  useEffect(() => {
    if (!selectedModule) return;
    let cancelled = false;
    fetchModuleUsage(selectedModule)
      .then((next) => {
        if (cancelled) return;
        setModuleUsage(next);
        setModuleError(null);
        setLoadingModule(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setModuleError(err instanceof Error ? err.message : 'Unable to load module usage.');
        setModuleUsage(null);
        setLoadingModule(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedModule]);

  const handleModuleChange = (value: string) => {
    setSelectedModule(value);
    setModuleError(null);
    if (!value) {
      setModuleUsage(null);
      setLoadingModule(false);
    } else {
      setLoadingModule(true);
    }
  };

  const refresh = useCallback(() => {
    setLoadingSummary(true);
    setReloadToken((n) => n + 1);
  }, []);

  const comparableRows = useMemo<ComparableRow[]>(() => {
    if (summary?.by_model?.length) {
      return summary.by_model.map((m) => ({
        key: `${m.provider}:${m.model}`,
        provider: m.provider,
        model: m.model,
        calls: m.requests,
        failed: m.failed ?? 0,
        inputTokens: m.input_tokens,
        outputTokens: m.output_tokens,
        costUsd: m.cost_usd,
        avgLatencyMs: m.avg_latency_ms ?? null,
      }));
    }
    if (moduleUsage?.calls?.available && moduleUsage.calls.by_model.length > 0) {
      return moduleUsage.calls.by_model.map((m) => ({
        key: `${m.provider ?? 'unknown'}:${m.model ?? 'unknown'}`,
        provider: m.provider || 'Not reported',
        model: m.model || 'Not reported',
        calls: m.calls,
        failed: m.failed,
        inputTokens: m.input_tokens,
        outputTokens: m.output_tokens,
        costUsd: m.cost_usd,
        avgLatencyMs: null,
      }));
    }
    return [];
  }, [summary, moduleUsage]);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const compared = comparableRows.filter((row) => selectedKeys.includes(row.key));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            {mode === 'performance' ? 'Model performance & comparison' : 'Model usage, token analytics & Knowledge Graph'}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Displays only measured figures from backend usage tracking. Fewer tokens alone does not guarantee better output — evaluate quality per task.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted"
        >
          <RefreshCw className={`size-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
          Refresh metrics
        </button>
      </div>

      {/* Cross-module summary KPIs */}
      {loadingSummary ? (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading centralized token analytics…
        </div>
      ) : summary ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <MetricCard label="Total requests" value={fmtNum(summary.total_requests)} />
          <MetricCard label="Input tokens" value={fmtNum(summary.input_tokens)} />
          <MetricCard label="Output tokens" value={fmtNum(summary.output_tokens)} />
          <MetricCard label="Total tokens" value={fmtNum(summary.total_tokens)} />
          <MetricCard label="Total API cost" value={fmtUsd(summary.total_cost_usd)} />
          <MetricCard
            label="Latency / failure"
            value={
              summary.avg_latency_ms !== null && summary.avg_latency_ms !== undefined
                ? `${Math.round(summary.avg_latency_ms)} ms`
                : 'Not reported'
            }
            sub={
              summary.failure_rate !== null && summary.failure_rate !== undefined
                ? `Failure rate: ${(summary.failure_rate * 100).toFixed(1)}%`
                : undefined
            }
          />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">
            Centralized cross-module token analytics endpoint is not deployed yet.
          </p>
          <p className="mt-1">{summaryUnavailable}</p>
          <p className="mt-1">
            You can still inspect real measured per-module model calls, tokens, and costs directly below using the existing <code className="font-mono">/api/ai/modules/{'{key}'}/usage</code> API.
          </p>
        </div>
      )}

      {/* Existing live per-module usage integration */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-foreground">Live per-module usage (existing tracking API)</h4>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Select a module to inspect exact calls, failures, tokens, and reported cost by model.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ModulePicker modules={modules} value={selectedModule} onChange={handleModuleChange} allowAll={false} />
            <Link
              href="/ai/usage-cost"
              className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-2 text-xs font-medium hover:bg-muted"
            >
              Open Usage &amp; Cost
              <ArrowUpRight className="size-3.5" />
            </Link>
          </div>
        </div>

        {loadingModule && (
          <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading module usage…
          </p>
        )}
        {moduleError && (
          <p className="mt-4 flex items-center gap-2 text-xs text-destructive">
            <AlertTriangle className="size-3.5" /> {moduleError}
          </p>
        )}
        {moduleUsage && (
          moduleUsage.calls?.available ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MetricCard label="Module calls" value={fmtNum(moduleUsage.calls.calls)} />
              <MetricCard
                label="Failed attempts"
                value={fmtNum(moduleUsage.calls.failed_attempts)}
                sub={moduleUsage.calls.avg_latency_ms !== null ? `Avg latency: ${Math.round(moduleUsage.calls.avg_latency_ms)} ms` : undefined}
              />
              <MetricCard
                label="Input / output tokens"
                value={
                  moduleUsage.calls.calls_with_tokens > 0
                    ? `${fmtNum(moduleUsage.calls.input_tokens)} / ${fmtNum(moduleUsage.calls.output_tokens)}`
                    : 'Not reported'
                }
              />
              <MetricCard label="Reported cost" value={fmtUsd(moduleUsage.calls.cost_usd)} />
            </div>
          ) : (
            <p className="mt-4 text-xs text-muted-foreground">
              {moduleUsage.calls?.reason || 'Per-call metrics are not available for this module yet.'}
            </p>
          )
        )}
      </div>

      {/* Multi-model measured table + side-by-side comparison */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-foreground">
            Measured model breakdown {comparableRows.length > 0 ? `(${comparableRows.length})` : ''}
          </h4>
          {selectedKeys.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedKeys([])}
              className="text-xs font-medium text-[#0D6EFD] hover:underline"
            >
              Clear comparison ({selectedKeys.length})
            </button>
          )}
        </div>

        {comparableRows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-xs text-muted-foreground">
            No measured model usage rows loaded yet. Select a module above to pull real model metrics.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Compare</th>
                  <th className="px-3 py-2.5 font-medium">Provider</th>
                  <th className="px-3 py-2.5 font-medium">Model</th>
                  <th className="px-3 py-2.5 font-medium">Requests</th>
                  <th className="px-3 py-2.5 font-medium">Failure rate</th>
                  <th className="px-3 py-2.5 font-medium">Input tokens</th>
                  <th className="px-3 py-2.5 font-medium">Output tokens</th>
                  <th className="px-3 py-2.5 font-medium">Avg latency</th>
                  <th className="px-3 py-2.5 font-medium">Cost (USD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {comparableRows.map((row) => {
                  const failRate = row.calls > 0 ? ((row.failed / row.calls) * 100).toFixed(1) : '0.0';
                  return (
                    <tr key={row.key} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Compare ${row.model}`}
                          checked={selectedKeys.includes(row.key)}
                          onChange={() => toggleSelect(row.key)}
                          className="size-3.5 rounded border-border"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{row.provider}</td>
                      <td className="px-3 py-2.5 font-mono font-medium text-foreground">{row.model}</td>
                      <td className="px-3 py-2.5">{row.calls.toLocaleString()}</td>
                      <td className="px-3 py-2.5">{failRate}% ({row.failed})</td>
                      <td className="px-3 py-2.5">{fmtNum(row.inputTokens)}</td>
                      <td className="px-3 py-2.5">{fmtNum(row.outputTokens)}</td>
                      <td className="px-3 py-2.5">{row.avgLatencyMs !== null ? `${Math.round(row.avgLatencyMs)} ms` : 'Not reported'}</td>
                      <td className="px-3 py-2.5">{fmtUsd(row.costUsd)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {compared.length >= 2 && (
          <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/40 p-4 dark:border-indigo-900/50 dark:bg-indigo-950/20">
            <h5 className="text-xs font-semibold text-indigo-900 dark:text-indigo-300">
              Side-by-side comparison ({compared.length} models)
            </h5>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {compared.map((row) => (
                <div key={row.key} className="rounded-lg border border-border bg-card p-3 text-xs">
                  <p className="font-mono font-semibold text-foreground">{row.model}</p>
                  <p className="text-[11px] text-muted-foreground">{row.provider}</p>
                  <dl className="mt-2 space-y-1 tabular-nums text-muted-foreground">
                    <div className="flex justify-between"><dt>Requests</dt><dd className="font-medium text-foreground">{row.calls.toLocaleString()}</dd></div>
                    <div className="flex justify-between"><dt>Failed</dt><dd className="font-medium text-foreground">{row.failed.toLocaleString()}</dd></div>
                    <div className="flex justify-between"><dt>Tokens (in / out)</dt><dd className="font-medium text-foreground">{fmtNum(row.inputTokens)} / {fmtNum(row.outputTokens)}</dd></div>
                    <div className="flex justify-between"><dt>Reported cost</dt><dd className="font-medium text-foreground">{fmtUsd(row.costUsd)}</dd></div>
                    <div className="flex justify-between"><dt>Correctness / Quality</dt><dd className="italic">Pending benchmark</dd></div>
                  </dl>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Centralized Knowledge Graph Integration (existing Neo4j KG) */}
      <ModelKnowledgeGraphCard
        scope="all"
        syncTrigger={reloadToken}
        title="Centralized Knowledge Graph integration (Neo4j)"
      />
    </div>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-base font-bold text-foreground tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}
