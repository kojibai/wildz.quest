import { WILDS_FOOT_PACE } from "../src/features/play/wilds-movement";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createNearestWildsHome } from "../src/features/play/wilds-nearest-visible";
import { indexWildsPoints } from "../src/features/play/wilds-ordered-spatial-index";
import { createWildsTravelReadiness } from "../src/features/play/wilds-crew-policy";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { wildsTraversalProjectionDiagnostics } from "../src/features/play/wilds-traversal-capabilities";
import { emptyAdventureCondition } from "../src/features/play/adventure/card-condition";
import { createWildsExplorerGait, recordWildsExplorerStep, writeWildsExplorerGait } from "../src/features/play/wilds-explorer-gait";
import { writeWildsRollingFoot, WILDS_EXPLORER_SHIN, WILDS_EXPLORER_THIGH } from "../src/features/play/wilds-explorer-footing";

test("nearby prompts and the nearest home agree with full searches on borders, ties and empty terrain", () => {
  const locations = Array.from({length: 10000}, (_, i) => ({
    id: i, position: { x: (i % 100 - 50) * 32, z: (Math.floor(i / 100) - 50) * 32 }
  }));
  const home = createNearestWildsHome(locations);
  const near = indexWildsPoints(locations, item => item.position);
  for (const x of [-5000, -32, -16, -.1, 0, 6, 16, 16.01, 31.99, 32, 33, 10000]) {
    for (const z of [-16, 0, 15.999, 16, 31.99]) {
      const distance = (item: typeof locations[number]) => Math.hypot(item.position.x - x, item.position.z - z);
      const expected = locations.reduce((a, b) => distance(a) <= distance(b) ? a : b);
      assert.equal(home(x, z), expected);
      const inReach = (item: typeof expected) => distance(item) <= 6;
      assert.deepEqual(near({x, z}, 6).filter(inReach), locations.filter(inReach));
    }
  }
  assert.equal(createNearestWildsHome([])(0, 0), undefined);
  const replacement = {id: 1, position: {x: 0, z: 0}};
  assert.equal(createNearestWildsHome([replacement, ...locations])(0, 0), replacement);
});

test("travel readiness is lazy, tied to the exact card and refreshed with the condition snapshot", () => {
  const state = createOwnerBoundInitialPlayState("crew_lookup");
  const card = state.inventory[0]!;
  const before = wildsTraversalProjectionDiagnostics();
  const lookup = createWildsTravelReadiness(state.adventureConditions);
  assert.deepEqual(wildsTraversalProjectionDiagnostics(), before);
  assert.equal(lookup(card).ready, true);
  assert.equal(lookup(card), lookup(card));
  const altered = structuredClone(card);
  Object.assign(altered.manifest, { name: "altered" });
  assert.equal(lookup(altered).ready, false);
  const tired = createWildsTravelReadiness({[card.id]: {...emptyAdventureCondition(card.id), fatigue: 90}});
  assert.deepEqual(tired(card), {ready: false, canClimb: false});
});

test("walk and run preserve the exact pose across overlapping control ticks and phase wraps", () => {
  const gait = createWildsExplorerGait();
  const pose = {stride: 0, footPlant: 1, moving: false, weight: 0, sway: 0};
  recordWildsExplorerStep(gait, WILDS_FOOT_PACE.walk.step, 0);
  let now = 0;
  for (let i = 0; i < 200; i++) {
    now += i % 2 ? 66 : 33;
    writeWildsExplorerGait(pose, gait, now);
    const before = {...pose};
    recordWildsExplorerStep(gait, i < 100 ? WILDS_FOOT_PACE.walk.step : WILDS_FOOT_PACE.run.step, now, i >= 100);
    writeWildsExplorerGait(pose, gait, now);
    assert.ok(Math.abs(pose.stride - before.stride) < 1e-12);
    assert.ok(Math.abs(pose.sway - before.sway) < 1e-12);
  }
  recordWildsExplorerStep(gait, 5, now);
  writeWildsExplorerGait(pose, gait, now);
  assert.equal(pose.moving, false);
});

test("the boot rolls off the toe, passes level at mid-stance and lands on the heel", () => {
  for (const forward of [-.2, 0, .2]) {
    const thigh = {x: 0}, shin = {x: 0}, boot = {x: 0};
    writeWildsRollingFoot(thigh, shin, boot, .61, forward, 0, false);
    const pitch = thigh.x + shin.x + boot.x;
    assert.equal(Math.sign(pitch), Math.sign(forward));
    const drop = Math.cos(thigh.x) * WILDS_EXPLORER_THIGH + Math.cos(thigh.x + shin.x) * WILDS_EXPLORER_SHIN;
    assert.ok(drop <= .61 + 1e-12);
    assert.ok(Math.abs(Math.sin(thigh.x) * WILDS_EXPLORER_THIGH + Math.sin(thigh.x + shin.x) * WILDS_EXPLORER_SHIN - forward) < 1e-9);
  }
});
