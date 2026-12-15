import type { PlayerInteraction } from '@/app/h5p/h5p_interactive_video/components/types';
import {
  hasErrors,
  rowsToPreview,
  interactionToRow,
  newRow,
  rowToInput,
  validateRow,
  type InteractionRow,
} from './interactive-video-authoring';
import type { VideoInteractionType } from '@/app/h5p/data/h5p';

/**
 * The rules of scenario hotspots that do not need a browser: positions, completion, the studio's model and its
 * conversion to and from what Laravel stores. React-free so it is unit tested; the server re-checks everything that
 * matters (see ScenarioHotspotContent / ScenarioAssessment in the backend).
 */

// ---------------------------------------------------------------- wire types

export type ScenarioBlockType =
  | 'info'
  | 'image'
  | 'audio'
  | 'video'
  | 'multiple_choice'
  | 'true_false'
  | 'fill_blanks'
  | 'drag_words'
  | 'match_pairs';

export const CONTENT_BLOCKS: ScenarioBlockType[] = ['info', 'image', 'audio', 'video'];
export const QUESTION_BLOCKS: ScenarioBlockType[] = ['multiple_choice', 'true_false', 'fill_blanks', 'drag_words', 'match_pairs'];
export const MAX_POINTS = 40;
export const MAX_BLOCKS_PER_POINT = 12;

export const BLOCK_LABELS: Record<ScenarioBlockType, string> = {
  info: 'Text',
  image: 'Image',
  audio: 'Audio',
  video: 'Video',
  multiple_choice: 'Multiple choice',
  true_false: 'True or false',
  fill_blanks: 'Fill in the blanks',
  drag_words: 'Drag the words',
  match_pairs: 'Match pairs',
};

export function isQuestionBlock(type: string | null | undefined): boolean {
  return QUESTION_BLOCKS.includes(type as ScenarioBlockType);
}

/** A block as the API returns it. Learners never receive `correct_answer`, `feedback_*`; they do receive `is_scored`. */
export interface ScenarioBlockData {
  id: number;
  point_id?: number;
  sort_order?: number;
  block_type: ScenarioBlockType;
  title?: string | null;
  question: string | null;
  options: string | null;
  correct_answer?: string | null;
  media_url?: string | null;
  media_alt?: string | null;
  caption?: string | null;
  hint?: string | null;
  feedback_correct?: string | null;
  feedback_incorrect?: string | null;
  is_required?: boolean;
  is_scored?: boolean;
}

export interface ScenarioPointData {
  id: number;
  title: string;
  description: string | null;
  position_x: number;
  position_y: number;
  x_pct?: number | null;
  y_pct?: number | null;
  coord_unit?: 'px' | 'pct' | string;
  sort_order?: number;
  blocks?: ScenarioBlockData[];
}

// ---------------------------------------------------------------- positions

export const clampPercent = (value: number): number =>
  Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value)) * 10000) / 10000 : 50;

/** A pointer position as a percentage of the element it is over. */
export function pointerToPercent(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
  if (rect.width <= 0 || rect.height <= 0) return { x: 50, y: 50 };

  return { x: clampPercent(((clientX - rect.left) / rect.width) * 100), y: clampPercent(((clientY - rect.top) / rect.height) * 100) };
}

/** Whether a point still uses the original pixel coordinates. */
export function isLegacyPoint(point: Pick<ScenarioPointData, 'coord_unit' | 'x_pct' | 'y_pct'>): boolean {
  return point.coord_unit !== 'pct' || point.x_pct === null || point.x_pct === undefined || point.y_pct === null || point.y_pct === undefined;
}

/**
 * CSS position of a marker inside the stage. Converted points scale with the picture; legacy points are drawn
 * exactly where the original viewer drew them (pixels from the corner) until a teacher converts them.
 */
export function markerCss(point: ScenarioPointData): { left: string; top: string } {
  return isLegacyPoint(point)
    ? { left: `${point.position_x}px`, top: `${point.position_y}px` }
    : { left: `${point.x_pct}%`, top: `${point.y_pct}%` };
}

