export const WILDS_EXPLORER_HIP_HALF_WIDTH = .12;
export const WILDS_EXPLORER_THIGH = .32;
export const WILDS_EXPLORER_SHIN = .34;
export const WILDS_EXPLORER_BOOT_SOLE = .61 * .07;

/** Bend the knee toward the toe while keeping the boot level. */
export function writeWildsExplorerFoot(
  thigh: { x: number },
  shin: { x: number },
  boot: { x: number },
  drop: number,
  forward: number
) {
  const upper = WILDS_EXPLORER_THIGH;
  const lower = WILDS_EXPLORER_SHIN;
  const length = Math.min(upper + lower - .001, Math.max(.08, Math.hypot(drop, forward)));
  const bend = Math.acos((length * length - upper * upper - lower * lower) / (2 * upper * lower));
  const hipAngle = Math.atan2(forward, drop) + Math.atan2(lower * Math.sin(bend), upper + lower * Math.cos(bend));
  thigh.x = hipAngle;
  shin.x = -bend;
  boot.x = bend - hipAngle;
}

/** Heel contact at the front, flat mid-stance, then roll over the toe.
 * Raise the ankle by the pivot's arc before solving the existing leg chain.
 * Boot mesh spans -.055 +/- .17 along local Z, with the sole below the ankle. */
export function writeWildsRollingFoot(
  thigh: { x: number }, shin: { x: number }, boot: { x: number },
  drop: number, forward: number, swing: number, running: boolean
) {
  const travel = Math.min(1, Math.max(-1, forward / (running ? .22 : .2)));
  const roll = travel * travel * (travel > 0 ? .14 : -.24) - .14 * Math.max(0, swing);
  // Project the curved sole onto the contact plane. During a roll the
  // load moves between the lower latitude rings of wildsExplorerBootGeometry.
  // A fixed pivot at the toe or heel leaves daylight beneath the boot.
  const sin = Math.sin(roll), cos = Math.cos(roll);
  const along = .17 * Math.abs(sin);
  const lift = Math.max(0, Math.max(
    WILDS_EXPLORER_BOOT_SOLE * cos,
    .0455 * .92387953 * cos + along * .38268343,
    (.0455 * cos + along) * Math.SQRT1_2,
    .0455 * .38268343 * cos + along * .92387953
  ) - .055 * sin - WILDS_EXPLORER_BOOT_SOLE);
  writeWildsExplorerFoot(thigh, shin, boot, drop - lift, forward);
  boot.x += roll;
}

/** Ankle position on the local contact plane. Hold the downhill extension
 * within the existing leg span, with a little bend remaining for impact. */
export function wildsSlopingAnkleDrop(drop: number, forward: number, grade: number) {
  if (!grade || !forward) return drop;
  const limit = WILDS_EXPLORER_THIGH + WILDS_EXPLORER_SHIN - .001;
  const extension = Math.sqrt(Math.max(0, limit * limit - forward * forward));
  const offset = Math.max(-.055, Math.min(.085, grade * forward));
  return Math.min(extension, drop - offset);
}

/** Tilt the leg back beneath a shifting pelvis. The boot counter-rotates
 * independently, leaving the head, view and collision frame untouched. */
export function wildsPlantedLegTilt(shift: number, roll: number, drop: number, swing: number) {
  return (-roll - Math.atan2(shift, Math.max(.28, drop))) * (1 - Math.max(0, swing) * .72);
}

type StopPose = {
  active: boolean; elapsed: number; lead: number; impulse: number;
  stagger: number; lift: number; sink: number;
};

/**
 * On release, tip over the leading boot and let the rear boot take a short
 * settling step. Hold a small stagger rather than sliding both soles back to
 * centre. Only animation consumes this state, never travel or the camera.
 */
export function writeWildsStopPose(
  pose: StopPose, dt: number, walking: boolean, moving: boolean,
  stride: number, sway: number, drive: number, running: boolean
) {
  if (!walking) {
    pose.active = false;
    pose.stagger = pose.lift = pose.sink = pose.impulse = 0;
    return;
  }
  if (moving) {
    pose.active = true;
    pose.elapsed = 0;
    pose.impulse = drive;
    // When the legs cross, the boot currently bearing weight stays forward.
    pose.lead = Math.abs(stride) > .12 ? stride : (sway > 0 ? -.12 : .12);
    pose.stagger *= Math.exp(-dt * 37);
    if (Math.abs(pose.stagger) < .0001) pose.stagger = 0;
    pose.lift = pose.sink = 0;
    return;
  }
  if (!pose.active) return;
  const t = pose.elapsed = Math.min(1, pose.elapsed + dt / (running ? .24 : .19));
  // Follow the same rate as the previous swinging stride's decay.
  const weight = 1 - Math.exp(-24 * t * (running ? .24 : .19));
  pose.stagger = Math.sign(pose.lead) * Math.min(.105, .032 + .09 * Math.abs(pose.lead)) * pose.impulse * weight;
  const arc = 4 * t * (1 - t) * pose.impulse;
  pose.lift = arc * (running ? .047 : .032) * Math.min(1, 3 * Math.abs(pose.lead));
  pose.sink = arc * (1 - t) * (running ? .047 : .027);
  if (t === 1) pose.active = false;
}

/** Lower the pelvis only by the amount needed for the more extended ankle.
 * The other knee absorbs the shift. Do not lengthen the leg or move the
 * player's physical root, camera or collision surface. */
export function wildsPelvisDrop(left: number, right: number, reach: number) {
  const length = WILDS_EXPLORER_THIGH + WILDS_EXPLORER_SHIN - .001;
  const available = Math.sqrt(Math.max(0, length * length - reach * reach));
  return Math.max(0, Math.max(left, right) - available);
}
