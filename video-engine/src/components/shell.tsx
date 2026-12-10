// Cinematic 2D + 3D studio stage: atmospheric depth lighting, subtle 3D horizon grid, drifting particles,
// live sentence/beat ribbon, chapter header pill, and smooth scene transitions. Generic for any standard/subject.
import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {C, FONT_SANS, H, W} from '../lib/theme';
import {mulberry32, prog} from '../lib/anim';
import {FADE} from '../schema';
import {useScene} from './scene';
import {LiveBeatRibbon} from './Visuals3D';

const DUST = (() => {
  const rnd = mulberry32(42);
  return Array.from({length: 18}, () => ({
    x: rnd() * W,
    y: rnd() * H,
    r: 3 + rnd() * 5,
    vx: (rnd() - 0.5) * 0.35,
    vy: -0.25 - rnd() * 0.35,
    alpha: 0.08 + rnd() * 0.14,
  }));
})();

export const Shell: React.FC<{
  title: string; chapter: string; index: number; total: number; durationInFrames: number; heading?: boolean; dark?: boolean; cinematic?: boolean; children: React.ReactNode;
}> = ({title, chapter, index, total, durationInFrames, heading = true, dark: darkProp, cinematic = false, children}) => {
  const frame = useCurrentFrame();
  const {scene, fps, activeSentence, activeBeat, isDark, onScreenText} = useScene();
  const dark = darkProp ?? (cinematic || isDark);
  const fadeFrames = cinematic ? Math.max(FADE, Math.round(fps * 0.6)) : FADE;
  const fade = Math.min(prog(frame, 0, fadeFrames), 1 - prog(frame, durationInFrames - fadeFrames, fadeFrames));
  const head = prog(frame, 2, 14);
  // Subtle opening settle and slow continuous push-in for the standard visual styles.
  const introZoom = 0.032 * (1 - prog(frame, 0, 22));
  const progress = frame / Math.max(1, durationInFrames);
  // Cinematic push-in stays inside the safe area: content starts 96 px from the left edge, so scale (<= 1.041) plus sideways drift (<= 12 px) always leaves >= 48 px.
  const zoom = cinematic ? 1.015 + 0.02 * progress + 0.006 * Math.sin(Math.PI * progress) : 1 + introZoom + 0.018 * progress;
  const cameraX = cinematic ? Math.sin(progress * Math.PI * 2) * 12 : 0;
  const cameraY = cinematic ? Math.sin(progress * Math.PI) * 8 : 0;
  const stageTransform = cinematic
    ? `perspective(1600px) translate3d(${cameraX}px, ${cameraY}px, 0) scale(${zoom})`
    : `scale(${zoom})`;
  const lightX = 25 + 50 * (0.5 + 0.5 * Math.sin(frame / Math.max(1, fps * 3)));
  const lightY = 18 + 28 * (0.5 + 0.5 * Math.sin(frame / Math.max(1, fps * 4) + 1));
  const bg = cinematic
    ? 'radial-gradient(ellipse at 50% 42%, #1A2B50 0%, #0B1530 56%, #050916 100%)'
    : dark
    ? 'radial-gradient(circle at 22% 18%, #26317D 0%, #101538 56%, #070A1D 100%)'
    : 'radial-gradient(circle at 82% 16%, #FFFDF9 0%, #F6F1E7 55%, #EBE2CF 100%)';

  const ribbonItems = onScreenText.length > 0 ? onScreenText : scene.beats.map((b) => b.action).slice(0, 5);
  const beatCount = Math.max(1, scene.sentences.length);
  const ribbonIdx =
    ribbonItems.length <= 1
      ? 0
      : Math.min(ribbonItems.length - 1, Math.floor((activeSentence / Math.max(1, beatCount)) * ribbonItems.length));

  return (
    <AbsoluteFill style={{opacity: fade, background: bg, fontFamily: FONT_SANS, overflow: 'hidden'}}>
      {/* Subtle 3D perspective studio grid near bottom horizon */}
      {!cinematic ? (
        <div
          style={{
            position: 'absolute',
            left: -120,
            right: -120,
            bottom: -80,
            height: 360,
            backgroundImage: dark
              ? 'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)'
              : 'linear-gradient(to right, rgba(59,76,202,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(59,76,202,0.05) 1px, transparent 1px)',
            backgroundSize: '84px 84px',
            transform: 'perspective(700px) rotateX(62deg)',
            maskImage: 'linear-gradient(to bottom, transparent 0%, black 75%)',
            WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 75%)',
          }}
        />
      ) : (
        <>
          <div
            style={{
              position: 'absolute',
              inset: '-12%',
              background: `radial-gradient(ellipse at ${lightX}% ${lightY}%, rgba(130,174,255,0.22) 0%, transparent 42%), radial-gradient(ellipse at 75% 82%, rgba(37,173,184,0.12) 0%, transparent 40%)`,
              transform: `translate3d(${-cameraX * 0.25}px, ${-cameraY * 0.25}px, 0)`,
              pointerEvents: 'none',
            }}
          />
        </>
      )}

      {/* Deterministic floating studio light motes */}
      <svg width={W} height={H} style={{position: 'absolute', left: 0, top: 0, pointerEvents: 'none'}}>
        {DUST.map((d, idx) => {
          const x = ((d.x + d.vx * frame) % W + W) % W;
          const y = ((d.y + d.vy * frame) % H + H) % H;
          return <circle key={idx} cx={x} cy={y} r={d.r} fill={dark ? C.amber : C.indigo} opacity={d.alpha} />;
        })}
      </svg>

      {/* Main animated 2D/3D stage with subtle cinematic camera push */}
      <div style={{position: 'absolute', inset: 0, transform: stageTransform, transformOrigin: 'center center'}}>
        {children}
      </div>

      {cinematic ? (
        <>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `radial-gradient(ellipse at ${lightX}% ${lightY}%, rgba(126,176,255,0.10) 0%, transparent 38%)`,
              mixBlendMode: 'screen',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'radial-gradient(ellipse at center, transparent 42%, rgba(1,5,16,0.52) 100%)',
              pointerEvents: 'none',
            }}
          />
        </>
      ) : null}

      {/* Synchronized live callout ribbon */}
      {!cinematic && scene.template !== 'knowledge_check' && scene.template !== 'recap' && scene.ribbon !== false ? (
        <LiveBeatRibbon items={ribbonItems} activeIdx={Math.max(activeBeat, ribbonIdx)} frame={frame} fps={fps} dark={dark} />
      ) : null}

      {/* Header bar */}
      {heading && !cinematic ? (
        <div style={{position: 'absolute', left: 96, top: 38, width: 1728, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', opacity: head, transform: `translateY(${(1 - head) * -14}px)`}}>
          <div style={{maxWidth: 1420}}>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: 10, padding: '5px 14px', borderRadius: 999, background: dark ? 'rgba(255,255,255,0.12)' : 'rgba(59,76,202,0.10)', color: dark ? '#B8C4FF' : C.indigo, fontSize: 20, fontWeight: 700, marginBottom: 8}}>
              <span>{chapter}</span>
              <span style={{opacity: 0.45}}>•</span>
              <span>Scene {index} / {total}</span>
            </div>
            <div style={{fontSize: title.length > 38 ? 50 : 58, fontWeight: 800, lineHeight: 1.08, color: dark ? C.white : C.ink, letterSpacing: -0.4}}>{title}</div>
          </div>
          {/* Live sentence beat dots */}
          <div style={{display: 'flex', gap: 8, paddingTop: 14}}>
            {Array.from({length: beatCount}).map((_, bi) => {
              const on = bi === activeSentence;
              const past = bi < activeSentence;
              return (
                <div
                  key={bi}
                  style={{
                    width: on ? 28 : 10,
                    height: 10,
                    borderRadius: 999,
                    background: on ? C.amber : past ? (dark ? '#7C8CFF' : C.indigo) : (dark ? 'rgba(255,255,255,0.22)' : 'rgba(27,31,59,0.16)'),
                  }}
                />
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Chapter-wide slim progress track */}
      {!cinematic ? (
        <div style={{position: 'absolute', left: 0, bottom: 0, width: W, height: 8, background: dark ? 'rgba(255,255,255,0.12)' : 'rgba(27,31,59,0.08)'}}>
          <div style={{width: (W * ((index - 1) + frame / Math.max(1, durationInFrames))) / Math.max(1, total), height: 8, background: `linear-gradient(90deg, ${C.indigo}, ${C.teal})`}} />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
