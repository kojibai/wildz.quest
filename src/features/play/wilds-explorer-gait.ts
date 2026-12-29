import { WILDS_FOOT_PACE, WILDS_MOVEMENT_REPEAT_MS } from "./wilds-movement";

const PLANT_MS = 16;

export type WildsExplorerGaitPose = { stride: number; footPlant: number; moving: boolean; weight: number; sway: number };

export function createWildsExplorerGait() {
  return { phase: 0, onset: false, running: false, pending: 0, step: 0, at: Number.NEGATIVE_INFINITY, duration: WILDS_MOVEMENT_REPEAT_MS };
}

export function recordWildsExplorerStep(state: ReturnType<typeof createWildsExplorerGait>, distance: number, now: number, running = false) {
  if (distance > 2.2) {
    Object.assign(state, createWildsExplorerGait());
    return;
  }
  const interval = now - state.at;
  // Start each new interpolation exactly where the previous one reached.
  // Preserve the unfinished part, including when several inputs share a frame.
  const unfinished = 1 - Math.min(1, Math.max(0, interval / state.duration));
  const remaining = state.pending * (state.onset ? unfinished - .24 * unfinished ** 2 : unfinished);
  state.phase = (state.phase + state.pending - remaining) % 1;
  state.pending = remaining + distance / (running ? WILDS_FOOT_PACE.run : WILDS_FOOT_PACE.walk).cycle;
  // A 30 Hz display alternates 33 ms and 67 ms intervals for a held
  // 45 ms control. Give successive steps room for either frame spacing.
  state.duration = interval > 0 && interval <= 100 ? Math.max(67, interval) : WILDS_MOVEMENT_REPEAT_MS;
  state.onset = interval > 100;
  state.at = now;
  state.step = distance;
  state.running = running;
}

export function writeWildsExplorerGait(
  output: WildsExplorerGaitPose,
  state: ReturnType<typeof createWildsExplorerGait>,
  now: number
) {
  const elapsed = now - state.at;
  const progress = Math.min(1, Math.max(0, elapsed / state.duration));
  const pace = state.running ? WILDS_FOOT_PACE.run : WILDS_FOOT_PACE.walk;
  const strength = Math.min(1, state.step / pace.fullWeight) * Math.min(1, Math.max(0, (state.duration + PLANT_MS - elapsed) / PLANT_MS));
  // Spend part of an accepted first step on its first draw. Repay the
  // advance by the end of this same interval. No speculative travel.
  const advance = state.onset ? .24 * (1 - progress) ** 2 : 0;
  const phase = (state.phase + state.pending * (progress + advance)) * Math.PI * 2;
  output.moving = strength > 0;
  output.weight = strength;
  output.sway = strength ? Math.cos(phase) * strength : 0;
  // A planted boot should track the ground at nearly constant speed through
  // mid-stance, rather than lingering at either end of a sine wave.
  const travel = strength ? Math.sin(phase) : 0;
  output.stride = travel * (.78 + .22 * travel * travel) * strength;
  // The pelvis is highest over one planted foot and sinks at double support.
  output.footPlant = 1 - output.stride * output.stride;
}

/** Translate the shoulder socket with the stride before the upper arm swings.
 * The other shoulder recedes and yields under the opposite foot. */
export function writeWildsWalkingShoulder(position: { x: number; y: number; z: number }, side: -1 | 1,
  swing: number, weightShift: number, allowance: number) {
  const forward = -side * swing * allowance;
  const load = side * weightShift * allowance;
  position.x = side * (.25 + Math.abs(forward) * .012);
  position.y = .43 + forward * .028 + load * .017;
  position.z = -forward * .105;
}

/** The swing foot clears the floor most as it passes the planted leg.
 * Tying lift to stride length instead makes the knee straighten mid-swing. */
export function wildsWalkingFootLift(sway: number, side: -1 | 1, lift: number): number {
  const swing = Math.max(0, side * sway);
  return swing * swing * lift;
}

/** Signed swing height, positive for the right boot. The trailing step can
 * begin while the other boot is still descending. Transfer the load through
 * double support instead of adding independent lifts to both boots. */
export function wildsStepClearance(sway: number, clearance: number, lead: number, settlingLift: number) {
  return sway * Math.abs(sway) * clearance - Math.sign(lead) * settlingLift;
}

/** The boots respond first. Upper body overlap is integrated separately. */
export function wildsStrideResponse(moving: boolean) {
  return moving ? 108 : 24;
}

export function wildsStrideReach(distance: number, running: boolean) {
  const load = Math.min(1, distance / (running ? WILDS_FOOT_PACE.run.step : WILDS_FOOT_PACE.walk.step));
  return (running ? .283 : .255) * (.76 + .24 * load) + (running ? .018 * load * load : 0);
}
