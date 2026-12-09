import React, {useState} from 'react';
import {continueRender, delayRender, staticFile} from 'remotion';

// Fonts are served from the bundle's public dir (render-spike.mjs copies them).
const FACES: [string, string, string][] = [
  ['Inter', 'fonts/Inter.ttf', '100 900'],
  ['Caveat', 'fonts/Caveat.ttf', '400 700'],
  ['Kalam', 'fonts/Kalam-Regular.ttf', '400'],
  ['NotoDeva', 'fonts/NotoSansDevanagari-VF.ttf', '100 900'],
  ['NotoGuj', 'fonts/NotoSansGujarati-VF.ttf', '100 900'],
  ['MuktaVaani', 'fonts/MuktaVaani-Regular.ttf', '400'],
];
let started: Promise<void> | null = null;
export function loadSpikeFonts(): Promise<void> {
  if (!started) {
    started = Promise.all(FACES.map(async ([fam, file, weight]) => {
      const face = new FontFace(fam, `url(${staticFile(file)})`, {weight});
      document.fonts.add(await face.load());
    })).then(() => undefined);
  }
  return started;
}
/** Holds the frame until every face is usable. The handle is created inside the component (a module-level delayRender is not reliably honoured). */
export function useFontsReady() {
  const [handle] = useState(() => delayRender('spike fonts', {timeoutInMilliseconds: 60000}));
  React.useEffect(() => { loadSpikeFonts().catch((e) => console.error('font load', e)).finally(() => continueRender(handle)); }, [handle]);
}
export function withFonts<P extends object>(C: React.ComponentType<P>): React.FC<P> {
  const W: React.FC<P> = (props) => { useFontsReady(); return React.createElement(C, props); };
  W.displayName = `withFonts(${C.displayName || C.name || 'Comp'})`;
  return W;
}
