'use client';

import { useEffect, useState } from 'react';
import { fetchSampleChoices, type SampleChoice, type SampleChoices } from '@/lib/videoGeneration/offline/sample';

interface SampleChoiceSelectProps {
  chapterId: string;
  value: SampleChoice | null;
  onChange: (choice: SampleChoice | null) => void;
  disabled: boolean;
}

/** The chapter's topics and concepts, to choose what the video is about. */
export function SampleChoiceSelect({ chapterId, value, onChange, disabled }: SampleChoiceSelectProps) {
  const [choices, setChoices] = useState<SampleChoices | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchSampleChoices(chapterId, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setChoices(next);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn't load the topics and concepts.");
      });
    return () => controller.abort();
  }, [chapterId]);

  const select = (key: string) => {
    const [type, id] = key.split(':');
    onChange(type === 'topic' || type === 'concept' ? { type, id: Number(id) } : null);
  };

  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground">
      Topic or concept
      <select
        className="h-9 w-80 max-w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        value={value ? `${value.type}:${value.id}` : ''}
        onChange={(event) => select(event.target.value)}
        disabled={disabled || !choices}
      >
        <option value="">{choices ? 'Choose one' : 'Loading'}</option>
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
