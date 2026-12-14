// Word-level subtitles for v2 scenes. Fixed to the stage (the camera never moves them). `word` highlights the token being spoken, `sentence` shows the
// line as plain text, and a sentence without token times falls back to plain text. Long Gujarati / Hindi lines are paged at word boundaries by
// captions-logic.ts so they never clip; fonts come from fonts.ts through `stackForLang`.
import React from 'react';
import type {SceneTimeline} from '../panel-time.ts';
import {SURFACES} from '../theme.tsx';
import type {Surface} from '../theme.tsx';
import {captionAt} from './captions-logic.ts';
import type {CaptionMode} from './captions-logic.ts';
import {lineHeightForLang, stackForLang} from './lang.ts';

export type CaptionStyle = {fontSize?: number; position?: 'bottom' | 'top'; background?: 'solid' | 'none'};

export const Captions: React.FC<{
  timeline: SceneTimeline; sceneFrame: number; mode: CaptionMode; lang: string; stage: {w: number; h: number}; style?: CaptionStyle; surface: Surface;
}> = ({timeline, sceneFrame, mode, lang, stage, style, surface}) => {
  const k = stage.h / 1080;
  const size = Math.round((style?.fontSize ?? 44) * k);
  const padX = Math.round(34 * k), padY = Math.round(14 * k);
  const maxWidth = Math.round(stage.w * 0.86);
  const view = captionAt(timeline, sceneFrame, mode, {lineEm: (maxWidth - 2 * padX) / size});
  if (!view) return null;
  const dark = SURFACES.dark;
  const bar = (style?.background ?? 'solid') === 'solid';
  const ink = bar ? dark.ink : surface.ink;
  const soft = bar ? dark.inkSoft : surface.inkSoft;
  const mark = bar ? dark.accents[2].solid : surface.accents[2].solid;
  const edge = Math.round(36 * k);
  return (
    <div style={{position: 'absolute', left: 0, right: 0, ...(style?.position === 'top' ? {top: edge} : {bottom: edge}), display: 'flex', justifyContent: 'center', opacity: view.alpha, pointerEvents: 'none'}}>
      <div
        lang={lang}
        style={{
          maxWidth, padding: `${padY}px ${padX}px`, borderRadius: Math.round(16 * k), background: bar ? dark.bg : 'transparent', color: ink,
          fontFamily: stackForLang(lang), fontWeight: 600, fontSize: size, lineHeight: lineHeightForLang(lang), textAlign: 'center',
          wordBreak: 'normal', overflowWrap: 'normal', hyphens: 'none', fontKerning: 'normal',
        }}
      >
        {view.tokens.map((t, n) => (
          <React.Fragment key={t.i}>
            {n > 0 ? ' ' : null}
            <span style={{color: t.state === 'future' ? soft : t.state === 'active' ? mark : ink, boxShadow: t.state === 'active' ? `inset 0 -${Math.max(3, Math.round(4 * k))}px 0 ${mark}` : 'none'}}>{t.text}</span>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
