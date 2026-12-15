// The text engine needs the v2 fonts to be loaded before it measures or rasterises anything (a measurement taken with a fallback font would be cached
// wrong). `useTextReady` loads them (sharing the loader in fonts-react.tsx), holds the frame with delayRender until a render with the fonts has happened,
// and tells components whether they may measure yet. Until then components draw nothing.
import {useEffect, useState} from 'react';
import {continueRender, delayRender} from 'remotion';
import {loadV2Fonts} from '../fonts-react.tsx';

let ready = false;
export const isTextReady = () => ready;

export function useTextReady(): boolean {
  const [ok, setOk] = useState(ready);
  const [handle] = useState(() => (ready ? null : delayRender('v2 text engine', {timeoutInMilliseconds: 60000})));
  useEffect(() => {
    if (ready) { setOk(true); return; }
    let live = true;
    loadV2Fonts()
      .then(() => document.fonts.ready)
      .catch((e) => { console.error('v2 text fonts failed', e); })
      .then(() => { ready = true; if (live) setOk(true); });
    return () => { live = false; };
  }, []);
  // continue only after a render that saw ready === true has been committed, so the captured frame has the text
  useEffect(() => { if (ok && handle !== null) continueRender(handle); }, [ok, handle]);
  return ok;
}
