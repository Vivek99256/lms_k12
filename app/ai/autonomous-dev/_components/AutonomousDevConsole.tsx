'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Play, RefreshCw, XCircle } from 'lucide-react';

import { listAutonomousProjects } from '@/lib/intelligence/client';
import { DevExample } from './DevExample';
import { suggestRequirements } from '@/lib/intelligence/dev-suggestions';
import {
  STATUS_TEXT, canCancel, canResume, isLive, orchestratorRequest,
  type OrchestratorTaskView, type PendingApproval,
} from '@/lib/intelligence/autonomous-dev';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

type Project = { id: number; project_key: string; name: string };
type TaskRow = Pick<OrchestratorTaskView, 'task_id' | 'status' | 'phase' | 'requirement' | 'error' | 'created_at'>;

export function AutonomousDevConsole() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [rows, setRows] = useState<TaskRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<OrchestratorTaskView | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const token = () => readModuleWorkspaceSession().token;
  const call = useCallback(<T,>(method: 'GET' | 'POST', path: string, payload?: unknown) => orchestratorRequest<T>(token(), method, path, payload), []);

  const refresh = useCallback(async (id: string | null) => {
    const list = await call<{ items: TaskRow[] }>('GET', 'tasks?limit=50');
    setRows(list.items);
    if (id) setView(await call<OrchestratorTaskView>('GET', `tasks/${encodeURIComponent(id)}`));
  }, [call]);

  useEffect(() => {
    listAutonomousProjects(readModuleWorkspaceSession()).then((r) => { setProjects(r.items); setProjectId((cur) => cur || (r.items.length === 1 ? String(r.items[0].id) : cur)); }).catch((e) => setError(String(e?.message ?? e)));
    Promise.resolve().then(() => refresh(null)).catch((e) => setError(String(e?.message ?? e)));
  }, [refresh]);

  // Poll only while the run is moving by itself; a run waiting for a person does not change until they act.
  useEffect(() => {
    if (!selected || !view || !isLive(view.status)) return;
    const timer = setInterval(() => refresh(selected).catch((e) => setError(String(e?.message ?? e))), 4000);
    return () => clearInterval(timer);
  }, [selected, view, refresh]);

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

  const open = (id: string) => act('open', async () => { setSelected(id); setAnswers([]); await refresh(id); });
  const submit = () => act('submit', async () => {
    const created = await call<OrchestratorTaskView>('POST', 'tasks', { product: 'k12', task_type: 'development_requirement', input: { project_id: Number(projectId), title: title.trim(), body: body.trim() } });
    setSelected(created.task_id);
    await refresh(created.task_id);
  });
  const decide = (a: PendingApproval, decision: 'approve' | 'reject') => act(`d${a.id}`, async () => {
    await call('POST', `tasks/${encodeURIComponent(view!.task_id)}/decision`, { decision, approval_ids: [a.id], ...(notes.trim() ? { note: notes.trim() } : {}) });
    setNotes('');
    await refresh(view!.task_id);
  });
  const simple = (path: 'cancel' | 'resume') => act(path, async () => { await call('POST', `tasks/${encodeURIComponent(view!.task_id)}/${path}`); await refresh(view!.task_id); });
  const clarify = () => act('clarify', async () => { await call('POST', `tasks/${encodeURIComponent(view!.task_id)}/clarifications`, { answers }); await refresh(view!.task_id); });

  const selectedProject = projects.find((p) => String(p.id) === projectId) ?? null;
  const suggestions = suggestRequirements(selectedProject);
  const pending = view?.pending;
  const canSubmit = !busy && projectId && title.trim().length > 0 && body.trim().length >= 5;

  async function createProject(name: string, key: string) {
    await call('POST', 'backend/projects', { project_key: key, name });
    const r = await listAutonomousProjects(readModuleWorkspaceSession());
    setProjects(r.items);
    if (r.items[0]) setProjectId(String(r.items[0].id));
  }

  return (
    <div className="space-y-4">
    <DevExample hasProjects={projects.length > 0} onCreated={createProject} />
    <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
      <div className="space-y-4">
        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="text-sm font-medium text-foreground">New requirement</h2>
          <select aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className="mt-2 w-full rounded-md border border-border bg-background p-2 text-sm">
            <option value="">{projects.length ? 'Choose a project' : 'No active projects'}</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.project_key})</option>)}
          </select>
          {projects.length > 0 && (
            <ul aria-label="Active projects" className="mt-2 space-y-1">
              {projects.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setProjectId(String(p.id))} aria-pressed={String(p.id) === projectId}
                    className={`flex w-full items-center justify-between rounded border px-2 py-1 text-left text-xs ${String(p.id) === projectId ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                    <span className="font-medium">{p.name}</span><span>{p.project_key} · active</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selectedProject && suggestions.length > 0 && (
            <div className="mt-2 rounded border border-border bg-background p-2">
              <p className="text-xs font-medium text-foreground">Not sure what to write? Pick a suggestion for {selectedProject.name}</p>
              <ul className="mt-1 space-y-1">
                {suggestions.map((sg) => (
                  <li key={sg.title}>
                    <button type="button" onClick={() => { setTitle(sg.title); setBody(sg.body); }} className="w-full rounded border border-border px-2 py-1 text-left text-xs hover:bg-muted">
                      <span className="font-medium">{sg.title}</span>
                      <span className="mt-0.5 block text-muted-foreground">{sg.body}</span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-muted-foreground">Choosing one fills the title and message below. You can edit them before pressing Analyse and plan. Nothing is sent until you do.</p>
            </div>
          )}
          <input aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Title" className="mt-2 w-full rounded-md border border-border bg-background p-2 text-sm" />
          <textarea aria-label="Requirement" value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={4000} placeholder="What should be built?" className="mt-2 w-full rounded-md border border-border bg-background p-2 text-sm" />
          <button type="button" onClick={submit} disabled={!canSubmit} className="mt-2 inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
            {busy === 'submit' ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Analyse and plan
          </button>
        </section>

        <section className="rounded-lg border border-border bg-card p-4" aria-label="Tasks">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-foreground">Your institute&apos;s runs</h2>
            <button type="button" aria-label="Refresh" onClick={() => act('refresh', () => refresh(selected))} className="text-muted-foreground"><RefreshCw className="size-4" /></button>
          </div>
          {rows.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No runs yet.</p> : (
            <ul className="mt-2 space-y-1">
              {rows.map((r) => (
                <li key={r.task_id}>
                  <button type="button" onClick={() => open(r.task_id)} className={`w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${selected === r.task_id ? 'bg-muted' : ''}`}>
                    <span className="font-mono text-xs">{r.requirement.reference ?? r.task_id}</span>
                    <span className="ml-2 text-muted-foreground">{STATUS_TEXT[r.status] ?? r.status}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="space-y-3">
        {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p> : null}
        {!view ? <p className="text-sm text-muted-foreground">Choose a run, or start a new requirement.</p> : (
          <section className="space-y-3" aria-label="Run detail">
            <p className="text-sm text-foreground">
              <span className="font-medium" data-testid="run-status">{STATUS_TEXT[view.status]}</span>
              <span className="ml-2 font-mono text-xs text-muted-foreground">{view.requirement.reference ?? view.task_id}</span>
              {isLive(view.status) ? <Loader2 className="ml-2 inline size-3.5 animate-spin" /> : null}
            </p>
            {view.error ? <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{view.error}</p> : null}

            {pending?.kind === 'clarification' ? (
              <div className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-3">
                <p className="text-sm font-medium text-foreground">The analyst needs answers</p>
                {pending.questions.map((q, i) => (
                  <label key={i} className="mt-2 block text-sm text-muted-foreground">{q}
                    <input value={answers[i] ?? ''} onChange={(e) => setAnswers((a) => { const n = [...a]; n[i] = e.target.value; return n; })} maxLength={1000} className="mt-1 w-full rounded-md border border-border bg-background p-1.5 text-sm" />
                  </label>
                ))}
                <button type="button" onClick={clarify} disabled={!!busy || pending.questions.some((_, i) => !(answers[i] ?? '').trim())} className="mt-2 rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50">Send answers</button>
              </div>
            ) : null}

            {pending?.kind === 'approval' ? (
              <ul className="space-y-3" aria-label="Approvals waiting for you">
                {pending.approvals.map((a) => (
                  <li key={a.id} className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-3">
                    <p className="text-sm font-medium text-foreground">{a.kind.replace(/_/g, ' ')}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{a.summary}</p>
                    {a.diff ? (
                      <div className="mt-2">
                        <p className="text-xs font-medium text-foreground">The change you are approving</p>
                        <pre aria-label={`Code change for approval ${a.id}`} className="mt-1 max-h-72 overflow-auto rounded-md border border-border bg-background p-2 text-xs leading-snug">
                          {a.diff.split('\n').map((line, i) => (
                            <span key={i} className={line.startsWith('+') && !line.startsWith('+++') ? 'block bg-emerald-500/15' : line.startsWith('-') && !line.startsWith('---') ? 'block bg-rose-500/15' : 'block'}>{line || ' '}</span>
                          ))}
                        </pre>
                      </div>
                    ) : null}
                    <input aria-label={`Note for approval ${a.id}`} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder="Optional note" className="mt-2 w-full rounded-md border border-border bg-background p-1.5 text-sm" />
                    <div className="mt-2 flex gap-2">
                      <button type="button" disabled={!!busy} onClick={() => decide(a, 'approve')} className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-sm text-white disabled:opacity-50"><CheckCircle2 className="size-4" /> Approve</button>
                      <button type="button" disabled={!!busy} onClick={() => decide(a, 'reject')} className="inline-flex items-center gap-1 rounded-md bg-destructive px-3 py-1 text-sm text-white disabled:opacity-50"><XCircle className="size-4" /> Reject</button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex gap-2">
              {canResume(view.status) ? <button type="button" disabled={!!busy} onClick={() => simple('resume')} className="rounded-md bg-primary px-3 py-1 text-sm text-primary-foreground disabled:opacity-50">Resume</button> : null}
              {canCancel(view.status) ? <button type="button" disabled={!!busy} onClick={() => simple('cancel')} className="rounded-md border border-border px-3 py-1 text-sm disabled:opacity-50">Cancel this requirement</button> : null}
            </div>

            {view.tasks.length ? (
              <table className="w-full text-sm" aria-label="Tasks of this requirement">
                <thead><tr className="text-left text-xs text-muted-foreground"><th>Task</th><th>Type</th><th>Agent</th><th>Status</th><th>Depends on</th></tr></thead>
                <tbody>
                  {view.tasks.map((t) => (
                    <tr key={t.id} className="border-t border-border">
                      <td className="py-1"><span className="font-mono text-xs">{t.reference}</span> {t.title}</td>
                      <td>{t.task_type}</td><td className="font-mono text-xs">{t.agent ?? '-'}</td><td>{t.status}</td>
                      <td className="font-mono text-xs">{t.depends_on.length ? t.depends_on.join(', ') : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}

            <details className="rounded-lg border border-border bg-card p-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">History ({view.trace.length} steps)</summary>
              <ol className="mt-2 space-y-1 text-xs text-muted-foreground">
                {view.trace.map((t, i) => <li key={i}><span className="font-mono">{t.node}</span> · {t.note}{t.agent ? ` · ${t.agent}` : ''} · {t.at}</li>)}
              </ol>
            </details>
          </section>
        )}
      </div>
    </div>
    </div>
  );
}
