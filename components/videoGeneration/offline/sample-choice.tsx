'use client';

import { useEffect, useState } from 'react';
import { fetchSampleChoices, type SampleChoice, type SampleChoices } from '@/lib/videoGeneration/offline/sample';

interface SampleChoiceSelectProps {
  chapterId: string;
  value: SampleChoice | null;
  onChange: (choice: SampleChoice | null) => void;
  disabled: boolean;
  /** Changes when a video has been saved, so that the list of saved videos is read again. */
  refreshKey: number;
  onSaved: (saved: string[]) => void;
  /** Told what has saved script changes. */
  onDrafts: (drafts: string[]) => void;
}

/** The whole chapter, its topics and its concepts, to choose what the video is about. */
export function SampleChoiceSelect({ chapterId, value, onChange, disabled, refreshKey, onSaved, onDrafts }: SampleChoiceSelectProps) {
  const [choices, setChoices] = useState<SampleChoices | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchSampleChoices(chapterId, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        setChoices(next);
        onSaved(next.saved ?? []);
        onDrafts(next.drafts ?? []);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn't load the topics and concepts.");
      });
    return () => controller.abort();
  }, [chapterId, refreshKey, onSaved, onDrafts]);

  const select = (key: string) => {
    const [type, id] = key.split(':');
    onChange(type === 'chapter' || type === 'topic' || type === 'concept' ? { type, id: Number(id) } : null);
  };

  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
      What the video is about
      <select
        className="h-9 w-80 max-w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        value={value ? `${value.type}:${value.id}` : ''}
        onChange={(event) => select(event.target.value)}
        disabled={disabled || !choices}
      >
        <option value="">{choices ? 'Choose one' : 'Loading'}</option>
        {choices ? <option value={`chapter:${chapterId}`}>Whole chapter (takes much longer)</option> : null}
        {choices && choices.topics.length > 0 ? (
          <optgroup label="Topics">
            {choices.topics.map((topic) => <option key={topic.id} value={`topic:${topic.id}`}>{topic.name}</option>)}
          </optgroup>
        ) : null}
        {choices && choices.concepts.length > 0 ? (
          <optgroup label="Concepts">
            {choices.concepts.map((concept) => <option key={concept.id} value={`concept:${concept.id}`}>{concept.name}</option>)}
          </optgroup>
        ) : null}
      </select>
      {error ? <span role="alert" className="text-destructive">{error}</span> : null}
    </label>
  );
}
