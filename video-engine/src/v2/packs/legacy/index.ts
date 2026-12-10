import type {Pack} from '../../types.ts';
import meta from './meta.ts';
import {LegacyScene} from './scene/scene.tsx';

const pack: Pack = {...meta, components: [{...meta.components[0], render: LegacyScene}]};
export default pack;
