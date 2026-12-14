'use client';

/**
 * Autonomous Development workflow: projects, repositories, requirements, tasks, agents and approvals, all through the backend API
 * reference (/api/ai/autonomous-dev). Every button is one documented call; what to offer next comes from `progress.phase`.
 */

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

import { autonomousDev as api, type DevProgress, type DevRow } from '@/lib/intelligence/client';
import { MANUAL_STATUSES, PHASE_TEXT, isFinished, nextAction } from '@/lib/intelligence/dev-workflow';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

import { SectionCard } from '../../_components/console-ui';
import { Notice } from '../../orchestration/_components/ui';
import { errorMessage } from '../../orchestration/_components/useOrchestration';

const btn = 'inline-flex h-8 items-center gap-1.5 rounded border border-border bg-background px-3 text-xs font-medium hover:bg-muted disabled:opacity-50';
const primary = 'inline-flex h-8 items-center gap-1.5 rounded bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50';
const input = 'h-8 w-full rounded border border-border bg-background px-2 text-sm';
const s = (v: unknown) => (v == null ? '' : String(v));

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-xs font-medium text-foreground">{label}{children}</label>;
}

export function DevWorkflowPanel() {
  const ctx = readModuleWorkspaceSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [projects, setProjects] = useState<DevRow[]>([]);
  const [project, setProject] = useState<number | null>(null);
  const [repos, setRepos] = useState<DevRow[]>([]);
  const [reqs, setReqs] = useState<DevRow[]>([]);
  const [req, setReq] = useState<number | null>(null);
  const [progress, setProgress] = useState<DevProgress | null>(null);
  const [tasks, setTasks] = useState<DevRow[]>([]);
  const [execs, setExecs] = useState<{ task: number; rows: DevRow[] } | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);

  const act = useCallback(async (label: string, work: () => Promise<void>) => {
    setBusy(label); setError(''); setNote('');
    try { await work(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  }, []);

  const loadProjects = useCallback(() => act('projects', async () => { setProjects((await api.listProjects(ctx, { per_page: 100 })).items); }), [act]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadProject = useCallback(async (id: number) => {
    const [r, q] = await Promise.all([api.listRepositories(ctx, id), api.listRequirements(ctx, { project_id: id, per_page: 100 })]);
    setRepos(r); setReqs(q.items);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const loadRequirement = useCallback(async (id: number) => {
    const [p, t] = await Promise.all([api.requirementProgress(ctx, id).catch(() => null), api.requirementTasks(ctx, id)]);
    setProgress(p); setTasks(t); setAnswers((p?.questions ?? []).map(() => ''));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadProjects(); }, [loadProjects]);

  const pick = (id: number) => void act('project', async () => { setProject(id); setReq(null); setProgress(null); setTasks([]); await loadProject(id); });
  const open = (id: number) => void act('requirement', async () => { setReq(id); setExecs(null); await loadRequirement(id); });
  const refresh = async () => { if (project) await loadProject(project); if (req) await loadRequirement(req); };

  const submit = (e: FormEvent<HTMLFormElement>, work: (f: FormData) => Promise<void>, label: string) => {
    e.preventDefault();
    const form = e.currentTarget;
    void act(label, async () => { await work(new FormData(form)); form.reset(); await refresh(); });
  };

  const next = progress ? nextAction(progress.phase) : null;
  const runCall = (label: string, call: () => Promise<unknown>, done?: string) => void act(label, async () => { await call(); if (done) setNote(done); await refresh(); await loadProjects(); });

  return (
    <SectionCard title="Development requirements" description="Write a requirement, let the development agents analyse it, approve the plan, and follow the tasks. A person approves the plan, sensitive files, commits and pull requests.">
      <div className="space-y-5">
        {error && <Notice>{error}</Notice>}
        {note && <Notice tone="info">{note}</Notice>}
        {busy && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" /> Working…</p>}

        <section aria-label="Projects" className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">1 · Projects</h3>
          <ul className="flex flex-wrap gap-2">
            {projects.map((p) => (
              <li key={p.id} className="flex items-center gap-1">
                <button type="button" onClick={() => pick(p.id)} className={`${btn} ${project === p.id ? 'border-primary bg-primary/10' : ''}`} aria-pressed={project === p.id}>{s(p.name)} <span className="text-muted-foreground">{s(p.status)}</span></button>
              </li>
            ))}
            {projects.length === 0 && <li className="text-xs text-muted-foreground">No project yet.</li>}
          </ul>
          <form onSubmit={(e) => submit(e, async (f) => { await api.createProject(ctx, { project_key: s(f.get('key')).toLowerCase(), name: s(f.get('name')), description: s(f.get('description')) || null }); await loadProjects(); }, 'create project')} className="grid gap-2 sm:grid-cols-4">
            <Field label="Key (a-z, 0-9, - _)"><input name="key" required minLength={2} maxLength={60} className={input} /></Field>
            <Field label="Name"><input name="name" required maxLength={150} className={input} /></Field>
            <Field label="Description"><input name="description" maxLength={2000} className={input} /></Field>
            <div className="flex items-end"><button className={primary} disabled={!!busy}>Create project</button></div>
          </form>
          {project && (() => {
            const p = projects.find((x) => x.id === project);
            return p ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} disabled={!!busy} onClick={() => runCall('archive', () => api.updateProject(ctx, p.id, { status: p.status === 'archived' ? 'active' : 'archived' }))}>{p.status === 'archived' ? 'Make active' : 'Archive project'}</button>
                <button type="button" className={`${btn} text-destructive`} disabled={!!busy} onClick={() => { if (window.confirm(`Delete project "${s(p.name)}"? Its records are kept but marked deleted.`)) void act('delete project', async () => { await api.deleteProject(ctx, p.id); setProject(null); setReqs([]); setRepos([]); await loadProjects(); }); }}>Delete project</button>
              </div>
            ) : null;
          })()}
        </section>

        {project && (
          <section aria-label="Repositories" className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">2 · Repositories</h3>
            <ul className="text-xs text-muted-foreground">
              {repos.map((r) => <li key={r.id}>{s(r.name)} · {s(r.provider)} · branch {s(r.default_branch)}{(projects.find((p) => p.id === project)?.default_repository_id === r.id) ? ' · default' : ''}</li>)}
              {repos.length === 0 && <li>No repository yet.</li>}
            </ul>
            <div className="flex flex-wrap gap-2">
              {repos.filter((r) => projects.find((p) => p.id === project)?.default_repository_id !== r.id).map((r) => (
                <button key={r.id} type="button" className={btn} disabled={!!busy} onClick={() => runCall('default repo', () => api.updateProject(ctx, project, { default_repository_id: r.id }), `${s(r.name)} is now the default repository.`)}>Make “{s(r.name)}” default</button>
              ))}
            </div>
            <form onSubmit={(e) => submit(e, async (f) => { await api.addRepository(ctx, project, { name: s(f.get('name')), provider: 'sandbox_seed', seed_path: s(f.get('seed')), default_branch: s(f.get('branch')) || undefined, stack: s(f.get('stack')) ? s(f.get('stack')).split(',').map((x) => x.trim()).filter(Boolean) : undefined, test_command: s(f.get('test')) ? s(f.get('test')).trim().split(/\s+/) : undefined }); }, 'add repository')} className="grid gap-2 sm:grid-cols-5">
              <Field label="Name"><input name="name" required className={input} /></Field>
              <Field label="Seed folder (server path)"><input name="seed" required className={input} placeholder="/srv/dev-pilot/seeds/…" /></Field>
              <Field label="Branch"><input name="branch" className={input} placeholder="main" /></Field>
              <Field label="Stack (comma)"><input name="stack" className={input} placeholder="php" /></Field>
              <Field label="Test command"><input name="test" className={input} placeholder="php tests/run.php" /></Field>
              <div className="sm:col-span-5"><button className={primary} disabled={!!busy}>Add repository</button></div>
            </form>
          </section>
        )}

        {project && (
          <section aria-label="Requirements" className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">3 · Requirements</h3>
            <ul className="flex flex-wrap gap-2">
              {reqs.map((r) => <li key={r.id}><button type="button" onClick={() => open(r.id)} aria-pressed={req === r.id} className={`${btn} ${req === r.id ? 'border-primary bg-primary/10' : ''}`}>{s(r.reference)} · {s(r.title)} <span className="text-muted-foreground">{s(r.status)}</span></button></li>)}
              {reqs.length === 0 && <li className="text-xs text-muted-foreground">No requirement yet.</li>}
            </ul>
            <form onSubmit={(e) => submit(e, async (f) => { const r = await api.createRequirement(ctx, project, { title: s(f.get('title')), body: s(f.get('body')), type: s(f.get('type')) === 'technical' ? 'technical' : 'functional', priority: Number(f.get('priority') || 3) }); setReq(r.id); await loadRequirement(r.id); }, 'create requirement')} className="grid gap-2 sm:grid-cols-4">
              <div className="sm:col-span-2"><Field label="Title"><input name="title" required maxLength={200} className={input} /></Field></div>
              <Field label="Type"><select name="type" className={input}><option value="functional">Functional</option><option value="technical">Technical</option></select></Field>
              <Field label="Priority (1 highest – 4)"><input name="priority" type="number" min={1} max={4} defaultValue={3} className={input} /></Field>
              <div className="sm:col-span-4"><Field label="What should be built (5–4000 characters)"><textarea name="body" required minLength={5} maxLength={4000} rows={3} className="mt-0 w-full rounded border border-border bg-background p-2 text-sm font-normal" /></Field></div>
              <div><button className={primary} disabled={!!busy}>Create requirement</button></div>
            </form>
          </section>
        )}

        {req && progress && next && (
          <section aria-label="Requirement progress" className="space-y-3 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">{progress.requirement.reference} · {progress.requirement.title}</h3>
              <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs">{PHASE_TEXT[progress.phase]}</span>
            </div>
            <p className="text-xs text-muted-foreground">{next.hint}</p>

            <div className="flex flex-wrap gap-2">
              {next.kind === 'start' && <button type="button" className={primary} disabled={!!busy} onClick={() => runCall('start', () => api.startRequirement(ctx, req), 'The analysis ran as far as it can without a person.')}>{next.label}</button>}
              {(next.kind === 'advance' || next.kind === 'decide' || next.kind === 'fix') && <button type="button" className={next.kind === 'advance' ? primary : btn} disabled={!!busy || next.kind === 'fix'} onClick={() => runCall('advance', () => api.advanceRequirement(ctx, req), 'The run continued as far as it can without a person.')}>Continue the run</button>}
              {!isFinished(progress.phase) && <button type="button" className={`${btn} text-destructive`} disabled={!!busy} onClick={() => { if (window.confirm('Cancel this requirement? Unfinished tasks are cancelled and pending approvals rejected.')) runCall('cancel', () => api.cancelRequirement(ctx, req)); }}>Cancel requirement</button>}
              <button type="button" className={btn} disabled={!!busy} onClick={() => open(req)}>Refresh</button>
            </div>

            {next.kind === 'clarify' && (
              <form onSubmit={(e) => { e.preventDefault(); runCall('clarify', () => api.answerClarifications(ctx, req, answers), 'Answers recorded. Continue the run.'); }} className="space-y-2">
                {progress.questions.map((q, i) => (
                  <Field key={i} label={q}><input value={answers[i] ?? ''} required maxLength={1000} onChange={(e) => setAnswers((a) => a.map((x, j) => (j === i ? e.target.value : x)))} className={input} /></Field>
                ))}
                <button className={primary} disabled={!!busy}>Send answers</button>
              </form>
            )}

            {progress.pending_approvals.length > 0 && (
              <ul aria-label="Waiting for you" className="space-y-2">
                {progress.pending_approvals.map((a) => (
                  <li key={a.id} className="rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
                    <p className="text-foreground"><b>{a.kind.replace('_', ' ')}:</b> {a.summary}</p>
                    <div className="mt-1 flex gap-2">
                      <button type="button" className={primary} disabled={!!busy} onClick={() => runCall('approve', () => api.decideApproval(ctx, a.id, 'approve'), 'Approved. Continue the run.')}>Approve</button>
                      <button type="button" className={btn} disabled={!!busy} onClick={() => runCall('reject', () => api.decideApproval(ctx, a.id, 'reject'), 'Rejected.')}>Reject</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {progress.stuck.length > 0 && <ul className="text-xs text-destructive">{progress.stuck.map((t) => <li key={t.reference}>{t.reference} {t.title}: {t.reason}</li>)}</ul>}
          </section>
        )}

        {req && (
          <section aria-label="Tasks" className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">4 · Tasks</h3>
            <ul className="divide-y divide-border text-xs">
              {tasks.map((t) => {
                const assignment = t.assignment as { agent_key?: string } | null;
                const deps = (t.depends_on as number[] | undefined) ?? [];
                return (
                  <li key={t.id} className="space-y-1 py-2">
                    <p className="text-sm text-foreground">{s(t.reference)} · {s(t.title)} <span className="text-muted-foreground">{s(t.task_type)} · {s(t.status)}</span></p>
                    <p className="text-muted-foreground">Agent: {assignment?.agent_key ?? 'none'}{deps.length ? ` · waits for task ${deps.join(', ')}` : ''}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {assignment ? <button type="button" className={btn} disabled={!!busy} onClick={() => runCall('release', () => api.releaseAgent(ctx, t.id))}>Release agent</button> : <button type="button" className={btn} disabled={!!busy} onClick={() => runCall('assign', () => api.assignAgent(ctx, t.id))}>Assign default agent</button>}
                      <select aria-label={`Set status of ${s(t.reference)}`} defaultValue="" className="h-8 rounded border border-border bg-background px-1 text-xs" onChange={(e) => { const v = e.target.value as (typeof MANUAL_STATUSES)[number]; e.target.value = ''; if (v) runCall('status', () => api.setTaskStatus(ctx, t.id, v)); }}>
                        <option value="">Set status…</option>{MANUAL_STATUSES.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                      <select aria-label={`Add dependency to ${s(t.reference)}`} defaultValue="" className="h-8 rounded border border-border bg-background px-1 text-xs" onChange={(e) => { const v = Number(e.target.value); e.target.value = ''; if (v) runCall('dependency', () => api.addDependency(ctx, t.id, v)); }}>
                        <option value="">Waits for…</option>{tasks.filter((o) => o.id !== t.id && !deps.includes(o.id)).map((o) => <option key={o.id} value={o.id}>{s(o.reference)}</option>)}
                      </select>
                      {deps.map((d) => <button key={d} type="button" className={btn} disabled={!!busy} onClick={() => runCall('remove dependency', () => api.removeDependency(ctx, t.id, d))}>Stop waiting for {d}</button>)}
                      <button type="button" className={btn} disabled={!!busy} onClick={() => void act('executions', async () => setExecs({ task: t.id, rows: await api.taskExecutions(ctx, t.id) }))}>History</button>
                    </div>
                    {execs?.task === t.id && (
                      <ul className="rounded bg-muted/40 p-2">
                        {execs.rows.length === 0 && <li className="text-muted-foreground">This task has not run yet.</li>}
                        {execs.rows.map((x) => <li key={x.id}>Attempt {s(x.attempt)} · {s(x.agent_key)} · <b>{s(x.status)}</b>{(x.output as { summary?: string } | null)?.summary ? ` — ${(x.output as { summary?: string }).summary}` : ''}{x.safe_error ? ` — ${s(x.safe_error)}` : ''}</li>)}
                      </ul>
                    )}
                  </li>
                );
              })}
              {tasks.length === 0 && <li className="py-2 text-muted-foreground">No tasks yet. They are created by the first “Continue the run” after the plan is approved.</li>}
            </ul>
            {!isFinished(progress?.phase ?? 'draft') && (
              <form onSubmit={(e) => submit(e, async (f) => { await api.createTask(ctx, req, { title: s(f.get('title')), task_type: s(f.get('type')) as 'coding' }); }, 'create task')} className="grid gap-2 sm:grid-cols-4">
                <div className="sm:col-span-2"><Field label="Add a task"><input name="title" required maxLength={200} className={input} /></Field></div>
                <Field label="Type"><select name="type" className={input}>{['analysis', 'coding', 'testing', 'review', 'integration'].map((t) => <option key={t}>{t}</option>)}</select></Field>
                <div className="flex items-end"><button className={btn} disabled={!!busy}>Add task</button></div>
              </form>
            )}
          </section>
        )}
      </div>
    </SectionCard>
  );
}
