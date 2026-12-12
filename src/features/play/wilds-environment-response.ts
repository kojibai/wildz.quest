import type { WildsPresenceMotion } from "./wilds-presence-motion";
import { createWildsKaiWeatherSample } from "./wilds-kai-wind";

const emptyRing = () => ({ x: 0, z: 0, atMs: -Infinity, impulse: 0 });

/** Transient render inputs. The scene has one weather sample and one local
 * explorer, regardless of how many other players or animals are in view. */
export function createWildsEnvironmentResponse() {
  return {
    weather: createWildsKaiWeatherSample(),
    contactSequence: -1, contactAt: -Infinity, nowMs: 0,
    newestRing: emptyRing(), olderRing: emptyRing(),
    rain: 0, actorY: 0, disturbance: 0, swimming: false,
    wake: 0, directionX: 0, directionZ: -1
  };
}
export type WildsEnvironmentResponse = ReturnType<typeof createWildsEnvironmentResponse>;

export function writeWildsExplorerDisturbance(
  field: WildsEnvironmentResponse, worldY: number, swimDepth: number | undefined,
  heading: number, effort: number, motion: number
) {
  field.actorY = worldY;
  field.swimming = swimDepth !== undefined;
  field.disturbance = Math.min(1, Math.max(0, effort)) * motion;
  // Fade the surface disturbance as a diver leaves the upper water column.
  field.wake = swimDepth === undefined ? 0 : Math.max(0, 1 - Math.abs(swimDepth) / .85)
    * (field.disturbance * .86 + .14 * motion);
  if (field.wake > 0) {
    field.directionX = -Math.sin(heading);
    field.directionZ = -Math.cos(heading);
  }
}

/** Smoothly weight a member's response, keeping the paths, time and
 * encounter positions unchanged. No proximity scans outside the two draws. */
export function wildsAmbientResponse(
  field: WildsEnvironmentResponse, aquatic: boolean, dx: number, y: number, dz: number
) {
  if (!field.disturbance || aquatic !== field.swimming) return 0;
  const dy = y - field.actorY - (aquatic ? .45 : 1.2);
  const proximity = 1 - (dx * dx + dz * dz + dy * dy) / (aquatic ? 6.25 : 30.25);
  return proximity > 0 ? field.disturbance * proximity * proximity : 0;
}

/** Fixed two-contact trail on water. Read the actual collision and surface
 * contact already used for sound, including a landing or a crouched step.
 * Each centre stays in world space as the swimmer and terrain patch move. */
export function writeWildsWaterContacts(field: WildsEnvironmentResponse, contact: WildsPresenceMotion["contact"], nowMs: number, motion: number) {
  field.nowMs = nowMs;
  if (motion <= 0 || contact.spaceId !== "wildz.space.outer.v1") {
    field.newestRing.impulse = field.olderRing.impulse = 0;
    return;
  }
  if (nowMs - field.newestRing.atMs >= 1050) field.newestRing.impulse = 0;
  if (nowMs - field.olderRing.atMs >= 1050) field.olderRing.impulse = 0;
  if (field.contactSequence === contact.sequence && field.contactAt === contact.atMs) return;
  field.contactSequence = contact.sequence;
  field.contactAt = contact.atMs;
  if (contact.surface !== "shallow-water" || nowMs < contact.atMs || nowMs - contact.atMs > 160) return;
  const next = field.olderRing;
  field.olderRing = field.newestRing;
  field.newestRing = next;
  next.x = contact.x;
  next.z = contact.z;
  next.atMs = contact.atMs;
  next.impulse = motion * (contact.landing ? 1 : Math.min(.78, contact.reach * .10));
}

/** A splash reaches nearby schools in a widening wave. The wave is centred
 * on the point of impact, so continuing to run cannot drag fish along. */
export function wildsSplashResponse(field: WildsEnvironmentResponse, x: number, y: number, z: number,
  waterline: number, ring = field.newestRing) {
  const age = (field.nowMs - ring.atMs) * .001;
  if (!field.nowMs || !ring.impulse || age < 0 || age >= 1.05) return 0;
  const depth = Math.max(0, waterline - y);
  const distanceSquared = (x-ring.x)**2 + (z-ring.z)**2 + depth*depth;
  if (distanceSquared >= 12.25) return 0;
  const arrival = age - Math.sqrt(distanceSquared) * .14;
  if (arrival <= 0) return 0;
  const weight = Math.min(1, arrival / .12, (1.05 - age) / .52);
  return weight * weight * (3 - 2 * weight) * ring.impulse * (1 - distanceSquared / 12.25);
}
