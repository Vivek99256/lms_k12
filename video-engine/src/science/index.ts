// Separate Remotion entry for the isolated "cinematic_science" style, so the chapter video entry (src/index.ts) and its styles are untouched.
import {registerRoot} from 'remotion';
import {ScienceRoot} from './Root.tsx';

registerRoot(ScienceRoot);
