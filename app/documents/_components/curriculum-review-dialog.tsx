'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCheck, ClipboardList, Eye, Loader2, RotateCcw, Save, X } from 'lucide-react';

import { InlineMessage } from '@/app/fees/_components/fees-shared';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/result/toast';
import { CurriculumCompetenciesTab } from '@/app/documents/_components/curriculum-competencies-tab';
import type { Selection } from '@/app/documents/_components/curriculum-selection';
import { CurriculumValidationWarnings } from '@/app/documents/_components/curriculum-validation-warnings';
import { CurriculumAiPanel } from '@/app/documents/_components/curriculum-ai-panel';
import { CurriculumGoalsTab } from '@/app/documents/_components/curriculum-goals-tab';
import { CurriculumHoursTab } from '@/app/documents/_components/curriculum-hours-tab';
import { CurriculumMappingTab } from '@/app/documents/_components/curriculum-mapping-tab';
import { CurriculumOutcomesTab } from '@/app/documents/_components/curriculum-outcomes-tab';
import { CurriculumPdfTab } from '@/app/documents/_components/curriculum-pdf-tab';
import { CurriculumPlanPanel } from '@/app/documents/_components/curriculum-plan-panel';
import { CurriculumManualEntry } from '@/app/documents/_components/curriculum-manual-entry';
import { MissingInfo, ScopeBanner } from '@/app/documents/_components/curriculum-source-badge';
import { CurriculumSummaryCards } from '@/app/documents/_components/curriculum-summary-cards';
import type { ReviewActions } from '@/app/documents/_components/curriculum-review-parts';
import { IdmsApi, type CurriculumReviewPatch } from '@/app/documents/_lib/idms-api';
import type { CurriculumRow } from '@/app/documents/_lib/curriculum-helpers';
import { storageState, storedMessage, themeLabel, validatedKeys, type CurriculumReviewView } from '@/lib/documents/curriculum-data';

type Tab = 'goals' | 'competencies' | 'outcomes' | 'hours' | 'mapping' | 'pdf';
const TABS: Array<[Tab, string]> = [['goals', 'Curricular goals'], ['competencies', 'Competencies'], ['outcomes', 'Learning outcomes'], ['hours', 'Instructional hours'], ['mapping', 'CG–Competency–LO mapping'], ['pdf', 'PDF preview']];

/**
 * Review of the curriculum data read from a curriculum PDF: curricular goals, learning outcomes, source themes with
 * instructional hours, and their mappings. Decisions are saved as review state; only approved records are written to
 * the curriculum tables when "Apply approved changes" runs. This screen creates no chapters, topics or concepts:
 * those come from the textbook.
 */
