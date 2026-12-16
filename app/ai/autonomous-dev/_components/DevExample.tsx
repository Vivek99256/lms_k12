'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';

/** A sample run, written out so a new person can see what the screen does. It is an illustration, not data from this institute. */
const STEPS: Array<{ who: string; does: string; sample: string; you?: string }> = [
  { who: 'You', does: 'Write the requirement in plain words.', sample: 'Title: “Low-stock warning”. Body: “Show a red badge on the Inventory dashboard when an item’s quantity is below its reorder level.”' },
  { who: 'Requirement analyst', does: 'Reads it, checks it against the project, and asks questions if it is vague.', sample: 'Question: “Should the badge also appear for items with no reorder level set?”', you: 'You answer the question, then press Continue.' },
  { who: 'Manager', does: 'Splits it into ordered tasks with dependencies.', sample: '1) Add the reorder-level check (code). 2) Show the badge (code). 3) Add tests. 4) Review. Tasks 2 and 3 wait for task 1.', you: 'The plan stops here. You read it and Approve or Reject.' },
  { who: 'Code development', does: 'Changes files in a sandbox copy, never in the real project.', sample: 'Changes 2 files in the sandbox. If a file is sensitive (for example login or fees), it pauses for your approval first.', you: 'You approve or reject any sensitive file change.' },
  { who: 'Testing', does: 'Runs the repository’s own tests in the sandbox.', sample: 'Result: 14 passed, 0 failed. A task fails unless the tests pass.' },
  { who: 'Code review', does: 'Reads the sandbox changes and gives a verdict.', sample: 'Verdict: approve, with one suggestion. A task fails unless the verdict is approve.' },
  { who: 'GitHub integration', does: 'Prepares a commit and pull request from the sandbox.', sample: 'Only after review approves, and only with your approval. It is never retried automatically.', you: 'You approve before anything leaves the sandbox.' },
];

export function DevExample({ hasProjects, onCreated }: { hasProjects: boolean; onCreated: (name: string, key: string) => Promise<void> }) {
  return (
    <div className="space-y-3">
      <details open={!hasProjects} className="rounded-lg border border-border bg-card p-4 text-sm">
        <summary className="cursor-pointer font-semibold text-card-foreground">A worked example: from one sentence to a reviewed change</summary>
        <p className="mt-2 rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs text-amber-800">
          This is a sample written for illustration. It is not data from your institute, and nothing here has been run.
        </p>
        <ol className="mt-3 space-y-2">
          {STEPS.map((s, i) => (
            <li key={s.who} className="rounded border border-border bg-background p-2.5 text-xs">
              <p className="font-semibold text-foreground">{i + 1}. {s.who} <span className="font-normal text-muted-foreground">— {s.does}</span></p>
              <p className="mt-1 text-muted-foreground">Example: {s.sample}</p>
              {s.you && <p className="mt-1 font-medium text-primary">Your part: {s.you}</p>}
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          <b className="text-foreground">Outcome:</b> a requirement, its task plan, each agent’s result, your decisions and a record of who did what, all in one run you can reopen. The real project
          is untouched until you approve the last step.
        </p>
      </details>

      {!hasProjects && <CreateProject onCreated={onCreated} />}
    </div>
  );
}

function CreateProject({ onCreated }: { onCreated: (name: string, key: string) => Promise<void> }) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = name.trim().length >= 3 && /^[a-z0-9][a-z0-9_-]{1,58}$/.test(key) && ok;

  async function create() {
    setBusy(true);
    setError('');
    try {
      await onCreated(name.trim(), key);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-border bg-card p-4 text-sm" aria-label="Set up the first project">
      <h2 className="font-semibold text-card-foreground">Why this tab is empty, and the first step</h2>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        A requirement has to belong to a <b>project</b>: a named container that holds its requirements, tasks and runs. This institute has no active project yet, so the New requirement form
        has nothing to choose and “Analyse and plan” stays greyed out. That is why you see no runs.
      </p>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <input aria-label="Project name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Project name, e.g. Inventory improvements" className="rounded-md border border-border bg-background p-2 text-sm" />
        <input aria-label="Project key" value={key} onChange={(e) => setKey(e.target.value.toLowerCase())} maxLength={60} placeholder="key: lowercase letters, numbers, - or _" className="rounded-md border border-border bg-background p-2 text-sm" />
      </div>
      <label className="mt-2 flex items-start gap-2 text-xs">
        <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-0.5" />
        <span>I understand this creates <b>one real project record</b> in the database. It runs nothing and changes no code.</span>
      </label>
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
      <button type="button" disabled={!valid || busy} onClick={create} className="mt-2 inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
        {busy && <Loader2 className="size-4 animate-spin" />} Create project
      </button>
      <p className="mt-2 text-xs text-muted-foreground">Administrators only. If Autonomous Development is switched off on the backend, this will say so and nothing is created.</p>
    </section>
  );
}
