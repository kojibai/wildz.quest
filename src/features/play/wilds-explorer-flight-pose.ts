export type WildsWingRotationTarget = {
  rotation: { x: number; y: number; z: number };
  scale?: { x:number };
  position?: { z:number };
};

export type WildsExplorerRotationTarget = {
  x: number;
  y: number;
  z: number;
  order: string;
};

export function nextWildsExplorerFacing(current: number, target: number, blend: number) {
  const shortestDelta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + shortestDelta * Math.max(0, Math.min(1, blend));
}

export function writeWildsExplorerOrientation(
  rotation: WildsExplorerRotationTarget,
  heading: number,
  pitch: number,
  blend: number
) {
  rotation.order = "YXZ";
  rotation.y = nextWildsExplorerFacing(rotation.y, heading, blend);
  rotation.x = pitch;
  rotation.z = 0;
}

export function writeWildsExplorerWingFlightPose(
  left: WildsWingRotationTarget,
  right: WildsWingRotationTarget,
  airborne: boolean,
  gliding: boolean,
  elapsedSeconds: number,
  motionScale: number,
  verticalVelocity: number,
  custom = false,
  dt?: number,
  packMounted = false
) {
  if (custom) {
    // The worn plumes already fan out at rest. Extend the span on lift,
    // sweep back through the downstroke and settle into a quiet glide.
    // A duplicate frame has no travel. Only an immediate pose (no time
    // step or reduced motion) should go directly to its target.
    const blend = motionScale > 0 && dt !== undefined ? 1 - Math.exp(-18 * Math.max(0, dt)) : 1;
    const beat = airborne && !gliding ? motionScale : 0;
    const phase = elapsedSeconds*4.4;
    const lift = airborne ? .09 + Math.max(-.09,Math.min(.09,verticalVelocity*.04)) + Math.sin(phase)*.34*beat : 0;
    // Keep the plume roots attached to the rear face of the pack. Fold
    // the fan behind the elbow corridor before the next ground stride.
    const sweep = airborne ? .27 + Math.cos(phase)*.14*beat : packMounted ? .68 : 0;
    if (packMounted && left.position && right.position) {
      left.position.z = right.position.z = .41;
      if (!airborne) left.rotation.y = Math.max(left.rotation.y, .66);
    }
    left.rotation.x = right.rotation.x = 0;
    left.rotation.z += (-lift-left.rotation.z)*blend;
    left.rotation.y += (sweep-left.rotation.y)*blend;
    right.rotation.z = -left.rotation.z;
    right.rotation.y = -left.rotation.y;
    if(left.scale && right.scale){
      const span=airborne ? 1.55 + Math.cos(phase)*.06*beat : 1;
      right.scale.x += (span-right.scale.x)*blend;
      left.scale.x = -right.scale.x;
    }
    return;
  }
  if (!airborne) {
    left.rotation.x = .12;
    left.rotation.y = .18;
    left.rotation.z = -1.42;
    right.rotation.x = -.12;
    right.rotation.y = -.18;
    right.rotation.z = 1.42;
    return;
  }

  const animated = motionScale > 0 && !gliding;
  const flap = animated ? Math.sin(elapsedSeconds * 4.4) * .26 * motionScale : 0;
  const sweep = animated ? Math.cos(elapsedSeconds * 4.4) * .055 * motionScale : 0;
  const flare = verticalVelocity < -.2 ? -.08 : verticalVelocity > .2 ? .08 : 0;
  const lateralAngle = .58 + flare;
  left.rotation.x = .06;
  left.rotation.y = .08 + sweep;
  left.rotation.z = lateralAngle + flap;
  right.rotation.x = -.06;
  right.rotation.y = -.08 - sweep;
  right.rotation.z = -lateralAngle - flap;
}
