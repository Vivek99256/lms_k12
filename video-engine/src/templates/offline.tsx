// Text cards of the offline (no AI) video. Words appear as they are spoken, a few at a time, so they stay large enough to read.
// Kept apart from registry.ts: the AI planner must not be offered these.
import React from 'react';
import {C, accent} from '../lib/theme';
import {fitSize, list, str, useScene} from '../components/scene';
import {Text} from '../components/ui';
import {OfflineArt} from './offline-drawings';

const PAGE_ITEMS = 4;
const PAGE_CHARS = 380;

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const sentences = (s: string) => s.split(/(?<=[.!?।])\s+/).filter(Boolean);

/** When a line is first spoken; lines that are never spoken are there from the start. */
function useSpokenAt() {
  const {scene} = useScene();
  return (line: string) => {
    const said = scene.sentences.find((s) => plain(s.text).includes(plain(line)) || plain(line).includes(plain(s.text)));
    return said ? said.startFrame : 0;
  };
}

const Centre: React.FC<{children: React.ReactNode; left?: number; width?: number}> = ({children, left = 160, width = 1600}) => (
  <div style={{position: 'absolute', left, top: 210, width, height: 640, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 26}}>{children}</div>
);

/** The animated drawing beside the words. */
const Drawing: React.FC<{line: string; size: number}> = ({line, size}) => {
  const {appear, frame, fps, scene} = useScene();
  const p = appear(8);
  return (
    <div style={{width: size + 120, height: size + 120, borderRadius: size, background: C.indigoSoft, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: p, transform: `translateY(${Math.sin(frame / fps) * 10}px) scale(${0.9 + 0.1 * p})`}}>
      <OfflineArt line={line} title={scene.title} frame={frame} fps={fps} size={size} />
    </div>
  );
};

const Lines: React.FC<{lines: string[]}> = ({lines}) => {
  const {appear, frame} = useScene();
  const spokenAt = useSpokenAt();
  const items = lines.flatMap(sentences).map((text) => ({text, at: spokenAt(text)}));
  if (items.length === 0) return null;

  // A page holds a few lines; the video turns to the next page when its first line is spoken.
  const pages: (typeof items)[] = [[]];
  for (const item of items) {
    const page = pages[pages.length - 1];
    const chars = page.reduce((n, i) => n + i.text.length, 0);
    if (page.length > 0 && (page.length === PAGE_ITEMS || chars + item.text.length > PAGE_CHARS)) pages.push([item]);
    else page.push(item);
  }
  const page = [...pages].reverse().find((p) => p[0].at <= frame) ?? pages[0];
  const current = [...page].reverse().find((i) => i.at <= frame) ?? page[0];
  const chars = page.reduce((n, i) => n + i.text.length, 0);
  const size = fitSize('x'.repeat(chars), 48, 32, 150);

  return (
    <>
    <Centre left={96} width={1160}>
      {page.map((item, k) => {
        const p = appear(item.at, 12);
        const on = item === current;
        const a = accent(k);
        return (
          <div key={item.text} style={{opacity: p * (on ? 1 : 0.6), transform: `translateY(${(1 - p) * 24}px)`, background: on ? C.white : 'transparent', borderLeft: `12px solid ${a.solid}`, borderRadius: 20, padding: '22px 36px', boxShadow: on ? '0 14px 28px -10px rgba(27,31,59,0.18)' : 'none'}}>
            <Text size={size} weight={on ? 700 : 600}>{item.text}</Text>
          </div>
        );
      })}
    </Centre>
    <div style={{position: 'absolute', left: 1330, top: 320}}>
      <Drawing line={current.text} size={360} />
    </div>
    </>
  );
};

export const OfflineTitleCard: React.FC = () => {
  const {params, appear} = useScene();
  const heading = str(params.heading);
  const sub = str(params.subheading);
  const p = appear(4);
  return (
    <Centre>
      <div style={{opacity: p, transform: `translateY(${(1 - p) * 24}px)`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 30}}>
        <Drawing line={heading} size={240} />
        <Text size={fitSize(heading, 92, 52, 34)} weight={800} align="center">{heading}</Text>
        {sub ? <Text size={40} color={C.inkSoft} align="center">{sub}</Text> : null}
      </div>
    </Centre>
  );
};

export const OfflineDefinitionCard: React.FC = () => {
  const {params} = useScene();
  return <Lines lines={[str(params.definition) || str(params.statement)]} />;
};

export const OfflineKeyPoints: React.FC = () => {
  const {params} = useScene();
  return <Lines lines={list(params.points)} />;
};

export const OfflinePracticeQuestion: React.FC = () => {
  const {params} = useScene();
  return <Lines lines={[str(params.question), str(params.answer)].filter(Boolean)} />;
};
