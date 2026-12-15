// Loads the v2 fonts inside a component: a module-level delayRender is not reliably honoured, so the handle is created per mounted scene.
import {useEffect, useState} from 'react';
import {continueRender, delayRender, staticFile} from 'remotion';
import {V2_FONT_FACES} from './fonts.ts';

let started: Promise<void> | null = null;
async function loadOne(family: string, file: string, weight: string, tries = 5): Promise<void> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const face = new FontFace(family, `url(${staticFile(file)})`, {weight});
      document.fonts.add(await face.load());
      return;
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 250 * (i + 1)));
    }
  }
  throw last;
}
export function loadV2Fonts(): Promise<void> {
  if (!started) started = Promise.all(V2_FONT_FACES.map((f) => loadOne(f.family, f.file, f.weight))).then(() => undefined);
  return started;
}
export function useV2Fonts() {
  const [handle] = useState(() => delayRender('v2 fonts', {timeoutInMilliseconds: 60000}));
  useEffect(() => {
    loadV2Fonts().catch((e) => console.error('v2 font load failed', e)).finally(() => continueRender(handle));
  }, [handle]);
}
