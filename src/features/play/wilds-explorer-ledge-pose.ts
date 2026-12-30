import { MathUtils, Matrix4, Quaternion, Vector3, type Group, type Mesh } from 'three';
import { WILDS_EXPLORER_BOOT_SOLE, WILDS_EXPLORER_HIP_Y, WILDS_EXPLORER_SHIN, WILDS_EXPLORER_THIGH } from './wilds-explorer-footing';
import { WILDS_FOREARM_LENGTH, WILDS_UPPER_ARM_LENGTH } from './wilds-player-actions';
import type { WildsLedgeTraversal } from './wilds-ledge-traversal';

type Side = -1 | 1;

const DOWN = new Vector3(0, -1, 0);
const FORWARD_AXIS = new Vector3(0, 0, 1);
const GRIP_SPACING = .189;
const STANDING_HIPS_Y = .732;
const STANDING_ANKLE_DROP = STANDING_HIPS_Y + WILDS_EXPLORER_HIP_Y - WILDS_EXPLORER_BOOT_SOLE;
// The skin side of the existing hand in the middle of the palm.
const PALM_Y = -.049;
const PALM_Z = .022;

export function createWildsExplorerLedgePose() {
  return {
    torso: new Matrix4(), handBasis: new Matrix4(),
    right: new Vector3(), back: new Vector3(), target: new Vector3(),
    elbow: new Vector3(), forearm: new Vector3(), pole: new Vector3(),
    hand: new Quaternion(), upper: new Quaternion(), lower: new Quaternion(), inverse: new Quaternion(),
    catchAt: -Infinity, lastAt: 0, lastAlong: 0, shimmyLift: 0, attached: false, spineY: .98, spineZ: -.018, spinePitch: -.065,
    hipY: .71, lean: 0, leftDrop: .39, leftReach: .28, rightDrop: .52, rightReach: .21,
    stage: 0, crest: 0, recovery: 0
  };
}

type LedgePose = ReturnType<typeof createWildsExplorerLedgePose>;

/** The body follows the already-admitted foot placement through the mantle.
 * Arms remain constrained to the rock while the hips and knees come up. */
export function writeWildsExplorerLedgePose(pose: LedgePose, ledge: WildsLedgeTraversal, now: number, motionScale: number, scale: number) {
  if (!pose.attached) {
    pose.catchAt = pose.lastAt = now;
    pose.lastAlong = ledge.along;
    pose.shimmyLift = 0;
  }
  pose.attached = true;
  const frameSeconds = Math.max(.001, (now - pose.lastAt) / 1_000);
  const speed = Math.abs(ledge.along - pose.lastAlong) / frameSeconds;
  pose.shimmyLift = MathUtils.damp(pose.shimmyLift, MathUtils.smoothstep(speed, .018, .21) * motionScale, 22, Math.min(.1, frameSeconds));
  pose.lastAlong = ledge.along;
  pose.lastAt = now;
  const stage = ledge.phase === 'mantle' ? MathUtils.clamp(ledge.progress, 0, 1) : 0;
  const pull = MathUtils.smoothstep(stage, .06, .45);
  const crest = MathUtils.smoothstep(stage, .34, .68);
  const recovery = MathUtils.smoothstep(stage, .73, 1);
  const tuck = pull * (1 - recovery);
  const elapsed = Math.max(0, now - pose.catchAt) / 1_000;
  const load = elapsed * 22 * Math.exp(-elapsed * 22) * motionScale;
  pose.stage = stage;
  pose.crest = crest;
  pose.recovery = recovery;
  pose.spineY = .98 - tuck * .34 - load * .041 - .06 * recovery;
  pose.spineZ = -.018 + tuck * .09 + .018 * recovery;
  pose.spinePitch = -.065 - tuck * .77 + recovery * .065;
  pose.hipY = MathUtils.lerp(.71 - tuck * .23, STANDING_HIPS_Y, recovery);
  pose.lean = .042 * tuck - .04 * load + Math.sin(ledge.shimmy * Math.PI * 2 / .24) * pose.shimmyLift * .052;
  pose.leftDrop = MathUtils.lerp(.39 - .22 * tuck, STANDING_ANKLE_DROP, recovery);
  pose.leftReach = (.28 + .13 * tuck) * (1 - recovery);
  pose.rightDrop = MathUtils.lerp(.52 - .18 * crest, STANDING_ANKLE_DROP, recovery);
  pose.rightReach = (.21 + .085 * crest) * (1 - recovery);
  // Brace the opposite boot while each hand changes holds. Fade to
  // the existing mantle targets as soon as the pull begins.
  if (pose.shimmyLift && ledge.phase === "hang") {
    const phase = Math.sin(ledge.shimmy * Math.PI * 2 / .24) * pose.shimmyLift;
    pose.leftDrop -= .072 * Math.max(0, phase);
    pose.rightDrop -= .072 * Math.max(0, -phase);
    pose.leftReach -= .045 * Math.max(0, phase);
    pose.rightReach -= .045 * Math.max(0, -phase);
  }
  if (stage > .62 && stage < .98) {
    const out = (ledge.actorX - ledge.x) * Math.sin(ledge.heading) + (ledge.actorZ - ledge.z) * Math.cos(ledge.heading);
    const plantDrop = pose.hipY + WILDS_EXPLORER_HIP_Y - WILDS_EXPLORER_BOOT_SOLE + (ledge.worldY - ledge.y) / scale;
    const plantReach = (out + .24) / scale;
    const legLength = WILDS_EXPLORER_THIGH + WILDS_EXPLORER_SHIN;
    const reachable = 1 - MathUtils.smoothstep(Math.hypot(plantDrop, plantReach), legLength - .015, legLength + .045);
    const weight = reachable * MathUtils.smoothstep(stage, .62, .71) * (1 - MathUtils.smoothstep(stage, .82, .98));
    pose.leftDrop = MathUtils.lerp(pose.leftDrop, plantDrop, weight);
    pose.leftReach = MathUtils.lerp(pose.leftReach, plantReach, weight);
  }
  return pose;
}

