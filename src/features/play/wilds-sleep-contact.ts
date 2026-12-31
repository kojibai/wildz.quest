import { Matrix4, Vector3, type Group, type Mesh } from "three";
import type { WildsClimbingLandmark } from "./wilds-climbing-landmarks";
import type { WildsBedSleepPose } from "./wilds-construction-function";

const BODY_LENGTH = 1.45;
type Loam = (x: number, z: number) => number;
export type WildsRestSurface = WildsBedSleepPose & { groundAt?: Loam };
export type WildsSleepSupport = WildsRestSurface & { onTerrain?: (loam: Loam) => WildsRestSurface };

// After pitch, the sleeper's local Y runs from feet to head. Rotate about
// this axis to put both shoulders on the cross-slope without changing yaw.
export function wildsSleepBank(pose: WildsBedSleepPose) {
  const cross = (pose.slopeX ?? 0) * Math.cos(pose.heading) - (pose.slopeZ ?? 0) * Math.sin(pose.heading);
  return Math.atan(cross * Math.sin(pose.pitch));
}

export function sameWildsSleepSupport(prior: WildsBedSleepPose | undefined, next: WildsBedSleepPose) {
  return prior === next || Boolean(prior && prior.heading === next.heading && prior.pitch === next.pitch
    && prior.surfaceY === next.surfaceY && prior.slopeX === next.slopeX && prior.slopeZ === next.slopeZ
    && prior.position[0] === next.position[0] && prior.position[1] === next.position[1] && prior.position[2] === next.position[2]);
}

/** A summit has one pitched standing cell on the approach side. Use
 * its long axis for rest, even when the player stopped on a corner. */
export function wildsSummitRestCenter(sites: readonly WildsClimbingLandmark[] | undefined, x: number, y: number, z: number) {
  for (const {ridge, heading} of sites ?? []) {
    const {center, halfExtents, columns, rows} = ridge;
    // Match the standing summit tolerance used by wildsSummitAt.
    if (Math.abs(y - center.y - halfExtents.y) > .55 ||
        Math.abs(x - center.x) > halfExtents.x || Math.abs(z - center.z) > halfExtents.z) continue;
    const peak = ridge.nodes.reduce((a,b) => a.topY > b.topY ? a : b);
    const dx = halfExtents.x / (columns - 1), dz = halfExtents.z / (rows - 1);
    const cx = peak.x + Math.sign(heading) * dx - x, cz = peak.z + Math.sign(heading) * dz - z;
    if (Math.abs(cx) <= dx + .2 && Math.abs(cz) <= dz + .2) return {x:cx,z:cz,alongZ:dz>dx,halfRun:Math.max(dx,dz)};
  }
}

/** Fit shoulders as well as both ends. A drop beyond the lip is never
 * a support plane. Only search other orientations on uneven ground. */
export function projectWildsGroundSleepPose(groundAt: (x: number, z: number) => number,
  summit?: ReturnType<typeof wildsSummitRestCenter>): WildsRestSurface {
  let best: WildsRestSurface | undefined, score = Infinity;
  const fit = (cx:number, cz:number, ux:number, uz:number, run=BODY_LENGTH/2) => {
    const x = cx + ux * BODY_LENGTH / 2, z = cz + uz * BODY_LENGTH / 2;
    const sample = (t:number, side:number) => groundAt(x - t * ux - side * uz, z - t * uz + side * ux);
    // On a narrow cap the boots can extend beyond the lip. Fit pitch to
    // the supporting rock under the body, never to the drop beyond it.
    const mid=BODY_LENGTH/2;
    const toe = sample(mid-run,0), head = sample(mid+run,0);
    const slope = Math.max(-.32, Math.min(.32, (toe - head) / (2*run)));
    const cross = summit ? 0 : Math.max(-.32, Math.min(.32, (sample(mid,.21) - sample(mid,-.21)) / .42));
    let high = -Infinity, low = Infinity;
    for (const t of [mid-run,mid-run*.5,mid,mid+run*.5,mid+run]) for (const side of [-.21,0,.21]) {
      const height = sample(t,side) + slope * t - cross * side;
      high = Math.max(high,height);
      low = Math.min(low,height);
    }
    // Prefer a continuous patch at the standing height. Never lower the
    // explorer into the rock when both ends hang over opposite drops.
    const slopeX = slope * ux - cross * uz, slopeZ = slope * uz + cross * ux;
    high = Math.max(high, groundAt(0,0) + x * slopeX + z * slopeZ);
    const cost = high - low + Math.abs(slope) * .1 + Math.hypot(cx,cz) * .03;
    if (cost >= score) return;
    score = cost;
    best = { groundAt, position:[x,high,z], surfaceY:high, slopeX, slopeZ,
      heading:Math.atan2(-ux,-uz), pitch:Math.PI / 2 + Math.atan(slope) };
  };
  if (summit) {
    fit(summit.x,summit.z,summit.alongZ ? 0 : 1,summit.alongZ ? 1 : 0,Math.min(BODY_LENGTH/2,summit.halfRun*.96));
    if (best && score<.25) return best;
  }
  if (!best || score > .18) fit(.62 - BODY_LENGTH / 2,0,1,0);
  if (score > .18) {
    for (const [ux,uz] of [[0,1],[Math.SQRT1_2,Math.SQRT1_2],[Math.SQRT1_2,-Math.SQRT1_2],[1,0]] as const) {
      for (const shift of [0,.36,-.36,.68,-.68]) fit(shift*ux,shift*uz,ux,uz);
    }
  }
  return best!;
}

