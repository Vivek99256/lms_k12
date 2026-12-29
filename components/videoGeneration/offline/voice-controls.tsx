'use client';

import { useEffect, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { fetchVoicePreview, type PreviewLanguage, type VoiceChoice } from '@/lib/videoGeneration/offline/sample';

const FIELD = 'h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50';
const LABEL = 'flex flex-col gap-1 text-xs font-medium text-muted-foreground';

const SPEEDS: [number, string][] = [[0.8, 'Slow'], [0.9, 'A little slow'], [1, 'Normal'], [1.15, 'Fast']];
const THEMES: [VoiceChoice['theme'], string][] = [['', 'Suit the subject'], ['light', 'Light'], ['dark', 'Dark'], ['blackboard', 'Blackboard'], ['classroom', 'Modern classroom']];
const LANGUAGES: [PreviewLanguage, string][] = [['en', 'English'], ['hi', 'Hindi'], ['gu', 'Gujarati']];

interface VoiceControlsProps {
  chapterId: string;
  value: VoiceChoice;
  onChange: (voice: VoiceChoice) => void;
  disabled: boolean;
}

/** Which voice reads the video, and a button to hear it first. */
export function VoiceControls({ chapterId, value, onChange, disabled }: VoiceControlsProps) {
  const [language, setLanguage] = useState<PreviewLanguage>('en');
  const [audio, setAudio] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => {
    if (audio) URL.revokeObjectURL(audio);
  }, [audio]);

  const change = (next: VoiceChoice) => {
    setAudio(null);
    onChange(next);
  };

  const preview = () => {
    setLoading(true);
    setError(null);
    setAudio(null);
    fetchVoicePreview(chapterId, language, value)
      .then((blob) => setAudio(URL.createObjectURL(blob)))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Couldn't make the preview."))
      .finally(() => setLoading(false));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className={LABEL}>
          Voice
          <select className={FIELD} value={value.gender} disabled={disabled} onChange={(e) => change({ ...value, gender: e.target.value as VoiceChoice['gender'] })}>
            <option value="female">Female teacher</option>
            <option value="male">Male teacher</option>
          </select>
        </label>
        <label className={LABEL}>
          Voice quality
          <select className={FIELD} value={value.model} disabled={disabled} onChange={(e) => change({ ...value, model: e.target.value as VoiceChoice['model'] })}>
            <option value="flash">Better (slower to make)</option>
            <option value="edge">Lighter (faster to make)</option>
          </select>
        </label>
        <label className={LABEL}>
          Speaking speed
          <select className={FIELD} value={value.speed} disabled={disabled} onChange={(e) => change({ ...value, speed: Number(e.target.value) })}>
            {SPEEDS.map(([speed, label]) => <option key={speed} value={speed}>{label}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          Video look
          <select className={FIELD} value={value.theme} disabled={disabled} onChange={(e) => change({ ...value, theme: e.target.value as VoiceChoice['theme'] })}>
            {THEMES.map(([theme, label]) => <option key={theme} value={theme}>{label}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          Preview language
          <select className={FIELD} value={language} onChange={(e) => { setAudio(null); setLanguage(e.target.value as PreviewLanguage); }}>
            {LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" onClick={preview} disabled={loading || disabled}>
          {loading ? <Spinner /> : <Volume2 aria-hidden />}
          Hear voice
        </Button>
      </div>
      {audio ? <audio controls autoPlay src={audio} aria-label="Voice preview" /> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