export function CurriculumReviewDialog({ row, onClose, onStored }: { row: CurriculumRow; onClose: () => void; onStored: () => void }) {
  const documentId = row.id;
  const [view, setView] = useState<CurriculumReviewView | null>(null);
  const [tab, setTab] = useState<Tab>('goals');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A selection belongs to one document, standard, subject and academic year; changing any of them starts a new, empty one.
  const scopeKey = `${documentId}|${view?.target?.standard?.id ?? ''}|${view?.target?.subject?.id ?? ''}|${view?.target?.syear ?? ''}`;
  const [sel, setSel] = useState<{ scope: string; keys: Set<string> }>({ scope: '', keys: new Set() });
  const selected = useMemo(() => (sel.scope === scopeKey ? sel.keys : new Set<string>()), [sel, scopeKey]);
  const setSelected = useCallback((next: (s: Set<string>) => Set<string>) => setSel((p) => ({ scope: scopeKey, keys: next(p.scope === scopeKey ? p.keys : new Set()) })), [scopeKey]);
  const [focusPage, setFocusPage] = useState<number | null>(null);
  const [showPlan, setShowPlan] = useState(false);
  const [allowOverwrite, setAllowOverwrite] = useState(false);
  const applyGuard = useRef(false);
  const [applying, setApplying] = useState(false);
  const [storedNotice, setStoredNotice] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [hoursNotice, setHoursNotice] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [estimating, setEstimating] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setView((await IdmsApi.getCurriculumReview(documentId)).data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The curriculum data could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load on open
    void load();
  }, [load]);

  /** Resolves to null when saved, else the reason it was not (so a warning card can show it on itself). */
  // Saves run one after another so two corrections never overwrite each other's draft; each waits only for the ones before it.
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [pendingSaves, setPendingSaves] = useState(0);
  const save = useCallback((patch: CurriculumReviewPatch, okMessage?: string, ownError = false): Promise<string | null> => {
    setPendingSaves((n) => n + 1);
    if (!ownError) setError(null);
    const run = async (): Promise<string | null> => {
      try {
        setView((await IdmsApi.saveCurriculumReview(documentId, patch)).data);
        if (okMessage) toast.success('Saved', okMessage);
        return null;
      } catch (e) {
        const message = e instanceof Error ? e.message : 'The change could not be saved.';
        // A warning card shows its own error with a Retry, so the dialog-wide banner is kept for everything else.
        if (!ownError) setError(message);
        return message;
      } finally {
        setPendingSaves((n) => n - 1);
      }
    };
    const next = saveQueue.current.then(run, run);
    saveQueue.current = next;
    return next;
  }, [documentId]);
  // Other screens' buttons wait for any save; the warning cards only wait for their own.
  const blocked = busy || pendingSaves > 0;

  const generateAi = useCallback(async (force: boolean) => {
    setBusy(true);
    setError(null);
    setAiNotice(null);
    try {
      const res = await IdmsApi.generateCurriculumAi(documentId, force);
      setView(res.data);
      const ok = ['generated', 'cached', 'nothing_missing'].includes(res.generation.status);
      setAiNotice({ tone: ok ? 'success' : 'info', text: res.generation.message });
    } catch (e) {
      // A dropped connection does not mean the server stopped: it finishes and saves, so look again before giving up.
      setAiNotice({ tone: 'error', text: `${e instanceof Error ? e.message : 'The suggestions could not be generated.'} The server may still be working: wait a minute, then press Refresh on this list and reopen the review. You can also enter the records manually.` });
    } finally {
      setBusy(false);
    }
  }, [documentId]);

  // Periods for units whose PDF prints none. The server only fills units without a printed or typed duration and marks the
  // result as an AI estimate; a failed or implausible answer changes nothing.
  const estimateHours = useCallback(async (force: boolean) => {
    setEstimating(true);
    setHoursNotice(null);
    try {
      const res = await IdmsApi.estimateCurriculumHoursAi(documentId, force);
      setView(res.data);
      const ok = ['generated', 'cached', 'nothing_missing'].includes(res.generation.status);
      setHoursNotice({ tone: ok ? 'success' : 'info', text: res.generation.message });
    } catch (e) {
      setHoursNotice({ tone: 'error', text: `${e instanceof Error ? e.message : 'The periods could not be estimated.'} You can type the periods by hand.` });
    } finally {
      setEstimating(false);
    }
  }, [documentId]);

  const actions: ReviewActions = useMemo(() => ({
    busy: blocked,
    readOnly: false,
    // Once a decision is saved the records are no longer "to do", so they leave the selection instead of staying ticked.
    decide: (keys, decision) => void save({ decisions: Object.fromEntries(keys.map((k) => [k, decision])) }).then((e) => { if (e === null) setSelected((s) => { const n = new Set(s); keys.forEach((k) => n.delete(k)); return n; }); }),
    edit: (key, fields) => void save({ edits: { [key]: fields } }),
    remove: (key) => void save({ removed_records: [key] }, 'The record you added was removed.'),
    openPage: (page) => {
      setFocusPage(page);
      setTab('pdf');
    },
  }), [blocked, save, setSelected]);

  /** Switches to the tab that lists the record, then scrolls to its row and flashes it so it can be found. */
  const locate = useCallback((target: Tab, recordKey: string) => {
    setTab(target);
    window.setTimeout(() => {
      const row = Array.from(document.querySelectorAll<HTMLElement>('[data-record-key]')).find((el) => el.dataset.recordKey === recordKey);
      if (!row) return;
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      row.classList.add('outline', 'outline-2', 'outline-indigo-500');
      window.setTimeout(() => row.classList.remove('outline', 'outline-2', 'outline-indigo-500'), 2500);
    }, 150);
  }, []);

  const selection = useMemo<Selection>(() => ({
    selected,
    toggle: (key) => setSelected((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key); else n.add(key);
      return n;
    }),
    setMany: (keys, on) => setSelected((s) => {
      const n = new Set(s);
      for (const k of keys) { if (on) n.add(k); else n.delete(k); }
      return n;
    }),
    clearKeys: (keys) => setSelected((s) => {
      const n = new Set(s);
      for (const k of keys) n.delete(k);
      return n;
    }),
    clearAll: () => setSelected(() => new Set()),
  }), [selected, setSelected]);

  async function apply() {
    if (applyGuard.current) return; // a second click while the first Apply is running does nothing
    applyGuard.current = true;
    setApplying(true);
    setBusy(true);
    setError(null);
    setStoredNotice(null);
    try {
      const res = await IdmsApi.approveCurriculum(documentId, { allow_overwrite_edited: allowOverwrite });
      setView(res.data);
      // Kept on screen (a toast fades): what was stored, and that the preview now shows it as unchanged.
      setStoredNotice(`${storedMessage(res.data.result)} The proposed changes below now show these records as unchanged.`);
      toast.success('Curriculum data stored', storedMessage(res.data.result));
      setSelected(() => new Set());
      onStored();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The curriculum data could not be stored.');
      onStored();
      // The screen may have been out of date (stored already, or decisions changed): show what the server holds now.
      void IdmsApi.getCurriculumReview(documentId).then((r) => setView(r.data)).catch(() => undefined);
    } finally {
      applyGuard.current = false;
      setApplying(false);
      setBusy(false);
    }
  }

  async function retryExtraction() {
    setBusy(true);
    try {
      await IdmsApi.retryExtraction(documentId);
      toast.success('Extraction queued', 'The document will be read again in the background. Your earlier decisions are kept.');
      onStored();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The extraction could not be retried.');
    } finally {
      setBusy(false);
    }
  }

  const data = view?.data;
  const doc = data?.document;
  const target = view?.target;
  const names = useMemo(() => {
    const m: Record<string, string> = {};
    data?.goals.forEach((g) => { m[g.key] = g.code; });
    data?.competencies?.forEach((c) => { m[c.key] = `Competency ${c.code}`; });
    data?.competency_links?.forEach((l) => { m[l.key] = `${l.competency_code} to outcome`; });
    data?.themes.forEach((t) => { m[t.key] = themeLabel(t); });
    data?.outcomes.forEach((o) => { m[o.key] = o.description.slice(0, 80); });
    return m;
  }, [data]);
  const picked = [...selected];
  const validated = data ? validatedKeys(data) : [];
  const storage = storageState(view?.plan);
  const canApply = Boolean(view?.plan?.can_apply && target?.ok && !blocked && !view.plan_error);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4" role="dialog" aria-modal="true" aria-labelledby="curriculum-review-title">
      <div className="my-6 w-full max-w-6xl rounded-lg border border-slate-200 bg-white shadow-lg">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="curriculum-review-title" className="text-base font-bold text-slate-950">Review curriculum data</h2>
            <p className="mt-1 truncate text-xs text-slate-600">{row.title} · <span className="font-mono">DOC-{documentId}</span></p>
            {doc && (
              <p className="mt-1 text-xs text-slate-600">
                Curriculum · Board {doc.board ?? 'not stated'} · Standard {doc.standard_number ?? (doc.standard_numbers?.length ? doc.standard_numbers.join(', ') : '–')} · {doc.subject_hint ?? 'Subject not read'}
                {doc.subject_code ? ` (code ${doc.subject_code})` : ''} · {doc.academic_year_label ?? 'Year not read'} · {data?.source.pages ?? row.extraction?.total_pages ?? '–'} pages · Extraction: {row.extraction?.status?.replace(/_/g, ' ') ?? '–'}
              </p>
            )}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"><X className="size-4" /></button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {error && <InlineMessage type="error" text={error} />}
          {storedNotice && !error && <InlineMessage type="success" text={storedNotice} />}
          {loading && <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="size-4 animate-spin" /> Loading curriculum data</div>}

          {view && data && target && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="text-xs font-medium text-slate-700">Standard
                  <select className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" value={target.standard?.id ?? ''} disabled={blocked}
                    onChange={(e) => void save({ target: { standard_id: Number(e.target.value) || undefined, syear: target.syear ?? undefined } })}>
                    {!target.standard && <option value="">Choose a standard</option>}
                    {(target.standard ? [target.standard, ...target.standard_candidates.filter((c) => c.id !== target.standard?.id)] : target.standard_candidates).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">Subject
                  <select className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" value={target.subject?.id ?? ''} disabled={blocked || !target.standard}
                    onChange={(e) => void save({ target: { standard_id: target.standard?.id, subject_id: Number(e.target.value) || undefined, syear: target.syear ?? undefined } })}>
                    {!target.subject && <option value="">Choose a subject</option>}
                    {target.subject_candidates.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">Academic year (start)
                  <input type="number" className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm tabular-nums" defaultValue={target.syear ?? ''} disabled={blocked}
                    onBlur={(e) => { const n = Number(e.target.value); if (n && n !== target.syear) void save({ target: { standard_id: target.standard?.id, subject_id: target.subject?.id, syear: n } }); }} />
                </label>
              </div>
              {!target.ok && <InlineMessage type="error" text={target.errors.join(' ')} />}
              {view.plan_error && <InlineMessage type="error" text={view.plan_error} />}
              {data.validation.issues.map((i) => <InlineMessage key={i} type="error" text={i} />)}
              {(data.validation.notices ?? []).map((n) => <InlineMessage key={n.kind + n.tone} type={n.tone === 'missing' ? 'error' : 'info'} text={n.text} />)}

              <ScopeBanner scope={data.scope} />
              {data.format === 'unit_based' && <InlineMessage type="info" text="This is a unit-based syllabus. Goals, competencies and outcomes that the PDF does not state are suggested from its text, marked Rule-based generated, and need your review." />}
              <MissingInfo items={view.totals.missing ?? []} />
              <CurriculumValidationWarnings validation={data.validation} goals={data.goals} busy={busy} onSave={(p, m) => save(p, m, true)} onLocate={locate} onOpenPage={actions.openPage}
                onAskAi={async (key) => {
                  const r = await IdmsApi.suggestCurriculumStatementAi(documentId, key);
                  return { text: r.suggestion.status === 'generated' ? r.suggestion.text : undefined, message: r.suggestion.message };
                }} />
              <CurriculumSummaryCards view={view} />
              {view.ai && <CurriculumAiPanel ai={view.ai} busy={blocked} readOnly={actions.readOnly} notice={aiNotice} onGenerate={(f) => void generateAi(f)} />}
              <CurriculumManualEntry data={data} actions={actions} onAdd={(rec) => void save({ added_records: [rec] }, 'The record was added and marked Manual.')} />

              <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Review actions">
                <Button size="sm" variant="outline" disabled={blocked || picked.length === 0} onClick={() => actions.decide(picked, 'approved')}><Check className="size-3.5" /> Approve selected ({picked.length})</Button>
                <Button size="sm" variant="outline" disabled={blocked || validated.length === 0} onClick={() => void save({ bulk: 'approve_validated' })}><CheckCheck className="size-3.5" /> Approve validated records ({validated.length})</Button>
                <Button size="sm" variant="outline" disabled={blocked || picked.length === 0} onClick={() => actions.decide(picked, 'rejected')}><X className="size-3.5" /> Reject selected ({picked.length})</Button>
                <Button size="sm" variant="outline" disabled={blocked || picked.length === 0} onClick={selection.clearAll}>Clear all selections</Button>
                <Button size="sm" variant="outline" onClick={() => { setTab('mapping'); }}><ClipboardList className="size-3.5" /> Review unmapped records ({view.totals.unmapped_outcomes})</Button>
                <Button size="sm" variant="outline" onClick={() => setShowPlan((v) => !v)} aria-pressed={showPlan}><Eye className="size-3.5" /> Preview proposed changes</Button>
                <Button size="sm" variant="outline" disabled={blocked} onClick={() => void retryExtraction()}><RotateCcw className="size-3.5" /> Retry extraction</Button>
                {storage === 'apply' && (
                  <Button size="sm" disabled={!canApply} onClick={() => void apply()}>
                    {blocked ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} {applying ? 'Saving' : 'Apply approved changes'}
                  </Button>
                )}
                {storage === 'saved' && (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800" role="status"><CheckCheck className="size-3.5" aria-hidden="true" /> All changes saved</span>
                )}
              </div>
              {showPlan && view.plan && <CurriculumPlanPanel plan={view.plan} names={names} allowOverwrite={allowOverwrite} onAllowOverwrite={setAllowOverwrite} />}
              {storage === 'waiting' && <p className="text-xs text-slate-500">Nothing is stored until you approve records and apply. Records flagged as needing review are never approved for you.</p>}

              <div role="tablist" aria-label="Curriculum data" className="flex flex-wrap gap-1 border-b border-slate-200">
                {TABS.map(([id, label]) => (
                  <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
                    className={`rounded-t px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 ${tab === id ? 'border-b-2 border-indigo-600 text-indigo-700' : 'text-slate-600 hover:text-slate-900'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <div role="tabpanel">
                {tab === 'goals' && <CurriculumGoalsTab data={data} actions={actions} selection={selection} />}
                {tab === 'competencies' && <CurriculumCompetenciesTab data={data} actions={actions} selection={selection} />}
                {tab === 'outcomes' && <CurriculumOutcomesTab data={data} actions={actions} selection={selection} />}
                {tab === 'hours' && <CurriculumHoursTab view={view} actions={actions} selection={selection} onPeriod={(m) => void save({ period_minutes: m }, m ? `Required periods now use ${m} minutes.` : undefined)} onPractical={(m) => void save({ practical_period_minutes: m })} onEstimate={(f) => void estimateHours(f)} estimating={estimating} estimateNotice={hoursNotice} />}
                {tab === 'mapping' && (
                  <CurriculumMappingTab documentId={documentId} data={data} actions={actions} selection={selection}
                    onAdd={(goal, lo, comp) => void save({ added_mappings: [{ goal_code: goal, lo_key: lo, competency_reference: comp }] })}
                    onRemove={(key) => void save({ removed_mappings: [key] })}
                    onLinkCompetency={(code, lo) => void save({ added_competency_links: [{ competency_code: code, lo_key: lo }] })}
                    onUnlinkCompetency={(key) => void save({ removed_competency_links: [key] })} />
                )}
                {tab === 'pdf' && <CurriculumPdfTab documentId={documentId} focusPage={focusPage} />}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <Button variant="outline" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  );
}