/** A legacy pixel position as a percentage of the picture as the teacher sees it now (what the studio converts from). */
export function legacyToPercent(
  point: Pick<ScenarioPointData, 'position_x' | 'position_y'>,
  box: { width: number; height: number }
): { x: number; y: number } {
  if (box.width <= 0 || box.height <= 0) return { x: 50, y: 50 };

  return { x: clampPercent((point.position_x / box.width) * 100), y: clampPercent((point.position_y / box.height) * 100) };
}

/** Marker centre in stage pixels (for placing the popup). */
export function anchorPx(point: ScenarioPointData, stage: { width: number; height: number }): { x: number; y: number } {
  return isLegacyPoint(point)
    ? { x: point.position_x, y: point.position_y }
    : { x: ((point.x_pct ?? 50) / 100) * stage.width, y: ((point.y_pct ?? 50) / 100) * stage.height };
}

// ---------------------------------------------------------------- completion

export interface ExplorationState {
  /** Hotspots opened. */
  opened: ReadonlySet<number>;
  /** Content blocks shown. */
  viewed: ReadonlySet<number>;
  /** Question blocks that have an answer on record. */
  answered: ReadonlySet<number>;
}

export function isScoredBlock(block: ScenarioBlockData): boolean {
  if (!isQuestionBlock(block.block_type)) return false;
  if (block.is_scored !== undefined) return block.is_scored;

  return String(block.correct_answer ?? '').trim() !== '';
}

/**
 * Whether a hotspot is complete -- the same rule the server applies. A content block is satisfied once shown; a
 * scored question once answered (right or wrong: in exploration the learner may keep retrying but needs no more
 * than one attempt to move on). A hotspot without blocks (legacy) is complete once opened.
 */
export function isPointComplete(point: ScenarioPointData, state: ExplorationState): boolean {
  const blocks = point.blocks ?? [];
  const required = blocks.filter((block) => block.is_required !== false);
  if (blocks.length === 0 || required.length === 0) return state.opened.has(point.id);

  return required.every((block) =>
    isScoredBlock(block) ? state.answered.has(block.id) : state.viewed.has(block.id) || state.answered.has(block.id)
  );
}

export function explorationProgress(points: readonly ScenarioPointData[], state: ExplorationState): { done: number; total: number; percent: number } {
  const done = points.filter((point) => isPointComplete(point, state)).length;

  return { done, total: points.length, percent: points.length ? Math.round((done / points.length) * 100) : 0 };
}

/** A block as the question card and the typed-answer bodies expect it. */
export function toPlayerInteraction(block: ScenarioBlockData): PlayerInteraction {
  return {
    id: block.id,
    time: 0,
    interaction_type: block.block_type as VideoInteractionType,
    question: block.question,
    options: block.options,
    correct_answer: block.correct_answer ?? null,
  };
}

// ---------------------------------------------------------------- media URLs

/** The 11-character id of a YouTube link, or null. */
export function youtubeId(url: string): string | null {
  const m = url
    .trim()
    .match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#/].*)?$/i);

  return m ? m[1] : null;
}

export const youtubeEmbedUrl = (id: string): string => `https://www.youtube-nocookie.com/embed/${id}`;

const MEDIA_EXT: Record<'image' | 'audio' | 'video', string[]> = {
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
  audio: ['mp3', 'm4a', 'aac', 'ogg', 'wav', 'weba'],
  video: ['mp4', 'webm', 'ogv', 'mov'],
};
export const UPLOAD_ACCEPT: Record<'image' | 'audio' | 'video', string> = {
  image: 'image/jpeg,image/png,image/gif,image/webp',
  audio: 'audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/webm',
  video: 'video/mp4,video/webm,video/ogg,video/quicktime',
};
export const UPLOAD_MAX_BYTES: Record<'image' | 'audio' | 'video', number> = { image: 8 * 1048576, audio: 25 * 1048576, video: 200 * 1048576 };

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  return h.includes(':'); // any IPv6 literal
}

