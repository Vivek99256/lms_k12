'use client';

import { sanitizeHtml } from '@/lib/security/sanitize-html';
import { embedYouTubeLinks, safeMediaSrc, youtubeId, type ScenarioBlockData } from '@/lib/h5p/scenario-hotspots';

/**
 * The content blocks of a hotspot: text, image, audio, video. Everything that is not typed text by the teacher
 * goes through one of two gates: rich text through the shared sanitiser, a media URL through `safeMediaSrc` (the
 * server has already validated it; this is the browser's last check).
 */
export function ContentBlockView({ block, legacyHtml }: { block?: ScenarioBlockData; legacyHtml?: string }) {
  if (!block) {
    // A hotspot from before blocks existed: its description is its content.
    return legacyHtml ? <Prose html={legacyHtml} /> : <p className="text-sm text-[color:var(--h5p-ink-muted)]">No description for this point.</p>;
  }

  if (block.block_type === 'info') return <Prose html={block.question ?? ''} />;

  const src = safeMediaSrc(block.media_url);
  if (!src) return <p className="text-sm text-[color:var(--h5p-ink-muted)]">This media can’t be shown.</p>;
  const caption = block.caption ? <p className="h5p-sc-caption">{block.caption}</p> : null;

  if (block.block_type === 'image') {
    return (
      <figure>
        {/* eslint-disable-next-line @next/next/no-img-element -- teacher-supplied URL of unknown size; next/image needs a configured host */}
        <img src={src} alt={block.media_alt || block.caption || ''} loading="lazy" className="h5p-sc-media" style={{ height: 'auto' }} />
        {caption}
      </figure>
    );
  }

  if (block.block_type === 'audio') {
    return (
      <div>
        <audio controls preload="none" src={src} className="w-full" aria-label={block.caption || block.title || 'Audio'}>
          Your browser can’t play this audio.
        </audio>
        {caption}
      </div>
    );
  }

  // video
  const id = youtubeId(src);
  return (
    <div>
      {id ? (
        <iframe
          title={block.caption || block.title || 'Video'}
          src={`https://www.youtube-nocookie.com/embed/${id}`}
          loading="lazy"
          allow="encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation"
          className="h5p-sc-media h5p-sc-media--frame"
        />
      ) : (
        <video controls preload="metadata" src={src} className="h5p-sc-media" aria-label={block.caption || block.title || 'Video'}>
          Your browser can’t play this video.
        </video>
      )}
      {caption}
    </div>
  );
}

function Prose({ html }: { html: string }) {
  return <div className="h5p-sc-prose" dangerouslySetInnerHTML={{ __html: sanitizeHtml(embedYouTubeLinks(html)) }} />;
}
