'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Play, RefreshCw, XCircle } from 'lucide-react';

import {
  ERROR_KIND_TEXT, EXAMPLE_ARGUMENTS, RUN_STATUS_TEXT, canDecide, canResume, decideMcpRun, getMcpRun, isRunLive, listMcpRuns, loadMcpTools,
  newRunId, parseArguments, resumeMcpRun, startMcpRun,
  type McpRunView, type McpToolsView,
} from '@/lib/intelligence/mcp-runs';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

type RunRow = { run_id: string; tool: string | null; status: McpRunView['status']; created_at: string | null; error_kind: string | null };

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

export function McpToolsConsole() {
  const [tools, setTools] = useState<McpToolsView | null>(null);
  const [tool, setTool] = useState('');
  const [argsText, setArgsText] = useState('{}');
  const [pin, setPin] = useState(true);
  const [rows, setRows] = useState<RunRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<McpRunView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const token = () => readModuleWorkspaceSession().token;

  const refresh = useCallback(async (id: string | null) => {
    setRows((await listMcpRuns(token())).items);
    if (id) setView(await getMcpRun(token(), id));
  }, []);

  async function act(label: string, work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(label);
    setError('');
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    Promise.resolve().then(() => refresh(null)).catch(() => undefined); // an empty or unreachable list is shown by the Load button's error
  }, [refresh]);

  // Poll only while the run is moving by itself; a run waiting for a person does not change until they act.
  useEffect(() => {
    if (!selected || !view || !isRunLive(view.status)) return;
    const timer = setInterval(() => refresh(selected).catch((e) => setError(String(e?.message ?? e))), 2000);
    return () => clearInterval(timer);
  }, [selected, view, refresh]);

  const choose = (name: string) => {
    setTool(name);
    setArgsText(pretty(EXAMPLE_ARGUMENTS[name] ?? {}));
  };

  const load = () => act('tools', async () => setTools(await loadMcpTools(token())));
  const selectedInfo = tools?.tools.find((t) => t.name === tool);
  const parsed = parseArguments(argsText);

  const start = () => act('start', async () => {
    if (!parsed.ok) throw new Error(parsed.message);
    const created = await startMcpRun(token(), { run_id: newRunId(), tool, arguments: parsed.value, ...(pin && selectedInfo ? { expected_version: selectedInfo.version } : {}) });
    setSelected(created.run_id);
    await refresh(created.run_id);
  });
  const open = (id: string) => act('open', async () => { setSelected(id); await refresh(id); });
  const decide = (d: 'approve' | 'reject') => act(d, async () => { await decideMcpRun(token(), view!.run_id, d); await refresh(view!.run_id); });
  const resume = () => act('resume', async () => { await resumeMcpRun(token(), view!.run_id); await refresh(view!.run_id); });

  return (
    <div className="grid gap-4 lg:grid-cols-[24rem_1fr]">
      <div className="space-y-4">
        <section className="rounded-lg border border-border bg-card p-4" aria-label="Discovery">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-foreground">1. Tool discovery</h2>
            <button type="button" onClick={load} disabled={!!busy} className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50">
              {busy === 'tools' ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Load tools
            </button>
          </div>
          {!tools ? <p className="mt-2 text-sm text-muted-foreground">Not loaded yet.</p> : (
            <div className="mt-2 space-y-2 text-sm">
              <p className="text-muted-foreground" data-testid="tool-count">{tools.tools.length} tool(s) available to the pilot · sandbox only: {String(tools.sandbox_only)} · backend: {tools.environment}</p>
              <ul className="space-y-1">
                {tools.tools.map((t) => (
                  <li key={t.name} className="rounded-md border border-border p-2" data-testid={`tool-${t.name}`}>
                    <span className="font-mono text-xs">{t.name}</span> <span className="text-muted-foreground">v{t.version}</span>
                    <div className="mt-1 flex flex-wrap gap-1 text-xs text-muted-foreground">
                      <span className="rounded bg-muted px-1.5">{t.read_only ? 'read' : 'write'}</span>
                      <span className="rounded bg-muted px-1.5">scope: {t.tenant_scope}</span>
                      {t.requires_confirmation ? <span className="rounded bg-muted px-1.5">needs approval</span> : null}
                      {t.sandbox_only ? <span className="rounded bg-muted px-1.5">sandbox only</span> : null}
                      <span className="rounded bg-muted px-1.5">timeout {t.timeout_seconds}s</span>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground" data-testid="not-permitted">
                Published by the server but not permitted for the pilot: {tools.published_but_not_permitted_for_the_pilot.length} tool(s)
                {tools.published_but_not_permitted_for_the_pilot.length ? ` (e.g. ${tools.published_but_not_permitted_for_the_pilot.slice(0, 3).join(', ')})` : ''}.
              </p>
            </div>
          )}
        </section>

        <section className="rounded-lg border border-border bg-card p-4" aria-label="Run a tool">
          <h2 className="text-sm font-medium text-foreground">2. Run a tool</h2>
          <select aria-label="Tool" value={tool} onChange={(e) => choose(e.target.value)} className="mt-2 w-full rounded-md border border-border bg-background p-2 text-sm">
            <option value="">{tools ? 'Choose a tool' : 'Load the tools first'}</option>
            {tools?.tools.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
          </select>
          <textarea aria-label="Arguments (JSON)" value={argsText} onChange={(e) => setArgsText(e.target.value)} rows={6} spellCheck={false} className="mt-2 w-full rounded-md border border-border bg-background p-2 font-mono text-xs" />
          {!parsed.ok ? <p className="text-xs text-destructive">{parsed.message}</p> : null}
          <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} /> Pin to the version shown above (fails if the tool changed)
          </label>
          <button type="button" onClick={start} disabled={!!busy || !tool || !parsed.ok} className="mt-2 inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy === 'start' ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Run
          </button>
        </section>

        <section className="rounded-lg border border-border bg-card p-4" aria-label="Runs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-foreground">Runs</h2>
            <button type="button" aria-label="Refresh" onClick={() => act('refresh', () => refresh(selected))} className="text-muted-foreground"><RefreshCw className="size-4" /></button>
          </div>
          {rows.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No runs yet.</p> : (
            <ul className="mt-2 space-y-1">
              {rows.map((r) => (
                <li key={r.run_id}>
                  <button type="button" onClick={() => open(r.run_id)} className={`w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${selected === r.run_id ? 'bg-muted' : ''}`}>
                    <span className="font-mono text-xs">{r.tool}</span>
                    <span className="ml-2 text-muted-foreground">{RUN_STATUS_TEXT[r.status] ?? r.status}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="space-y-3">
        {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
        {!view ? <p className="text-sm text-muted-foreground">Load the tools, run one, or choose an earlier run.</p> : (
          <section className="space-y-3" aria-label="Run detail">
            <p className="text-sm text-foreground">
              <span className="font-medium" data-testid="run-status">{RUN_STATUS_TEXT[view.status] ?? view.status}</span>
              <span className="ml-2 font-mono text-xs text-muted-foreground">{view.tool} · {view.run_id}</span>
              {view.spec ? <span className="ml-2 text-xs text-muted-foreground">v{view.spec.version} · scope {view.spec.tenant_scope}</span> : null}
              {isRunLive(view.status) ? <Loader2 className="ml-2 inline size-3.5 animate-spin" /> : null}
            </p>
            {view.error ? (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" data-testid="run-error">
                {view.error_kind ? <strong>{ERROR_KIND_TEXT[view.error_kind] ?? view.error_kind}. </strong> : null}{view.error}
              </p>
            ) : null}

            {canDecide(view.status) && view.pending ? (
              <div className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-3" data-testid="approval">
                <p className="text-sm font-medium text-foreground">This write has NOT happened yet. Review it, then approve or reject.</p>
                <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs">{pretty(view.pending.preview)}</pre>
                <p className="mt-1 text-xs text-muted-foreground">Repeating this same request later will not post twice (idempotency key {view.pending.idempotency_key}).</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => decide('approve')} disabled={!!busy} className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50"><CheckCircle2 className="size-4" /> Approve</button>
                  <button type="button" onClick={() => decide('reject')} disabled={!!busy} className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-1 text-sm disabled:opacity-50"><XCircle className="size-4" /> Reject</button>
                </div>
              </div>
            ) : null}

            {canResume(view.status) ? (
              <button type="button" onClick={resume} disabled={!!busy} className="rounded-md border border-border px-3 py-1 text-sm">Resume</button>
            ) : null}

            {view.result ? (
              <div className="rounded-lg border border-border bg-card p-3">
                <p className="text-sm font-medium text-foreground">Result (validated against the tool&apos;s contract){view.result.idempotent_replay ? ' · replayed from an identical earlier request' : ''}</p>
                <pre className="mt-2 max-h-72 overflow-auto rounded-md bg-muted p-2 text-xs" data-testid="run-result">{pretty(view.result.result)}</pre>
              </div>
            ) : null}

            <div className="rounded-lg border border-border bg-card p-3">
              <p className="text-sm font-medium text-foreground">Steps</p>
              <ol className="mt-1 space-y-0.5 text-xs text-muted-foreground" data-testid="run-trace">
                {view.trace.map((s, i) => <li key={i}><span className="font-mono text-foreground">{s.node}</span> · {s.note}</li>)}
              </ol>
            </div>

            <div className="rounded-lg border border-border bg-card p-3">
              <p className="text-sm font-medium text-foreground">Audit events (this run)</p>
              <table className="mt-1 w-full text-left text-xs" data-testid="run-audit">
                <thead className="text-muted-foreground"><tr><th>Operation</th><th>Tool</th><th>Outcome</th><th>Try</th><th>ms</th><th>Tenant</th><th>User</th><th>Ver.</th></tr></thead>
                <tbody>
                  {view.audit.map((a, i) => (
                    <tr key={i}><td>{a.event}</td><td className="font-mono">{a.tool}</td><td>{a.outcome}</td><td>{a.attempt}</td><td>{a.ms}</td><td>{a.tenant}</td><td>{a.user}</td><td>{a.tool_version ?? ''}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
