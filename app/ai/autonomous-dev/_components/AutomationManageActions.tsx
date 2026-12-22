'use client';

/**
 * Edit / Pause (or Resume) / Delete for one generated automation. Shared by the "Recent automations" list and the module's own
 * AI Stack → Automations tab, so both behave the same.
 *
 * - Edit never touches the running version: it proposes a NEW version from the changed requirement, which must pass the same
 *   isolated test, approval and activation; only activating it replaces the old one (the server archives the old definition).
 * - Pause keeps the definition but nothing can run. Resume undoes it.
 * - Delete asks first. An active automation is paused and then deleted; records it already wrote are not touched.
 */

import { useState } from 'react';
import { Loader2, Pause, Pencil, Play, Trash2 } from 'lucide-react';

import {
  activateModuleAutomation, approveModuleAutomation, deleteModuleAutomation, pauseModuleAutomation, resumeModuleAutomation, reviseModuleAutomation, testModuleAutomation,
  type ModuleAutomationProposal,
} from '@/lib/intelligence/client';
import { readModuleWorkspaceSession } from '@/lib/module-ai/module-ai-stack';

const BTN = 'inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';

function message(e: unknown): string {
  return e instanceof Error ? e.message : 'The request failed.';
}

export function AutomationManageActions({ proposal, onChanged, disabled = false }: {
  proposal: ModuleAutomationProposal;
  /** Called after anything changed on the server, so the caller reloads its list. */
  onChanged: () => void | Promise<void>;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const jobs = proposal.blueprint?.jobs ?? [];
  const [jobId, setJobId] = useState(jobs[0]?.job_id ?? 'job1');
  const currentInstruction = (jobs.find((j) => j.job_id === jobId)?.instruction ?? proposal.blueprint?.instruction ?? '').trim();
  const [text, setText] = useState(proposal.blueprint?.instruction ?? '');
  const pickJob = (id: string) => {
    setJobId(id);
    setText(jobs.find((j) => j.job_id === id)?.instruction ?? '');
    setRevision(null);
  };
  const [revision, setRevision] = useState<ModuleAutomationProposal | null>(null);

  const status = proposal.status;
  const live = status === 'active' || status === 'paused';
  const canEdit = live;

  async function run(label: string, work: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(null);
    }
  }

  const ctx = () => readModuleWorkspaceSession();

  const pause = () => run('pause', async () => { await pauseModuleAutomation(ctx(), proposal.id); await onChanged(); });
  const resume = () => run('resume', async () => { await resumeModuleAutomation(ctx(), proposal.id); await onChanged(); });
  const remove = () => {
    const warn = status === 'active'
      ? `Pause and delete ${proposal.id}? Its agents will be removed from the registry. Records it already wrote are not touched. The old definition is archived on the server.`
      : `Delete ${proposal.id}? This cannot be undone from the screen.`;
    if (!window.confirm(warn)) return;
    void run('delete', async () => {
      if (status === 'active') await pauseModuleAutomation(ctx(), proposal.id);
      await deleteModuleAutomation(ctx(), proposal.id);
      setEditing(false);
      setRevision(null);
      await onChanged();
    });
  };
  const propose = () => run('revise', async () => {
    setRevision(await reviseModuleAutomation(ctx(), proposal.id, { instruction: text.trim(), ...(jobs.length > 1 ? { job: jobId } : {}) }));
    await onChanged();
  });
  const step = (label: string, fn: (id: string) => Promise<ModuleAutomationProposal>, last = false) => run(label, async () => {
    if (!revision) return;
    const next = await fn(revision.id);
    setRevision(next);
    if (last) {
      setEditing(false);
      setRevision(null);
    }
    await onChanged();
  });

  const tooShort = text.trim().length < 10;
  const unchanged = text.trim() === currentInstruction;

  return (
    <div className="w-full space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {canEdit && (
          <button type="button" className={BTN} disabled={disabled || busy !== null} onClick={() => { setEditing((v) => !v); setError(''); }}>
            <Pencil className="size-3" aria-hidden /> Edit
          </button>
        )}
        {status === 'active' && (
          <button type="button" className={BTN} disabled={disabled || busy !== null} onClick={() => void pause()}>
            {busy === 'pause' ? <Loader2 className="size-3 animate-spin" /> : <Pause className="size-3" aria-hidden />} Pause
          </button>
        )}
        {status === 'paused' && (
          <button type="button" className={BTN} disabled={disabled || busy !== null} onClick={() => void resume()}>
            {busy === 'resume' ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" aria-hidden />} Resume
          </button>
        )}
        <button type="button" className={`${BTN} text-red-700 hover:bg-red-50`} disabled={disabled || busy !== null} onClick={remove}>
          {busy === 'delete' ? <Loader2 className="size-3 animate-spin" /> : <Trash2 className="size-3" aria-hidden />} Delete
        </button>
      </div>

      {error && <p role="alert" className="rounded border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}

      {editing && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
          <p className="font-medium text-slate-900">Change what this automation does</p>
          {jobs.length > 1 && (
            <label className="block text-slate-700">
              Which requirement
              <select value={jobId} onChange={(e) => pickJob(e.target.value)} className="mt-1 w-full rounded border border-slate-300 bg-white p-1.5 text-xs">
                {jobs.map((j) => <option key={j.job_id} value={j.job_id}>{j.job_title || j.instruction.slice(0, 70)}</option>)}
              </select>
              <span className="mt-0.5 block text-[11px] text-slate-500">Only this one changes; the other requirements are kept exactly as they are.</span>
            </label>
          )}          <p className="text-slate-600">The current version keeps running until the new version is tested, approved and activated.</p>
          <textarea
            value={text}
            onChange={(e) => { setText(e.target.value); setRevision(null); }}
            rows={3}
            className="w-full rounded border border-slate-300 bg-white p-2 text-xs"
            aria-label="Changed requirement"
          />
          {!revision && (
            <button type="button" className={`${BTN} bg-slate-900 text-white hover:bg-slate-800`} disabled={busy !== null || tooShort || unchanged} onClick={() => void propose()}>
              {busy === 'revise' ? <Loader2 className="size-3 animate-spin" /> : null} Propose the changed version
            </button>
          )}
          {unchanged && <span className="ml-2 text-slate-500">Change the text first.</span>}

          {revision && (
            <div className="space-y-2 rounded border border-slate-200 bg-white p-2.5">
              <p className="font-medium text-slate-900">New version {revision.id}{revision.revision ? ` (version ${revision.revision})` : ''} · {revision.status}</p>
              {(revision.blueprint?.notes ?? []).slice(-1).map((n) => <p key={n} className="text-slate-600">{n}</p>)}
              {!revision.validation?.valid && (
                <ul className="list-disc pl-4 text-red-700">{revision.validation.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              )}
              {revision.test && (
                <p className={revision.test.passed ? 'text-emerald-700' : 'text-red-700'}>
                  Isolated test: {revision.test.passed ? 'all scenarios passed' : `${revision.test.scenarios.filter((s) => !s.passed).length} scenario(s) failed`}
                </p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {revision.validation?.valid && !revision.test?.passed && revision.status !== 'approved' && (
                  <button type="button" className={BTN} disabled={busy !== null} onClick={() => void step('test', (id) => testModuleAutomation(ctx(), id))}>
                    {busy === 'test' ? <Loader2 className="size-3 animate-spin" /> : null} Run isolated test
                  </button>
                )}
                {revision.status === 'tested' && (
                  <button type="button" className={BTN} disabled={busy !== null} onClick={() => void step('approve', (id) => approveModuleAutomation(ctx(), id))}>
                    {busy === 'approve' ? <Loader2 className="size-3 animate-spin" /> : null} Approve
                  </button>
                )}
                {revision.status === 'approved' && (
                  <button type="button" className={`${BTN} bg-slate-900 text-white hover:bg-slate-800`} disabled={busy !== null} onClick={() => void step('activate', (id) => activateModuleAutomation(ctx(), id), true)}>
                    {busy === 'activate' ? <Loader2 className="size-3 animate-spin" /> : null} Activate new version (replaces the current one)
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
