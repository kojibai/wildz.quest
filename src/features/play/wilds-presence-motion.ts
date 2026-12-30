import { createWildsLandingContact, recordWildsLandingContact, wildsSplashStrength } from "./wilds-contact-motion";
import type { WildsEmbodiedSound } from "./wilds-embodied-audio";
import type { WildsAnimalSpecies } from "./wilds-animal-ecology";
import type { WildsFootSurface } from "./wilds-embodied-audio";
import type { WildsFaunaLifePose } from "./wilds-fauna-motion";
import { wildsTerrainObstacleRayDistance } from "./wilds-terrain-obstacle-ray";
import { queryWildsObstacles, type WildsObstacleIndex, type WildsTerrainObstacle } from "./wilds-terrain-obstacles";

type Point = { x: number; y: number; z: number };
type Contact = Point & { atMs: number; sequence: number; spaceId: string; reach: number; surface: WildsFootSurface; landing: boolean };
const CONTACT_REACH: Record<WildsFootSurface, number> = {
  grass: 3.5, soil: 4, sand: 3, trail: 4.5, rock: 5.5, "mountain-rock": 5.5,
  wood: 6, "shallow-water": 8, "deep-water": 5
};
const HEARING: Record<WildsAnimalSpecies, number> = { hare: 1.2, "ground-bird": 1, "meadow-goat": .8 };
export const WILDS_CROUCH_SPEED = .46;
export const WILDS_CROUCH_EYE_DROP = .36;

export function createWildsPresenceMotion() {
  return {
    landing: createWildsLandingContact(),
    steeringRef: { current: false },
    flightStickStep: false,
    padMs: 0,
    crouched: false,
    slide: 0,
    contact: { x: 0, y: 0, z: 0, atMs: -Infinity, sequence: 0, spaceId: "", reach: 0, surface: "grass", landing: false } as Contact,
    attention: { animalId: "", startedAt: -Infinity, species: undefined as WildsAnimalSpecies | undefined, x: 0, y: 0, z: 0, atMs: -Infinity, spaceId: "" },
    companion: { x: 0, y: 0, z: 0, atMs: -Infinity, spaceId: "" },
    faunaBodies: [] as readonly WildsTerrainObstacle[],
    step: { x: NaN, z: NaN, spaceId: "", distance: 0 }
  };
}
export type WildsPresenceMotion = ReturnType<typeof createWildsPresenceMotion>;

/** Keep one sight line across repeated contacts. When a footfall alerts a
 * group, prefer the nearest animal, independent of resident draw order. */
export function noticeWildsAnimal(
  sight: WildsPresenceMotion["attention"], animalId: string, species: WildsAnimalSpecies,
  point: Point, origin: Point, spaceId: string, now: number
) {
  const age = now - sight.atMs;
  const current = sight.spaceId === spaceId && age >= 0 && age < 1450;
  if (current && sight.animalId !== animalId) {
    // Finish a glance before switching subjects. Only compare simultaneous
    // candidates when acquiring a new subject, never mid-glance.
    if (now !== sight.startedAt) return;
    const distance = (point.x - origin.x) ** 2 + (point.z - origin.z) ** 2;
    const prior = (sight.x - origin.x) ** 2 + (sight.z - origin.z) ** 2;
    if (distance > prior || (distance === prior && animalId > sight.animalId)) return;
  }
  if (!current || sight.animalId !== animalId) sight.startedAt = now;
  sight.animalId = animalId;
  sight.x = point.x; sight.y = point.y; sight.z = point.z;
  sight.species = species;
  sight.atMs = now;
  sight.spaceId = spaceId;
}

export function advanceWildsPresenceStride(step: WildsPresenceMotion["step"], position: Point, spaceId: string, grounded: boolean, crouched: boolean, running: boolean) {
  const moved = Math.hypot(position.x - step.x, position.z - step.z);
  if (spaceId !== step.spaceId || !grounded || !Number.isFinite(moved) || moved > 2.2) step.distance = 0;
  else step.distance += moved;
  step.x = position.x;
  step.z = position.z;
  step.spaceId = spaceId;
  if (step.distance < (crouched ? .53 : running ? 1.05 : .72)) return false;
  step.distance = 0;
  return true;
}

export function recordWildsPresenceContact(contact: Contact, point: Point, spaceId: string, atMs: number,
  surface: WildsFootSurface, landing: boolean, crouched: boolean, running: boolean) {
  contact.x = point.x;
  contact.y = point.y;
  contact.z = point.z;
  contact.atMs = atMs;
  contact.sequence++;
  contact.spaceId = spaceId;
  contact.surface = surface;
  contact.landing = landing;
  contact.reach = CONTACT_REACH[surface] * (landing ? 1.25 : crouched ? .31 : running ? 1.12 : .72);
}

// A resolved flight drop and a ballistic fall share the same contact, water
// response and effects bus. No asset lookup or asynchronous work on impact.
export function recordWildsWaterEntry(
  motion: WildsPresenceMotion, point: Readonly<{ x: number; z: number }>, spaceId: string,
  nowMs: number, floorY: number, waterY: number, speed: number, play?: (sound: WildsEmbodiedSound) => void
) {
  if (!(speed > 0 && waterY > floorY + .025) || !Number.isFinite(waterY)) return;
  recordWildsLandingContact(motion.landing, nowMs, spaceId, point, -speed, "water", floorY, waterY);
  recordWildsPresenceContact(motion.contact, motion.landing, spaceId, nowMs, "shallow-water", true, false, false);
  const strength = wildsSplashStrength(speed);
  play?.({ assetId: "swim-water-1", group: "effects", gain: .15 + strength * .19,
    pan: 0, playbackRate: 1.12 - strength * .32, priority: "splash" });
  if (strength > .4) play?.({ assetId: "step-water-1", group: "effects", gain: .16 * strength,
    pan: 0, playbackRate: 1.12 });
}

