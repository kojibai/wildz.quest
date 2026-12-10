import { Matrix4, Vector3, type Group, type Mesh } from "three";
import type { WildsBedSleepPose } from "./wilds-construction-function";

const BODY_LENGTH = 1.45;

export function sameWildsSleepSupport(prior: WildsBedSleepPose | undefined, next: WildsBedSleepPose) {
  return prior === next || Boolean(prior && prior.heading === next.heading && prior.pitch === next.pitch
    && prior.surfaceY === next.surfaceY && prior.slopeX === next.slopeX
    && prior.position[0] === next.position[0] && prior.position[1] === next.position[1] && prior.position[2] === next.position[2]);
}

/** Orient the rig along the same resolved ground that supports the resting player. */
export function projectWildsGroundSleepPose(groundAt: (x: number, z: number) => number): WildsBedSleepPose {
  const start = .62, end = start - BODY_LENGTH;
  const toe = groundAt(start, 0);
  const head = groundAt(end, 0);
  const slope = (toe - head) / BODY_LENGTH;
  return {
    position: [start, toe, 0],
    surfaceY: toe,
    slopeX: slope,
    heading: -Math.PI / 2,
    pitch: Math.PI / 2 + Math.atan2(toe - head, BODY_LENGTH)
  };
}

/** Run once for a changed pose. Support uses the visible rig's actual vertices
 * in its parent space so hair, body scale and floor/bed slopes share contact. */
export function createWildsSleepingRigPlacement() {
  const inverse = new Matrix4(), transform = new Matrix4(), vertex = new Vector3();
  return (root: Group, pose: WildsBedSleepPose) => {
    const surfaceY = pose.surfaceY ?? pose.position[1];
    const slope = pose.slopeX ?? 0;
    root.updateWorldMatrix(true, true);
    if (root.parent) inverse.copy(root.parent.matrixWorld).invert();
    else inverse.identity();
    let lowest = Infinity;
    root.traverseVisible(object => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || object.userData.sleepCue) return;
      const positions = mesh.geometry?.getAttribute("position");
      if (!positions) return;
      transform.multiplyMatrices(inverse, mesh.matrixWorld);
      for (let index = 0; index < positions.count; index++) {
        vertex.fromBufferAttribute(positions, index).applyMatrix4(transform);
        lowest = Math.min(lowest, vertex.y - (surfaceY + (vertex.x - pose.position[0]) * slope));
      }
    });
    return Number.isFinite(lowest) ? root.position.y - lowest + .002 : surfaceY;
  };
}
