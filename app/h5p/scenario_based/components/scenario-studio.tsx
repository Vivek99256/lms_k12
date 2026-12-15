'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Copy, Eye, Loader2, Pencil, Plus, Save, Send, Sparkles, Trash2 } from 'lucide-react';
import { friendlyError } from '@/lib/user-messages';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  requestScenarioAiDraft,
  saveScenarioStudio,
  h5pContextQuery,
  type H5pContext,
  type H5pScenario,
} from '../../data/h5p';
import { InlineBanner } from '../../components/shared';
import {
  BLOCK_LABELS,
  CONTENT_BLOCKS,
  MAX_BLOCKS_PER_POINT,
  MAX_POINTS,
  QUESTION_BLOCKS,
  draftToStudio,
  duplicatePoint,
  moveItem,
  newBlock,
  newPoint,
  pointToStudio,
  pointToWire,
  studioToPreviewPoints,
  validateStudio,
  type ScenarioBlockType,
  type ScenarioPointData,
  type StudioPoint,
} from '@/lib/h5p/scenario-hotspots';
import { BlockEditor } from './block-editor';
import { ScenarioPlayer } from './scenario-player';
import { StudioStage } from './studio-stage';

/**
 * The teacher's studio, shared by create and edit: place hotspots on the picture, fill each with blocks, preview as a
 * student, then save a draft or publish. AI drafts are proposals; nothing from them is published until it is reviewed.
 */
