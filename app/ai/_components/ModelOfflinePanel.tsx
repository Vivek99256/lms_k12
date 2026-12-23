'use client';

/**
 * Offline / Local Model Management panel inside `/ai/models`.
 *
 * Calls `/api/ai/model-intelligence/local-models` (proxied to Laravel) for real host
 * discovery, runtime health checks, and local model activation. When that backend
 * endpoint is not deployed or no local runtime is reachable, it states so plainly
 * and lists the candidate open-source/local families without inventing hardware or
 * installation status.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  HardDrive,
  Info,
  Loader2,
  Power,
  RefreshCw,
  Server,
} from 'lucide-react';

import {
  fetchLocalModels,
  selectLocalModel,
  testLocalModel,
  type LocalModelRecord,
  type LocalModelsResponse,
} from '@/lib/intelligence/model-intelligence';
import {
  CANDIDATE_MODEL_FAMILIES,
  CATEGORY_LABELS,
  LOCAL_RUNTIMES,
} from '@/lib/intelligence/model-taxonomy';

function statusBadgeTone(status: string): string {
  const s = status.toLowerCase();
  if (s === 'running' || s === 'online' || s === 'available') {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400';
  }
  if (s === 'installed') return 'bg-sky-500/10 text-sky-700 dark:text-sky-400';
  if (s === 'downloadable') return 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-400';
  if (s === 'unavailable' || s === 'offline') return 'bg-destructive/10 text-destructive';
  return 'bg-muted text-muted-foreground';
}

export function ModelOfflinePanel() {
  const [data, setData] = useState<LocalModelsResponse | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchLocalModels().then((result) => {
      if (cancelled) return;
      if (result.available) {
        setData(result.data);
        setUnavailableReason(null);
      } else {
        setData(null);
        setUnavailableReason(result.reason);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const refresh = useCallback(() => {
    setLoading(true);
    setNotice(null);
    setReloadToken((n) => n + 1);
  }, []);

  const handleTest = async (model: LocalModelRecord) => {
    const key = `test:${model.host_id}:${model.model_id}`;
    setBusyKey(key);
    setNotice(null);
    const res = await testLocalModel(model.host_id, { model_id: model.model_id });
    setBusyKey(null);
    if (res.available) {
      const latency = res.data.latency_ms ? ` (${res.data.latency_ms} ms)` : '';
      setNotice({ kind: 'ok', text: res.data.message || `Connectivity test passed for ${model.model_name}${latency}.` });
    } else {
      setNotice({ kind: 'err', text: `Test failed for ${model.model_name}: ${res.reason}` });
    }
  };

  const handleToggle = async (model: LocalModelRecord, setDefault = false) => {
    const key = `sel:${model.host_id}:${model.model_id}:${setDefault ? 'def' : 'act'}`;
    setBusyKey(key);
    setNotice(null);
    const res = await selectLocalModel(model.host_id, {
      model_id: model.model_id,
      activate: setDefault ? true : !model.active,
      set_default: setDefault,
    });
    setBusyKey(null);
    if (res.available) {
      setNotice({ kind: 'ok', text: res.data.message || `Updated ${model.model_name}.` });
      refresh();
    } else {
      setNotice({ kind: 'err', text: `Could not update ${model.model_name}: ${res.reason}` });
    }
  };

  const offlineCandidates = CANDIDATE_MODEL_FAMILIES.filter(
    (c) => c.deployment === 'local' || c.deployment === 'open_source',
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Offline &amp; local model management</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Discover local runtimes, check hardware compatibility, test connectivity/inference, and manage active local defaults.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          Scan local runtimes
        </button>
      </div>

      {/* Safety rule notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/70 bg-amber-50/60 p-3.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-200">
        <Info className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400" />
        <p>
          <strong>Safe deployment policy:</strong> Models are never downloaded or deployed automatically. Local downloads require checking disk space, RAM/VRAM compatibility, and explicit administrator confirmation on the backend runtime.
        </p>
      </div>

      {/* Supported runtimes */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {LOCAL_RUNTIMES.map((rt) => {
          const matchedHost = data?.hosts?.find((h) => h.runtime.toLowerCase().includes(rt.key.replace('_', ' ')) || h.runtime.toLowerCase().includes(rt.key));
          return (
            <div key={rt.key} className="rounded-xl border border-border bg-card p-3.5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Server className="size-3.5 text-muted-foreground" />
                  {rt.label}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${matchedHost ? statusBadgeTone(matchedHost.status) : 'bg-muted text-muted-foreground'}`}>
                  {matchedHost ? matchedHost.status : 'Not detected'}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">{rt.supports}</p>
              {matchedHost?.endpoint && (
                <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground" title={matchedHost.endpoint}>
                  {matchedHost.endpoint}
                </p>
              )}
              {typeof matchedHost?.disk_free_gb === 'number' && (
                <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                  <HardDrive className="size-3" />
                  {matchedHost.disk_free_gb.toFixed(1)} GB free
                </p>
              )}
            </div>
          );
        })}
      </div>

      {notice && (
        <p className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
          notice.kind === 'ok'
            ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400'
            : 'border-destructive/30 bg-destructive/5 text-destructive'
        }`}>
          {notice.kind === 'ok' ? <Check className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
          {notice.text}
        </p>
      )}

      {/* Live local discovery results */}
      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Querying local model runtimes…
        </div>
      ) : unavailableReason ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 text-sm">
          <p className="flex items-center gap-2 font-medium text-foreground">
            <AlertTriangle className="size-4 text-amber-600" />
            Live local runtime discovery is not available yet
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{unavailableReason}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            Endpoint wired: <code className="font-mono">GET /api/ai/model-intelligence/local-models</code>, <code className="font-mono">POST .../test</code>, <code className="font-mono">POST .../select</code>.
          </p>
        </div>
      ) : (data?.models?.length ?? 0) === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
          No local models were reported by connected runtimes.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
          <table className="w-full min-w-[920px] text-left text-xs">
            <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">Model / ID</th>
                <th className="px-3 py-2.5 font-medium">Runtime &amp; endpoint</th>
                <th className="px-3 py-2.5 font-medium">Size / Quant / Params</th>
                <th className="px-3 py-2.5 font-medium">RAM / VRAM / Compat</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Last health check</th>
                <th className="px-3 py-2.5 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data!.models!.map((model) => {
                const testKey = `test:${model.host_id}:${model.model_id}`;
                const actKey = `sel:${model.host_id}:${model.model_id}:act`;
                const defKey = `sel:${model.host_id}:${model.model_id}:def`;
                return (
                  <tr key={`${model.host_id}-${model.model_id}`} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-foreground">{model.model_name}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{model.model_id}</p>
                      {model.model_path && <p className="truncate font-mono text-[10px] text-muted-foreground" title={model.model_path}>{model.model_path}</p>}
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-medium text-foreground">{model.runtime}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">{model.endpoint || 'Not reported'}</p>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                      <p>{model.size_label || (model.size_bytes ? `${(model.size_bytes / 1e9).toFixed(2)} GB` : 'Not reported')}</p>
                      <p>{model.quantization || '—'} · {model.parameter_size || '—'}</p>
                      {model.context_length ? <p>ctx {model.context_length.toLocaleString()}</p> : null}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                      <p>RAM: {model.ram_required_gb ? `${model.ram_required_gb} GB` : '—'} · VRAM: {model.vram_required_gb ? `${model.vram_required_gb} GB` : '—'}</p>
                      <p className="mt-0.5">
                        {model.hardware_compatible === true
                          ? 'Compatible'
                          : model.hardware_compatible === false
                            ? 'Incompatible'
                            : 'Not checked'}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${statusBadgeTone(model.deployment_status)}`}>
                        {model.deployment_status}
                      </span>
                      {model.is_default && (
                        <span className="ml-1 rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                          Default
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {model.last_health_check ? new Date(model.last_health_check).toLocaleString() : 'Never'}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busyKey === testKey}
                          onClick={() => void handleTest(model)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted disabled:opacity-50"
                        >
                          {busyKey === testKey ? <Loader2 className="size-3 animate-spin" /> : <Activity className="size-3" />}
                          Test
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === actKey}
                          onClick={() => void handleToggle(model, false)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium hover:bg-muted disabled:opacity-50"
                        >
                          <Power className="size-3" />
                          {model.active ? 'Deactivate' : 'Activate'}
                        </button>
                        {!model.is_default && (
                          <button
                            type="button"
                            disabled={busyKey === defKey}
                            onClick={() => void handleToggle(model, true)}
                            className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-300"
                          >
                            Set default
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Honest candidate catalogue for offline evaluation */}
      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-foreground">
          Candidate open-source &amp; offline model families ({offlineCandidates.length})
        </h4>
        <p className="text-xs text-muted-foreground">
          Initial reference families to check during local runtime discovery. Exact model IDs, sizes, quantization, licenses, and RAM/VRAM requirements must be verified against the selected checkpoint before downloading.
        </p>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {offlineCandidates.map((cand) => (
            <div key={cand.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-foreground">{cand.family}</p>
                  <p className="text-[11px] text-muted-foreground">{cand.providerHint}</p>
                </div>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {CATEGORY_LABELS[cand.category]}
                </span>
              </div>
              <p className="mt-2 text-xs text-foreground">{cand.bestFor}</p>
              <dl className="mt-2.5 space-y-1 text-[11px] text-muted-foreground">
                <div><dt className="inline font-medium text-foreground">Offline: </dt><dd className="inline">{cand.offlineCapable}</dd></div>
                <div><dt className="inline font-medium text-foreground">Hardware: </dt><dd className="inline">{cand.hardwareNote}</dd></div>
                <div><dt className="inline font-medium text-foreground">License: </dt><dd className="inline">{cand.licenseNote}</dd></div>
              </dl>
              <span className="mt-3 inline-flex rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                Candidate — verify local availability
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
