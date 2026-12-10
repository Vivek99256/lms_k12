// The v2 scene runtime: layout -> panels (each with its own PanelTime, transition, emphasis and error boundary) -> camera on the panel layer -> fixed
// captions, over the scene's background surface. It knows nothing about any component: a panel is a registry id plus parameters.
// `SceneV2View` is driven by props (so a preview can feed it a plain timeline); `SceneV2Template` is the manifest template `scene_v2` that feeds it from
// the scene's real narration timings.
import React, {useMemo} from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import type {PanelSpec, Rect, SceneV2 as SceneV2Spec} from '../types.ts';
import type {SceneTimeline} from '../panel-time.ts';
import {makePanelTime, resolveAt} from '../panel-time.ts';
import {validateParams} from '../params.ts';
import {PanelProvider} from '../panel-context.tsx';
import {SurfaceProvider, SURFACES} from '../theme.tsx';
import type {SurfaceKind} from '../theme.tsx';
import {registerBuiltins} from '../builtins.ts';
import {getComponent, getMeta} from '../registry.ts';
import {useV2Fonts} from '../fonts-react.tsx';
import {useScene} from '../../components/scene.tsx';
import {FADE} from '../../schema.ts';
import {STACKS} from '../fonts.ts';
import {contentArea, resolveLayout} from './layout.ts';
import {cameraAt, cameraCss} from './camera.ts';
import {envelopeAt} from './transitions.ts';
import {emphasisAt} from './emphasis.ts';
import type {EmphasisItem} from './emphasis.ts';
import {prepareScene} from './timeline.ts';
import type {Schedule} from './timeline.ts';
import {Captions} from './Captions.tsx';
import type {CaptionStyle} from './Captions.tsx';
import {PanelBoundary, PanelFrame, PanelPlaceholder} from './PanelFrame.tsx';
import {useV2Manifest} from './manifest-context.tsx';
import {SceneRuntimeProvider} from './scene-context.tsx';

registerBuiltins();

export type SceneV2ViewProps = {
  scene: SceneV2Spec;
  timeline: SceneTimeline;
  schedule: Schedule;
  /** Effective animation speed (scene speed x manifest visualSpeed). */
  speed: number;
  captions: 'none' | 'sentence' | 'word';
  captionStyle?: CaptionStyle;
  stage: {w: number; h: number};
  /** Fade the scene in and out over the legacy edge length (a scene sits between others in a chapter). Previews switch it off. */
  edgeFade?: boolean;
};

type Check = {problem: string[] | null};
function checkPanel(panel: PanelSpec): Check {
  const def = getComponent(panel.component);
  if (!def) return {problem: [getMeta(panel.component) ? 'this component is known but its renderer is not loaded' : `unknown component "${panel.component}"`]};
  const errs = validateParams(def.params, panel.params ?? {}, 'params').filter((i) => i.level === 'error');
  return {problem: errs.length ? errs.map((e) => `${e.path}: ${e.message}`) : null};
}

