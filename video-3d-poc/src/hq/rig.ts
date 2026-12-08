// Skeleton helpers for the HQ pipeline: rest-pose capture, rigid attachment of anatomy pieces, and a small arm solver.
// All maths happens in "model space" (the skinned model's own frame, metres) so the outer scale / placement can change freely.
import * as THREE from 'three';

export type Rig = {
  model: THREE.Object3D;
  bones: Record<string, THREE.Object3D>;
  restM: Record<string, THREE.Matrix4>;       // bone rest matrix in model space
  restQ: Record<string, THREE.Quaternion>;    // bone rest world rotation in model space
  restLocalQ: Record<string, THREE.Quaternion>;
};

export const FLEX_SIGN = 1; // +1 flexes the forearm forward (+z) given the hinge derived below; flip if the elbow bends backwards
const tmpM = new THREE.Matrix4(); const tmpQ = new THREE.Quaternion(); const tmpS = new THREE.Vector3(); const tmpP = new THREE.Vector3();

/** Model-space matrix of an object (independent of whatever the model is parented to). */
export function modelMatrix(rig: Rig, o: THREE.Object3D, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.copy(tmpM.copy(rig.model.matrixWorld).invert()).multiply(o.matrixWorld);
}
export function modelQuat(rig: Rig, o: THREE.Object3D, out = new THREE.Quaternion()): THREE.Quaternion {
  modelMatrix(rig, o, tmpM).decompose(tmpP, out, tmpS); return out;
}

/** Call once, before any animation has been applied (the skeleton is still in its bind/rest pose). */
export function makeRig(model: THREE.Object3D): Rig {
  model.updateMatrixWorld(true);
  const rig: Rig = {model, bones: {}, restM: {}, restQ: {}, restLocalQ: {}};
  model.traverse((o) => { if ((o as THREE.Bone).isBone) rig.bones[o.name] = o; });
  for (const [n, b] of Object.entries(rig.bones)) {
    rig.restM[n] = modelMatrix(rig, b);
    rig.restQ[n] = modelQuat(rig, b);
    rig.restLocalQ[n] = b.quaternion.clone();
  }
  return rig;
}

/** Re-parent a mesh that was authored in rest-pose model space under a bone, keeping its rest placement. */
export function attachRigid(rig: Rig, boneName: string, obj: THREE.Object3D): void {
  const bone = rig.bones[boneName]; if (!bone) throw new Error(`no bone ${boneName}`);
  const local = new THREE.Matrix4().copy(rig.restM[boneName]).invert().multiply(obj.matrix);
  obj.removeFromParent();
  local.decompose(obj.position, obj.quaternion, obj.scale);
  bone.add(obj);
}

/** A point authored in rest-pose model space and parented to a bone: where is it now (model space)? */
export type Anchor = {bone: string; p: [number, number, number]};
export function anchorPoint(rig: Rig, a: Anchor, out = new THREE.Vector3()): THREE.Vector3 {
  const inv = tmpM.copy(rig.restM[a.bone]).invert();
  out.set(a.p[0], a.p[1], a.p[2]).applyMatrix4(inv);
  const cur = modelMatrix(rig, rig.bones[a.bone], new THREE.Matrix4());
  return out.applyMatrix4(cur);
}

function setBoneModelQuat(rig: Rig, name: string, desired: THREE.Quaternion): void {
  const bone = rig.bones[name]; const parent = bone.parent!;
  const pq = modelQuat(rig, parent, new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(desired));
  bone.updateMatrixWorld(true);
}

export type ArmPose = {
  swing: number;   // forward swing of the whole upper arm (rad, 0 = hanging straight down)
  out: number;     // outward (abduction) angle of the upper arm (rad)
  flex: number;    // elbow flexion (rad; 0 = straight arm, ~2.6 = hand near the shoulder)
  twist: number;   // forearm pronation/supination about its own axis (rad)
};

/** Right-arm solver: upper arm swing/abduction, elbow flexion in the sagittal plane, forearm twist. Rest arm direction is -x. */
export function poseRightArm(rig: Rig, p: ArmPose): {upperDir: THREE.Vector3; foreDir: THREE.Vector3} {
  const restDir = new THREE.Vector3(-1, 0, 0);
  const d = new THREE.Vector3(-Math.sin(p.out) * Math.cos(p.swing), -Math.cos(p.out) * Math.cos(p.swing), Math.sin(p.swing)).normalize();
  const q1 = new THREE.Quaternion().setFromUnitVectors(restDir, d);
  setBoneModelQuat(rig, 'upperarm_r', q1.clone().multiply(rig.restQ['upperarm_r']));
  // hinge: the rest hinge axis is +y (flexion moves the forearm toward +z); carried along by the upper-arm swing
  const hinge = new THREE.Vector3(0, 1, 0).applyQuaternion(q1).normalize();
  const fq = new THREE.Quaternion().setFromAxisAngle(hinge, FLEX_SIGN * p.flex);
  const foreDir = d.clone().applyQuaternion(fq);
  const tw = new THREE.Quaternion().setFromAxisAngle(foreDir, p.twist);
  const qf = tw.multiply(fq).multiply(q1).multiply(rig.restQ['lowerarm_r']);
  setBoneModelQuat(rig, 'lowerarm_r', qf);
  if (rig.bones['hand_r']) { rig.bones['hand_r'].quaternion.copy(rig.restLocalQ['hand_r']); rig.bones['hand_r'].updateMatrixWorld(true); }
  return {upperDir: d, foreDir};
}
