export const WILDS_MOVEMENT_MODE_KEY = "receiz:wilds:movement-mode:v1";
export const WILDS_MOVEMENT_REPEAT_MS = 45;

export type WildsMovementMode = "walk" | "run";

export function normalizeWildsMovementMode(value: unknown): WildsMovementMode {
  return value === "run" ? "run" : "walk";
}

// Keep the authored ratio of travel per input to travel per full animation
// cycle. A .82 rig reaching .255 forward and back covers .418 m per
// walking footfall. Running also has a flight phase between contacts.
function footPace(cycle: number, authoredStep: number, authoredCycle: number) {
  const step = cycle * (authoredStep / authoredCycle);
  return {cycle, step, fullWeight: step * (.23 / authoredStep)};
}
export const WILDS_FOOT_PACE = {
  walk: footPace(.84, .42, 5.8),
  run: footPace(1.6, .525, 5.2)
} as const;

export function movementScale(mode: WildsMovementMode) {
  return mode === "run" ? 1.25 : 1;
}

export function dpadMovementIntent(vector: { x: number; z: number }, mode: WildsMovementMode) {
  return { type: "move-vector" as const, x: vector.x, z: vector.z, mode };
}

export function nextWildsMovementDeadline(previous: number | null, now: number) {
  // Carry display-frame rounding forward without replaying steps after a stall.
  return (previous !== null && now - previous < WILDS_MOVEMENT_REPEAT_MS ? previous : now) + WILDS_MOVEMENT_REPEAT_MS;
}

export function canStepOnJoystickTurn(
  previous: { x: number; z: number } | null,
  next: { x: number; z: number },
  deadline: number,
  now: number
) {
  // A turn can spend the pending step early. Until that step's original
  // window begins, another reversal must wait so rapid drags cannot add steps.
  if (!previous || deadline - now > WILDS_MOVEMENT_REPEAT_MS) return false;
  const magnitude = Math.hypot(next.x, next.z);
  return magnitude >= .08 && previous.x * next.x + previous.z * next.z
    < -.3 * Math.hypot(previous.x, previous.z) * magnitude;
}

export function cameraRelativeMovement(vector: { x: number; z: number }, cameraHeading: number) {
  const heading = Number.isFinite(cameraHeading) ? cameraHeading : 0;
  const cosine = Math.cos(heading);
  const sine = Math.sin(heading);
  return {
    x: vector.x * cosine + vector.z * sine,
    z: -vector.x * sine + vector.z * cosine
  };
}
