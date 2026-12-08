// Subject libraries. Adding a subject = adding a folder and registering its assets here; the engine never changes.
import {AssetRegistry} from '../engine/registry';
import {characterAsset} from './common/Character';
import {sceneryAssets} from './common/Scenery';
import {mediaAssets} from './common/Media';
import {scenery3dAssets} from './common/Scenery3D';
import {cellColonyAsset} from './biology/CellColony';
import {onionJarAsset} from './biology/OnionJar';
import {plantXylemAsset} from './biology/PlantXylem';
import {armMuscleAsset} from './biology/ArmMuscle';
import {neuron3dAsset} from './biology/Neuron3D';
import {nerveDiagramAsset} from './biology/NerveDiagram';

export const libraries = {
  common: [characterAsset, ...sceneryAssets, ...mediaAssets, ...scenery3dAssets],
  biology: [cellColonyAsset, onionJarAsset, plantXylemAsset, armMuscleAsset, neuron3dAsset, nerveDiagramAsset],
};

export function buildRegistry(subjects: (keyof typeof libraries)[] = ['common', 'biology']): AssetRegistry {
  const r = new AssetRegistry();
  for (const s of subjects) r.register(...libraries[s]);
  return r;
}
