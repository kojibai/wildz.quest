import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createWildsVerticalTraversalState,
  requestWildsDive,
  WILDS_GLIDE_CRUISE_CLEARANCE,
  WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE,
  WILDS_SWIM_SURFACE_CLEARANCE,
  writeWildsVerticalTraversalStep
} from "../src/features/play/wilds-vertical-traversal";
import { WILDS_PLAYER_BODY_HEIGHT } from "../src/features/play/wilds-player-body";

describe("Wildz bounded vertical traversal", () => {
  it("falls under gravity after stepping off a high dry edge without starting a jump", () => {
    const state = createWildsVerticalTraversalState();
    const input = { deltaSeconds: .05, intent: 0, layer: "ground", terrainElevation: 8, stamina: 100 } as const;
    writeWildsVerticalTraversalStep(state, input);
    writeWildsVerticalTraversalStep(state, { ...input, terrainElevation: 4, steppedOff: true });
    assert.equal(state.passiveFall, true);
    assert.equal(state.layer, "air");
    assert.ok(state.worldY < 8 && state.worldY > 7.9);
    for (let step = 0; step < 35; step++) writeWildsVerticalTraversalStep(state, { ...input, terrainElevation: 4 });
    assert.equal(state.worldY, 4);
    assert.equal(state.layer, "ground");
    assert.equal(state.passiveFall, undefined);
  });
  it("dives and rises only inside the exact water surface and seabed band", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      intent: 0,
      layer: "water",
      terrainElevation: -4,
      waterSurfaceY: 0,
      pressurePotential: 1,
      stamina: 100
    });
    const initialOffset = state.offset;
    for (let index = 0; index < 400; index += 1) {
      writeWildsVerticalTraversalStep(state, {
        deltaSeconds: .1,
        intent: -1,
        layer: "water",
        terrainElevation: -4,
        waterSurfaceY: 0,
        pressurePotential: 1,
        stamina: 100
      });
    }
    assert.ok(state.offset < initialOffset);
    assert.equal(state.offset, state.safeMin);
    assert.ok(state.offset > 0);

    for (let index = 0; index < 400; index += 1) {
      writeWildsVerticalTraversalStep(state, {
        deltaSeconds: .1,
        intent: 1,
        layer: "water",
        terrainElevation: -4,
        waterSurfaceY: 0,
        pressurePotential: 1,
        stamina: 100
      });
    }
    assert.equal(state.offset, state.safeMax);
    assert.ok(-4 + state.offset <= -WILDS_SWIM_SURFACE_CLEARANCE);
  });

  it("limits dive depth by pressure potential and recovers toward the surface without stamina", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      intent: 0,
      layer: "water",
      terrainElevation: -9,
      waterSurfaceY: 0,
      pressurePotential: .2,
      stamina: 100
    });
    for (let index = 0; index < 400; index += 1) writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: -1,
      layer: "water",
      terrainElevation: -9,
      waterSurfaceY: 0,
      pressurePotential: .2,
      stamina: 100
    });
    assert.equal(state.offset, state.safeMin);
    const deepest = state.offset;
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 1,
      intent: -1,
      layer: "water",
      terrainElevation: -9,
      waterSurfaceY: 0,
      pressurePotential: .2,
      stamina: 0
    });
    assert.ok(state.offset > deepest);
  });

  it("bounds powered ascent by lift, stamina, ceilings, and a collision-safe landing floor", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      ceilingY: 8,
      deltaSeconds: 0,
      initialOffset: 4,
      intent: 0,
      layer: "air",
      liftPotential: .45,
      powered: true,
      stamina: 100,
      terrainElevation: 1
    });
    for (let index = 0; index < 400; index += 1) writeWildsVerticalTraversalStep(state, {
      ceilingY: 8,
      deltaSeconds: .1,
      intent: 1,
      layer: "air",
      liftPotential: .45,
      obstacleTopY: 3,
      powered: true,
      stamina: 100,
      terrainElevation: 1
    });
    assert.equal(state.safeMin, 5);
    assert.equal(state.offset, state.safeMax);
    assert.ok(1 + state.offset + WILDS_PLAYER_BODY_HEIGHT < 8);

    const atCeiling = state.offset;
    writeWildsVerticalTraversalStep(state, {
      ceilingY: 8,
      deltaSeconds: .1,
      intent: 1,
      layer: "air",
      liftPotential: .45,
      obstacleTopY: 3,
      powered: true,
      stamina: 0,
      terrainElevation: 1
    });
    assert.ok(state.offset < atCeiling);
    for (let index = 0; index < 400; index += 1) writeWildsVerticalTraversalStep(state, {
      ceilingY: 8,
      deltaSeconds: .1,
      intent: -1,
      layer: "air",
      liftPotential: .45,
      obstacleTopY: 3,
      powered: true,
      stamina: 100,
      terrainElevation: 1
    });
    assert.equal(state.offset, state.safeMin);
  });

  it("does not teleport a low takeoff above an adjacent canopy", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      initialOffset: .35,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      obstacleTopY: 4,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });

    assert.equal(state.offset, .35);
    assert.equal(state.safeMin, .35);
  });

  it("blocks powered ascent through a canopy until horizontal clearance is real", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      initialOffset: .35,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      obstacleTopY: 4,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    for (let index = 0; index < 20; index += 1) writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 1,
      layer: "air",
      liftPotential: 1,
      obstacleTopY: 4,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.equal(state.offset, .35);

    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 1,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.ok(state.offset > .35);
  });

  it("raises every powered flyer into a tree-clearing minimum cruise without tunneling canopies", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      initialOffset: .35,
      intent: 0,
      layer: "air",
      liftPotential: .2,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    for (let index = 0; index < 30; index += 1) writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 0,
      layer: "air",
      liftPotential: .2,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.equal(state.offset, WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE);
    assert.equal(state.safeMin, WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE);
    assert.ok(state.safeMax > WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE);

    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: -1,
      layer: "air",
      liftPotential: .2,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.equal(state.offset, WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE);
  });

  it("reaches clear-air cruise progressively and keeps manual altitude changes precise", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      initialOffset: .35,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    for (let index = 0; index < 10; index += 1) writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.ok(state.offset >= 2.1 && state.offset <= 2.5, `takeoff rose too abruptly: ${state.offset}`);
    for (let index = 0; index < 30; index += 1) writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.equal(state.offset, WILDS_POWERED_FLIGHT_CRUISE_CLEARANCE);

    const cruise = state.offset;
    for (let index = 0; index < 10; index += 1) writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 1,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.ok(state.offset - cruise >= 1.5 && state.offset - cruise <= 2.1, `manual climb was too coarse: ${state.offset - cruise}`);
  });

  it("transitions from high powered flight into a glide without snapping altitude", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      initialOffset: 20,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    const poweredHeight = state.offset;
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: false,
      stamina: 90,
      terrainElevation: 0
    });
    assert.equal(poweredHeight, 20);
    assert.equal(state.offset, 19.875);
  });

  it("descends a high Flight-to-Glide switch smoothly to the lower Glide ceiling", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0, initialOffset: 12, intent: 0, layer: "air",
      liftPotential: 1, powered: true, stamina: 100, terrainElevation: 0
    });
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1, intent: 1, layer: "air", liftPotential: 1,
      assistedGlide: true, obstacleTopY: 4.5, stamina: 100, terrainElevation: 0
    });
    assert.equal(state.offset, 11.875);
    for (let index = 0; index < 40; index += 1) writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1, intent: 1, layer: "air", liftPotential: 1,
      assistedGlide: true, obstacleTopY: 4.5, stamina: 100, terrainElevation: 0
    });
    assert.equal(state.offset, 8);
    assert.equal(state.safeMax, 8);
    assert.ok(state.safeMin >= 4.85);
  });

  it("lets a real ceiling outrank cruise height without snapping an airborne actor", () => {
    const belowCeiling = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(belowCeiling, {
      ceilingY: 5,
      deltaSeconds: 0,
      initialOffset: 3,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    for (let index = 0; index < 30; index += 1) writeWildsVerticalTraversalStep(belowCeiling, {
      ceilingY: 5,
      deltaSeconds: .1,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.equal(belowCeiling.safeMax, 3);
    assert.equal(belowCeiling.safeMin, 3);
    assert.equal(belowCeiling.offset, 3);
    assert.ok(belowCeiling.worldY + WILDS_PLAYER_BODY_HEIGHT < 5);

    const alreadyAbove = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(alreadyAbove, {
      deltaSeconds: 0,
      initialOffset: 8,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    writeWildsVerticalTraversalStep(alreadyAbove, {
      ceilingY: 7,
      deltaSeconds: .1,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.equal(alreadyAbove.offset, 8);
    assert.equal(alreadyAbove.safeMin, 8);
    assert.equal(alreadyAbove.safeMax, 8);
  });

  it("allows an already-clear legitimate air start to keep ascending above canopy", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      initialOffset: 5,
      intent: 1,
      layer: "air",
      liftPotential: 1,
      obstacleTopY: 4,
      powered: true,
      stamina: 100,
      terrainElevation: 10
    });
    assert.ok(state.offset > 5);
  });

  it("does not let an unpowered glide climb", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      initialOffset: 4,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: false,
      stamina: 100,
      terrainElevation: 0
    });
    const before = state.offset;
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 1,
      layer: "air",
      liftPotential: 1,
      powered: false,
      stamina: 100,
      terrainElevation: 0
    });
    assert.ok(state.offset < before);
  });

  it("lets an assisted ground glide clear trees below the powered Flight ceiling", () => {
    const state = createWildsVerticalTraversalState();
    const step = (deltaSeconds: number, intent: -1 | 0 | 1, obstacleTopY?: number, stamina = 100) =>
      writeWildsVerticalTraversalStep(state, {
        deltaSeconds, initialOffset: .4, intent, layer: "air", liftPotential: 1,
        assistedGlide: true, obstacleTopY, stamina, terrainElevation: 0
      });

    step(0, 0, 4.5);
    step(.1, 1, 4.5);
    assert.equal(state.offset, .4, "a canopy still blocks ascent at contact");
    for (let index = 0; index < 30; index += 1) step(.1, 0);
    assert.equal(state.offset, WILDS_GLIDE_CRUISE_CLEARANCE);
    assert.ok(state.offset > 4.5 + .35);
    step(.1, 0, 4.5);
    assert.equal(state.safeMin, 4.85);

    for (let index = 0; index < 30; index += 1) step(.1, 1);
    assert.equal(state.offset, 8);
    assert.equal(state.safeMax, 8);
    assert.ok(state.safeMax < 10, "Glide stays below the weakest powered Flight ceiling");
    step(.1, -1);
    assert.ok(state.offset < 8, "manual descend responds during assisted Glide");
    const beforeExhaustion = state.offset;
    step(.1, 1, undefined, 0);
    assert.ok(state.offset < beforeExhaustion, "spent Glide descends despite held ascend");
  });

  it("keeps assisted Glide below a real roof even when its cruise target is higher", () => {
    const state = createWildsVerticalTraversalState();
    for (let index = 0; index < 40; index += 1) writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1, initialOffset: .4, intent: 1, layer: "air", liftPotential: 1,
      assistedGlide: true, ceilingY: 5, stamina: 100, terrainElevation: 0
    });
    assert.equal(state.safeMax, 3);
    assert.equal(state.offset, 3);
    assert.ok(state.worldY + WILDS_PLAYER_BODY_HEIGHT < 5);
  });

  it("preserves absolute world height while horizontal travel changes terrain elevation", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      initialOffset: 5,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 2
    });
    assert.equal(state.worldY, 7);

    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 4
    });
    assert.equal(state.worldY, 7);
    assert.equal(state.offset, 3);

    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      intent: 0,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: -1
    });
    assert.equal(state.worldY, 7);
    assert.equal(state.offset, 8);
  });

  it("keeps canonical world height truthful when traversal returns to ground", () => {
    const state = createWildsVerticalTraversalState();
    writeWildsVerticalTraversalStep(state, {
      deltaSeconds: 0,
      intent: 0,
      layer: "ground",
      stamina: 100,
      terrainElevation: 6.25
    });

    assert.equal(state.offset, 0);
    assert.equal(state.worldY, 6.25);
  });

  it("mutates and returns the same scalar state object without persistence or authority work", async () => {
    const state = createWildsVerticalTraversalState();
    const returned = writeWildsVerticalTraversalStep(state, {
      deltaSeconds: .1,
      intent: 1,
      layer: "air",
      liftPotential: 1,
      powered: true,
      stamina: 100,
      terrainElevation: 0
    });
    assert.equal(returned, state);
    const { readFile } = await import("node:fs/promises");
    const source = await readFile("src/features/play/wilds-vertical-traversal.ts", "utf8");
    assert.doesNotMatch(source, /fetch|verify|localStorage|indexedDB|setTimeout|setInterval|requestAnimationFrame|react/i);
  });
});

