/**
 * Pure helpers for the Image Library screen: file checks before upload, how a licence is shown, how a search becomes a query.
 *
 * Kept out of the components so they can be unit-tested without a browser. Nothing here touches the network or the DOM.
 */

/** Matches config('image_library.upload.max_kb') on the server (20 MB). The server stays the authority; this saves a round trip. */
export const IMAGE_MAX_BYTES = 20 * 1024 * 1024;

/** JPEG, PNG and WebP only. SVG is not accepted yet: it needs a sanitiser on the server first. */
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export interface ImageSearchParams {
  q?: string;
  image_type?: string[];
  style?: string[];
  license_tier?: string[];
  use?: 'deck' | 'video' | '';
  min_width?: number;
  /** Only teacher-verified pictures. */
  verified_only?: boolean;
  standard_id?: number;
  subject_id?: number;
  chapter_id?: number;
  topic_id?: number;
  status?: 'active' | 'candidate' | 'quarantine' | 'rejected' | 'archived' | 'all';
  scope?: 'all' | 'mine';
  sort?: 'relevance' | 'newest' | 'popular';
  page?: number;
  per_page?: number;
}

/** The reason a file may not be uploaded, or null when it may. */
export function validateImageFile(file: { name: string; type: string; size: number }): string | null {
  if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return `${file.name} is not a JPEG, PNG or WebP picture.`;
  }
  if (file.size <= 0) return `${file.name} is empty.`;
  if (file.size > IMAGE_MAX_BYTES) {
    return `${file.name} is ${formatBytes(file.size)}. Pictures can be at most ${formatBytes(IMAGE_MAX_BYTES)}.`;
  }
  return null;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** "heart-diagram_v2.final.PNG" -> "heart diagram v2.final": a starting title the uploader will edit. */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[a-z0-9]+$/i, '');
  return base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** One entry per non-blank line (a textarea) or comma (a short field). */
export function parseList(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export type BadgeTone = 'ok' | 'info' | 'warn' | 'muted';

export interface LicenceBadge {
  label: string;
  tone: BadgeTone;
  /** What the picture may be used for, in words a teacher can act on. */
  use: string;
}

/**
 * The one-glance rights chip on a picture.
 *
 * `tier` is LicenseGate's answer, not the raw licence text: A = CC0 / public domain / US-government / our own work,
 * B = CC BY, B-SA = CC BY-SA (decks only), PUBLISHER = a publisher textbook figure (decks only, restricted).
 */
export function licenceBadge(tier: string, allowDeck: boolean, allowVideo: boolean): LicenceBadge {
  const use = allowDeck && allowVideo ? 'Decks and videos' : allowDeck ? 'Decks only' : 'Not usable yet';

  switch (tier) {
    case 'A':
      return { label: 'Free to use', tone: 'ok', use };
    case 'B':
      return { label: 'CC BY · credit', tone: 'ok', use };
    case 'B-SA':
      return { label: 'CC BY-SA · decks only', tone: 'info', use };
    case 'PUBLISHER':
      return { label: 'Publisher textbook', tone: 'warn', use };
    default:
      return { label: 'Licence unverified', tone: 'muted', use };
  }
}

/** Query string for the search endpoint: empty values are dropped, lists are comma-joined. */
export function buildSearchParams(p: ImageSearchParams): URLSearchParams {
  const out = new URLSearchParams();
  const set = (key: string, value: string | number | undefined | null) => {
    if (value === undefined || value === null || value === '' || (typeof value === 'number' && !Number.isFinite(value))) return;
    out.set(key, String(value));
  };

  set('q', p.q?.trim());
  for (const key of ['image_type', 'style', 'license_tier'] as const) {
    const values = p[key];
    if (values && values.length > 0) out.set(key, values.join(','));
  }
  set('use', p.use);
  if (p.min_width && p.min_width > 0) set('min_width', p.min_width);
  if (p.verified_only) out.set('accuracy', 'teacher_verified');
  for (const key of ['standard_id', 'subject_id', 'chapter_id', 'topic_id'] as const) {
    const value = p[key];
    if (value && value > 0) set(key, value);
  }
  if (p.status && p.status !== 'active') set('status', p.status);
  if (p.scope && p.scope !== 'all') set('scope', p.scope);
  if (p.sort && p.sort !== 'relevance') set('sort', p.sort);
  if (p.page && p.page > 1) set('page', p.page);
  set('per_page', p.per_page);

  return out;
}

/** The licences an uploader can claim. The server re-decides every one of them; "other" is held for review. */
export const LICENCE_CHOICES: ReadonlyArray<{ value: string; label: string; hint: string; platformOnly?: boolean }> = [
  { value: 'own work', label: 'Own work', hint: 'Made by you or your school. Free to use everywhere.' },
  { value: 'CC0 1.0', label: 'CC0 / public domain', hint: 'No rights reserved. Free to use everywhere.' },
  { value: 'CC BY 4.0', label: 'CC BY', hint: 'Free to use with credit to the creator.' },
  { value: 'CC BY-SA 4.0', label: 'CC BY-SA', hint: 'Decks only, unmodified, with credit. Not for video.' },
  {
    value: 'Publisher textbook (permitted for this project)',
    label: 'Publisher textbook figure',
    hint: 'Decks only. The publisher restricts reuse; credit required.',
    platformOnly: true,
  },
  { value: '__other__', label: 'Something else', hint: 'Type the licence. Unrecognised licences are held for review.' },
];
