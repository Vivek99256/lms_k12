// Shared pieces of the lesson layouts: the stage, timed reveals and text that fits.
import React, {createContext, useContext, useState, useEffect} from 'react';
import {AbsoluteFill, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {useScene} from '../components/scene';
import {THEMES, type Theme, type ThemeName} from './themes';

const ThemeContext = createContext<Theme>(THEMES.light);
export const useTheme = () => useContext(ThemeContext);

const FONTS: [string, string, string][] = [
  ['Inter', 'fonts/Inter.ttf', '100 900'],
  ['LessonGujarati', 'fonts/NotoSansGujarati-VF.ttf', '100 900'],
  ['LessonDevanagari', 'fonts/NotoSansDevanagari-VF.ttf', '100 900'],
  ['LessonKalam', 'fonts/Kalam-Regular.ttf', '400'],
];

const useFonts = () => {
  const [handle] = useState(() => delayRender('lesson fonts', {timeoutInMilliseconds: 60000}));
  useEffect(() => {
    Promise.all(FONTS.map(async ([family, file, weight]) => {
      const face = new FontFace(family, `url(${staticFile(file)})`, {weight});
      document.fonts.add(await face.load());
    })).finally(() => continueRender(handle));
  }, [handle]);
};

/** Slow drifting rings, dots and plus signs, so the frame is never still. Positions are fixed, never random. */
const SHAPES: [number, number, number, number][] = [[1780, 130, 70, 0], [1660, 930, 34, 1], [240, 960, 52, 2], [1050, 90, 22, 1], [1850, 560, 44, 2], [90, 420, 26, 0], [620, 1000, 20, 0], [1420, 70, 30, 2]];
const Backdrop: React.FC = () => {
  const t = useTheme();
  const frame = useCurrentFrame();
  return (
    <svg width={1920} height={1080} style={{position: 'absolute', left: 0, top: 0}}>
      {SHAPES.map(([x, y, r, kind], i) => {
        const dx = 34 * Math.sin(frame / (70 + i * 9) + i);
        const dy = 40 * Math.cos(frame / (90 + i * 7) + i * 2);
        const color = t.accents[i % 3];
        return (
          <g key={i} transform={`translate(${x + dx} ${y + dy}) rotate(${frame * (i % 2 ? 0.4 : -0.3)})`} opacity={0.16} stroke={color} strokeWidth={8} strokeLinecap="round" fill="none">
            {kind === 0 ? <circle r={r} strokeDasharray={`${r * 4} ${r}`} /> : kind === 1 ? <path d={`M ${-r} 0 H ${r} M 0 ${-r} V ${r}`} /> : <><circle r={r} /><circle r={r / 4} cx={r} fill={color} stroke="none" /></>}
          </g>
        );
      })}
    </svg>
  );
};

/** A scene slides in and fades out, so one does not simply replace the next. */
const Enter: React.FC<{children: React.ReactNode; captioned?: boolean}> = ({children, captioned}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const {scene} = useScene();
  const p = spring({frame, fps, config: {damping: 18}});
  const out = interpolate(frame, [scene.durationInFrames - 10, scene.durationInFrames - 1], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{opacity: out, transform: `translateX(${(1 - p) * 110}px)`}}>
      <AbsoluteFill style={captioned ? {transform: 'scale(0.86)', transformOrigin: '50% 0'} : undefined}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

/** A value going from 0 to 1 with a little overshoot, from frame `at`. */
export function usePop() {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return (at: number) => (frame < at ? 0 : spring({frame: frame - at, fps, config: {damping: 11, mass: 0.7}}));
}

/** When item i of n is being spoken: from its own start to the next item's, or to the end of the speech. */
export function useSpan() {
  const {scene} = useScene();
  const at = useAt();
  return (i: number, n: number): [number, number] => {
    const from = at(i, n);
    const last = scene.sentences[scene.sentences.length - 1]?.endFrame ?? scene.durationInFrames;
    return [from, Math.max(from + 20, i + 1 < n ? at(i + 1, n) : last)];
  };
}

/**
 * Text that lights up word by word while it is spoken. The voice gives sentence times only, so a word's moment is estimated from its
 * length. Words not yet reached stay faintly visible, so nothing moves about. A marked phrase gets its highlight when it is reached.
 */
export const Spoken: React.FC<{text: string; span: [number, number]; mark?: string}> = ({text, span: [from, to], mark = ''}) => {
  const t = useTheme();
  const frame = useCurrentFrame();
  const markStart = mark ? text.indexOf(mark) : -1;
  const total = Math.max(1, text.length);
  let offset = 0;
  return (
    <>
      {text.split(/(\s+)/).map((word, i) => {
        const start = offset;
        offset += word.length;
        if (!word.trim()) return word;
        const begins = from + ((to - from) * 0.95 * start) / total;
        const ends = from + ((to - from) * 0.95 * offset) / total;
        const p = interpolate(frame, [begins - 5, begins + 3], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
        const now = frame >= begins && frame < ends + 3;
        const marked = markStart >= 0 && start < markStart + mark.length && offset > markStart;
        return (
          <span key={i} style={{display: 'inline-block', opacity: 0.18 + 0.82 * p, transform: `translateY(${(1 - p) * 8}px)`, color: now && !marked ? t.accents[0] : undefined, background: marked && p > 0.5 ? t.mark : undefined, borderRadius: 8}}>{word}</span>
        );
      })}
    </>
  );
};

/** The whole frame of a lesson scene: background, an optional short heading and a thin progress line. No ribbons or counters. */
export const Stage: React.FC<{theme: ThemeName; heading: string; progress: number; captioned?: boolean; children: React.ReactNode}> = ({theme, heading, progress, captioned, children}) => {
  useFonts();
  const t = THEMES[theme] ?? THEMES.light;
  const frame = useCurrentFrame();
  return (
    <ThemeContext.Provider value={t}>
      <AbsoluteFill style={{background: t.bg, color: t.ink, fontFamily: t.body}}>
        <Backdrop />
        {theme === 'blackboard' ? <div style={{position: 'absolute', inset: 22, border: '14px solid #8A6A43', borderRadius: 14}} /> : null}
        {theme === 'classroom' ? <div style={{position: 'absolute', left: 0, top: 0, width: 26, height: 1080, background: t.accents[0]}} /> : null}
        {heading ? (
          <div style={{position: 'absolute', left: 110, top: 70, display: 'flex', alignItems: 'center', gap: 22, opacity: Math.min(1, frame / 10)}}>
            <div style={{width: 12, height: 46, borderRadius: 6, background: t.accents[0]}} />
            <div style={{fontFamily: t.heading, fontSize: 42, fontWeight: 700, color: t.soft}}>{heading}</div>
          </div>
        ) : null}
        <Enter captioned={captioned}>{children}</Enter>
        <div style={{position: 'absolute', left: 0, bottom: 0, height: 8, width: 1920 * progress, background: t.accents[0], opacity: 0.8}} />
      </AbsoluteFill>
    </ThemeContext.Provider>
  );
};

/** When item i of n appears: with its own sentence when there are enough sentences, else spread over the scene. */
export function useAt() {
  const {scene, params} = useScene();
  return (i: number, n: number): number => {
    // The lesson director names the frame at which each item is spoken.
    const timed = params._at as number[] | undefined;
    if (timed?.[i] !== undefined) return timed[i];
    const s = scene.sentences;
    if (s.length >= n) return s[i].startFrame;
    return Math.round(scene.durationInFrames * (0.06 + (0.62 * i) / Math.max(1, n)));
  };
}

/** Fades and lifts its content in from `at`. */
export const Reveal: React.FC<{at: number; children: React.ReactNode; dy?: number; dx?: number; style?: React.CSSProperties}> = ({at, children, dy = 26, dx = 0, style}) => {
  const {appear} = useScene();
  const p = appear(at, 14);
  return <div style={{opacity: p, transform: `translate(${(1 - p) * dx}px, ${(1 - p) * dy}px)`, ...style}}>{children}</div>;
};

/** A size that keeps `text` readable in a space that holds `roomy` characters at `max`. */
export const fit = (text: string, max: number, min: number, roomy: number) =>
  Math.round(Math.max(min, Math.min(max, max * Math.sqrt(roomy / Math.max(1, text.length)))));

export const T: React.FC<{size: number; weight?: number; color?: string; align?: 'left' | 'center' | 'right'; heading?: boolean; style?: React.CSSProperties; children: React.ReactNode}> = ({size, weight = 600, color, align = 'left', heading, style, children}) => {
  const t = useTheme();
  return <div style={{fontFamily: heading ? t.heading : t.body, fontSize: size, fontWeight: weight, color: color ?? t.ink, textAlign: align, lineHeight: 1.35, ...style}}>{children}</div>;
};

/** Text with its key phrase highlighted by a marker that is drawn across it. */
export const Marked: React.FC<{text: string; mark: string; at: number}> = ({text, mark, at}) => {
  const t = useTheme();
  const {appear} = useScene();
  const i = mark ? text.indexOf(mark) : -1;
  if (i < 0) return <>{text}</>;
  const p = appear(at, 24);
  return (
    <>
      {text.slice(0, i)}
      <span style={{backgroundImage: `linear-gradient(${t.mark}, ${t.mark})`, backgroundRepeat: 'no-repeat', backgroundSize: `${p * 100}% 100%`, padding: '0 6px', borderRadius: 8, boxDecorationBreak: 'clone'}}>{mark}</span>
      {text.slice(i + mark.length)}
    </>
  );
};
