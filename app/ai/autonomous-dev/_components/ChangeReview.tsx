'use client';

/**
 * Review screen for a finished requirement: every changed file with a coloured before/after view beside a file list, then one
 * card per repository (Backend, Frontend) that is committed and pushed one at a time. Display only: it changes nothing itself.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, FileCode2, GitBranch, Loader2, Play, Server, MonitorSmartphone } from 'lucide-react';

import type { DevGitPlan, DevGitPublished, DevLiveFile } from '@/lib/intelligence/client';

export type DiffRow = { kind: 'hunk' | 'add' | 'del' | 'ctx'; oldNo: number | null; newNo: number | null; text: string };

/**
 * Turns the server's diff into rows with line numbers. The server writes "--- a/file", "+++ b/file" and then every line of the
 * file marked "+", "-" or " " (with or without "@@ -a,b +c,d @@" hunk headers), so both forms are read. Long runs of unchanged
 * lines are folded to a few lines around each change.
 */
export function parseDiff(diff: string): DiffRow[] {
  const all: DiffRow[] = [];
  let o = 1; let n = 1; let inBody = false;
  for (const line of diff.replace(/\r\n/g, '\n').split('\n')) {
    if (!inBody) {
      if (line.startsWith('+++ ')) inBody = true;
      continue;
    }
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (h) { o = Number(h[1]); n = Number(h[2]); all.push({ kind: 'hunk', oldNo: null, newNo: null, text: h[3].trim() }); continue; }
    if (line.startsWith('@@')) { all.push({ kind: 'hunk', oldNo: null, newNo: null, text: line.replace(/^@@\s*|\s*@@$/g, '') }); continue; }
    if (line.startsWith('+')) all.push({ kind: 'add', oldNo: null, newNo: n++, text: line.slice(1) });
    else if (line.startsWith('-')) all.push({ kind: 'del', oldNo: o++, newNo: null, text: line.slice(1) });
    else if (line.startsWith('\\')) continue;
    else all.push({ kind: 'ctx', oldNo: o++, newNo: n++, text: line.startsWith(' ') ? line.slice(1) : line });
  }
  while (all.length > 0 && all[all.length - 1].kind === 'ctx' && all[all.length - 1].text === '') all.pop();

  const KEEP = 3;
  const changed = all.map((r) => r.kind === 'add' || r.kind === 'del');
  if (!changed.some(Boolean)) return all.filter((r) => r.kind === 'hunk');
  const near = all.map((_, i) => { for (let d = -KEEP; d <= KEEP; d++) if (changed[i + d]) return true; return false; });
  const out: DiffRow[] = [];
  for (let i = 0; i < all.length;) {
    if (all[i].kind !== 'ctx' || near[i]) { out.push(all[i]); i++; continue; }
    let k = i; while (k < all.length && all[k].kind === 'ctx' && !near[k]) k++;
    out.push({ kind: 'hunk', oldNo: null, newNo: null, text: `${k - i} unchanged line${k - i === 1 ? '' : 's'}` });
    i = k;
  }
  return out;
}

export function diffStats(rows: DiffRow[]): { added: number; removed: number } {
  return { added: rows.filter((r) => r.kind === 'add').length, removed: rows.filter((r) => r.kind === 'del').length };
}

type Pair = { left: DiffRow | null; right: DiffRow | null; hunk?: string };

/** Lines the change removed sit on the left, lines it added on the right, side by side. */
function pairRows(rows: DiffRow[]): Pair[] {
  const out: Pair[] = [];
  for (let i = 0; i < rows.length;) {
    const r = rows[i];
    if (r.kind === 'hunk') { out.push({ left: null, right: null, hunk: r.text }); i++; continue; }
    if (r.kind === 'ctx') { out.push({ left: r, right: r }); i++; continue; }
    const dels: DiffRow[] = []; const adds: DiffRow[] = [];
    while (i < rows.length && rows[i].kind === 'del') dels.push(rows[i++]);
    while (i < rows.length && rows[i].kind === 'add') adds.push(rows[i++]);
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) out.push({ left: dels[k] ?? null, right: adds[k] ?? null });
  }
  return out;
}

