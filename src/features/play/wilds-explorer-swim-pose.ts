import { WILDS_MOVEMENT_REPEAT_MS } from "./wilds-movement";

const TAU = Math.PI * 2;

function damp(value: number, target: number, rate: number, dt: number) {
  return target + (value - target) * Math.exp(-rate * dt);
}

export function createWildsExplorerSwimPose() {
  const leg = () => ({ hip: 0, knee: 0, ankle: 0, flex: 0 });
  return {
    blend: 0, thrust: 0, rise: 0, lastY: NaN, phase: 0, scull: 0,
    pitch: -1.08, bank: 0, lift: 0, shoulder: 0, elbow: 0, sweep: 0,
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
  pose.blend = motion ? damp(pose.blend, Number(swimming), swimming ? 11 : 20, dt) : Number(swimming);
  if (!swimming && pose.blend < .002) pose.blend = 0;
  pose.thrust = damp(pose.thrust, effort, effort > pose.thrust ? 10 : 4.5, dt);
  pose.rise = damp(pose.rise, verticalSpeed, 7, dt);
  pose.phase = (pose.phase + dt * TAU * (.58 + pose.thrust * 1.05)) % TAU;
  pose.scull = (pose.scull + dt * TAU * (.48 + pose.thrust * .25)) % TAU;

  const kick = (.045 + pose.thrust * .205) * motion;
  const scull = Math.sin(pose.scull) * motion;
  pose.pitch = -1.08 - pose.thrust * .36 + pose.rise * .28;
  pose.bank = (Math.sin(pose.phase) * kick * .17 - turn * .7) * motion;
  pose.lift = Math.cos(pose.phase * 2) * kick * .035;
  pose.shoulder = .47 + pose.thrust * .77 + scull * (.18 - pose.thrust * .11);
  pose.elbow = -.56 + pose.thrust * .27 - scull * .12;
  pose.sweep = .29 - pose.thrust * .17 + Math.cos(pose.scull) * motion * .12;

  // Start the flutter at the hip. The knee and pointed ankle follow behind it,
  // and the flexible blade loads after the foot has changed direction.
  const upper = Math.sin(pose.phase) * kick;
  const lower = Math.sin(pose.phase - .78) * kick;
  const blade = Math.cos(pose.phase - 1.16) * (.13 + pose.thrust * .67) * motion;
  pose.left.hip = -.045 + upper;
  pose.right.hip = -.045 - upper;
  pose.left.knee = -.11 - Math.max(0, lower) * 1.18;
  pose.right.knee = -.11 - Math.max(0, -lower) * 1.18;
  pose.left.ankle = -1.2 + lower * .58;
  pose.right.ankle = -1.2 - lower * .58;
  pose.left.flex = blade;
  pose.right.flex = -blade;
}