export function ScenarioStudio({ ctx, scenario }: { ctx: H5pContext; scenario: H5pScenario | null }) {
  const router = useRouter();
  const editing = scenario !== null;

  const [title, setTitle] = useState(scenario?.title ?? '');
  const [description, setDescription] = useState(scenario?.description ?? '');
  const [mode, setMode] = useState<'exploration' | 'assessment'>(scenario?.mode === 'assessment' ? 'assessment' : 'exploration');
  const [maxAttempts, setMaxAttempts] = useState(scenario?.max_attempts ?? 1);
  const [passPercentage, setPassPercentage] = useState(scenario?.pass_percentage ?? 60);
  const [aiGenerated, setAiGenerated] = useState(scenario?.ai_generated === true);
  const [reviewed, setReviewed] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageSrc, setImageSrc] = useState(scenario?.file_path ?? '');
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [points, setPoints] = useState<StudioPoint[]>([]);
  const [converted, setConverted] = useState(false);
  const [positionsChecked, setPositionsChecked] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState<'draft' | 'published' | null>(null);
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<ReturnType<typeof validateStudio>>([]);
  const [aiCount, setAiCount] = useState(4);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNotes, setAiNotes] = useState<string[]>([]);

  // Legacy pixel positions are converted once the picture has been measured; the teacher must confirm them.
  useEffect(() => {
    if (!scenario || converted || !box) return;
    const source = (scenario.points ?? []) as unknown as ScenarioPointData[];
    const next = source.map((p) => pointToStudio(p, box));
    queueMicrotask(() => {
      setPoints(next);
      setConverted(true);
      setSelected(next[0]?.uid ?? null);
    });
  }, [scenario, converted, box]);

  useEffect(() => () => {
    if (imageSrc.startsWith('blob:')) URL.revokeObjectURL(imageSrc);
  }, [imageSrc]);

  const legacyCount = points.filter((p) => p.fromLegacy).length;
  const current = points.find((p) => p.uid === selected) ?? null;
  const preview = useMemo(() => studioToPreviewPoints(points.filter((p) => p.x !== null && p.y !== null)), [points]);
  const problemFor = (blockUid: string) => problems.find((p) => p.blockUid === blockUid)?.message;

  const patchPoint = (uid: string, updater: (p: StudioPoint) => StudioPoint) =>
    setPoints((prev) => prev.map((p) => (p.uid === uid ? updater(p) : p)));

  const addPoint = (x: number | null, y: number | null) => {
    if (points.length >= MAX_POINTS) {
      setError(`A scenario can have at most ${MAX_POINTS} hotspots.`);
      return;
    }
    const point = newPoint(x, y, `Hotspot ${points.length + 1}`);
    setPoints((prev) => [...prev, point]);
    setSelected(point.uid);
  };

  const pickImage = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|gif|webp)$/i.test(file.type) || file.size > 8 * 1048576) {
      setError('Choose a PNG, JPG, GIF or WebP picture up to 8 MB.');
      return;
    }
    setError('');
    setImageFile(file);
    setImageSrc(URL.createObjectURL(file));
    // A new picture changes what every percentage means.
    setPoints((prev) => prev.map((p) => ({ ...p, fromLegacy: false })));
  };

  const generate = async () => {
    if (!title.trim()) {
      setError('Add a title first so the draft knows the topic.');
      return;
    }
    setAiBusy(true);
    setError('');
    try {
      const draft = await requestScenarioAiDraft(ctx, { title: title.trim(), hotspots: aiCount, image: imageFile });
      if (!description.trim()) setDescription(draft.description);
      const generated = draft.points.map(draftToStudio);
      setPoints((prev) => [...prev, ...generated].slice(0, MAX_POINTS));
      setSelected(generated[0]?.uid ?? null);
      setAiGenerated(true);
      setReviewed(false);
      setAiNotes([
        draft.positionsSuggested ? 'Hotspot positions were suggested from the picture. Check each one.' : 'Place each new hotspot on the picture; the AI could not suggest positions.',
        ...draft.warnings,
      ]);
    } catch (err: unknown) {
      setError(friendlyError(err, 'We couldn’t generate a draft. Please try again.'));
    } finally {
      setAiBusy(false);
    }
  };

  const save = async (status: 'draft' | 'published') => {
    setError('');
    const found = validateStudio(points, status === 'published');
    if (!title.trim()) found.unshift({ pointUid: '', message: 'Add a title.' });
    if (!imageSrc) found.unshift({ pointUid: '', message: 'Choose a picture.' });
    if (legacyCount > 0 && !positionsChecked) found.unshift({ pointUid: '', message: 'Confirm that you have checked the converted hotspot positions.' });
    if (status === 'published' && aiGenerated && !reviewed) found.unshift({ pointUid: '', message: 'Confirm that you have reviewed the AI-generated content.' });
    setProblems(found);
    if (found.length > 0) {
      setError(found[0].message);
      if (found[0].pointUid) setSelected(found[0].pointUid);
      return;
    }
    setSaving(status);
    try {
      const result = await saveScenarioStudio(
        ctx,
        { title: title.trim(), description, status, mode, maxAttempts, passPercentage, aiGenerated, teacherReviewed: reviewed, points: points.map(pointToWire), image: imageFile },
        scenario?.id
      );
      router.push(`/h5p/scenario_based/${result.id}?${h5pContextQuery(ctx)}`);
    } catch (err: unknown) {
      // The server's own message (validation, 'being set up') is written for the teacher; network noise is not.
      const serverMessage = err instanceof Error && !/fetch|network|^\s*TypeError|HTTP \d/i.test(err.message) ? err.message : '';
      setError(serverMessage || friendlyError(err, 'We couldn’t save the scenario. Please try again.'));
    } finally {
      setSaving(null);
    }
  };

  const addBlock = (kind: ScenarioBlockType) => {
    if (!current || current.blocks.length >= MAX_BLOCKS_PER_POINT) return;
    patchPoint(current.uid, (p) => ({ ...p, blocks: [...p.blocks, newBlock(kind)] }));
  };

  return (
    <div className="grid gap-4">
      {error ? <InlineBanner kind="error" message={error} onDismiss={() => setError('')} /> : null}
      {legacyCount > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">{legacyCount} hotspot{legacyCount === 1 ? '' : 's'} converted from the old format</p>
          <p className="mt-1">Positions are now saved as percentages of the picture. Check that each number still sits where it should (outlined markers), then confirm.</p>
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4" checked={positionsChecked} onChange={(e) => setPositionsChecked(e.target.checked)} />
            I’ve checked the positions
          </label>
        </div>
      ) : null}

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="sc-title" className="text-slate-700">Title</Label>
          <Input id="sc-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="sc-desc" className="text-slate-700">Description <span className="text-xs font-normal text-slate-400">Basic HTML is supported</span></Label>
          <Textarea id="sc-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sc-mode" className="text-slate-700">Mode</Label>
          <select id="sc-mode" className="h5p-focusable rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm" value={mode} onChange={(e) => setMode(e.target.value === 'assessment' ? 'assessment' : 'exploration')}>
            <option value="exploration">Exploration: free, instant feedback, retry</option>
            <option value="assessment">Assessment: graded on the server</option>
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sc-img" className="text-slate-700">Picture</Label>
          <input id="sc-img" type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="h5p-focusable rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm" onChange={(e) => pickImage(e.target.files?.[0])} />
        </div>
        {mode === 'assessment' ? (
          <>
            <div className="grid gap-1.5">
              <Label htmlFor="sc-attempts" className="text-slate-700">Attempts allowed</Label>
              <Input id="sc-attempts" type="number" min={1} max={10} value={maxAttempts} onChange={(e) => setMaxAttempts(Math.min(10, Math.max(1, Number(e.target.value) || 1)))} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sc-pass" className="text-slate-700">Pass mark (%)</Label>
              <Input id="sc-pass" type="number" min={0} max={100} value={passPercentage} onChange={(e) => setPassPercentage(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} />
            </div>
          </>
        ) : null}
      </section>

      <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-1.5">
          <Label htmlFor="sc-ai-n" className="text-slate-700">AI draft: number of hotspots</Label>
          <Input id="sc-ai-n" className="w-24" type="number" min={1} max={8} value={aiCount} onChange={(e) => setAiCount(Math.min(8, Math.max(1, Number(e.target.value) || 1)))} />
        </div>
        <Button type="button" variant="outline" onClick={generate} disabled={aiBusy}>
          {aiBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
          Generate a draft
        </Button>
        <p className="min-w-0 flex-1 text-xs text-slate-500">Uses this chapter’s textbook content and learning objectives. Everything it writes is editable and needs your review before publishing.</p>
        {aiNotes.length > 0 ? (
          <ul className="w-full list-disc pl-5 text-xs text-slate-600">{aiNotes.map((n) => <li key={n}>{n}</li>)}</ul>
        ) : null}
      </section>

      {imageSrc ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">{previewing ? 'Student preview' : 'Place hotspots'}</h2>
              <Button type="button" variant="outline" size="sm" onClick={() => setPreviewing((v) => !v)}>
                {previewing ? <Pencil className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                {previewing ? 'Back to editing' : 'Preview as student'}
              </Button>
            </div>
            {previewing ? (
              <>
                {preview.skipped > 0 ? <InlineBanner kind="info" message={`${preview.skipped} incomplete question${preview.skipped === 1 ? ' is' : 's are'} left out of this preview.`} /> : null}
                <ScenarioPlayer
                  scenario={{ id: scenario?.id ?? 0, title: title || 'Scenario', file_path: imageSrc, mode, max_attempts: maxAttempts, pass_percentage: passPercentage }}
                  ctx={ctx}
                  serverGraded={false}
                  preview
                  points={preview.points}
                />
              </>
            ) : (
              <StudioStage
                src={imageSrc}
                alt={title || 'Scenario picture'}
                points={points}
                selectedUid={selected}
                onSelect={setSelected}
                onMove={(uid, x, y) => patchPoint(uid, (p) => ({ ...p, x, y }))}
                onAdd={addPoint}
                onBox={setBox}
              />
            )}
          </div>

          <aside className="grid content-start gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-800">Hotspots ({points.length})</h2>
                <Button type="button" variant="outline" size="sm" onClick={() => addPoint(50, 50)}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Add hotspot
                </Button>
              </div>
              <ol className="grid gap-1">
                {points.map((p, i) => (
                  <li key={p.uid} className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${p.uid === selected ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200'}`}>
                    <button type="button" onClick={() => setSelected(p.uid)} className="h5p-focusable min-w-0 flex-1 truncate text-left text-sm">
                      <span className="mr-2 font-semibold">{i + 1}</span>
                      {p.title || 'Untitled'}
                      {p.x === null ? <span className="ml-2 text-xs text-amber-700">not placed</span> : null}
                    </button>
                    <button type="button" aria-label={`Move hotspot ${i + 1} up`} disabled={i === 0} onClick={() => setPoints((prev) => moveItem(prev, i, i - 1))} className="h5p-focusable rounded p-1 text-slate-500 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Move hotspot ${i + 1} down`} disabled={i === points.length - 1} onClick={() => setPoints((prev) => moveItem(prev, i, i + 1))} className="h5p-focusable rounded p-1 text-slate-500 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Duplicate hotspot ${i + 1}`} onClick={() => { const copy = duplicatePoint(p); setPoints((prev) => [...prev.slice(0, i + 1), copy, ...prev.slice(i + 1)]); setSelected(copy.uid); }} className="h5p-focusable rounded p-1 text-slate-500"><Copy className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Delete hotspot ${i + 1}`} onClick={() => { setPoints((prev) => prev.filter((x) => x.uid !== p.uid)); if (selected === p.uid) setSelected(null); }} className="h5p-focusable rounded p-1 text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </li>
                ))}
              </ol>
              {points.length === 0 ? <p className="text-sm text-slate-500">Select the picture to add your first hotspot.</p> : null}
            </div>

            {current ? (
              <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="sc-pt-title" className="text-slate-700">Hotspot title</Label>
                  <Input id="sc-pt-title" value={current.title} onChange={(e) => patchPoint(current.uid, (p) => ({ ...p, title: e.target.value }))} />
                </div>
                {current.x === null ? (
                  <p className="text-xs text-amber-800">This hotspot has no position yet. Select the picture to place a new one, or drag it after adding.</p>
                ) : null}
                {current.blocks.map((block, bi) => (
                  <BlockEditor
                    key={block.uid}
                    block={block}
                    index={bi}
                    count={current.blocks.length}
                    ctx={ctx}
                    problem={problemFor(block.uid)}
                    onChange={(updater) => patchPoint(current.uid, (p) => ({ ...p, blocks: p.blocks.map((b) => (b.uid === block.uid ? updater(b) : b)) }))}
                    onMove={(d) => patchPoint(current.uid, (p) => ({ ...p, blocks: moveItem(p.blocks, bi, bi + d) }))}
                    onRemove={() => patchPoint(current.uid, (p) => ({ ...p, blocks: p.blocks.filter((b) => b.uid !== block.uid) }))}
                  />
                ))}
                <div>
                  <p className="mb-1 text-xs font-semibold text-slate-600">Add a block</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[...CONTENT_BLOCKS, ...QUESTION_BLOCKS].map((kind) => (
                      <button key={kind} type="button" onClick={() => addBlock(kind)} disabled={current.blocks.length >= MAX_BLOCKS_PER_POINT} className="h5p-focusable rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40">
                        + {BLOCK_LABELS[kind]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </aside>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Choose a picture to start placing hotspots.</p>
      )}

      {aiGenerated ? (
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          <input type="checkbox" className="h-4 w-4" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
          I’ve reviewed the AI-generated content and it is correct
        </label>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving !== null} onClick={() => save('draft')}>
          {saving === 'draft' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          Save draft
        </Button>
        <Button type="button" disabled={saving !== null} onClick={() => save('published')}>
          {saving === 'published' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          {editing && scenario?.status !== 'draft' ? 'Save and publish' : 'Publish'}
        </Button>
      </div>
    </div>
  );
}
