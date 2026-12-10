import type {Pack, ComponentDef} from '../../types.ts';
import meta from './meta.ts';
import {CoordinatePlane} from './coordinate-plane/coordinate-plane.tsx';
import {Chart} from './chart/chart.tsx';
import {Geometry} from './geometry/geometry.tsx';
import {ArrayBlocks} from './array-blocks/array-blocks.tsx';
import {Timeline} from './timeline/timeline.tsx';
import {Flow} from './flow/flow.tsx';
import {LabeledDiagram} from './labeled-diagram/labeled-diagram.tsx';
import {MotionStage} from './motion-stage/motion-stage.tsx';

// Pairs each component's metadata with its React renderer.
const renderers: Record<string, ComponentDef<any>['render']> = {
  'diagrams.coordinate_plane': CoordinatePlane,
  'diagrams.chart': Chart,
  'diagrams.geometry': Geometry,
  'diagrams.array_blocks': ArrayBlocks,
  'diagrams.timeline': Timeline,
  'diagrams.flow': Flow,
  'diagrams.labeled_diagram': LabeledDiagram,
  'diagrams.motion_stage': MotionStage,
};

const pack: Pack = {...meta, components: meta.components.filter((c) => renderers[c.id]).map((c) => ({...c, render: renderers[c.id]}))};
export default pack;