/** The browser-side twin of the server's media URL rule: used for instant feedback and to refuse unsafe preview sources. */
export function checkMediaUrl(kind: 'image' | 'audio' | 'video', raw: string): { url: string | null; error: string | null } {
  const url = raw.trim();
  if (!url) return { url: null, error: 'Add a file or a link.' };
  if (kind === 'video') {
    const id = youtubeId(url);
    if (id) return { url: youtubeEmbedUrl(id), error: null };
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { url: null, error: 'Use a full https link.' };
  }
  if (parsed.protocol !== 'https:') return { url: null, error: 'Only https links are allowed.' };
  if (parsed.username || parsed.password) return { url: null, error: 'Use a full https link.' };
  if (isPrivateHost(parsed.hostname)) return { url: null, error: 'That address is not allowed.' };
  const ext = parsed.pathname.split('.').pop()?.toLowerCase() ?? '';
  if (!MEDIA_EXT[kind].includes(ext)) {
    return { url: null, error: kind === 'video' ? 'Use a YouTube link or a link to an mp4, webm, ogv or mov file.' : `Use a link to a ${kind} file (${MEDIA_EXT[kind].join(', ')}).` };
  }

  return { url, error: null };
}

/**
 * Whether a stored media URL may be put in a src attribute. The server already validated it; this is the last line of
 * defence in the browser: https only (plain http is allowed only when the page itself is http, i.e. local development).
 */
export function safeMediaSrc(url: string | null | undefined, pageProtocol: string = typeof window === 'undefined' ? 'https:' : window.location.protocol): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && pageProtocol === 'http:')) return parsed.toString();
  } catch {
    // fall through
  }
  return null;
}

/** An uploaded file, checked before it is sent. The server checks again by content. */
export function checkUpload(kind: 'image' | 'audio' | 'video', file: { type: string; size: number }): string | null {
  if (file.size <= 0) return 'The file is empty.';
  if (file.size > UPLOAD_MAX_BYTES[kind]) return `The file is too large (limit ${UPLOAD_MAX_BYTES[kind] / 1048576} MB).`;
  if (!UPLOAD_ACCEPT[kind].split(',').includes(file.type)) return `That is not a supported ${kind} file.`;

  return null;
}

