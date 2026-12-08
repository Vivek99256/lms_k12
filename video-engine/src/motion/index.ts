// Separate Remotion entry for the isolated cartoon style, so the chapter video entry (src/index.ts) and its styles are untouched.
import {registerRoot} from 'remotion';
import {MotionRoot} from './Root.tsx';

registerRoot(MotionRoot);
