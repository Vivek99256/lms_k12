'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { saveSampleDraft, writeDraft, type SampleChoice, type SampleScript, type SceneChanges } from '@/lib/videoGeneration/offline/sample';

const WAIT_MS = 1200;

export type DraftState = 'idle' | 'unsaved' | 'saving' | 'saved' | 'failed';

/** Saves the open script's changes shortly after the last one, and on request. */
export function useScriptDraft(chapterId: string, choice: SampleChoice | null, script: SampleScript | null, edits: Record<string, string>, scenes: SceneChanges) {
  const [state, setState] = useState<DraftState>('idle');
  // What the server holds for the script that is open, so that opening a script does not save it back.
  const held = useRef<{ script: SampleScript; text: string } | null>(null);
  const text = script ? writeDraft(script.fingerprint ?? '', edits, scenes) : '';

  const save = useCallback(async () => {
    if (!choice || !script) return;
    setState('saving');
    try {
      await saveSampleDraft(chapterId, choice, text);
      held.current = { script, text };
      setState('saved');
    } catch {
      setState('failed');
    }
  }, [chapterId, choice, script, text]);

  useEffect(() => {
    if (!script) {
      held.current = null;
      return;
    }
    if (held.current?.script !== script) held.current = { script, text };
    if (held.current.text === text) return;
    const timer = setTimeout(() => void save(), WAIT_MS);
    return () => clearTimeout(timer);
  }, [script, text, save]);

  const changed = script !== null && state !== 'saving' && state !== 'failed';
  // eslint-disable-next-line react-hooks/refs -- only chooses the words of a status line
  const shown: DraftState = changed && held.current?.script === script && held.current.text !== text ? 'unsaved' : state;

  return { state: shown, save };
}
