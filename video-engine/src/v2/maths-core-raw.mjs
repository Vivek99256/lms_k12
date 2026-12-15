// Single entry to the shared exact-arithmetic core (edu-core, a sibling of video-engine in the monorepo). Re-exported from here so there is ONE relative path
// to maintain; plain Node (node --test) and the Remotion webpack bundle both resolve it. Typed by maths-core-raw.d.mts; components import ./maths-core.ts.
export {
  Rational, parseMath, evaluate, analyseMath, verifyEquals, verifySteps, solveLinear, solveEquation, equationStep, findMathSpans, speakMath,
  printMath, collectVariables, Poly, polyFromNode,
} from '../../../edu-core/math/index.mjs';
export {verifyClaim} from '../../../edu-core/math/index.mjs';
