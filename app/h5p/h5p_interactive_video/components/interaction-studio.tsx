'use client';

import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Eye, ListPlus, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatClock, END_GUARD_SECONDS, roundTenths, type PlayerMode } from '@/lib/h5p/interactive-video';
import {
  findDuplicateTimes,
  newRow,
  nextFreeTime,
  rowSeconds,
  rowsToPreview,
  sortRowsByTime,
  validateRow,
  withTime,
  type InteractionRow,
} from '@/lib/h5p/interactive-video-authoring';
import type { VideoInteractionType } from '../../data/h5p';
import { InteractionRowEditor } from './interaction-row-editor';
import { InteractiveVideoPlayer } from './interactive-video-player';
import type { InteractiveVideoPlayerHandle, PlayerInteraction } from './types';

/**
 * Teacher workspace: play the video, add an interaction at the current
 * position, drag markers to adjust timing, edit each interaction, and preview
 * the whole thing as a student before saving.
 */

type StudioView = 'edit' | PlayerMode;

const ADD_BUTTONS: Array<{ type: VideoInteractionType; label: string }> = [
  { type: 'multiple_choice', label: 'Multiple choice' },
  { type: 'true_false', label: 'True or false' },
  { type: 'text_input', label: 'Info card' },
  { type: 'fill_blanks', label: 'Fill in the blanks' },
  { type: 'drag_words', label: 'Drag the words' },
  { type: 'match_pairs', label: 'Match pairs' },
];

// A row whose time cannot be read has no place on the timeline; this puts its marker past the end.
const OFF_TIMELINE = Number.MAX_SAFE_INTEGER;

