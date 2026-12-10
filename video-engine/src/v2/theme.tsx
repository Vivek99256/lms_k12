// Surface themes for v2 scenes. A component never hardcodes ink or background colours: it reads the surface it sits on, so the same component works on
// paper, a whiteboard and a dark stage. Colours come from the engine palette (lib/theme.ts), no gradients.
import React, {createContext, useContext} from 'react';
import {C} from '../lib/theme.ts';

export type SurfaceKind = 'paper' | 'board' | 'dark' | 'plain';
export type Surface = {
  kind: SurfaceKind;
  bg: string;
  /** Main text and strokes. */
  ink: string;
  inkSoft: string;
  /** Hairlines, axes, grid. */
  line: string;
  /** A barely visible fill for panels and wells. */
  faint: string;
  /** Accent colours for the n-th item of a list (neighbours distinguishable), each with a soft tint. */
  accents: {solid: string; soft: string}[];
  /** Marker colours for whiteboard handwriting. */
  markers: string[];
};

const ACCENTS = [
  {solid: C.indigo, soft: C.indigoSoft}, {solid: C.teal, soft: C.tealSoft}, {solid: C.amber, soft: C.amberSoft},
  {solid: C.green, soft: C.greenSoft}, {solid: C.red, soft: C.redSoft},
];
const ACCENTS_DARK = [
  {solid: '#8F9BFF', soft: '#2A3170'}, {solid: '#4FD1C0', soft: '#14504A'}, {solid: '#FFC266', soft: '#5A4217'},
  {solid: '#6FD79A', soft: '#1B4D31'}, {solid: '#FF8A82', soft: '#5C2420'},
];

export const SURFACES: Record<SurfaceKind, Surface> = {
  paper: {kind: 'paper', bg: C.paper, ink: C.ink, inkSoft: C.inkSoft, line: '#B9B3A3', faint: C.paperDeep, accents: ACCENTS, markers: [C.ink, C.indigo, C.red, C.green, C.teal]},
  board: {kind: 'board', bg: '#FAFAF7', ink: '#1F2430', inkSoft: '#5A6070', line: '#C9CBD1', faint: '#EFEFEA', accents: ACCENTS, markers: ['#1F2430', C.indigo, C.red, C.green, C.teal]},
  dark: {kind: 'dark', bg: C.night, ink: '#F4F2EA', inkSoft: '#B5B8D6', line: '#4A5080', faint: '#1A1F4A', accents: ACCENTS_DARK, markers: ['#F4F2EA', '#8F9BFF', '#FF8A82', '#6FD79A', '#FFC266']},
  plain: {kind: 'plain', bg: C.white, ink: C.ink, inkSoft: C.inkSoft, line: '#CFD2E0', faint: '#F3F4F9', accents: ACCENTS, markers: [C.ink, C.indigo, C.red, C.green, C.teal]},
};

const SurfaceCtx = createContext<Surface>(SURFACES.paper);
export const SurfaceProvider: React.FC<{kind: SurfaceKind; children: React.ReactNode}> = ({kind, children}) => <SurfaceCtx.Provider value={SURFACES[kind]}>{children}</SurfaceCtx.Provider>;
export const useSurface = (): Surface => useContext(SurfaceCtx);
