// The box one panel sits in: position from its layout rectangle, the transition envelope (opacity/transform), the emphasis effects (scale, shake, ring,
// underline) and a per-panel error boundary, so one broken component can never take the whole video down.
import React from 'react';
import type {Rect} from '../types.ts';
import {useSurface} from '../theme.tsx';
import {STACKS} from '../fonts.ts';
import type {Envelope} from './transitions.ts';
import type {EmphasisState} from './emphasis.ts';

export const PanelFrame: React.FC<{rect: Rect; env: Envelope; emphasis: EmphasisState; z: number; children: React.ReactNode}> = ({rect, env, emphasis, z, children}) => {
  const s = useSurface();
  const parts = [env.transform !== 'none' ? env.transform : '', emphasis.dx ? `translateX(${emphasis.dx.toFixed(2)}px)` : '', emphasis.scale !== 1 ? `scale(${emphasis.scale.toFixed(4)})` : ''].filter(Boolean);
  const ring = Math.max(3, Math.round(rect.h / 160));
  return (
    <div style={{position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: z, opacity: env.opacity, transform: parts.length ? parts.join(' ') : undefined, transformOrigin: '50% 50%'}}>
      {children}
      {emphasis.ring > 0 ? <div style={{position: 'absolute', inset: 0, border: `${ring}px solid ${s.accents[0].solid}`, borderRadius: 14, opacity: emphasis.ring, pointerEvents: 'none'}} /> : null}
      {emphasis.underline > 0 ? <div style={{position: 'absolute', left: 0, bottom: -Math.round(ring * 2.5), height: ring * 1.5, width: `${emphasis.underline * 100}%`, background: s.accents[2].solid, borderRadius: ring, opacity: emphasis.underlineAlpha, pointerEvents: 'none'}} /> : null}
    </div>
  );
};

/** A readable stand-in for a panel that cannot be drawn (unknown component, invalid parameters, a renderer that threw). Never blank, never a crash. */
export const PanelPlaceholder: React.FC<{id: string; component: string; reasons: string[]; width: number; height: number}> = ({id, component, reasons, width, height}) => {
  const s = useSurface();
  const size = Math.max(32, Math.min(40, Math.round(height / 14)));
  return (
    <div style={{width, height, boxSizing: 'border-box', border: `4px dashed ${s.accents[4].solid}`, background: s.faint, color: s.ink, fontFamily: STACKS.ui, fontSize: size, lineHeight: 1.35, padding: 24, display: 'flex', flexDirection: 'column', gap: 10, overflow: 'hidden'}}>
      <div style={{fontWeight: 700}}>Panel “{id}” cannot be drawn</div>
      <div style={{color: s.inkSoft}}>Component <span style={{fontFamily: 'monospace'}}>{component || '(none)'}</span></div>
      {reasons.slice(0, 3).map((r, i) => <div key={i} style={{color: s.inkSoft}}>{r.length > 160 ? `${r.slice(0, 157)}...` : r}</div>)}
    </div>
  );
};

type BoundaryProps = {id: string; component: string; resetKey: number; width: number; height: number; children: React.ReactNode};
const reported = new Set<string>();
export class PanelBoundary extends React.Component<BoundaryProps, {error: string | null}> {
  state: {error: string | null} = {error: null};
  static getDerivedStateFromError(e: unknown) { return {error: e instanceof Error ? e.message : 'the component failed'}; }
  componentDidCatch(e: unknown) {
    const key = `${this.props.id}:${e instanceof Error ? e.message : ''}`;
    if (!reported.has(key)) { reported.add(key); console.error(`[v2] panel "${this.props.id}" (${this.props.component}) failed: ${e instanceof Error ? e.message : 'unknown error'}`); }
  }
  componentDidUpdate(prev: BoundaryProps) { if (this.state.error !== null && prev.resetKey !== this.props.resetKey) this.setState({error: null}); }
  render() {
    if (this.state.error === null) return this.props.children;
    return <PanelPlaceholder id={this.props.id} component={this.props.component} reasons={[this.state.error]} width={this.props.width} height={this.props.height} />;
  }
}
