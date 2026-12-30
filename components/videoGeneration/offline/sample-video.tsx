'use client';

import { useEffect, useState } from 'react';
import { Download, Eye, EyeOff, Film, Pencil, Save, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { cancelSample, DEFAULT_VOICE, fetchSampleFile, fetchSampleScript, fetchSampleStatus, NO_SCENE_CHANGES, readDraft, setSampleVisible, startSample, type SampleChoice, type SampleScript, type SaveMode, type SceneChanges, type SampleStatus } from '@/lib/videoGeneration/offline/sample';
import { Panel } from './parts';
import { SampleChoiceSelect } from './sample-choice';
import { ScriptEditor } from './sample-script';
import { useScriptDraft } from './use-script-draft';
import { VoiceControls } from './voice-controls';

const POLL_MS = 4000;
const text = (cause: unknown) => (cause instanceof Error ? cause.message : 'Something went wrong. Try again.');

const NONE_CONFIRMED: number[] = [];

/** Makes and plays the video of a chapter, topic or concept, and shows it to students. It follows the server while the video is being made. */
export function SampleVideoPanel({ chapterId, canCreate, confirmed = NONE_CONFIRMED }: { chapterId: string; canCreate: boolean; confirmed?: number[] }) {
  const [choice, setChoice] = useState<SampleChoice | null>(null);
  const [sample, setSample] = useState<SampleStatus | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [tick, setTick] = useState(0);
  const [voice, setVoice] = useState(DEFAULT_VOICE);
  const [script, setScript] = useState<SampleScript | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [reading, setReading] = useState(false);
  const [scenes, setScenes] = useState<SceneChanges>(NO_SCENE_CHANGES);
  const [saved, setSaved] = useState<string[]>([]);
  const [save, setSave] = useState<SaveMode>('new');
  const [drafts, setDrafts] = useState<string[]>([]);
  const [outdated, setOutdated] = useState(false);
  const draft = useScriptDraft(chapterId, choice, script, edits, scenes);
  const state = sample?.state;
  const working = state === 'queued' || state === 'running';

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      fetchSampleStatus(chapterId, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return;
          setSample(next);
          setError(null);
          if (next.state === 'queued' || next.state === 'running') timer = setTimeout(check, POLL_MS);
        })
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) setError(text(cause));
        });
    };
    check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [chapterId, tick]);

  useEffect(() => {
    if (state !== 'done') return;
    const controller = new AbortController();
    let url: string | null = null;
    fetchSampleFile(chapterId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setVideo(url);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(text(cause));
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
      setVideo(null);
    };
  }, [chapterId, state]);

  const hasSaved = !!choice && saved.includes(`${choice.type}:${choice.id}`);

  const make = () => {
    if (!choice) return;
    setStarting(true);
    setError(null);
    startSample(chapterId, choice, confirmed, voice, edits, hasSaved ? save : 'update', scenes)
      .then((next) => {
        setSample(next);
        setTick((n) => n + 1);
      })
      .catch((cause: unknown) => setError(text(cause)))
      .finally(() => setStarting(false));
  };

  // The script and its changes belong to one topic or concept.
  const choose = (next: SampleChoice | null) => {
    setChoice(next);
    setScript(null);
    setEdits({});
    setScenes(NO_SCENE_CHANGES);
    setError(null);
    setOutdated(false);
    // Saved changes are opened again, so that Make video never leaves them out unseen.
    if (next && drafts.includes(`${next.type}:${next.id}`)) openScript(next);
  };

  const openScript = (of: SampleChoice) => {
    setReading(true);
    setError(null);
    fetchSampleScript(chapterId, of, confirmed)
      .then((next) => {
        const kept = readDraft(next);
        if (kept) {
          setEdits(kept.edits);
          setScenes(kept.scenes);
          setOutdated(kept.outdated);
        }
        setScript(next);
      })
      .catch((cause: unknown) => setError(text(cause)))
      .finally(() => setReading(false));
  };

  const show = (visible: boolean) => {
    setError(null);
    setSampleVisible(chapterId, visible)
      .then(setSample)
      .catch((cause: unknown) => setError(text(cause)));
  };

  const cancel = () => {
    cancelSample(chapterId)
      .then((next) => {
        setSample(next);
        setTick((n) => n + 1);
      })
      .catch((cause: unknown) => setError(text(cause)));
  };

  return (
    <Panel title="Make a video">
      <p className="text-sm text-muted-foreground">
        Choose what the video is about and press Make video. It is read by a voice on the school&apos;s own computer. No AI service is used. The finished video is saved to the course library, where students can see it.
      </p>
      {canCreate ? (
        <div className="mt-3">
          <VoiceControls chapterId={chapterId} value={voice} onChange={setVoice} disabled={starting || working} />
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {canCreate ? <SampleChoiceSelect chapterId={chapterId} value={choice} onChange={choose} disabled={starting || working || reading} refreshKey={sample?.content_id ?? 0} onSaved={setSaved} onDrafts={setDrafts} /> : null}
        {canCreate && !script ? (
          <Button type="button" variant="outline" onClick={() => choice && openScript(choice)} disabled={!choice || reading || working}>
            {reading ? <Spinner /> : <Pencil aria-hidden />}
            Edit script
          </Button>
        ) : null}
        {canCreate ? (
          <Button type="button" onClick={make} disabled={!choice || starting || working}>
            <Film aria-hidden />
            Make video
          </Button>
        ) : null}
        {working && canCreate ? (
          <Button type="button" variant="outline" onClick={cancel}>
            <X aria-hidden />
            Cancel
          </Button>
        ) : null}
        {working ? (
          <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner />
            {sample?.stage ?? 'Starting'}
            {sample && sample.percent > 0 ? ` (${sample.percent}%)` : ''}
          </span>
        ) : null}
      </div>
      {canCreate && hasSaved ? (
        <fieldset className="mt-3 text-sm" disabled={starting || working}>
          <legend className="font-medium">A video of this is already saved. What should the new one do?</legend>
          {([
            ['new', 'Add as a new video', 'The saved video and its link stay as they are.'],
            ['update', 'Update the saved video', 'The latest saved video is replaced, and its old link stops working.'],
          ] as const).map(([value, label, hint]) => (
            <label key={value} className="mt-2 flex items-start gap-2">
              <input type="radio" name="save-mode" value={value} checked={save === value} onChange={() => setSave(value)} className="mt-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
              <span>
                {label}
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {script ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={() => void draft.save()} disabled={draft.state === 'saving'}>
            <Save aria-hidden />
            Save script
          </Button>
          <span role="status" className={draft.state === 'failed' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
            {{ idle: 'Changes are saved by themselves.', unsaved: 'Changes not saved yet.', saving: 'Saving.', saved: 'Script saved.', failed: "Couldn't save the script. Select Save script to try again." }[draft.state]}
          </span>
          {outdated ? <span role="alert" className="text-sm text-destructive">The script has changed since you saved. Only your reworded sentences were put back.</span> : null}
        </div>
      ) : null}
      {script ? <ScriptEditor chapterId={chapterId} script={script} edits={edits} onChange={setEdits} scenes={scenes} onScenes={setScenes} disabled={starting || working} /> : null}
      {error || state === 'failed' ? (
        <p role="alert" className="mt-3 text-sm text-destructive">{error ?? sample?.message}</p>
      ) : null}
      {state === 'done' && sample?.content_id ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-muted-foreground">
            Saved to the course library. {sample.visible ? 'Students can see it.' : 'It is hidden from students. Watch it before you show it.'}
          </p>
          {canCreate && typeof sample.visible === 'boolean' ? (
            <Button type="button" variant={sample.visible ? 'outline' : 'default'} onClick={() => show(!sample.visible)}>
              {sample.visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              {sample.visible ? 'Hide from students' : 'Show to students'}
            </Button>
          ) : null}
        </div>
      ) : null}
      {state === 'done' && sample?.message ? <p role="alert" className="mt-3 text-sm text-destructive">{sample.message}</p> : null}
      {video ? (
        <div className="mt-3 space-y-2">
          <video controls src={video} className="aspect-video w-full max-w-3xl rounded-lg border border-border" aria-label="Offline video" />
          <a href={video} download={`chapter-${chapterId}-video.mp4`} className="inline-flex items-center gap-2 rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
            <Download aria-hidden className="size-4" />
            Download video
          </a>
        </div>
      ) : null}
    </Panel>
  );
}
