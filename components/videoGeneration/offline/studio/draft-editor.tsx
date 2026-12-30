'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, History, Save } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { draftAction, restoreVersion, saveDraft, type DraftAction } from '@/lib/videoGeneration/offline/studio/api';
import { blankScene, clock, duplicateScene, insertScene, isDirty, moveScene, removeScene, sceneSeconds, updateScene } from '@/lib/videoGeneration/offline/studio/editor';
import type { BuilderOptions, DraftDetail, DraftScene, Issue, OfflineCan } from '@/lib/videoGeneration/offline/studio/types';
import { fieldId, isCurrent } from '@/lib/videoGeneration/offline/studio/validation';
import { cn } from '@/lib/utils';
import { ConfirmDialog, type Confirmation } from './confirm-dialog';
import { CoveragePanel } from './coverage-panel';
import { humanKind } from './fields';
import { DraftVideoPanel } from './draft-video';
import { HistoryPanel } from './history-panel';
import { IssueList } from './issue-list';
import { ReviewPanel } from './review-panel';
import { SceneForm } from './scene-form';
import { SceneList } from './scene-list';
import { ScenePreview } from './scene-preview';
import { ValidationPanel } from './validation-panel';

interface DraftEditorProps {
  chapterId: string;
  initial: DraftDetail;
  options: BuilderOptions;
  can: OfflineCan;
  onClose: () => void;
  onOpenCopy: (copy: DraftDetail) => void;
}

