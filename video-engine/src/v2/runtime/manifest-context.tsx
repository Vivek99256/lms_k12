// Manifest-level settings a v2 scene needs but the legacy SceneProvider does not carry. Video.tsx wraps v2 scenes in this provider; outside it the defaults apply.
import React, {createContext, useContext} from 'react';
import type {Manifest} from '../../schema.ts';

export type V2ManifestValue = {visualSpeed: number; captionStyle?: Manifest['captionStyle']; /** The manifest's subtitle switch: false turns v2 captions off. */ captions: boolean};
const DEFAULT: V2ManifestValue = {visualSpeed: 1, captions: true};
const Ctx = createContext<V2ManifestValue>(DEFAULT);

export const V2ManifestProvider: React.FC<{value: V2ManifestValue; children: React.ReactNode}> = ({value, children}) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export const useV2Manifest = (): V2ManifestValue => useContext(Ctx);