export const SceneV2View: React.FC<SceneV2ViewProps> = ({scene, timeline, schedule, speed, captions, captionStyle, stage, edgeFade = true}) => {
  useV2Fonts();
  const frame = useCurrentFrame();
  const kind: SurfaceKind = scene.background && scene.background in SURFACES ? scene.background : 'paper';
  const surface = SURFACES[kind];
  const lang = scene.lang ?? 'en-IN';
  const panels = useMemo(() => (Array.isArray(scene.panels) ? scene.panels : []), [scene.panels]);
  const checks = useMemo(() => panels.map(checkPanel), [panels]);
  const rects = useMemo(() => resolveLayout(scene.layout ?? {preset: 'full'}, stage, contentArea(stage, {captions: captions !== 'none'})), [scene.layout, stage, captions]);
  const rectOf = (p: PanelSpec): Rect => rects[p.region ?? 'main'] ?? rects.main;
  const panelRects = useMemo(() => Object.fromEntries(panels.map((p) => [p.id, rects[p.region ?? 'main'] ?? rects.main])), [panels, rects]);

  const cam = cameraAt(scene.camera, (at) => resolveAt(timeline, at), frame, panelRects, stage, {fps: timeline.fps, speed});
  const fade = edgeFade ? Math.min(Math.min(1, (frame + 1) / FADE), Math.min(1, (timeline.durationInFrames - frame) / FADE)) : 1;
  const order = panels.map((p, i) => ({p, i})).sort((a, b) => (a.p.z ?? 0) - (b.p.z ?? 0) || a.i - b.i);

  const runtime = useMemo(() => ({timeline, speed}), [timeline, speed]);
  return (
    <SurfaceProvider kind={kind}>
      <SceneRuntimeProvider value={runtime}>
      <AbsoluteFill style={{background: surface.bg, opacity: Math.max(0, fade), overflow: 'hidden'}}>
        <div style={{position: 'absolute', left: 0, top: 0, width: stage.w, height: stage.h, transformOrigin: '0 0', transform: cameraCss(cam)}}>
          {order.map(({p, i}) => {
            const rect = rectOf(p);
            const enter = schedule.enter[p.id] ?? 0;
            const exit = schedule.exit[p.id];
            const local = frame - enter;
            const env = envelopeAt({transition: p.transition, frame: local, exitFrame: exit === null || exit === undefined ? null : Math.max(0, exit - enter), width: rect.w, height: rect.h, fps: timeline.fps, speed});
            if (!env.visible) return null;
            const items: EmphasisItem[] = (p.emphasis ?? []).flatMap((e) => { const f = resolveAt(timeline, e.at); return f === null ? [] : [{kind: e.kind, startFrame: f, ms: e.ms}]; });
            const em = emphasisAt(items, frame, timeline.fps, speed, rect.w);
            const time = makePanelTime({timeline, sceneFrame: frame, enterFrame: enter, speed});
            const def = getComponent(p.component);
            const problem = checks[i]?.problem ?? null;
            const Render = def?.render;
            return (
              <PanelFrame key={p.id} rect={rect} env={env} emphasis={em} z={order.findIndex((o) => o.p === p) + 1}>
                {problem || !Render ? (
                  <PanelPlaceholder id={p.id} component={p.component} reasons={problem ?? ['no renderer']} width={rect.w} height={rect.h} />
                ) : (
                  <PanelBoundary id={p.id} component={p.component} resetKey={frame} width={rect.w} height={rect.h}>
                    <PanelProvider value={{time, width: rect.w, height: rect.h, lang, id: p.id}}>
                      <Render params={p.params ?? {}} time={time} width={rect.w} height={rect.h} lang={lang} />
                    </PanelProvider>
                  </PanelBoundary>
                )}
              </PanelFrame>
            );
          })}
        </div>
        {captions !== 'none' ? <Captions timeline={timeline} sceneFrame={frame} mode={captions} lang={lang} stage={stage} style={captionStyle} surface={surface} /> : null}
      </AbsoluteFill>
      </SceneRuntimeProvider>
    </SurfaceProvider>
  );
};

/** What the scene says when it is marked `scene_v2` but is not a version 2 scene: visible, not a crash. */
const Slate: React.FC<{message: string}> = ({message}) => (
  <AbsoluteFill style={{background: SURFACES.paper.bg, color: SURFACES.paper.ink, fontFamily: STACKS.ui, fontSize: 40, alignItems: 'center', justifyContent: 'center', padding: 120, textAlign: 'center'}}>{message}</AbsoluteFill>
);

/** The `scene_v2` template: reads the manifest scene (real narration timings) and renders it with the runtime. Gate: `params.version` must be 2. */
export const SceneV2Template: React.FC = () => {
  const {scene, fps} = useScene();
  const mf = useV2Manifest();
  const {width, height} = useVideoConfig();
  const naturalMs = useMemo(() => (panel: PanelSpec) => { const m = getMeta(panel.component); return m?.naturalMs ? m.naturalMs(panel.params ?? {}) : undefined; }, []);
  const prepared = useMemo(() => prepareScene(scene, fps, {visualSpeed: mf.visualSpeed, naturalMs}), [scene, fps, mf.visualSpeed, naturalMs]);
  const spec = scene.params as unknown as Partial<SceneV2Spec>;
  const stage = useMemo(() => ({w: width, h: height}), [width, height]);
  if (spec.version !== 2) return <Slate message={`Scene ${scene.id} uses the scene_v2 template but its parameters are not a version 2 scene.`} />;
  const hasTokens = prepared.timeline.sentences.some((s) => s.tokens && s.tokens.length > 0);
  const requested = spec.captions ?? (hasTokens ? 'word' : 'sentence');
  const captions = mf.captions ? requested : 'none';
  return <SceneV2View scene={spec as SceneV2Spec} timeline={prepared.timeline} schedule={prepared.schedule} speed={prepared.speed} captions={captions} captionStyle={mf.captionStyle} stage={stage} />;
};