const repoOf = (f: DevLiveFile): 'backend' | 'frontend' => f.repo ?? (/\.(tsx?|jsx?|css|scss|mjs)$/i.test(f.path) ? 'frontend' : 'backend');
const REPO_LABEL = { backend: 'Backend', frontend: 'Frontend' } as const;
const REPO_STYLE = { backend: 'bg-sky-500/10 text-sky-800', frontend: 'bg-violet-500/10 text-violet-800' } as const;

function RepoBadge({ kind }: { kind: 'backend' | 'frontend' }) {
  const Icon = kind === 'backend' ? Server : MonitorSmartphone;
  return <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${REPO_STYLE[kind]}`}><Icon className="size-3" aria-hidden />{REPO_LABEL[kind]}</span>;
}

function Cell({ row, side }: { row: DiffRow | null; side: 'left' | 'right' }) {
  const tone = !row ? 'bg-muted/30' : row.kind === 'add' ? 'bg-emerald-500/15' : row.kind === 'del' ? 'bg-red-500/15' : '';
  const sign = row?.kind === 'add' ? '+' : row?.kind === 'del' ? '−' : ' ';
  return (
    <div className={`flex min-w-0 ${tone}`}>
      <span className="w-10 shrink-0 select-none px-1 text-right text-[11px] text-muted-foreground/70">{row ? (side === 'left' ? row.oldNo : row.newNo) : ''}</span>
      <span className={`w-4 shrink-0 select-none text-center ${row?.kind === 'add' ? 'text-emerald-700' : 'text-red-700'}`}>{sign}</span>
      <code className="min-w-0 flex-1 whitespace-pre-wrap break-all pr-2">{row?.text ?? ''}</code>
    </div>
  );
}

/** One file's change: the removed lines on the left, the added lines on the right. */
export function DiffView({ diff, isNew, unified = false }: { diff: string; isNew: boolean; unified?: boolean }) {
  const rows = useMemo(() => parseDiff(diff), [diff]);
  const pairs = useMemo(() => pairRows(rows), [rows]);
  if (pairs.length === 0) return <p className="p-4 text-xs text-muted-foreground">No line changes to show for this file.</p>;
  if (unified) {
    return (
      <div className="overflow-hidden rounded-md border border-border text-xs">
        <div className="border-b border-border bg-muted/50 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">Code{isNew ? ' (new file)' : ''}: <span className="text-red-700">removed</span> / <span className="text-emerald-700">added</span></div>
        <div className="max-h-[30rem] overflow-auto font-mono leading-5">
          {rows.map((r, i) => r.kind === 'hunk'
            ? <div key={i} className="border-y border-border bg-muted/40 px-3 py-0.5 text-[11px] text-muted-foreground">{r.text ? `… ${r.text}` : '…'}</div>
            : <Cell key={i} row={r} side={r.kind === 'del' ? 'left' : 'right'} />)}
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-md border border-border text-xs">
      <div className="grid grid-cols-2 border-b border-border bg-muted/50 text-[11px] font-medium text-muted-foreground">
        <span className="border-r border-border px-3 py-1.5">{isNew ? 'Before (new file)' : 'Before'}</span>
        <span className="px-3 py-1.5">After</span>
      </div>
      <div className="max-h-[28rem] overflow-auto font-mono leading-5">
        {pairs.map((p, i) => p.hunk !== undefined
          ? <div key={i} className="border-y border-border bg-muted/40 px-3 py-0.5 text-[11px] text-muted-foreground">{p.hunk ? `… ${p.hunk}` : '…'}</div>
          : <div key={i} className="grid grid-cols-2"><div className="border-r border-border"><Cell row={p.left} side="left" /></div><Cell row={p.right} side="right" /></div>)}
      </div>
    </div>
  );
}

export type ChangeReviewProps = {
  files: DevLiveFile[]; picked: string[]; locked: boolean;
  onToggle: (path: string, on: boolean) => void;
  /** The running screen (the preview), shown beside the code like a "try it yourself" box. */
  result?: ReactNode;
  /** The run has not finished: the code is only shown, so it starts open and nothing can be accepted. */
  preview?: boolean;
};

/** File list on the left, the selected file's before/after on the right, grouped by repository. */
export function ChangeReview({ files, picked, locked, onToggle, result, preview }: ChangeReviewProps) {
  const [open, setOpen] = useState<string | null>(files[0]?.path ?? null);
  const [showCode, setShowCode] = useState(!!preview);
  const [showView, setShowView] = useState(false);
  // Once the change has been run on this machine, open the view by itself.
  useEffect(() => { if (locked) setShowView(true); }, [locked]);
  const current = files.find((f) => f.path === open) ?? files[0] ?? null;
  const totals = useMemo(() => files.reduce((t, f) => { const s = diffStats(parseDiff(f.diff)); return { added: t.added + s.added, removed: t.removed + s.removed }; }, { added: 0, removed: 0 }), [files]);
  const groups = (['backend', 'frontend'] as const).map((kind) => ({ kind, items: files.filter((f) => repoOf(f) === kind) })).filter((g) => g.items.length > 0);
  if (!current) return null;
  const cur = diffStats(parseDiff(current.diff));

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        <b className="text-foreground">{files.length} file{files.length === 1 ? '' : 's'} changed</b> · <span className="text-emerald-700">+{totals.added}</span> <span className="text-red-700">−{totals.removed}</span>
        {' '}· {preview ? 'Preview.' : 'Tick the files you accept.'}
        {' '}<button type="button" onClick={() => setShowCode((v) => !v)} className="font-medium text-primary underline-offset-2 hover:underline">{showCode ? 'Hide code changes' : 'Show code changes'}</button>
        {result && <>{' · '}<button type="button" onClick={() => setShowView((v) => !v)} className="font-medium text-primary underline-offset-2 hover:underline">{showView ? 'Hide view' : 'Show view'}</button></>}
      </p>
      <div className="grid gap-3 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.kind} className="space-y-1">
              <RepoBadge kind={g.kind} />
              <ul className="space-y-1">
                {g.items.map((f) => {
                  const s = diffStats(parseDiff(f.diff));
                  const active = f.path === current.path;
                  return (
                    <li key={f.path} className={`rounded-md border p-2 text-xs ${active ? 'border-primary bg-primary/5' : 'border-border'}`}>
                      <div className="flex items-start gap-2">
                        <input type="checkbox" aria-label={`Accept ${f.path}`} className="mt-0.5" disabled={f.blocked || locked} checked={picked.includes(f.path)} onChange={(e) => onToggle(f.path, e.target.checked)} />
                        <button type="button" onClick={() => setOpen(f.path)} className="min-w-0 flex-1 text-left">
                          <span className="flex items-center gap-1 font-medium"><FileCode2 className="size-3.5 shrink-0" aria-hidden /><span className="truncate" title={f.path}>{f.path.split('/').pop()}</span></span>
                          <span className="block truncate text-[11px] text-muted-foreground" title={f.path}>{f.path}</span>
                          <span className="mt-0.5 flex items-center gap-2 text-[11px]"><span className="rounded bg-muted px-1">{f.status}</span><span className="text-emerald-700">+{s.added}</span><span className="text-red-700">−{s.removed}</span></span>
                        </button>
                      </div>
                      {f.blocked && <p className="mt-1 text-[11px] text-destructive">Not applied: {f.reason}</p>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <div className={`min-w-0 gap-3 ${showCode && showView && result ? 'grid xl:grid-cols-2' : ''}`}>
        {showCode && <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <RepoBadge kind={repoOf(current)} /><b className="break-all">{current.path}</b>
            <span className="text-emerald-700">+{cur.added}</span><span className="text-red-700">−{cur.removed}</span>
          </div>
          <DiffView diff={current.diff} isNew={current.status === 'new'} unified />
        </div>}
        {result && showView && <div className="min-w-0">{result}</div>}
        </div>
      </div>
    </div>
  );
}

/** Where the person is: the four steps from reading the change to pushing it, with the current one marked. */
export function FlowSteps({ applied, approved, pushed }: { applied: boolean; approved: boolean; pushed: boolean }) {
  const current = pushed ? 4 : approved ? 3 : applied ? 2 : 1;
  const steps = ['Review the change', 'Run it and see the screen', 'Approve', 'Commit and push'];
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {steps.map((label, i) => {
        const n = i + 1;
        const done = n < current || (n === 4 && pushed);
        return (
          <li key={label} className={`flex items-center gap-1.5 ${n === current ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
            <span className={`flex size-5 items-center justify-center rounded-full text-[11px] ${done ? 'bg-emerald-600 text-white' : n === current ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>{done ? <CheckCircle2 className="size-3.5" aria-hidden /> : n}</span>
            {label}{n < 4 && <span className="ml-1 text-muted-foreground/50" aria-hidden>→</span>}
          </li>
        );
      })}
    </ol>
  );
}

export type PushStepsProps = {
  git: DevGitPlan; pushed: DevGitPublished | null; busy: string | null; locked?: boolean;
  onPush: (kind: 'backend' | 'frontend') => void;
};

/** Commit and push, one repository at a time: Backend first, then Frontend. Only repositories this change touched are shown. */
export function PushSteps({ git, pushed, busy, locked = false, onPush }: PushStepsProps) {
  const repos = git.repositories.filter((r) => r.files.length > 0);
  const firstOpen = repos.findIndex((r) => !r.done);
  return (
    <ol className="space-y-2">
      {repos.map((r, i) => {
        const result = pushed?.repositories.find((p) => p.name === r.name);
        const failed = !r.done && result && !result.pushed;
        const waiting = !r.done && i > firstOpen;
        return (
          <li key={r.kind} className={`rounded-md border p-3 text-xs ${r.done ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-border'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`flex size-5 items-center justify-center rounded-full text-[11px] font-semibold ${r.done ? 'bg-emerald-600 text-white' : 'bg-muted'}`}>{r.done ? <CheckCircle2 className="size-3.5" aria-hidden /> : i + 1}</span>
              <RepoBadge kind={r.kind} />
              <span className="inline-flex items-center gap-1 text-muted-foreground"><GitBranch className="size-3.5" aria-hidden />{r.branch ?? 'unknown branch'}</span>
              {r.done && <span className="ml-auto font-medium text-emerald-700">Committed and pushed</span>}
            </div>
            {r.remote && <p className="mt-1 break-all text-[11px] text-muted-foreground">{r.remote}</p>}
            <ul className="mt-2 space-y-0.5">{r.files.map((f) => <li key={f.path} className="flex items-center gap-2"><FileCode2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /><span className="break-all">{f.path}</span><span className="text-muted-foreground">({f.state})</span></li>)}</ul>
            {r.note && <p className="mt-1 text-muted-foreground">{r.note}</p>}
            {r.blocked && <p className="mt-1 text-destructive">{r.blocked}</p>}
            {failed && <p className="mt-1 text-destructive">{result?.error ?? 'Not pushed.'} The commit stays on your machine; press the button again to push it. Nothing is committed twice.</p>}
            {!r.done && (
              <div className="mt-2 flex items-center gap-2">
                <button type="button" disabled={!!busy || !git.enabled || !!r.blocked || waiting || locked}
                  className="inline-flex h-8 items-center gap-1.5 rounded bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
                  onClick={() => onPush(r.kind)}>
                  {busy === `publish-${r.kind}` && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
                  {r.push_only ? `Push ${REPO_LABEL[r.kind].toLowerCase()} to my branch` : `Commit and push ${REPO_LABEL[r.kind].toLowerCase()}`}
                </button>
                {locked && !waiting && <span className="text-muted-foreground">Approve the preview first.</span>}
                {waiting && <span className="text-muted-foreground">Send the {REPO_LABEL[repos[firstOpen].kind].toLowerCase()} first.</span>}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Words a person would see on screen because of the change: text typed into the added lines of the screen files (JSX text and
 * short string literals), best first. Used to find and highlight the changed part of the running page.
 */
export function addedTextHints(files: DevLiveFile[]): string[] {
  const found: string[] = [];
  for (const f of files) {
    if (!/\.(tsx|jsx)$/i.test(f.path)) continue;
    for (const row of parseDiff(f.diff)) {
      if (row.kind !== 'add') continue;
      const t = row.text.trim();
      for (const m of t.matchAll(/>([^<>{}]{3,60})(?=[<{])/g)) found.push(m[1].trim());
      if (!/^[<{}/\s]/.test(t) && !/[=;()]/.test(t)) found.push(t.split('{')[0].trim());
      for (const m of t.matchAll(/["'`]([^"'`${}<>]{3,40})["'`]/g)) {
        const v = m[1].trim();
        if (/\s|^[A-Z]/.test(v) && !/[-_/.:]\w/.test(v.replace(/\s/g, '')) ) found.push(v);
      }
    }
  }
  const clean = [...new Set(found.map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x.length >= 3 && /[A-Za-z]/.test(x)))];
  return clean.sort((a, b) => Number(/\s/.test(b)) - Number(/\s/.test(a)) || b.length - a.length).slice(0, 6);
}

/** Finds the first piece of text from the change in the page inside the frame, scrolls to it and outlines it. Same-origin pages only. */
function highlightInFrame(frame: HTMLIFrameElement, hints: string[]): string | null {
  try {
    const doc = frame.contentDocument;
    if (!doc?.body) return null;
    for (const hint of hints) {
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.includes(hint)) continue;
        const el = n.parentElement;
        if (!el || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName)) continue;
        el.style.outline = '3px solid #10b981';
        el.style.outlineOffset = '3px';
        el.style.background = 'rgba(16,185,129,0.12)';
        el.scrollIntoView({ block: 'center' });
        return hint;
      }
    }
  } catch { /* another origin: the page cannot be read */ }
  return null;
}

/**
 * The address to open for a change: the route of the first changed Next.js page file (frontend/app/admin-services/add-visitor/page.tsx
 * is /admin-services/add-visitor), else the module's own link when it is a real path, else the home page.
 */
export function previewPathFor(files: DevLiveFile[], moduleHref?: string): string {
  for (const f of files) {
    const m = /^(?:frontend\/)?app\/(.+)\/page\.[tj]sx?$/.exec(f.path);
    if (!m) continue;
    const segments = m[1].split('/').filter((x) => x && !/^\(.*\)$/.test(x));
    if (segments.length > 0 && !segments.some((x) => /^\[.*\]$/.test(x))) return '/' + segments.join('/');
  }
  return moduleHref && /^\/(?!\/)/.test(moduleHref) ? moduleHref : '/';
}

export type LivePreviewProps = {
  /** The module screen to show, a path on this app (for example /modules/transport/operations) or a full http(s) address. */
  initialUrl: string;
  /** True when every changed file is backend: the Next.js screen will not show it, so a backend page address is needed. */
  backendOnly: boolean;
  /** What was asked for, shown above the result so a person knows what to look for. */
  asked?: string;
  /** Text the change put on screen; the first one found in the page is highlighted. */
  hints?: string[];
  /** False until the change has been written to this machine; the box then waits for Run. */
  ready: boolean;
  running: boolean;
  canRun: boolean;
  onRun: () => void;
  approved: boolean;
  onApprove: () => void;
  onReject: () => void;
};

const validUrl = (u: string) => /^\/(?!\/)/.test(u) || /^https?:\/\//i.test(u);

/** The result side of a "try it yourself" box: Run writes the change to this machine only, then the real screen is shown here. */
export function LivePreview({ initialUrl, backendOnly, asked, hints = [], ready, running, canRun, onRun, approved, onApprove, onReject }: LivePreviewProps) {
  const [url, setUrl] = useState(initialUrl);
  const [shown, setShown] = useState(initialUrl);
  const [nonce, setNonce] = useState(0);
  const ok = validUrl(shown);
  const frame = useRef<HTMLIFrameElement>(null);
  const [found, setFound] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const timer = useRef<number | null>(null);
  // The page loads its data after it opens, so look for the changed text for a few seconds after each load.
  const stop = () => { if (timer.current !== null) { window.clearInterval(timer.current); timer.current = null; } };
  const startSearch = () => {
    stop(); setFound(null); setSearched(false);
    if (hints.length === 0) { setSearched(true); return; }
    let tries = 0;
    timer.current = window.setInterval(() => {
      const hit = frame.current ? highlightInFrame(frame.current, hints) : null;
      tries++;
      if (hit || tries >= 24) { stop(); setFound(hit); setSearched(true); }
    }, 500);
  };
  useEffect(() => stop, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-3 rounded-lg border border-border p-3 text-sm">
      {asked && <p className="rounded border border-border bg-muted/40 p-2 text-xs"><b>What you asked for:</b> {asked}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <p className="font-medium text-foreground">Result</p>
          <p className="text-xs text-muted-foreground">{ready ? 'The real screen, with your change applied on this machine only.' : 'Press Run to see the screen with the change. Nothing is committed or pushed.'}</p>
        </div>
        {!ready && (
          <button type="button" disabled={!canRun || running} onClick={onRun}
            className="inline-flex h-9 items-center gap-1.5 rounded bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
            {running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />} Run
          </button>
        )}
      </div>
      {ready && backendOnly && <p className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-900">This change is in the backend (Laravel). The Next.js screen will not show it: enter the address of the Laravel page that uses it.</p>}
      {ready && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (validUrl(url)) { setShown(url); setNonce((n) => n + 1); } }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Preview address" placeholder="/modules/transport/operations"
            className="h-8 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs" />
          <button type="submit" className="inline-flex h-8 items-center rounded border border-border px-3 text-xs font-medium hover:bg-muted">Reload</button>
          {ok && <a href={shown} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded border border-border px-3 text-xs font-medium hover:bg-muted">Open in new tab</a>}
        </form>
      )}
      {ready && !validUrl(url) && <p className="text-xs text-destructive">Enter a path starting with / or a full http(s) address.</p>}
      <div className="overflow-hidden rounded-md border border-border">
        <div className="flex items-center gap-1.5 border-b border-border bg-muted/50 px-3 py-1.5 text-[11px] text-muted-foreground">
          <span className="size-2 rounded-full bg-red-400" /><span className="size-2 rounded-full bg-amber-400" /><span className="size-2 rounded-full bg-emerald-400" />
          <span className="ml-2 truncate">{shown}</span>
        </div>
        {ready && ok
          ? <iframe ref={frame} onLoad={() => { startSearch(); }} key={`${shown}#${nonce}`} src={shown} title="Preview of the change" className="h-[40rem] w-full bg-background" />
          : <div className="flex h-[40rem] items-center justify-center bg-muted/20 p-6 text-center text-xs text-muted-foreground">{running ? 'Applying the change on this machine…' : 'The result appears here after you press Run.'}</div>}
      </div>
      {ready && ok && (found
        ? <p className="text-xs text-emerald-800">The part that changed is outlined in green: “{found}”.</p>
        : searched && <p className="text-xs text-muted-foreground">Could not find the changed part automatically. Scroll the screen above to the part you asked for{hints.length ? ' (look for: ' + hints.slice(0, 3).map((h) => `“${h}”`).join(', ') + ')' : ''}.</p>)}
      {ready && (approved ? (
        <p className="rounded border border-emerald-500/40 bg-emerald-500/10 p-2 text-xs text-emerald-900">You approved this change. Send it to your branch below.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onApprove} className="inline-flex h-9 items-center gap-1.5 rounded bg-primary px-4 text-sm font-medium text-primary-foreground">This is what I wanted</button>
          <button type="button" onClick={onReject} className="inline-flex h-9 items-center rounded border border-border px-3 text-sm font-medium hover:bg-muted">Not right</button>
          <span className="text-xs text-muted-foreground">Nothing is committed or pushed until you approve.</span>
        </div>
      ))}
    </div>
  );
}
