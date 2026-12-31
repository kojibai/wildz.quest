export const WILDS_EXPLORER_HIP_HALF_WIDTH = .12;
// Joint and cloth share the pelvis origin. The extra thigh length
// offsets the raised pivot, keeping the standing ankle at the same height.
export const WILDS_EXPLORER_HIP_Y = 0;
export const WILDS_EXPLORER_THIGH = .38;
export const WILDS_EXPLORER_SHIN = .34;
export const WILDS_EXPLORER_BOOT_SOLE = .61 * .07;

// The bottom two rings share a real tread from heel to ball. Keep the
// ankle pivot and upper intact. The outer ring still bevels into the toe.
export function wildsBootHeight(y: number) {
  return y < 0 ? Math.max(-.61, y * .9) : y * .65;
}
const bevelDepth = -.07 * wildsBootHeight(-Math.cos(3 * Math.PI / 8));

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
  drop: number, forward: number, swing: number, running: boolean, rollWeight = 1
) {
  const travel = Math.min(1, Math.max(-1, forward / (running ? .22 : .2)));
  // A staggered stance still has forward reach after stopping. The ankle
  // finishes its roll while the feet stay where the last stride landed.
  const roll = rollWeight * (travel * travel * (travel > 0 ? .14 : -.24) - .14 * Math.max(0, swing));
  // Project the curved sole onto the contact plane. During a roll the
  // load moves between the lower latitude rings of wildsExplorerBootGeometry.
  // A fixed pivot at the toe or heel leaves daylight beneath the boot.
  const sin = Math.sin(roll), cos = Math.cos(roll);
  const along = .17 * Math.abs(sin);
  const lift = Math.max(0, Math.max(
    WILDS_EXPLORER_BOOT_SOLE * cos + along * Math.SQRT1_2,
    bevelDepth * cos + along * .92387953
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

type Ground = (x: number, z: number) => number;
export type WildsFootSurface = (x: number, z: number, visibleLoam?: Ground, floor?: number) => number;

/** A descending boot can hit the uphill face before the body reaches the
 * landing height. Use only the clearance already supplied by traversal. */
export function wildsLandingApproach(velocity: number | undefined, offset: number) {
  return velocity !== undefined && velocity < 0 && offset >= 0 && offset <= .25;
}

/** Positive correction extends the leg, negative correction bends the knee.
 * A cliff limits extension. The same limit on flexion buried the uphill
 * boot as the pelvis settled to reach its downhill partner. */
export function wildsAnkleCorrection(gap: number, compression: number, scale: number,
  lift: number, target: number, descending: boolean) {
  const delta = (gap + compression) / scale - lift;
  return Math.max(Math.min(0, .22 - target), -.26, Math.min(descending ? 0 : .11, delta));
}

// Use actual vertices of the 12 x 8 boot, including the flattened sole,
// tapered heel and widened toe. Bake the mesh's scale and offset once.
// Both ankles can stand on flat dirt while the outside of a boot
// crosses a rock edge. Always test the full lower half of each shoe.
const sole = [0, -WILDS_EXPLORER_BOOT_SOLE, -.055];
for (const ring of [1, 2, 3, 4]) {
  const radius = Math.sin(ring * Math.PI / 8);
  const y = .07 * wildsBootHeight(-Math.cos(ring * Math.PI / 8));
  for (let i = 0; i < 12; i++) {
    const z = radius * Math.sin(i * Math.PI / 6);
    sole.push(-.09 * radius * Math.cos(i * Math.PI / 6) * (1 - .12*z), y, .17*z - .055);
  }
}

/** Signed offset from the posed sole to its support in world metres.
 * Use the displayed rig, including pelvis yaw and weight shift. Only the
 * local body's pose consumes this result. A missing surface is not ground. */
export function wildsSoleGap(
  m: ArrayLike<number>, x: number, z: number, floor: number,
  surface: WildsFootSurface | undefined, loam?: Ground
) {
  let gap = Infinity;
  // A separate level support uses the admitted scene floor directly.
  // Do not project an elevated boot down to the terrain under the deck.
  if (!surface) {
    for (let i = 0; i < sole.length; i += 3) {
      gap = Math.min(gap, m[13] + m[1]*sole[i] + m[5]*sole[i+1] + m[9]*sole[i+2]);
    }
    return gap;
  }
  const ox = x + m[12], oy = floor + m[13], oz = z + m[14];
  for (let i = 0; i < sole.length; i += 3) {
    const a = sole[i], b = sole[i+1], c = sole[i+2];
    const height = surface(ox + m[0]*a + m[4]*b + m[8]*c, oz + m[2]*a + m[6]*b + m[10]*c, loam, floor);
    if (Number.isFinite(height)) gap = Math.min(gap, oy + m[1]*a + m[5]*b + m[9]*c - height);
  }
  return gap;
}

/** A single shoe can catch the side of a ridge on otherwise level ground.
 * Narrow the stance on that side only. The caller verifies that the
 * candidate stance actually improves support before moving the knee. */
export function wildsSeamTilt(left: number, right: number, grade: number, bank: number, sway: number) {
  const deep = Math.min(left, right);
  if (deep >= -.008 || Math.max(left, right) < -.008) return 0;
  const side = left < right ? 1 : -1;
  const planted = Math.max(0, 1 - Math.abs(sway) * 2);
  // A mild front-to-back slope can coexist with a sharp edge to one
  // side. Keep full placement up to 20% grade, then yield to hill banking.
  const level = Math.min(1, Math.max(0, 3 - Math.max(Math.abs(grade), Math.abs(bank)) * 10));
  // At most four degrees of hip adduction. The feet stay separated.
  return side * Math.min(.07, (-deep - .008) * 3.4) * planted * level;
}

/** A stance is local to one displayed site. Keep the support ankle on its
 * contact point until toe-off, a turn or a step past its usable reach.
 * Accelerated travel can cross a whole leg span in one accepted move. */
export function createWildsStance() {
  return { side: 0, x: 0, z: 0, heading: 0, floor: 0, left: 0, right: 0 };
}

export function writeWildsStance(stance: ReturnType<typeof createWildsStance>,
  x: number, z: number, floor: number, heading: number, scale: number,
  reach: number, sway: number, enabled: boolean) {
  stance.left = -reach;
  stance.right = reach;
  const side = enabled && Math.abs(sway) > .12 ? (sway > 0 ? -1 : 1) : 0;
  if (!side) { stance.side = 0; return; }
  const sin = Math.sin(heading), cos = Math.cos(heading);
  const dx = stance.x - x, dz = stance.z - z;
  const forward = -(dx * sin + dz * cos) / scale;
  const drift = forward - side * reach;
  const across = side * WILDS_EXPLORER_HIP_HALF_WIDTH;
  if (stance.side !== side || Math.abs(drift) > .105 || Math.abs(forward) > .30 ||
    Math.abs((dx * cos - dz * sin) / scale - across) > .024 ||
    Math.abs(floor - stance.floor) > .055 || Math.abs(heading - stance.heading) > .12) {
    stance.side = side;
    stance.x = x + scale * (across*cos - side*reach*sin);
    stance.z = z - scale * (across*sin + side*reach*cos);
    stance.heading = heading;
    stance.floor = floor;
    return;
  }
  const lock = Math.min(1, (Math.abs(sway) - .12) * 4, (.105 - Math.abs(drift)) * 25);
  if (side < 0) stance.left += drift * lock;
  else stance.right += drift * lock;
}
