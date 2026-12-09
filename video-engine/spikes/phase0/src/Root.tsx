import React from 'react';
import {Composition} from 'remotion';
import {S1Shared} from './S1Shared';
import {S2Whiteboard, S2Shaping, S2Compare} from './S2Whiteboard';
import {S3Add, S3Mul, S3Glyphs} from './WorkedSteps';
import {FontDiag} from './FontDiag';
import {withFonts} from './fonts';
import {S4NumberLine, S4Models} from './S4Models';
import {S5Pizza, S5Blocks} from './S53D';
import {S6Composite, VOICED_TIMING} from './S6Composite';

const common = {width: 1920, height: 1080, fps: 30} as const;
export const Root: React.FC = () => (
  <>
    <Composition id="S1Shared" component={withFonts(S1Shared)} durationInFrames={30} {...common} />
    <Composition id="S2Clip" component={withFonts(S2Whiteboard)} durationInFrames={210} {...common} defaultProps={{mode: 'clip' as const, surface: 'green' as const}} />
    <Composition id="S2Trace" component={withFonts(S2Whiteboard)} durationInFrames={210} {...common} defaultProps={{mode: 'trace' as const, surface: 'green' as const}} />
    <Composition id="S2Dash" component={withFonts(S2Whiteboard)} durationInFrames={210} {...common} defaultProps={{mode: 'dash' as const, surface: 'green' as const}} />
    <Composition id="S2Compare" component={withFonts(S2Compare)} durationInFrames={150} {...common} />
    <Composition id="S3Add" component={withFonts(S3Add)} durationInFrames={210} {...common} />
    <Composition id="S3Mul" component={withFonts(S3Mul)} durationInFrames={240} {...common} />
    <Composition id="S3Glyphs" component={withFonts(S3Glyphs)} durationInFrames={30} {...common} />
    <Composition id="FontDiag" component={FontDiag} durationInFrames={30} {...common} />
    <Composition id="S4Line" component={withFonts(S4NumberLine)} durationInFrames={210} {...common} />
    <Composition id="S4Models" component={withFonts(S4Models)} durationInFrames={270} {...common} />
    <Composition id="S5Pizza" component={withFonts(S5Pizza)} durationInFrames={180} {...common} />
    <Composition id="S5Blocks" component={withFonts(S5Blocks)} durationInFrames={180} {...common} />
    <Composition id="S6Composite" component={withFonts(S6Composite)} durationInFrames={180} {...common} />
    <Composition id="S6Voiced" component={withFonts(S6Composite)} durationInFrames={180} {...common} defaultProps={{timing: VOICED_TIMING}} />
    <Composition id="S2Shaping" component={withFonts(S2Shaping)} durationInFrames={30} {...common} />
  </>
);