/** One draft: scene list, preview and settings, with saving, history and review around them. */
export function DraftEditor({ chapterId, initial, options, can, onClose, onOpenCopy }: DraftEditorProps) {
  const [saved, setSaved] = useState(initial);
  const [title, setTitle] = useState(initial.draft.title);
  const [scenes, setScenes] = useState(initial.scenes);
  const [selected, setSelected] = useState<string | null>(initial.scenes[0]?.id ?? null);
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const readOnly = !can.edit || saved.draft.archived;
  const dirty = isDirty(title, scenes, saved.draft.title, saved.scenes);
  const scene = scenes.find((item) => item.id === selected) ?? null;
  const total = scenes.reduce((sum, item) => sum + (item.enabled ? sceneSeconds(item, options.words_per_second) : 0), 0);
  const flagged = useMemo(
    () => new Set((isCurrent(saved.validation) ? saved.validation.issues : []).flatMap((issue) => (issue.severity === 'error' && issue.scene_id ? [issue.scene_id] : []))),
    [saved],
  );
  const [goTo, setGoTo] = useState<{ field: string | null } | null>(null);

  // Runs after the chosen scene's form is on screen.
  useEffect(() => {
    const id = fieldId(goTo?.field ?? null);
    const target = id ? document.getElementById(id) : null;
    const control = target?.matches('fieldset') ? target.querySelector('input') : target;
    control?.scrollIntoView?.({ block: 'center' });
    control?.focus();
  }, [goTo]);

  const openIssue = (issue: Issue) => {
    setSelected(issue.scene_id);
    setGoTo({ field: issue.field });
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const adopt = (detail: DraftDetail) => {
    setSaved(detail);
    setTitle(detail.draft.title);
    setScenes(detail.scenes);
    setSelected((current) => (detail.scenes.some((item) => item.id === current) ? current : (detail.scenes[0]?.id ?? null)));
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(async () => {
    adopt(await saveDraft(saved.draft.id, saved.draft.revision, title, scenes, summary));
    setSummary('');
  });

  const act = (action: DraftAction, body: { comment?: string; key?: string; reason?: string }) => run(async () => {
    const detail = await draftAction(saved.draft.id, action, { revision: saved.draft.revision, ...body });
    if (action === 'duplicate') onOpenCopy(detail);
    else adopt(detail);
  });

  const ifClean = (request: Omit<Confirmation, 'run'>, work: () => void) => {
    if (dirty) setConfirmation({ ...request, run: work });
    else work();
  };

  const add = (created: DraftScene) => {
    setScenes((current) => insertScene(current, created, selected));
    setSelected(created.id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-3">
        <Button type="button" variant="ghost" size="sm" onClick={() => ifClean({ title: 'Leave without saving?', description: 'Your unsaved changes will be lost.', action: 'Discard changes' }, onClose)}>
          <ArrowLeft aria-hidden />
          Drafts
        </Button>
        <Input aria-label="Draft title" className="min-w-48 flex-1" value={title} maxLength={200} disabled={readOnly} onChange={(event) => setTitle(event.target.value)} />
        <Badge variant="outline">{humanKind(saved.draft.status)}{saved.draft.archived ? ' · archived' : ''}</Badge>
        <span className="text-xs text-muted-foreground" role="status">{dirty ? 'Unsaved changes' : `Saved · version ${saved.draft.version}`}</span>
        <Input aria-label="What changed (optional)" placeholder="What changed (optional)" className="w-56" value={summary} maxLength={300} disabled={readOnly} onChange={(event) => setSummary(event.target.value)} />
        <Button type="button" disabled={readOnly || busy || !dirty} onClick={save}>
          <Save aria-hidden />
          Save draft
        </Button>
        <Button type="button" variant="outline" aria-pressed={showHistory} onClick={() => setShowHistory((open) => !open)}>
          <History aria-hidden />
          Version history
        </Button>
        {can.create ? <Button type="button" variant="outline" disabled={busy || dirty} onClick={() => act('duplicate', {})}>Duplicate draft</Button> : null}
        {can.archive ? (
          <Button type="button" variant="outline" disabled={busy || dirty}
            onClick={() => (saved.draft.archived ? act('unarchive', {}) : setConfirmation({ title: 'Archive this draft?', description: 'It leaves the list and can be restored from the archived drafts.', action: 'Archive draft', run: () => void act('archive', {}) }))}>
            {saved.draft.archived ? 'Restore from archive' : 'Archive draft'}
          </Button>
        ) : null}
      </div>
      {saved.draft.status === 'approved' && !readOnly ? <p className="text-sm text-muted-foreground">This draft is approved. Saving a change withdraws the approval.</p> : null}
      {saved.draft.status === 'in_review' && !readOnly ? <p className="text-sm text-muted-foreground">This draft is in review. Saving a change takes it out of review.</p> : null}
      {error ? <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">{error}</p> : null}

      {showHistory ? (
        <HistoryPanel draftId={saved.draft.id} current={saved.draft.version} approved={saved.draft.approved_version} canRestore={!readOnly}
          onRestore={(number) => ifClean({ title: `Restore version ${number}?`, description: 'Your unsaved changes will be lost.', action: 'Restore' }, () => void run(async () => adopt(await restoreVersion(saved.draft.id, number, saved.draft.revision))))} />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_22rem]">
        <SceneList
          scenes={scenes} selected={selected} flagged={flagged} readOnly={readOnly} onSelect={setSelected}
          onAdd={() => add(blankScene(scenes))}
          onDuplicate={(id) => {
            const copy = duplicateScene(scenes, id);
            setScenes(copy.scenes);
            setSelected(copy.id);
          }}
          onDelete={(id) => setConfirmation({ title: 'Delete this scene?', description: 'It is removed from the draft when you save. Earlier versions keep it.', action: 'Delete scene', run: () => {
            const removed = removeScene(scenes, id);
            setScenes(removed.scenes);
            setSelected(removed.next);
          } })}
          onMove={(id, to) => setScenes((current) => moveScene(current, id, to))}
          onToggle={(id) => setScenes((current) => updateScene(current, id, { enabled: !current.find((item) => item.id === id)?.enabled }))}
        />
        <div>
          {scene ? (
            <ScenePreview chapterId={chapterId} scene={scene} animation={options.animations.find((item) => item.key === scene.visual.template)}
              picture={options.pictures.find((item) => item.type === scene.asset?.type && item.id === scene.asset?.id)} />
          ) : (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Add or choose a scene to see it here.</p>
          )}
        </div>
        <div className="rounded-xl border border-border bg-card p-3">
          {scene ? (
            <SceneForm key={scene.id} scene={scene} options={options} readOnly={readOnly} onChange={(change) => setScenes((current) => updateScene(current, scene.id, change))} />
          ) : (
            <p className="text-sm text-muted-foreground">No scene selected.</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-3">
        <p className="mb-2 text-xs text-muted-foreground">Timeline · about {clock(total)} in total · {scenes.filter((item) => item.enabled).length} of {scenes.length} scenes included</p>
        <ol className="flex gap-1 overflow-x-auto pb-1" aria-label="Timeline">
          {scenes.map((item, index) => (
            <li key={item.id} className="shrink-0">
              <button type="button" onClick={() => setSelected(item.id)} aria-label={`Scene ${index + 1}: ${item.title || 'untitled'}`}
                className={cn('min-w-14 rounded-md border px-2 py-1 text-xs focus-visible:ring-3 focus-visible:ring-ring/50', item.id === selected ? 'border-primary bg-muted' : 'border-border', !item.enabled && 'opacity-50')}>
                {index + 1} · {clock(sceneSeconds(item, options.words_per_second))}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <ValidationPanel detail={saved} canValidate={can.validate} busy={busy} dirty={dirty} onValidate={() => act('validate', {})} />
      {saved.validation ? (
        <>
          <IssueList validation={saved.validation} busy={busy} onOpen={openIssue} onAcknowledge={(key, reason) => act('acknowledge', { key, reason })}
            canAcknowledge={can.approve && !dirty && !saved.draft.archived && isCurrent(saved.validation) && (saved.self_approval_allowed || !saved.you_contributed)} />
          <CoveragePanel coverage={saved.validation.coverage} readOnly={readOnly} onAddForConcept={(concept) => add(blankScene(scenes, [concept.id], concept.name))} />
        </>
      ) : null}
      <ReviewPanel key={`${saved.draft.revision}-${saved.draft.status}`} detail={saved} can={can} busy={busy} dirty={dirty} onAct={act} />
      <DraftVideoPanel chapterId={chapterId} draftId={saved.draft.id} canCreate={can.create}
        ready={saved.draft.status === 'approved' && !dirty && !saved.draft.archived} />
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </div>
  );
}