export function prepareWildsExplorerLedgeHands(pose: LedgePose, torso: Group, heading: number) {
  const c = Math.cos(heading), s = Math.sin(heading);
  pose.right.set(c, 0, -s);
  pose.back.set(s, 0, c);
  pose.hand.setFromRotationMatrix(pose.handBasis.makeBasis(pose.right, pose.back, DOWN));
  torso.updateWorldMatrix(true, false);
  pose.torso.copy(torso.matrixWorld).invert();
}

/** Solve the existing upper and lower arm lengths in torso space. The palm
 * frame follows the lip normal so fingers curl over the top at any heading. */
export function writeWildsExplorerLedgeHand(
  pose: LedgePose, ledge: WildsLedgeTraversal, side: Side, actor: { x: number; z: number }, floorY: number, scale: number,
  shoulder: Group, elbow: Group, wrist: Mesh
) {
  const release = (side < 0 ? .65 : .59) - (ledge.edge.vault ? .11 : 0);
  const grip = (1 - MathUtils.smoothstep(pose.stage, release, release + .23))
    * (ledge.edge.vault ? MathUtils.smoothstep(pose.stage, 0, .18) : 1);
  if (!grip) return;
  // A half-cycle advances one hand. The other stays at its planted position
  // until the moving hand has come down onto the rock.
  const travel = ledge.shimmy;
  const cycle = .24, lead = side > 0 ? 0 : cycle / 2;
  const cycles = Math.floor((travel + lead) / cycle);
  const part = MathUtils.clamp((travel + lead - cycles * cycle) / (cycle / 2), 0, 1);
  const plantedAlong = ledge.along - travel + (cycles + MathUtils.smoothstep(part, 0, 1) - Number(side < 0)) * cycle;
  const along = MathUtils.clamp(plantedAlong + side * GRIP_SPACING, -ledge.edge.halfWidth + .028, ledge.edge.halfWidth - .028);
  const lift = ledge.phase === 'hang' ? Math.sin(part * Math.PI) * pose.shimmyLift * .055 : 0;
  const target = pose.target.set(ledge.x - actor.x, ledge.y - floorY + .012 + lift, ledge.z - actor.z);
  target.addScaledVector(pose.right, along - ledge.along);
  // The palm sits just past the edge, so its wrist stays on the open side.
  target.addScaledVector(pose.back, -.014 - PALM_Y * scale).addScaledVector(DOWN, -PALM_Z * scale);
  target.applyMatrix4(pose.torso).sub(shoulder.position);
  const distance = target.length();
  if (distance < .0001) return;
  const load = grip * (1 - MathUtils.smoothstep(distance, .635, .81));
  if (!load) return;
  const upper = WILDS_UPPER_ARM_LENGTH, lower = WILDS_FOREARM_LENGTH;
  const reach = MathUtils.clamp(distance, .065, upper + lower - .0005);
  target.multiplyScalar(1 / distance);
  const pole = pose.pole.set(side * .62, -.7, .17);
  pole.addScaledVector(target, -pole.dot(target));
  if (pole.lengthSq() < .001) pole.set(0, 0, 1).addScaledVector(target, -target.z);
  pole.normalize();
  const projection = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  pose.elbow.copy(target).multiplyScalar(projection).addScaledVector(pole, Math.sqrt(upper * upper - projection * projection));
  pose.forearm.copy(target).multiplyScalar(reach).sub(pose.elbow).normalize();
  pose.upper.setFromUnitVectors(DOWN, pose.elbow.normalize());
  pose.forearm.applyQuaternion(pose.inverse.copy(pose.upper).invert());
  pose.lower.setFromUnitVectors(DOWN, pose.forearm);
  shoulder.quaternion.slerp(pose.upper, load);
  elbow.quaternion.slerp(pose.lower, load);
  elbow.getWorldQuaternion(pose.inverse).invert().multiply(pose.hand);
  wrist.quaternion.slerp(pose.inverse, load);
  if (wrist.morphTargetInfluences) wrist.morphTargetInfluences[0] = Math.max(wrist.morphTargetInfluences[0] ?? 0,
    load * (.83 - pose.crest * .23 - lift * 7));
}

/** Keep an equipped prop attached to its existing mesh while both hands grip. */
export function stowWildsExplorerLedgeEquipment(pose: LedgePose, root: Group, equipment: Group, side: Side) {
  if (!equipment.parent) return;
  root.localToWorld(pose.target.set(side * .26, .97, .235));
  equipment.position.copy(equipment.parent.worldToLocal(pose.target));
  equipment.parent.getWorldQuaternion(pose.inverse).invert();
  root.getWorldQuaternion(pose.upper);
  pose.lower.setFromAxisAngle(FORWARD_AXIS, side * .65);
  equipment.quaternion.copy(pose.inverse).multiply(pose.upper).multiply(pose.lower);
}
