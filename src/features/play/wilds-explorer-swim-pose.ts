import { WILDS_MOVEMENT_REPEAT_MS } from "./wilds-movement";

const TAU = Math.PI * 2;

function damp(value: number, target: number, rate: number, dt: number) {
  return target + (value - target) * Math.exp(-rate * dt);
}

// Ease into resistance as the limb changes direction. Match the original
// load and its slope by 20% of the stroke, preserving the full extension.
function strokeLoad(value: number) {
  if (value <= 0) return 0;
  if (value >= .2) return value;
  const t = value * 5;
  return value * t * (2 - t);
}

function createArm() {
  return { shoulder: 0, elbow: 0, sweep: 0, yaw: 0, wrist: 0, palm: 0, reach: 0 };
}

// An underwater stroke stays below the surface. Lead with the fingertips,
// catch with a high elbow and pull the hand back alongside the thigh.
// On recovery the elbow folds much further to reduce drag under the chest.
function stroke(arm: ReturnType<typeof createArm>, extension: number, pull: number, drive: number, motion: number) {
  const catchWater = strokeLoad(pull);
  const recover = strokeLoad(-pull);
  const float = 1 - drive;
  const scull = motion * float;
  arm.shoulder = (.91 + .31*extension*motion)*float + drive*(1.54 + 1.27*extension);
  arm.sweep = .71*float + .27*pull*scull + drive*(.19 + .81*catchWater + .47*recover);
  arm.elbow = (.66 - .23*pull*motion)*float + drive*(.19 + .69*catchWater + 1.38*recover);
  arm.yaw = .13*scull*extension + drive*(.24*catchWater - .16*recover);
  arm.wrist = .23*pull*motion - .18*recover*drive;
  arm.palm = .48 + motion*(.44*pull + .21*extension);
  arm.reach = drive*extension;
}

export function createWildsExplorerSwimPose() {
  const leg = () => ({ hip: 0, knee: 0, ankle: 0, flex: 0 });
  return {
    blend: 0, thrust: 0, rise: 0, lastY: NaN, phase: 0, scull: 0,
    pitch: -1.08, bank: 0, lift: 0, leftArm: createArm(), rightArm: createArm(),
    left: leg(), right: leg()
  };
}

export function writeWildsExplorerSwimPose(
  pose: ReturnType<typeof createWildsExplorerSwimPose>,
  worldY: number | undefined,
  stepDistance: number,
  stepAgeMs: number,
  turn: number,
  motion: number,
  delta: number
) {
  const dt = Math.max(0, Math.min(.05, delta));
  const swimming = worldY !== undefined;
  if (!swimming && pose.blend === 0) return;
  const verticalSpeed = swimming && Number.isFinite(pose.lastY) && delta > 0
    ? Math.max(-1, Math.min(1, (worldY - pose.lastY) / delta / 1.4)) : 0;
  pose.lastY = worldY ?? NaN;
  const horizontal = swimming && stepAgeMs <= WILDS_MOVEMENT_REPEAT_MS * 2
    ? Math.min(1, stepDistance / .16) : 0;
  const effort = Math.max(horizontal, Math.abs(verticalSpeed) * .72);
  pose.blend = motion ? damp(pose.blend, Number(swimming), 30, dt) : Number(swimming);
  if (!swimming && pose.blend < .002) pose.blend = 0;
  const initial = pose.thrust;
  const rate = effort > initial ? 10 : 4.5;
  pose.thrust = damp(initial, effort, rate, dt);
  // Integrate the damped thrust across the frame. Accelerating and coasting
  // now advance both phases equally at 30, 60 and 120 Hz.
  const thrustSeconds = effort * dt + (initial - pose.thrust) / rate;
  pose.rise = damp(pose.rise, verticalSpeed, 7, dt);
  pose.phase = (pose.phase + TAU * (.58 * dt + thrustSeconds * 1.05)) % TAU;
  pose.scull = (pose.scull + TAU * (.48 * dt + thrustSeconds * .25)) % TAU;

  const kick = (.045 + pose.thrust * .205) * motion;
  const extension = Math.cos(pose.scull), pull = Math.sin(pose.scull);
  const drive = motion * pose.thrust;
  stroke(pose.leftArm, extension, pull, drive, motion);
  stroke(pose.rightArm, -extension, -pull, drive, motion);
  pose.pitch = -1.08 - pose.thrust * .36 + pose.rise * .28;
  pose.bank = -turn * .7 * motion;
  pose.lift = Math.cos(pose.phase * 2) * kick * .035;
  // Start the flutter at the hip. The knee and pointed ankle follow behind it,
  // and the flexible blade loads after the foot has changed direction.
  const upper = Math.sin(pose.phase) * kick;
  const knee = Math.sin(pose.phase - .78);
  const lower = knee * kick;
  const blade = Math.cos(pose.phase - 1.16) * (.13 + pose.thrust * .67) * motion;
  pose.left.hip = -.045 + upper;
  pose.right.hip = -.045 - upper;
  pose.left.knee = -.11 - strokeLoad(knee) * kick * 1.18;
  pose.right.knee = -.11 - strokeLoad(-knee) * kick * 1.18;
  pose.left.ankle = -1.2 + lower * .58;
  pose.right.ankle = -1.2 - lower * .58;
  pose.left.flex = blade;
  pose.right.flex = -blade;
}
