import { WILDS_FOOT_PACE, WILDS_PAD_SPRINT_STEP, WILDS_MOVEMENT_REPEAT_MS } from "./wilds-movement";

const PLANT_MS = 16;

export type WildsExplorerGaitPose = { stride: number; footPlant: number; moving: boolean; weight: number; sway: number };

export function createWildsExplorerGait() {
  return { phase: 0, cycle: WILDS_FOOT_PACE.walk.cycle as number, onset: false, running: false, runMix: 0, pending: 0, phaseMs: WILDS_MOVEMENT_REPEAT_MS, step: 0, at: Number.NEGATIVE_INFINITY, duration: WILDS_MOVEMENT_REPEAT_MS };
}

export function recordWildsExplorerStep(state: ReturnType<typeof createWildsExplorerGait>, distance: number, now: number, running = false, padMs = 0) {
  if (distance > 2.2) {
    Object.assign(state, createWildsExplorerGait());
    return;
  }
  const interval = now - state.at;
  // Start each new interpolation exactly where the previous one reached.
  // Preserve the unfinished part, including when several inputs share a frame.
  const unfinished = 1 - Math.min(1, Math.max(0, interval / state.phaseMs));
  const remaining = state.pending * (state.onset ? unfinished - .24 * unfinished ** 2 : unfinished);
  state.phase = (state.phase + state.pending - remaining) % 1;
  // Normalize load to a 45 ms equivalent, but advance phase only by the
  // actual accepted metres. Faster steps gain flight time, not spinning legs.
  const measured = padMs > 0 ? distance * WILDS_MOVEMENT_REPEAT_MS / padMs : distance;
  // Short collision deflections must not pump the torso up and down. Only
  // smooth the effort estimate. Keep phase tied to actual accepted metres.
  const step = padMs > 0 && running && state.running && interval > 0 && interval <= 100
    ? measured + (state.step - measured) * Math.exp(-padMs / 52) : measured;
  const {walk, run} = WILDS_FOOT_PACE;
  const mix = !running ? 0 : padMs > 0 ? Math.max(0, Math.min(1, (step - walk.step) / (run.step - walk.step))) : 1;
  const sprint = running && padMs > 0 ? Math.max(0, Math.min(1, (step - run.step) / (WILDS_PAD_SPRINT_STEP - run.step))) : 0;
  state.runMix = mix + sprint * .42;
  // A complete cycle is two steps. Let the legs cover more ground as
  // pace rises while keeping the existing discrete input timing.
  state.cycle = padMs > 0
    ? walk.cycle + (2.16 - walk.cycle) * mix + (4.52 - 2.16) * sprint
    : running ? run.cycle : walk.cycle;
  state.pending = remaining + distance / state.cycle;
  // A 30 Hz display alternates 33 ms and 67 ms intervals for a held
  // 45 ms control. Give successive steps room for either frame spacing.
  state.duration = interval > 0 && interval <= 100 ? Math.max(67, interval) : WILDS_MOVEMENT_REPEAT_MS;
  if (padMs > 0) state.duration = Math.min(50, Math.max(24, padMs * 1.5));
  state.phaseMs = state.duration;
  // Keep a fixed, short interpolation tail on a held analog run. If one
  // display interval is long, show the surplus accepted travel immediately
  // instead of stretching the next stride. The release envelope is separate.
  if (padMs > 0 && running) {
    state.phaseMs = 1000 / 60;
    const tail = distance / state.cycle * state.phaseMs / padMs;
    if (state.pending > tail) {
      state.phase = (state.phase + state.pending - tail) % 1;
      state.pending = tail;
    }
  }
  state.onset = interval > 100;
  state.at = now;
  state.step = step;
  state.running = running;
}

export function writeWildsExplorerGait(
  output: WildsExplorerGaitPose,
  state: ReturnType<typeof createWildsExplorerGait>,
  now: number
) {
  const elapsed = now - state.at;
  const progress = Math.min(1, Math.max(0, elapsed / state.phaseMs));
  const {walk, run} = WILDS_FOOT_PACE;
  const fullWeight = walk.fullWeight + (run.fullWeight - walk.fullWeight) * Math.min(1, state.runMix);
  const strength = Math.min(1, state.step / fullWeight) * Math.min(1, Math.max(0, (state.duration + PLANT_MS - elapsed) / PLANT_MS));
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
  return (running ? .283 : .35) * (.76 + .24 * load) + (running ? .018 * load * load : 0);
}

// Blend into a longer airborne reach. Through mid-stance, counter the
// root's forward speed so the loaded boot stays under its ground contact.
// The stride curve has slope .78 at the center of the step.
export function wildsLegReach(stride: number, gait: ReturnType<typeof createWildsExplorerGait>,
  running: boolean, scale: number) {
  // Let the walking heel reach farther without speeding up the loaded
  // ankle. Blend continuously through the first part of the jog.
  const walk = wildsStrideReach(gait.step, false);
  const mix = Math.min(1, gait.runMix / 1.42);
  const span = gait.runMix < 1
    ? walk + (wildsStrideReach(WILDS_FOOT_PACE.run.step, true) + .104 / 1.42 - walk) * gait.runMix
    : wildsStrideReach(gait.step, running) + .104 * mix;
  const rate = gait.cycle / (2 * Math.PI * scale * .78 * span);
  if (rate < 1) return span * stride * (rate + (1 - rate) * stride ** 4);
  // Keep the ground-speed slope across the contact window. Round off
  // the reach near release, where the leg has to stop extending.
  const square = stride * stride;
  return span * stride * rate / Math.sqrt(Math.sqrt(1 + (rate ** 4 - 1) * square * square));
}

// Preserve the wardrobe silhouette. Only the returning arm eases forward
// as it approaches the plumes. Layered wings have an extra inner row.
export function writeWildsWingClearance(shoulder: {position:{z:number};rotation:{x:number}}, layered: boolean) {
  const limit = layered ? .17 : .32;
  if (shoulder.position.z > 0) shoulder.position.z = 0;
  if (shoulder.rotation.x < 0) shoulder.rotation.x = limit * Math.tanh(shoulder.rotation.x / limit);
}

// A run spends part of each half-cycle unsupported. At full pace the
// planted interval covers about half a metre before the toe releases.
export function wildsFlightArc(sway: number, intensity: number) {
  if (intensity <= 0) return 0;
  const t = Math.max(0, 1 - (sway / (.38 + .51 * intensity)) ** 2);
  return t * t * intensity;
}

// Positive swing is the recovering leg. Fold the heel behind the hip
// before driving the knee forward, then unfold to meet the ground.
export function wildsRecoveryLift(swing: number, forward: number, intensity: number) {
  const free = Math.max(0, swing);
  return free * intensity * (.088 - .066 * forward + free * .026);
}

// The planted leg owns the ground stroke. Only after toe-off can the legs
// separate farther, with the trailing heel higher and farther behind the hip.
export function wildsAirborneReach(forward: number, flight: number) {
  return forward + flight * forward * (forward < 0 ? .34 : .18);
}
