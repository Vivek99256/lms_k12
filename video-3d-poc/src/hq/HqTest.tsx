import React, {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import {useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {clone as cloneSkinned} from 'three/examples/jsm/utils/SkeletonUtils.js';
import {useGltf} from './useGltf';

const Cam: React.FC<{pos: [number, number, number]; look: [number, number, number]}> = ({pos, look}) => {
  const camera = useThree((s) => s.camera);
  camera.position.set(...pos); camera.lookAt(...look); camera.updateMatrixWorld();
  return null;
};

export const HqTest: React.FC<{clip?: string; raw?: boolean}> = ({clip = 'Idle_Loop', raw = false}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const stu = useGltf('hq/char/student.glb');
  const ual = useGltf('hq/anim/UAL1_Standard.glb');
  const model = useMemo(() => (stu ? (raw ? stu.scene : cloneSkinned(stu.scene)) : null), [stu]);
  const mixer = useMemo(() => {
    if (!model || !ual) return null;
    const m = new THREE.AnimationMixer(model);
    const c = ual.animations.find((a) => a.name === clip);
    if (c) m.clipAction(c).play(); // created synchronously: the canvas draws once per frame, so an effect would be too late
    return m;
  }, [model, ual, clip]);
  if (mixer) mixer.setTime(frame / fps);
  useEffect(() => { model?.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } }); }, [model]);
  return (
    <AbsoluteFill style={{background: '#9fb4c8'}}>
      {model && ual ? <ThreeCanvas width={width} height={height} shadows camera={{fov: 30, near: 0.1, far: 100, position: [0, 1.2, 4.6]}} gl={{antialias: true}}>
        <Cam pos={[0, 1.2, 4.6]} look={[0, 0.9, 0]} />
        <hemisphereLight args={['#dfe9ff', '#8a7660', 0.9]} />
        <directionalLight position={[2.5, 4, 3]} intensity={2.4} castShadow shadow-bias={-0.0004} shadow-normalBias={0.02} shadow-mapSize={[2048, 2048]} shadow-camera-left={-3} shadow-camera-right={3} shadow-camera-top={3} shadow-camera-bottom={-1} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[20, 20]} /><meshStandardMaterial color="#c9b79b" roughness={0.9} /></mesh>
        {model ? <primitive object={model} scale={0.82} /> : null}
      </ThreeCanvas> : null}
    </AbsoluteFill>
  );
};
