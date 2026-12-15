// React side of the timing contract. The scene runtime wraps each panel in a PanelContext; a component normally just reads the `time` prop, but
// `usePanelTime()` is available to nested helpers (so they do not need the prop drilled through).
import React, {createContext, useContext} from 'react';
import type {PanelTime} from './panel-time.ts';

export type {PanelTime} from './panel-time.ts';

export type PanelContextValue = {time: PanelTime; width: number; height: number; lang: string; id: string};
const Ctx = createContext<PanelContextValue | null>(null);

export const PanelProvider: React.FC<{value: PanelContextValue; children: React.ReactNode}> = ({value, children}) => <Ctx.Provider value={value}>{children}</Ctx.Provider>;

export function usePanel(): PanelContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePanel outside a v2 panel');
  return v;
}
export const usePanelTime = (): PanelTime => usePanel().time;
