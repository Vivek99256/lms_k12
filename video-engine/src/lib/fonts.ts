import {continueRender, delayRender, staticFile} from 'remotion';

// Self-hosted open-licence (OFL) fonts so a render never depends on the network. Retries because the local render server can drop a
// request under load, and a failed font would silently fall back to a system font for that tab's frames.
async function loadWithRetry(family: string, file: string, weight: string, tries = 5) {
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

export function loadFonts(): Promise<void> {
  const handle = delayRender('fonts', {timeoutInMilliseconds: 60000});
  return Promise.all([loadWithRetry('Inter', 'fonts/Inter.ttf', '100 900'), loadWithRetry('Caveat', 'fonts/Caveat.ttf', '400 700')])
    .then(() => continueRender(handle))
    .catch((e) => {
      console.error('font load failed after retries', e);
      continueRender(handle);
    });
}
