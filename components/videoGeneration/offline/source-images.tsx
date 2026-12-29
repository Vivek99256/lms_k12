'use client';

import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { deleteOfflineImage, fetchOfflineImage } from '@/lib/videoGeneration/offline/api';
import type { OfflineSourceData } from '@/lib/videoGeneration/offline/types';
import { Nothing, Panel } from './parts';
import { SourceImageUpload } from './source-image-upload';

interface SourceImagesProps {
  chapterId: string;
  images: OfflineSourceData['images'];
  canCreate: boolean;
  onChanged: () => void;
}

/** An uploaded picture is private, so it is fetched with the session token and shown from memory. */
function UploadedThumbnail({ chapterId, imageId, alt }: { chapterId: string; imageId: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    let created: string | null = null;
    fetchOfflineImage(chapterId, imageId, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        created = URL.createObjectURL(blob);
        setUrl(created);
      })
      .catch(() => setUrl(null));
    return () => {
      controller.abort();
      if (created) URL.revokeObjectURL(created);
    };
  }, [chapterId, imageId]);

  // next/image cannot load an in-memory address.
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={alt} width={240} height={160} className="h-32 w-full rounded-lg bg-muted object-contain" /> : <div className="h-32 w-full rounded-lg bg-muted" />;
}

/** The chapter's pictures, each with whether a video may use it. The teacher's own uploads fill what is missing. */
export function SourceImages({ chapterId, images, canCreate, onChanged }: SourceImagesProps) {
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const remove = async (id: string, title: string) => {
    if (!window.confirm(`Delete the picture "${title}"? This cannot be undone.`)) return;
    setRemoving(id);
    setError(null);
    try {
      await deleteOfflineImage(chapterId, id);
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't delete the picture.");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div className="space-y-4">
      <Panel title={`Your uploads (${images.teacher_uploads.length})`} description="Pictures added for this chapter. Only your school can see them.">
        {error ? (
          <p role="alert" className="mb-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {images.teacher_uploads.length === 0 ? (
          <Nothing>No pictures uploaded yet.</Nothing>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {images.teacher_uploads.map((image) => (
              <li key={image.id} className="rounded-xl border border-border p-2">
                <UploadedThumbnail chapterId={chapterId} imageId={image.id} alt={image.caption ?? image.title} />
                <div className="mt-2 flex items-start justify-between gap-2">
                  <div className="min-w-0 text-xs">
                    <p className="truncate text-sm font-medium text-foreground">{image.title}</p>
                    <p className="text-muted-foreground">
                      {image.width} × {image.height}
                      {image.credit ? ` · ${image.credit}` : ''}
                    </p>
                  </div>
                  {canCreate ? (
                    <Button type="button" variant="destructive" size="icon-sm" aria-label={`Delete ${image.title}`} disabled={removing === image.id} onClick={() => remove(image.id, image.title)}>
                      <Trash2 aria-hidden />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        {canCreate ? <SourceImageUpload chapterId={chapterId} onUploaded={onChanged} /> : null}
      </Panel>

      <Panel title={`Image library (${images.library.length})`} description="The licence of each picture decides whether a video may use it.">
        {images.library.length === 0 ? (
          <Nothing>The image library has no picture for this chapter.</Nothing>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {images.library.map((image) => (
              <li key={image.id} className="min-w-0 rounded-xl border border-border p-2">
                {image.thumbnail_url ? (
                  // Library files are on a storage host next/image is not configured for.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image.thumbnail_url} alt={image.alt_text ?? image.title ?? 'Library picture'} width={240} height={160} loading="lazy" className="h-32 w-full rounded-lg bg-muted object-contain" />
                ) : (
                  <div className="flex h-32 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">No preview</div>
                )}
                <div className="mt-2 space-y-1 text-xs">
                  <p className="truncate text-sm font-medium text-foreground">{image.title}</p>
                  <StatusBadge variant={image.usable_in_video ? 'active' : 'inactive'} label={image.usable_in_video ? 'Usable in video' : 'Not for video'} />
                  <p className="text-muted-foreground [overflow-wrap:anywhere]">{image.usable_in_video ? image.attribution ?? image.license_label : image.blocked_reason}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={`Textbook figures (${images.textbook_figures.length})`} description="References only, to help you find the figure in the book. The pictures are not used in videos.">
        {images.textbook_figures.length === 0 ? (
          <Nothing>No figure references are stored for this chapter.</Nothing>
        ) : (
          <ul className="max-h-72 space-y-2 overflow-auto text-sm">
            {images.textbook_figures.map((figure, index) => (
              <li key={index} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2">
                <span className="font-mono text-[11px] text-muted-foreground">{figure.page !== null ? `p. ${figure.page}` : ''}</span>
                <span className="text-foreground">
                  {figure.caption || 'No caption stored'}
                  {figure.nearby_text ? <span className="block text-xs text-muted-foreground">Near: {figure.nearby_text}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {images.generated_slides.count > 0 ? (
        <Panel title={`Slide deck pictures (${images.generated_slides.count})`} description={images.generated_slides.note}>
          <ul className="space-y-1 text-xs">
            {images.generated_slides.references.map((reference) =>
              reference.source_url ? (
                <li key={reference.id} className="truncate">
                  <a href={reference.source_url} target="_blank" rel="noopener noreferrer" className="rounded text-primary underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                    {reference.source_url}
                  </a>
                </li>
              ) : null,
            )}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
