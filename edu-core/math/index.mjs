// @ts-check
// Public API of the maths core. Pure ESM, no dependencies, exact rational arithmetic only.

import { registerMathLexicon } from './speech.mjs';
import en from './lexicon/en.mjs';
import hi from './lexicon/hi.mjs';
import gu from './lexicon/gu.mjs';

registerMathLexicon('en-IN', en);
registerMathLexicon('hi-IN', hi);
registerMathLexicon('gu-IN', gu);

// Contract (SPEC.md "Maths API")
export { Rational } from './rational.mjs';
export { parseMath } from './parse.mjs';
export { evaluate } from './eval.mjs';
export { analyseMath } from './analyze.mjs';
export { verifyEquals, verifySteps, solveLinear } from './verify.mjs';
export { findMathSpans } from './detect.mjs';
export { speakMath, registerMathLexicon } from './speech.mjs';

// Additions beyond the contract
export { evaluateRelation } from './eval.mjs';
export { verifyClaim, solveEquation, solveQuadratic, equationStep, inequalityStep } from './verify.mjs';
export { Poly, polyFromNode } from './poly.mjs';
export { printMath, collectVariables, hasVariables, walk, shape } from './ast.mjs';
export { getMathLexicon, supportedMathLanguages, UnsupportedMathLanguageError } from './speech.mjs';
