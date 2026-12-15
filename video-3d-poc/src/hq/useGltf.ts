// Loads a GLB/GLTF from public/ and holds the frame until it is ready (deterministic for Remotion renders).
// Mount the <ThreeCanvas> only AFTER every model is loaded: @remotion/three draws once per Remotion frame, so models added later are not painted.
import {useEffect, useState} from 'react';
import {cancelRender, continueRender, delayRender, staticFile} from 'remotion';
import {GLTFLoader, type GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';

const cache = new Map<string, Promise<GLTF>>();
export const loadGltf = (url: string): Promise<GLTF> => {
  let p = cache.get(url);
  if (!p) { p = new GLTFLoader().loadAsync(staticFile(url)); cache.set(url, p); }
  return p;
};

export function useGltf(url: string): GLTF | null {
  const [g, setG] = useState<GLTF | null>(null);
  const [handle] = useState(() => delayRender(`gltf ${url}`, {timeoutInMilliseconds: 120000}));
  useEffect(() => {
    let live = true;
    loadGltf(url).then((r) => { if (live) { setG(r); continueRender(handle); } }).catch((e) => cancelRender(e));
    return () => { live = false; };
  }, [url, handle]);
  return g;
}
