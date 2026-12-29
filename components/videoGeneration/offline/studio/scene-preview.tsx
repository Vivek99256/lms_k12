'use client';

import { useEffect, useState } from 'react';
import { fetchOfflineImage } from '@/lib/videoGeneration/offline/api';
import type { Animation, DraftScene, Picture } from '@/lib/videoGeneration/offline/studio/types';

interface ScenePreviewProps {
  chapterId: string;
  scene: DraftScene;
  animation: Animation | undefined;
  picture: Picture | undefined;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const list = (value: unknown) => (Array.isArray(value) ? value : []);

/** The words of one drawing setting, however it is shaped. */
function lines(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(lines);
  if (value && typeof value === 'object') {
    const pair = value as { label?: unknown; note?: unknown; heading?: unknown; items?: unknown };
    if ('label' in pair) return [[text(pair.label), text(pair.note)].filter(Boolean).join(': ')];
    return [text(pair.heading), ...list(pair.items).flatMap(lines)];
  }
  return [];
}

/** Where the words of a scene go. It does not move and is not what a rendered video will look like, and it says so. */
export function ScenePreview({ chapterId, scene, animation, picture }: ScenePreviewProps) {
  const shown = Object.entries(scene.visual.params)
    .filter(([name]) => name !== 'answer_index')
    .flatMap(([, value]) => lines(value))
    .filter(Boolean);

  return (
    <figure className="space-y-2">
      <div className="flex aspect-video flex-col gap-2 overflow-auto rounded-xl border border-border bg-muted p-4">
        <p className="text-base font-semibold text-foreground">{scene.title || 'Untitled scene'}</p>
        {scene.asset ? <PictureView chapterId={chapterId} scene={scene} picture={picture} /> : null}
        {animation?.preview === 'layout' ? (
          <ul className="space-y-1">
            {shown.map((line, index) => (
              <li key={index} className="rounded-md border border-border bg-card px-2 py-1 text-sm text-card-foreground">
                {line}
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-auto rounded-lg border border-dashed border-border px-4 py-3 text-center text-sm text-muted-foreground">
            No preview for “{animation?.label ?? scene.visual.template}”. This box is a placeholder.
          </p>
        )}
        {scene.subtitle ? <p className="mt-auto rounded-md bg-background px-2 py-1 text-center text-xs text-foreground">{scene.subtitle}</p> : null}
      </div>
      <figcaption className="text-xs text-muted-foreground">
        {animation?.preview === 'layout' ? 'Layout preview: where the words go. No movement or voice, and not the final look.' : 'Placeholder, not a preview.'}
        {animation?.note ? ` ${animation.note}` : ''}
      </figcaption>
    </figure>
  );
}

function PictureView({ chapterId, scene, picture }: { chapterId: string; scene: DraftScene; picture: Picture | undefined }) {
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null);
  const upload = scene.asset?.type === 'upload' ? scene.asset.id : null;

  useEffect(() => {
    if (!upload) return;
    const controller = new AbortController();
    let url = '';
    fetchOfflineImage(chapterId, upload, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setLoaded({ id: upload, url });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [chapterId, upload]);

  const src = upload ? (loaded?.id === upload ? loaded.url : null) : (picture?.thumbnail_url ?? null);
  const name = picture?.title ?? 'Picture that is no longer available';

  return (
    <div className="flex flex-col items-center gap-1">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private picture held in memory, or a library thumbnail
        <img src={src} alt={name} width={240} height={135} className="max-h-32 w-auto rounded-md border border-border object-contain" />
      ) : (
        <p className="text-xs text-muted-foreground">{name}</p>
      )}
      {picture?.credit ? <p className="text-[11px] text-muted-foreground">Credit: {picture.credit}</p> : null}
    </div>
  );
}
