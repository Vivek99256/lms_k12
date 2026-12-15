// What a panel may ask the scene runtime about the scene it sits in (beyond its own PanelTime): the narration timeline. Used by wrappers such as
// `legacy.scene`, which must hand the older templates their sentences and beats. Plain components should use the `time` prop instead.
import React, {createContext, useContext} from 'react';
import type {SceneTimeline} from '../panel-time.ts';

export type SceneRuntimeValue = {timeline: SceneTimeline; speed: number};
const Ctx = createContext<SceneRuntimeValue | null>(null);

export const SceneRuntimeProvider: React.FC<{value: SceneRuntimeValue; children: React.ReactNode}> = ({value, children}) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;
export function useSceneRuntime(): SceneRuntimeValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSceneRuntime outside a v2 scene');
  return v;
}

/** Like useSceneRuntime, but null outside a v2 scene (the component preview harness has no scene). */
export const useOptionalSceneRuntime = (): SceneRuntimeValue | null => useContext(Ctx);
