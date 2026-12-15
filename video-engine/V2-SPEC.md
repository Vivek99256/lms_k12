# Universal visual engine (v2) — contract

Phase 2 of the video engine. One modular, concept-driven engine; **no per-subject renderer**. Mathematics is the first pack used to validate it, not a limit of it.
Everything lives in `src/v2/`. The legacy Science path (`src/templates/*`, `src/motion/*`, …) is untouched and must stay byte-identical.

## 1. Layers

```
manifest scene { template: 'scene_v2', params: SceneV2 }          (types.ts)
        │  planner (Phase 3, AI) or a hand-written scene chooses components by id
        ▼
scene runtime  (src/v2/runtime/*)   layout → panels → camera → transitions → emphasis → captions
        │  gives every panel a PanelTime (panel-time.ts) built from the REAL narration timings
        ▼
registry (registry.ts)  ← packs (packs/<id>/{meta.ts,index.ts}) ← components (one folder each)
        │
        ▼
shared services:  maths-core facade (exact maths) · text/shaping (Indic) · whiteboard writer · surfaces (theme.tsx) · fonts (fonts.ts)
```

A **component** is a React renderer plus metadata (`ComponentMeta`): id `<pack>.<name>`, intents (what it teaches *for*), modes (`whiteboard|2d|3d`), scripts it can set,
cost, a parameter schema, runnable examples, an optional deterministic `verify`, and `naturalMs`. A **pack** groups components and carries planner guidance.
Packs are not subjects: any scene may use a component from any pack. Subject knowledge enters only through **parameters** (data), never through code branches.

Hard rules for everything under `src/v2/`:

1. **No subject, chapter, concept, standard or scene-count is named in code.** Selection is by intent/mode/script/cost through the registry (`query`), so a later AI planner can choose.
2. **Frame-pure.** Output depends only on `useCurrentFrame()`, props and the timeline. No `Date.now`, `Math.random`, `performance.now`, timers, or reading layout to decide animation. Seeded pseudo-random only.
3. **Erasable TypeScript** in `meta` modules and everything Node-importable (no enums/namespaces/parameter properties; explicit `.ts`/`.tsx` import suffixes). `meta.ts` files must not import React.
4. **Draw inside `(0,0,width,height)`** of the panel and never clip text. Sizes derive from `width/height`, not constants. Minimum body text 32 px at 1080p, titles 56 px+.
5. **Colours from the surface** (`useSurface()`), never hardcoded; no gradients, no glassmorphism, no blur. Sentence case. No emoji. Currency `₹`. IDs monospace.
6. **Time only through `PanelTime`** (`at`, `dur`, `progress`, `stagger`, `activeToken`); never `sceneFrame` arithmetic with raw milliseconds. All motion respects `speed`. A component whose `enter` cue is unresolved must still render something sensible (use `fallbackMs`).
7. **Indic text goes through the text service** (Phase 2 board pack) — never hand-position glyphs. Gujarati/Devanagari must use the fonts in `fonts.ts`.
8. **Maths on screen comes from exact arithmetic** (the edu-core facade): fractions, sums, solutions are computed, not typed in by hand. Provably wrong claims are errors in `verify`.
9. WebGL (three pack) only with `gl: 'angle'`, deterministic (`useCurrentFrame`-driven), and disposed properly; Remotion `ThreeCanvas`.
10. **Feature flag:** v2 is only reachable via `VIDEO_VISUAL_ENGINE_V2_ENABLED` (backend) / the `scene_v2` template gate (render). With the flag off, nothing changes.

## 2. Files and owners

| Area | Files | Owner |
|---|---|---|
| Contract (frozen unless coordinated) | `types.ts` `params.ts` `panel-time.ts` `panel-context.tsx` `fonts*.ts(x)` `theme.tsx` `builtins.ts` `meta-index.ts` | lead |
| Registry extras, runtime, layouts, camera, transitions, emphasis, captions, legacy pack, catalogue, render gate | `registry.ts` `runtime/**` `packs/legacy/**` `../templates/registry.ts` `../Video.tsx` `../schema.ts` `scripts/render.mjs` `scripts/v2-*` | agent A |
| Maths pack | `packs/maths/**` `maths-core.ts` | agent B |
| Board pack (whiteboard writer, text, Indic shaping) | `packs/board/**` `text/**` `scripts/v2-prepare/text-paths.mjs` | agent C |
| Diagrams pack (graphs, charts, geometry, arrays, blocks, timelines, maps, characters, 2D motion) | `packs/diagrams/**` | agent D |
| Three pack (embedded 3D) | `packs/three/**` | agent E |

Each pack exposes a `PackMeta` in `meta.ts` (metadata only) and a `Pack` in `index.ts` (metadata + `render`). One folder per component: `packs/<id>/<name>/{<name>.meta.ts,<name>.tsx}`.

## 3. Writing a component

```ts
// packs/maths/number-line/number-line.meta.ts   (no React here)
export const meta: ComponentMeta<NumberLineParams> = {
  id: 'maths.number_line', version: 1, title: 'Number line',
  summary: 'A horizontal scale with marked values; points and jumps appear as the narration reaches them.',
  intents: ['locate', 'compare', 'combine', 'measure'], modes: ['2d'], scripts: ['any'], cost: 1,
  params: p.obj({...}), examples: [{name: 'halves', params: {...}, ms: 8000}],
  verify: (params) => [...], naturalMs: (params) => 4000,
};
// number-line.tsx
export const NumberLine: React.FC<PanelRenderProps<NumberLineParams>> = ({params, time, width, height}) => { ... };
```

Every component must have: ≥1 example that renders cleanly, parameter validation through `validateParams`, a stable `version`, and a still at three moments in the preview harness.

## 4. Timing

`At` references (`cue`, `sentence[/token]`, `beat`, `ms`, `fraction`, `after`) resolve against real voice timings (`SceneTimeline`). `time.progress(at, ms)` returns eased 0‥1 progress; `time.stagger` for groups;
`time.activeToken` for word highlighting. `speed` (scene-level, default 1) divides every animation duration but not the narration.

## 5. Dev and QA tools

```
npx tsc --noEmit                                   # from video-engine/
node scripts/preview-panel.mjs --component maths.number_line --example halves --frames 0,45,120 --out <dir> [--surface paper] [--lang gu-IN] [--qa]
node scripts/preview-panel.mjs --component ... --media <dir>/clip.mp4 --duration-ms 6000     # short clip
```

`--qa` draws the panel on a bright-green margin with a magenta outline; any green overpainted outside the panel means overflow.
Outputs go to a scratch directory (never into the repo). Local-only rendering; never contact a remote service or database.

## 6. Backward compatibility

A manifest without `scene_v2` renders exactly as before. `scene_v2` is additive: a new template id in `templates/registry.ts`, optional fields on `Sentence` (`tokens`, `cues`) and manifest (`captionStyle`). Golden stills for the Science templates and the 79-test engine suite must stay green.