export function InteractionStudio(props: {
  /** The video to work on; null until the teacher chooses one. */
  src: string | null;
  rows: InteractionRow[];
  setRows: Dispatch<SetStateAction<InteractionRow[]>>;
  saving: boolean;
  duration: number;
  onDuration: (seconds: number) => void;
}) {
  const { src, rows, setRows, saving, duration, onDuration } = props;
  const playerRef = useRef<InteractiveVideoPlayerHandle | null>(null);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [view, setView] = useState<StudioView>('edit');
  const [notice, setNotice] = useState('');

  const videoReady = Boolean(src) && duration > 0;
  const duplicates = useMemo(() => findDuplicateTimes(rows), [rows]);

  const authorItems = useMemo<PlayerInteraction[]>(
    () =>
      rows.map((row) => ({
        time: rowSeconds(row) ?? OFF_TIMELINE,
        interaction_type: row.type,
        question: row.question,
        options: null,
        correct_answer: null,
      })),
    [rows]
  );

  const preview = useMemo(() => rowsToPreview(rows, duration), [rows, duration]);

  const selectRow = (uid: string) => {
    setSelectedUid(uid);
    window.requestAnimationFrame(() =>
      document.getElementById(`interaction-${uid}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    );
  };

  const addAtPlayhead = (type: VideoInteractionType) => {
    const player = playerRef.current;
    if (!player || !videoReady) return;
    player.pause();
    const limit = Math.max(0, duration - END_GUARD_SECONDS);
    const at = nextFreeTime(rows, Math.min(roundTenths(player.getCurrentTime()), limit), limit);
    if (at > limit) {
      setNotice('There is no room for another interaction this close to the end of the video.');
      return;
    }
    const row = newRow(type, at);
    setRows((prev) => sortRowsByTime([...prev, row]));
    setNotice('');
    selectRow(row.uid);
  };

  const updateRow = (uid: string, updater: (row: InteractionRow) => InteractionRow) => {
    setRows((prev) => prev.map((row) => (row.uid === uid ? updater(row) : row)));
  };

  const removeRow = (uid: string) => {
    setRows((prev) => prev.filter((row) => row.uid !== uid));
    setSelectedUid((current) => (current === uid ? null : current));
  };

  const selectedIndex = selectedUid ? rows.findIndex((row) => row.uid === selectedUid) : -1;

  const segment = (value: StudioView, label: string, icon: React.ReactNode) => (
    <button
      type="button"
      onClick={() => {
        playerRef.current?.pause();
        setView(value);
      }}
      aria-pressed={view === value}
      className={`h5p-focusable inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
        view === value ? 'bg-[#4f46e5] text-white' : 'text-slate-600 hover:bg-slate-100'
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <div className="grid min-w-0 grid-cols-1 content-start gap-3 xl:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Studio view" className="inline-flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {segment('edit', 'Edit', <Pencil className="h-3.5 w-3.5" aria-hidden="true" />)}
            {segment('practice', 'Preview as student', <Eye className="h-3.5 w-3.5" aria-hidden="true" />)}
            {segment('assessment', 'Preview as assessment', <Eye className="h-3.5 w-3.5" aria-hidden="true" />)}
          </div>
          {view === 'edit' && videoReady ? (
            <p className="text-xs text-slate-500">Play or scrub to the moment, then add an interaction there.</p>
          ) : null}
        </div>

        {!src ? (
          <div className="flex aspect-video items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
            Choose a video file above. It plays here so you can add questions at the exact moment.
          </div>
        ) : view === 'edit' ? (
          <InteractiveVideoPlayer
            key={`edit-${src}`}
            ref={playerRef}
            src={src}
            interactions={authorItems}
            onDuration={onDuration}
            authoring={{
              selectedIndex: selectedIndex >= 0 ? selectedIndex : null,
              onSelect: (index) => rows[index] && selectRow(rows[index].uid),
              onMove: (index, seconds) => {
                const row = rows[index];
                if (row) updateRow(row.uid, (current) => withTime(current, seconds));
              },
              onMoveEnd: () => setRows((prev) => sortRowsByTime(prev)),
            }}
          />
        ) : (
          <>
            <InteractiveVideoPlayer
              key={`${view}-${src}-${preview.items.length}`}
              ref={playerRef}
              src={src}
              interactions={preview.items}
              mode={view}
              onDuration={onDuration}
            />
            <p className="text-xs text-slate-500" role="status">
              {preview.items.length === 0
                ? 'Nothing to preview yet: add at least one complete interaction.'
                : `Preview only, nothing is saved or recorded.${
                    view === 'assessment' ? ' Questions are mandatory and cannot be skipped.' : ''
                  }`}
              {preview.skipped > 0
                ? ` ${preview.skipped} incomplete ${preview.skipped === 1 ? 'interaction is' : 'interactions are'} left out.`
                : ''}
            </p>
          </>
        )}

        {view === 'edit' && src ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-semibold text-slate-700">Add at the current video time</p>
            <div className="flex flex-wrap gap-2">
              {ADD_BUTTONS.map((button) => (
                <Button
                  key={button.type}
                  type="button"
                  variant="outline"
                  onClick={() => addAtPlayhead(button.type)}
                  disabled={!videoReady || saving}
                >
                  <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  {button.label}
                </Button>
              ))}
            </div>
            {notice ? (
              <p role="status" className="mt-2 text-xs text-amber-700">
                {notice}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* min-w-0 + grid-cols-1: a grid track is content-sized by default, so a long
          question would stretch the panel and push the row buttons outside it. */}
      <div className="min-w-0 xl:col-span-2">
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-slate-900">Interactions ({rows.length})</h2>
          {rows.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-xs text-slate-500">
              No interactions yet. Play the video and use “Add at the current video time”.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {rows.map((row, index) => (
                <InteractionRowEditor
                  key={row.uid}
                  row={duplicates.has(row.uid) ? { ...row, errors: { ...row.errors, time: row.errors.time ?? 'Another interaction uses this exact time.' } } : row}
                  number={index + 1}
                  selected={selectedUid === row.uid}
                  duration={duration}
                  saving={saving}
                  videoReady={videoReady}
                  onSelect={() => setSelectedUid((current) => (current === row.uid ? null : row.uid))}
                  onChange={(updater) => updateRow(row.uid, updater)}
                  onRemove={() => removeRow(row.uid)}
                  onJumpToTime={() => {
                    const seconds = rowSeconds(row);
                    if (seconds === null) return;
                    playerRef.current?.pause();
                    playerRef.current?.seek(seconds);
                  }}
                  onSetToPlayhead={() => {
                    const player = playerRef.current;
                    if (!player) return;
                    const limit = Math.max(0, duration - END_GUARD_SECONDS);
                    updateRow(row.uid, (current) => withTime(current, Math.min(player.getCurrentTime(), limit)));
                    setRows((prev) => sortRowsByTime(prev));
                  }}
                  onTimeCommitted={() => setRows((prev) => sortRowsByTime(prev))}
                />
              ))}
            </div>
          )}
          {rows.some((row) => validateRow(row, duration).time && rowSeconds(row) !== null) ? (
            <p className="mt-3 text-xs text-amber-700">
              Some times are past the end of the video ({formatClock(duration)}) and would never play.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
