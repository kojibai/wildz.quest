export type WildsLandingContact = {
  atMs: number;
  spaceId: string;
  x: number;
  y: number;
  z: number;
  speed: number;
  surface: "ground" | "water";
};

export function createWildsLandingContact(spaceId = ""): WildsLandingContact {
  return { atMs: -Infinity, spaceId, x: 0, y: 0, z: 0, speed: 0, surface: "ground" };
}

export function recordWildsLandingContact(
  contact: WildsLandingContact, nowMs: number, spaceId: string, point: Readonly<{ x: number; z: number }>,
  priorJumpVelocity: number, layer: "ground" | "water" | "air", floorY: number, waterY: number
) {
  if (layer === "air" || priorJumpVelocity >= 0) return;
  contact.atMs = nowMs;
  contact.spaceId = spaceId;
  contact.x = point.x;
  contact.z = point.z;
  contact.y = Number.isFinite(waterY) && waterY > floorY + .025 ? waterY : floorY;
  contact.surface = contact.y > floorY ? "water" : "ground";
  contact.speed = -priorJumpVelocity;
}

export function wildsSplashStrength(speed: number) {
  return Math.min(1, Math.max(0, speed / 12));
}

export function wildsLandingCompression(contact: WildsLandingContact, nowMs: number) {
  const age = nowMs - contact.atMs;
  if (age < 0 || age >= 260) return 0;
  const recover = 1 - age / 260;
  return Math.min(1, contact.speed / 6) * recover * recover;
}

export const WILDS_QUARRY_STRIKE_MS = 400;
export const WILDS_QUARRY_WINDUP_MS = 120;

export function wildsQuarryStrikeIndex(elapsedMs: number) {
  return Math.floor((elapsedMs - WILDS_QUARRY_WINDUP_MS) / WILDS_QUARRY_STRIKE_MS);
}

/** A short compression and recovery shared by the working creature and rock. */
export function wildsQuarryContactPulse(elapsedMs: number) {
  const sinceFirst = elapsedMs - WILDS_QUARRY_WINDUP_MS;
  if (sinceFirst < 0) return 0;
  const recovery = Math.max(0, 1 - (sinceFirst % WILDS_QUARRY_STRIKE_MS) / 200);
  return recovery * recovery;
}
