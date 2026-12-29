'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { createDraft, fetchBuilderOptions, listDrafts, openDraft } from '@/lib/videoGeneration/offline/studio/api';
import { clock } from '@/lib/videoGeneration/offline/studio/editor';
import type { BuilderOptions, DraftDetail, DraftSummary, OfflineCan } from '@/lib/videoGeneration/offline/studio/types';
import { DEFAULT_PLAN_OPTIONS, type PlanOptions } from '@/lib/videoGeneration/offline/types';
import { Nothing, Panel } from '../parts';
import { DraftEditor } from './draft-editor';
import { Field, humanKind, selectClass } from './fields';
import { SettingsPanel } from './settings-panel';

const message = (cause: unknown) => (cause instanceof Error ? cause.message : 'Something went wrong.');

/** The offline drafts of a chapter, and the one being edited. */
export function SceneBuilder({ chapterId, can, installed }: { chapterId: string; can: OfflineCan; installed: boolean }) {
  const [drafts, setDrafts] = useState<DraftSummary[] | null>(null);
  const [options, setOptions] = useState<BuilderOptions | null>(null);
  const [open, setOpen] = useState<DraftDetail | null>(null);
  const [archived, setArchived] = useState(false);
  const [title, setTitle] = useState('');
  const [plan, setPlan] = useState<PlanOptions>(DEFAULT_PLAN_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback((signal?: AbortSignal) => {
    listDrafts(chapterId, archived, signal)
      .then((rows) => !signal?.aborted && setDrafts(rows))
      .catch((cause: unknown) => !signal?.aborted && setError(message(cause)));
  }, [chapterId, archived]);

  useEffect(() => {
    if (!installed) return;
    const controller = new AbortController();
    refresh(controller.signal);
    return () => controller.abort();
  }, [installed, refresh]);

  // Pictures and concepts can change in another tab, so the choices are read again for every draft that is opened.
  const show = async (load: () => Promise<DraftDetail>) => {
    setBusy(true);
    setError(null);
    try {
      const detail = await load();
      setOptions(await fetchBuilderOptions(chapterId));
      setOpen(detail);
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  };

  if (!installed) return <Nothing>Saving drafts is not set up on this server yet. Ask your administrator to run the offline video migrations.</Nothing>;

  if (open && options) {
    return (
      <DraftEditor key={open.draft.id} chapterId={chapterId} initial={open} options={options} can={can}
        onClose={() => {
          setOpen(null);
          refresh();
        }}
        onOpenCopy={(copy) => setOpen(copy)} />
    );
  }

  return (
    <div className="space-y-4">
      {error ? <p role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">{error}</p> : null}
      {can.create ? (
        <Panel title="New draft" description="Start from the automatic plan of the stored data, or from an empty draft. No AI is used.">
          <div className="flex flex-wrap items-end gap-2">
            <Field id="draft-title" label="Title">
              <Input id="draft-title" value={title} maxLength={200} placeholder="The chapter name" onChange={(event) => setTitle(event.target.value)} />
            </Field>
            <Field id="draft-language" label="Language">
              <select id="draft-language" className={selectClass} value={plan.language} onChange={(event) => setPlan({ ...plan, language: event.target.value as PlanOptions['language'] })}>
                <option value="auto">Same as the stored text</option>
                <option value="en">English</option>
                <option value="hi">Hindi</option>
                <option value="gu">Gujarati</option>
              </select>
            </Field>
            <Field id="draft-length" label="Length">
              <select id="draft-length" className={selectClass} value={plan.length} onChange={(event) => setPlan({ ...plan, length: event.target.value as PlanOptions['length'] })}>
                <option value="concise">Concise (6 to 10 min)</option>
                <option value="standard">Standard (10 to 16 min)</option>
                <option value="detailed">Detailed (16 to 24 min)</option>
              </select>
            </Field>
            <Button type="button" disabled={busy} onClick={() => show(() => createDraft(chapterId, 'auto', title, plan))}>Create from stored data</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => show(() => createDraft(chapterId, 'blank', title, plan))}>Create blank draft</Button>
          </div>
        </Panel>
      ) : null}
      <Panel
        title={archived ? 'Archived drafts' : 'Drafts'}
        actions={<Button type="button" variant="ghost" size="sm" aria-pressed={archived} onClick={() => { setDrafts(null); setArchived(!archived); }}>{archived ? 'Show current drafts' : 'Show archived'}</Button>}
      >
        {drafts === null && !error ? <Spinner /> : null}
        {drafts?.length === 0 ? <Nothing>{archived ? 'Nothing is archived.' : 'No drafts for this chapter yet.'}</Nothing> : null}
        <ul className="space-y-2">
          {drafts?.map((draft) => (
            <li key={draft.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
              <div>
                <p className="text-sm font-medium text-foreground">{draft.title}</p>
                <p className="text-xs text-muted-foreground">
                  {humanKind(draft.status)} · {draft.scene_count} scenes · about {clock(draft.duration_seconds)} · created by {draft.created_by?.name ?? 'unknown'} · changed {draft.updated_at}
                  {draft.updated_by ? ` by ${draft.updated_by.name}` : ''}
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => show(() => openDraft(draft.id))} aria-label={`Open ${draft.title}`}>Open</Button>
            </li>
          ))}
        </ul>
      </Panel>
      {can.configure ? <SettingsPanel /> : null}
    </div>
  );
}
