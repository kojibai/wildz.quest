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
