// Development harness: one component on a surface, with a plain millisecond timeline (or supplied cue times). Used by scripts/preview-panel.mjs to render
// stills and short clips of a single component without a manifest, a voice or the scene runtime. Never used by a real render.
import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {registerBuiltins} from '../builtins.ts';
import {getComponent} from '../registry.ts';
import {makePanelTime, plainTimeline} from '../panel-time.ts';
import {PanelProvider} from '../panel-context.tsx';
import {SurfaceProvider, SURFACES, type SurfaceKind} from '../theme.tsx';
import {useV2Fonts} from '../fonts-react.tsx';

export type PanelPreviewProps = {
  component: string;
  params: Record<string, unknown>;
  /** Name of one of the component's own examples; used when `params` is empty. */
  example?: string;
  lang?: string;
  /** Panel size in canvas pixels. */
  width?: number;
  height?: number;
  surface?: SurfaceKind;
  durationMs?: number;
  /** Cue name -> ms, for components that bind to `{cue: name}`. */
  cues?: Record<string, number>;
  speed?: number;
  /** Draws a magenta frame around the panel's rectangle, on a green margin, so overflow is easy to see and to detect in pixels. */
  qa?: boolean;
};

registerBuiltins();

export const PanelPreview: React.FC<PanelPreviewProps> = (props) => {
  useV2Fonts();
  const frame = useCurrentFrame();
  const {fps, width: cw, height: ch} = useVideoConfig();
  const def = getComponent(props.component);
  const w = props.width ?? 1600, h = props.height ?? 800;
  const surface = SURFACES[props.surface ?? 'paper'];
  if (!def) return <AbsoluteFill style={{background: '#fff', color: '#c00', font: '32px sans-serif', padding: 40}}>Unknown component "{props.component}"</AbsoluteFill>;
  const tl = plainTimeline(fps, props.durationMs ?? 8000, props.cues ?? {});
  const time = makePanelTime({timeline: tl, sceneFrame: frame, enterFrame: 0, speed: props.speed});
  const lang = props.lang ?? 'en-IN';
  const ex = props.example ? def.examples.find((e) => e.name === props.example) : undefined;
  const params = Object.keys(props.params ?? {}).length ? props.params : (ex?.params ?? def.examples[0]?.params ?? {});
  const Render = def.render;
  const x = Math.round((cw - w) / 2), y = Math.round((ch - h) / 2);
  return (
    <SurfaceProvider kind={props.surface ?? 'paper'}>
      <AbsoluteFill style={{background: props.qa ? '#00FF00' : surface.bg}}>
        <div style={{position: 'absolute', left: x, top: y, width: w, height: h, background: surface.bg, outline: props.qa ? '2px solid #FF00FF' : 'none', overflow: props.qa ? 'visible' : 'hidden'}}>
          <PanelProvider value={{time, width: w, height: h, lang, id: 'preview'}}>
            <Render params={params as any} time={time} width={w} height={h} lang={lang} />
          </PanelProvider>
        </div>
      </AbsoluteFill>
    </SurfaceProvider>
  );
};
