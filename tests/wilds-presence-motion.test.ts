import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceWildsPresenceStride, createWildsPresenceMotion, recordWildsPresenceContact, recordWildsWaterEntry,
  wildsFaunaHearsContact, wildsFaunaSeesActor, wildsFaunaSeesExplorer, writeWildsFaunaAttention
} from "../src/features/play/wilds-presence-motion";
import { projectWildsFaunaMotion } from "../src/features/play/wilds-fauna-motion";
import { wildsContactSound, type WildsEmbodiedSound } from "../src/features/play/wilds-embodied-audio";
import { buildWildsObstacleIndex, type WildsTerrainObstacle } from "../src/features/play/wilds-terrain-obstacles";

test("accepted horizontal strides emit spaced contacts and ignore relocation and airborne travel", () => {
  const { step } = createWildsPresenceMotion();
  assert.equal(advanceWildsPresenceStride(step, { x: 0, y: 0, z: 0 }, "woods", true, false, false), false);
  assert.equal(advanceWildsPresenceStride(step, { x: .4, y: 0, z: 0 }, "woods", true, false, false), false);
  assert.equal(advanceWildsPresenceStride(step, { x: .8, y: 0, z: 0 }, "woods", true, false, false), true);
  assert.equal(advanceWildsPresenceStride(step, { x: 20, y: 0, z: 0 }, "woods", true, false, false), false);
  assert.equal(advanceWildsPresenceStride(step, { x: 21, y: 1, z: 0 }, "woods", false, false, false), false);
  assert.equal(advanceWildsPresenceStride(step, { x: 22, y: 0, z: 0 }, "shore", true, false, false), false);
});

test("wildlife can spot a low companion and glances before it pivots", () => {
  const animal = { x: 0, y: 0, z: 0 };
  const companion = { x: 1, y: 0, z: 2 };
  assert.equal(wildsFaunaSeesActor(animal, 0, companion, .48, 4.4), true);
  assert.equal(wildsFaunaSeesActor(animal, Math.PI, companion, .48, 4.4), false);
  const { pose } = projectWildsFaunaMotion("turning-goat", "meadow-goat", 0, 0);
  const early = { ...pose };
  assert.equal(writeWildsFaunaAttention(early, companion, animal, 0, 65, 1300, false), 0);
  assert.ok(early.headYaw > pose.headYaw);
  const turn = writeWildsFaunaAttention({ ...pose }, companion, animal, 0, 360, 1000, false);
  const settling = writeWildsFaunaAttention({ ...pose }, companion, animal, 0, 1320, 130, false);
  assert.ok(turn > settling && settling > 0);
  assert.equal(writeWildsFaunaAttention({ ...pose }, companion, animal, 0, 360, 1000, true), 0);
});

test("the same shallow-water contact produces local sound and a readable, bounded wildlife response", () => {
  const { contact } = createWildsPresenceMotion();
  const explorer = { x: 0, y: 0, z: 0 }, goat = { x: 5, y: 0, z: 0 };
  recordWildsPresenceContact(contact, explorer, "shore", 100, "shallow-water", false, true, false);
  assert.equal(wildsFaunaHearsContact(contact, goat, "meadow-goat", "shore", 110), false);
  recordWildsPresenceContact(contact, explorer, "shore", 120, "shallow-water", true, true, false);
  assert.equal(wildsFaunaHearsContact(contact, goat, "meadow-goat", "shore", 130), true);
  assert.equal(wildsFaunaHearsContact(contact, goat, "meadow-goat", "other", 130), false);
  assert.equal(wildsFaunaHearsContact(contact, goat, "meadow-goat", "shore", 450), false);
  const { pose } = projectWildsFaunaMotion("goat", "meadow-goat", 100_000, 1);
  const priorYaw = pose.headYaw;
  writeWildsFaunaAttention(pose, explorer, goat, 0, 450, 1_000, false);
  assert.ok(pose.headYaw < priorYaw);
  assert.equal(pose.forage, 0);
  const splash = wildsContactSound(contact.surface, contact.sequence, contact.landing, true, false);
  const quietStep = wildsContactSound(contact.surface, contact.sequence, false, true, false);
  assert.match(splash?.assetId ?? "", /^step-water-/);
  assert.ok(splash!.gain > quietStep!.gain);
});

test("crouching reduces visual exposure and solid cover interrupts the animal's sight line", () => {
  const goat = { x: 0, y: 0, z: 0 }, explorer = { x: 0, y: 0, z: 4 };
  const rock: WildsTerrainObstacle = { id: "rock", kind: "rock", material: "solid", position: { x: 0, y: 0, z: 2 },
    radius: .8, shape: { kind: "cylinder", radius: .8, height: 1.4 }, visualScale: 1 };
  assert.equal(wildsFaunaSeesExplorer(goat, 0, explorer, false), true);
  assert.equal(wildsFaunaSeesExplorer(goat, 0, explorer, true), false);
  assert.equal(wildsFaunaSeesExplorer(goat, Math.PI, explorer, false), false);
  assert.equal(wildsFaunaSeesExplorer(goat, 0, explorer, false, buildWildsObstacleIndex([rock])), false);
});

test("water entry shares one anchored contact with the ripple and scales the splash with impact speed", () => {
  const motion = createWildsPresenceMotion();
  const sounds: WildsEmbodiedSound[] = [];
  const play = (sound: WildsEmbodiedSound) => sounds.push(sound);
  const point = { x: 4, z: -7 };
  for (const water of [NaN, -1, 0, .01]) recordWildsWaterEntry(motion, point, "pool", 10, 0, water, 8, play);
  recordWildsWaterEntry(motion, point, "pool", 20, 0, 2, 0, play);
  assert.equal(motion.contact.sequence, 0);
  assert.equal(sounds.length, 0);
  recordWildsWaterEntry(motion, point, "pool", 100, 0, 2, 3, play);
  assert.equal(sounds.length, 1);
  recordWildsWaterEntry(motion, point, "pool", 200, -6, 2, 17, play);
  point.x += 12;
  assert.equal(motion.contact.sequence, 2);
  assert.equal(motion.contact.surface, "shallow-water");
  assert.equal(motion.contact.landing, true);
  assert.equal(motion.contact.atMs, motion.landing.atMs);
  assert.deepEqual(motion.landing, { x: 4, z: -7, y: 2, atMs: 200, speed: 17, spaceId: "pool", surface: "water" });
  assert.equal(sounds.length, 3);
  assert.ok(sounds[1]!.gain > sounds[0]!.gain && sounds[1]!.playbackRate < sounds[0]!.playbackRate);
  assert.equal(sounds[1]!.priority, "splash");
  assert.ok(sounds.every(sound => sound.group === "effects" && sound.gain <= .35));
});