export function wildsFaunaHearsContact(contact: Contact, point: Point, species: WildsAnimalSpecies, spaceId: string, nowMs: number) {
  if (contact.spaceId !== spaceId || nowMs < contact.atMs || nowMs - contact.atMs > 320) return false;
  const reach = contact.reach * HEARING[species];
  return (point.x - contact.x) ** 2 + (point.y - contact.y) ** 2 + (point.z - contact.z) ** 2 <= reach ** 2;
}

export function wildsPresenceAngle(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function wildsFaunaSeesExplorer(animal: Point, heading: number, explorer: Point, crouched: boolean,
  cover?: WildsObstacleIndex) {
  return wildsFaunaSeesActor(animal, heading, explorer, crouched ? .86 : 1.35, crouched ? 2.5 : 5.5, cover);
}

export function wildsFaunaSeesActor(animal: Point, heading: number, actor: Point, height: number, range: number,
  cover?: WildsObstacleIndex) {
  const x = actor.x - animal.x, z = actor.z - animal.z;
  const y = actor.y + height - (animal.y + .55);
  const distance = Math.hypot(x, y, z);
  if (distance < .05 || distance > range) return false;
  if ((Math.sin(heading) * x + Math.cos(heading) * z) < distance * .34) return false;
  if (!cover) return true;
  const origin = { x: animal.x, y: animal.y + .55, z: animal.z };
  const direction = { x: x / distance, y: y / distance, z: z / distance };
  const obstacles = queryWildsObstacles(cover, { minX: animal.x, maxX: actor.x, minZ: animal.z, maxZ: actor.z });
  for (const obstacle of obstacles) {
    if (obstacle.material === "soft" || obstacle.kind === "aerial-hazard") continue;
    const hit = wildsTerrainObstacleRayDistance(origin, direction, obstacle, distance);
    if (hit !== null && hit < distance - .04) return false;
  }
  return true;
}

/** Weight follows the gaze at rest while the animal keeps its habitat path. */
export type WildsFaunaAttentionPose = { -readonly [Key in keyof WildsFaunaLifePose]: WildsFaunaLifePose[Key] };

export function writeWildsFaunaAttention(pose: WildsFaunaAttentionPose, contact: Point, animal: Point,
  heading: number, ageMs: number, remainingMs: number, reducedMotion: boolean, quietMs = 0) {
  const approach = Math.max(0, Math.min(1, ageMs / 120, remainingMs / 420));
  // A still, crouched visitor gradually becomes less interesting. A fresh
  // sound or a change of posture breaks the calm without changing the route.
  const calm = Math.max(0, Math.min(1, (quietMs - 550) / 950));
  const strength = approach * approach * (3 - 2 * approach) * (1 - .76 * calm * calm * (3 - 2 * calm));
  const yaw = wildsPresenceAngle(heading, Math.atan2(contact.x - animal.x, contact.z - animal.z));
  const bodyYaw = reducedMotion ? 0 : Math.max(-.62, Math.min(.62, yaw)) * strength
    * Math.max(0, Math.min(1, (ageMs - 80) / 280)) * (1 - pose.locomotion);
  pose.headYaw += Math.max(-1.2, Math.min(1.2, yaw)) * strength - bodyYaw;
  pose.headPitch -= .16 * strength;
  pose.forage *= 1 - strength;
  pose.chew *= 1 - strength;
  pose.ear += (reducedMotion ? .18 : .24 + Math.sin(ageMs * .037) * .09) * strength;
  return bodyYaw;
}

export type WildsResidentVisit = { familiar?: boolean; away?: boolean; startedAt: number; seenAt: number; x: number; z: number };

/** One greeting per approach. A goat lifts its ears and nods, a bird
 * cocks its head twice. Keep the last actual sight line while fading. */
export function writeWildsResidentGreeting(
  pose: WildsFaunaAttentionPose, visit: WildsResidentVisit, animal: Point, heading: number,
  species: WildsAnimalSpecies, now: number, crouched: boolean
) {
  const elapsed = now - visit.startedAt;
  const duration = 1750 + 400 * pose.variant;
  const phase = elapsed / duration;
  const weight = Math.max(0, Math.min(1, elapsed / (visit.familiar ? 190 : 300), (duration - elapsed) / 610, (1000 - (now - visit.seenAt)) / 330));
  if (!weight) return;
  const interest = weight * weight * (3 - 2 * weight) * (1 - .5 * pose.locomotion);
  const toward = wildsPresenceAngle(heading, Math.atan2(visit.x - animal.x, visit.z - animal.z));
  const bird = species === "ground-bird";
  const nod = Math.sin(phase * Math.PI * (bird ? 4 : 2));
  pose.headYaw += interest * (Math.max(-.9, Math.min(.9, toward)) - pose.headYaw + (bird ? nod * .16 : 0));
  pose.headPitch += interest * ((crouched ? -.055 : -.19) - nod * (bird ? .065 : .13));
  pose.forage *= 1 - interest;
  pose.chew *= 1 - interest;
  pose.ear += interest * .23;
  pose.tail += interest * Math.sin(phase * Math.PI * 6) * (visit.familiar ? .21 : .11);
  if (crouched || visit.familiar) pose.blink = Math.max(pose.blink, interest * Math.max(0, 1 - Math.abs(phase - .48) * 10));
}