it("a tapped dive continues across frames and stops at its target without a held button", () => {
  const state = createWildsVerticalTraversalState();
  const input = { layer: "water" as const, deltaSeconds: .1, intent: 0 as const, terrainElevation: -12, waterSurfaceY: 0, pressurePotential: 1, stamina: 100 };
  writeWildsVerticalTraversalStep(state, input);
  const initial = state.worldY;
  assert.equal(requestWildsDive(state).ok, true);
  for (let frame = 0; frame < 100; frame++) writeWildsVerticalTraversalStep(state, input);
  assert.equal(state.worldY, initial - 2);
  assert.equal(state.targetWorldY, undefined);
  assert.equal(requestWildsDive(state).ok, true);
  writeWildsVerticalTraversalStep(state, { ...input, intent: 1 });
  assert.equal(state.targetWorldY, undefined);
  assert.ok(state.worldY > initial - 2);
});

it("preserves ballistic height over open water until surface contact", () => {
  const state = createWildsVerticalTraversalState();
  const input = { deltaSeconds: .05, intent: 0, layer: "water", terrainElevation: -4, waterSurfaceY: 0, stamina: 100 } as const;
  writeWildsVerticalTraversalStep(state, { ...input, layer: "ground", terrainElevation: 8 });
  writeWildsVerticalTraversalStep(state, { ...input, steppedOff: true });
  assert.equal(state.layer, "air");
  assert.ok(state.worldY > 7.9 && state.worldY < 8);
  assert.ok(Math.abs(state.offset - state.worldY - 4) < .00001);
  for (let i = 0; i < 30; i++) writeWildsVerticalTraversalStep(state, input);
  assert.equal(state.layer, "water");
  assert.equal(state.passiveFall, undefined);
  assert.equal(state.jumpVelocity, undefined);
  assert.ok(state.worldY < 0 && state.worldY > -4);
});