export type WildsRestFit = {
  back: number; head: number; leftHeel: number; rightHeel: number;
};

/** Measure only on entry or a change of support or outfit. Probe the rendered
 * surface at the lowest point of each load-bearing part. A cuff, long hair or
 * carried tool must never become a prop under the whole character. */
export function createWildsSleepingRigPlacement() {
  const inverse = new Matrix4(), transform = new Matrix4(), vertex = new Vector3();
  return (root: Group, pose: WildsRestSurface, fit?: WildsRestFit) => {
    const surfaceY = pose.surfaceY ?? pose.position[1];
    const slope = pose.slopeX ?? 0, slopeZ = pose.slopeZ ?? 0;
    root.updateWorldMatrix(true, false);
    root.updateMatrixWorld(true);
    if (root.parent) inverse.copy(root.parent.matrixWorld).invert();
    else inverse.identity();
    let lowest = Infinity, pelvis = Infinity, back = Infinity, head = Infinity;
    let left = Infinity, right = Infinity;
    root.traverseVisible(object => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || object.userData.sleepCue) return;
      const positions = mesh.geometry?.getAttribute("position");
      if (!positions) return;
      const parent = mesh.parent?.name;
      transform.multiplyMatrices(inverse, mesh.matrixWorld);
      let gap = Infinity, x = 0, z = 0;
      for (let index = 0; index < positions.count; index++) {
        mesh.getVertexPosition(index, vertex).applyMatrix4(transform);
        const offset = vertex.y - surfaceY - (vertex.x - pose.position[0]) * slope - (vertex.z - pose.position[2]) * slopeZ;
        if (offset < gap) { gap = offset; x = vertex.x; z = vertex.z; }
      }
      if (pose.groundAt) {
        const plane = surfaceY + (x - pose.position[0]) * slope + (z - pose.position[2]) * slopeZ;
        const actual = pose.groundAt(x, z);
        // A boot beyond a summit lip must not pull the leg down a cliff.
        if (Math.abs(plane - actual) < .2) gap += plane - actual;
      }
      lowest = Math.min(lowest, gap);
      if (parent === "hips") pelvis = Math.min(pelvis, gap);
      if (parent === "spine" && !mesh.name) back = Math.min(back, gap);
      if (parent === "head") head = Math.min(head, gap);
      if (parent === "leftBoot") left = Math.min(left, gap);
      if (parent === "rightBoot") right = Math.min(right, gap);
    });
    if (!Number.isFinite(lowest)) return surfaceY;
    if (!fit || !Number.isFinite(pelvis)) return root.position.y - lowest + .002;
    const scale = root.scale.z * Math.hypot(1, slope, slopeZ);
    const settle = (gap: number, limit: number) => Number.isFinite(gap)
      ? Math.max(-limit, Math.min(limit, (gap - pelvis) / scale)) : 0;
    fit.back = settle(back, .065);
    fit.head = settle(head, .105);
    fit.leftHeel = settle(left, .14);
    fit.rightHeel = settle(right, .14);
    return root.position.y - pelvis + .001;
  };
}