/** Original viewer behaviour for descriptions: a YouTube anchor becomes an embedded player (privacy-enhanced). */
export function embedYouTubeLinks(html: string): string {
  return html.replace(
    /<a\b[^>]*href=["'][^"']*(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})[^"']*["'][^>]*>[\s\S]*?<\/a>/gi,
    (_match, id: string) =>
      `<iframe width="100%" height="315" src="${youtubeEmbedUrl(id)}" frameborder="0" allowfullscreen></iframe>`
  );
}

// ---------------------------------------------------------------- the studio's model

export interface StudioBlock {
  uid: string;
  id: number | null;
  kind: ScenarioBlockType;
  /** info: the rich text. */
  html: string;
  title: string;
  mediaUrl: string;
  mediaAlt: string;
  caption: string;
  /** Question kinds: the same row the interactive video editor edits. */
  row: InteractionRow | null;
  hint: string;
  feedbackCorrect: string;
  feedbackIncorrect: string;
  required: boolean;
  /** The media URL came from our own upload endpoint (the server has verified the file). */
  uploaded?: boolean;
  error?: string;
}

export interface StudioPoint {
  uid: string;
  id: number | null;
  title: string;
  /** Percent of the picture, or null while a hotspot has not been placed (AI drafts without image understanding). */
  x: number | null;
  y: number | null;
  blocks: StudioBlock[];
  /** Position came from legacy pixels; the teacher must confirm it. */
  fromLegacy?: boolean;
  /** Hotspot text from before blocks existed, kept so old clients still show something. */
  legacyDescription?: string;
}

let uid = 0;
const nextUid = (prefix: string): string => `${prefix}-${(uid += 1)}`;

export function newBlock(kind: ScenarioBlockType): StudioBlock {
  return {
    uid: nextUid('blk'),
    id: null,
    kind,
    html: '',
    title: '',
    mediaUrl: '',
    mediaAlt: '',
    caption: '',
    row: isQuestionBlock(kind) ? newRow(kind as VideoInteractionType, 0) : null,
    hint: '',
    feedbackCorrect: '',
    feedbackIncorrect: '',
    required: true,
  };
}

export function newPoint(x: number | null, y: number | null, title = ''): StudioPoint {
  return { uid: nextUid('pt'), id: null, title, x, y, blocks: [] };
}

/** A stored block as an editable one. Teachers receive the answer key, so questions come back complete. */
export function blockToStudio(block: ScenarioBlockData): StudioBlock {
  const question = isQuestionBlock(block.block_type);

  return {
    uid: nextUid('blk'),
    id: block.id,
    kind: block.block_type,
    html: block.block_type === 'info' ? block.question ?? '' : '',
    title: block.title ?? '',
    mediaUrl: block.media_url ?? '',
    mediaAlt: block.media_alt ?? '',
    caption: block.caption ?? '',
    row: question
      ? interactionToRow({ time: 0, interaction_type: block.block_type as VideoInteractionType, question: block.question, options: block.options, correct_answer: block.correct_answer ?? null })
      : null,
    hint: block.hint ?? '',
    feedbackCorrect: block.feedback_correct ?? '',
    feedbackIncorrect: block.feedback_incorrect ?? '',
    required: block.is_required !== false,
  };
}

/**
 * A stored hotspot as an editable one. A legacy hotspot's pixel position is converted from `box`, the picture as it
 * is drawn right now; its old description becomes the first text block so nothing the teacher wrote is lost.
 */
export function pointToStudio(point: ScenarioPointData, box: { width: number; height: number } | null): StudioPoint {
  const legacy = isLegacyPoint(point);
  const pos = legacy ? (box ? legacyToPercent(point, box) : { x: null, y: null }) : { x: point.x_pct ?? 50, y: point.y_pct ?? 50 };
  const blocks = (point.blocks ?? []).map(blockToStudio);
  const description = (point.description ?? '').trim();
  if (blocks.length === 0 && description) {
    const info = newBlock('info');
    info.html = point.description ?? '';
    blocks.push(info);
  }

  return { uid: nextUid('pt'), id: point.id, title: point.title, x: pos.x, y: pos.y, blocks, fromLegacy: legacy, legacyDescription: point.description ?? '' };
}

export interface WireBlock {
  id: number | null;
  block_type: ScenarioBlockType;
  title: string;
  question: string;
  options: string[];
  correct_answer: string;
  media_url: string;
  media_alt: string;
  caption: string;
  hint: string;
  feedback_correct: string;
  feedback_incorrect: string;
  is_required: boolean;
}

export interface WirePoint {
  id: number | null;
  title: string;
  /** Kept for clients that predate blocks: the first text block's content. */
  description: string;
  x_pct: number | null;
  y_pct: number | null;
  blocks: WireBlock[];
}

export function blockToWire(block: StudioBlock): WireBlock {
  const base = {
    id: block.id,
    block_type: block.kind,
    title: block.title.trim(),
    media_alt: block.mediaAlt.trim(),
    caption: block.caption.trim(),
    hint: block.hint.trim(),
    feedback_correct: block.feedbackCorrect.trim(),
    feedback_incorrect: block.feedbackIncorrect.trim(),
    is_required: block.required,
  };
  if (block.row) {
    const input = rowToInput({ ...block.row, time: '0:00' });

    return { ...base, question: input.question, options: input.options, correct_answer: input.correct_answer ?? '', media_url: '' };
  }
  if (block.kind === 'info') return { ...base, question: block.html, options: [], correct_answer: '', media_url: '' };

  return { ...base, question: '', options: [], correct_answer: '', media_url: block.mediaUrl.trim() };
}

export function pointToWire(point: StudioPoint): WirePoint {
  const firstInfo = point.blocks.find((block) => block.kind === 'info' && block.html.trim());

  return {
    id: point.id,
    title: point.title.trim(),
    description: firstInfo ? firstInfo.html : point.legacyDescription ?? '',
    x_pct: point.x === null ? null : clampPercent(point.x),
    y_pct: point.y === null ? null : clampPercent(point.y),
    blocks: point.blocks.map(blockToWire),
  };
}

const stripTags = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim();

export interface StudioProblem {
  pointUid: string;
  blockUid?: string;
  message: string;
}

/** What is wrong with the hotspots, in plain words. `publishing` also requires every hotspot to be placed. */
export function validateStudio(points: readonly StudioPoint[], publishing: boolean): StudioProblem[] {
  const problems: StudioProblem[] = [];
  if (points.length > MAX_POINTS) problems.push({ pointUid: points[0]?.uid ?? '', message: `A scenario can have at most ${MAX_POINTS} hotspots.` });
  if (publishing && points.length === 0) problems.push({ pointUid: '', message: 'Add at least one hotspot before publishing.' });

  points.forEach((point, index) => {
    const name = `Hotspot ${index + 1}`;
    if (!point.title.trim()) problems.push({ pointUid: point.uid, message: `${name}: add a title.` });
    if (publishing && (point.x === null || point.y === null)) problems.push({ pointUid: point.uid, message: `${name}: place it on the picture.` });
    if (point.blocks.length > MAX_BLOCKS_PER_POINT) problems.push({ pointUid: point.uid, message: `${name}: at most ${MAX_BLOCKS_PER_POINT} blocks.` });

    point.blocks.forEach((block, bi) => {
      const label = `${name}, block ${bi + 1}`;
      let message = '';
      if (block.kind === 'info') {
        if (!stripTags(block.html) && !/<img\b/i.test(block.html)) message = 'write the text to show.';
      } else if (block.kind === 'image' || block.kind === 'audio' || block.kind === 'video') {
        // An uploaded file's URL is ours and was verified by content on the server; a pasted link is checked here.
        message = block.uploaded && block.mediaUrl ? '' : checkMediaUrl(block.kind, block.mediaUrl).error ?? '';
      } else if (block.row) {
        const errors = validateRow({ ...block.row, time: '0:00' }, 0);
        message = errors.question ?? errors.options ?? errors.correct ?? errors.pairs ?? '';
      }
      if (message) problems.push({ pointUid: point.uid, blockUid: block.uid, message: `${label}: ${message.charAt(0).toLowerCase()}${message.slice(1)}` });
    });
  });

  return problems;
}

export { hasErrors };

// ---------------------------------------------------------------- list editing

export function duplicatePoint(point: StudioPoint): StudioPoint {
  return {
    ...point,
    uid: nextUid('pt'),
    id: null,
    title: `${point.title.trim()} (copy)`.trim(),
    // Offset so the copy is not hidden under the original.
    x: point.x === null ? null : clampPercent(point.x + 4),
    y: point.y === null ? null : clampPercent(point.y + 4),
    fromLegacy: false,
    blocks: point.blocks.map((block) => ({ ...block, uid: nextUid('blk'), id: null, row: block.row ? { ...block.row, uid: nextUid('row-copy') } : null })),
  };
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return [...items];
  const copy = [...items];
  const [moved] = copy.splice(from, 1);
  copy.splice(to, 0, moved);

  return copy;
}

/** Convert an AI draft hotspot (blocks in the posted shape) to an editable one. Positions may be null. */
export function draftToStudio(draft: { title: string; x_pct: number | null; y_pct: number | null; blocks: Array<Record<string, unknown>> }): StudioPoint {
  const blocks = draft.blocks.map((raw, i) => {
    const type = String(raw.block_type) as ScenarioBlockType;
    const stored: ScenarioBlockData = {
      id: -(i + 1),
      block_type: type,
      question: (raw.question as string) ?? '',
      options: null,
      correct_answer: (raw.correct_answer as string) ?? null,
      hint: (raw.hint as string) ?? null,
      feedback_correct: (raw.feedback_correct as string) ?? null,
      feedback_incorrect: (raw.feedback_incorrect as string) ?? null,
      is_required: true,
    };
    // The draft carries options as a plain list; the stored shape is a keyed object.
    const list = Array.isArray(raw.options) ? (raw.options as unknown[]).map(String) : [];
    if (type === 'multiple_choice') stored.options = JSON.stringify(Object.fromEntries(list.map((label, k) => [String(k + 1), label])));
    if (type === 'drag_words') stored.options = JSON.stringify(Object.fromEntries(list.map((label, k) => [String(k + 1), label])));
    if (type === 'true_false') stored.options = JSON.stringify({ '1': 'true', '2': 'false' });
    if (type === 'match_pairs') {
      const pairs = ((JSON.parse(String(raw.correct_answer ?? '[]')) as string[][]) ?? []).map((p) => ({ left: p[0] ?? '', right: p[1] ?? '' }));
      const left = Object.fromEntries(pairs.map((p, k) => [String(k + 1), p.left]));
      const right = Object.fromEntries(pairs.map((p, k) => [String(k + 1), p.right]));
      stored.options = JSON.stringify({ left, right });
      stored.correct_answer = JSON.stringify(pairs.map((_p, k) => String(k + 1)));
    }
    const studio = blockToStudio(stored);

    return { ...studio, id: null };
  });

  return { uid: nextUid('pt'), id: null, title: draft.title, x: draft.x_pct, y: draft.y_pct, blocks };
}

/**
 * The studio's hotspots as the player reads them, so a teacher can preview exactly what a student will get before
 * saving. Questions that are not complete yet are left out (the preview says how many).
 */
export function studioToPreviewPoints(points: readonly StudioPoint[]): { points: ScenarioPointData[]; skipped: number } {
  let skipped = 0;
  const data = points.map((point, i) => {
    const pointId = point.id ?? -(i + 1);
    const blocks: ScenarioBlockData[] = [];
    point.blocks.forEach((block, j) => {
      const id = block.id ?? -((i + 1) * 1000 + j + 1);
      const common = { id, point_id: pointId, sort_order: j, title: block.title, hint: block.hint, feedback_correct: block.feedbackCorrect, feedback_incorrect: block.feedbackIncorrect, is_required: block.required };
      if (block.row) {
        const { items } = rowsToPreview([{ ...block.row, time: '0:00' }], 0);
        if (items.length === 0) {
          skipped += 1;
          return;
        }
        blocks.push({ ...common, block_type: block.kind, question: items[0].question, options: items[0].options, correct_answer: items[0].correct_answer });
      } else if (block.kind === 'info') {
        if (stripTags(block.html) || /<img/i.test(block.html)) blocks.push({ ...common, block_type: 'info', question: block.html, options: null });
        else skipped += 1;
      } else {
        const ok = block.uploaded && block.mediaUrl ? true : !checkMediaUrl(block.kind as 'image' | 'audio' | 'video', block.mediaUrl).error;
        if (!ok) {
          skipped += 1;
          return;
        }
        const url = block.kind === 'video' ? checkMediaUrl('video', block.mediaUrl).url ?? block.mediaUrl : block.mediaUrl;
        blocks.push({ ...common, block_type: block.kind, question: null, options: null, media_url: url, media_alt: block.mediaAlt, caption: block.caption });
      }
    });
    const placed = point.x !== null && point.y !== null;

    return {
      id: pointId,
      title: point.title || `Hotspot ${i + 1}`,
      description: null,
      position_x: 0,
      position_y: 0,
      x_pct: placed ? point.x : 50,
      y_pct: placed ? point.y : 50,
      coord_unit: 'pct',
      sort_order: i,
      blocks,
    } satisfies ScenarioPointData;
  });

  return { points: data, skipped };
}
