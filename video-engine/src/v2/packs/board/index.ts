import type {Pack} from '../../types.ts';
import meta from './meta.ts';
import {BoardWrite} from './write/write.tsx';
import {BoardMark} from './mark/mark.tsx';
import {BoardText} from './text/text.tsx';
import {BoardKeyPoints} from './keypoints/keypoints.tsx';

// Pairs each component's metadata (meta.ts) with its React renderer.
const RENDERERS: Record<string, Pack['components'][number]['render']> = {
  'board.write': BoardWrite,
  'board.mark': BoardMark,
  'board.text': BoardText,
  'board.keypoints': BoardKeyPoints,
};
const pack: Pack = {...meta, components: meta.components.map((c) => ({...c, render: RENDERERS[c.id]}))};
export default pack;
