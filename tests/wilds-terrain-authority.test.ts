import assert from "node:assert/strict";
import { test } from "node:test";
import {
  WILDS_TERRAIN_VERSION,
  distanceToWildsMajorRoute,
  withinWildsMajorRoute,
  isWildsShallowTerrain,
  sampleWildsTerrain,
  wildsTerrainElevation
} from "../src/features/play/wilds-terrain-authority";
import { landmarkApproachPoint, WILDS_FLAGSHIP_LANDMARKS } from "../src/features/play/wilds-landmarks";

test("terrain samples are deterministic finite world facts", () => {
  const first = sampleWildsTerrain(83.25, -61.75);

  assert.deepEqual(first, sampleWildsTerrain(83.25, -61.75));
  assert.equal(first.version, WILDS_TERRAIN_VERSION);
  assert.ok(Number.isFinite(first.elevation));
  assert.ok(Number.isFinite(first.slope));
  assert.ok(Object.values(first.normal).every(Number.isFinite));
  assert.ok(first.normal.y > 0);
});

test("authored arrival and landmark footprints remain level and walkable", () => {
  for (const point of [{ x: 0, z: 0 }, { x: 96, z: 144 }, { x: -144, z: 96 }, { x: 72, z: 40 }]) {
    const sample = sampleWildsTerrain(point.x, point.z);

    assert.equal(sample.slope, 0);
    assert.notEqual(sample.surface, "deep-water");
    assert.deepEqual(sample.traversal, []);
  }
});

test("every released Rift approach lands on its landmark's walkable apron", () => {
  for (const landmark of WILDS_FLAGSHIP_LANDMARKS) {
    const approach = landmarkApproachPoint(landmark);
    const center = sampleWildsTerrain(landmark.position.x, landmark.position.z);
    const sample = sampleWildsTerrain(approach.x, approach.z);

    assert.equal(sample.elevation, center.elevation, landmark.id);
    assert.deepEqual(sample.traversal, [], landmark.id);
  }
});

test("major route centers are flattened by the same authority", () => {
  assert.equal(distanceToWildsMajorRoute(0, 0), 0);
  assert.ok(Math.abs(wildsTerrainElevation(0, 0) - wildsTerrainElevation(0.25, 0.1)) < 0.08);
});

test("major routes remain dry causeways through low terrain so walkers can leave land pockets", () => {
  for (const point of [{ x: -92, z: -38 }, { x: -54, z: 74 }, { x: 52, z: -88 }]) {
    assert.equal(distanceToWildsMajorRoute(point.x, point.z), 0);
    const sample = sampleWildsTerrain(point.x, point.z);
    assert.equal(sample.surface, "trail");
    assert.ok(sample.elevation >= -0.82);
    assert.equal(sample.waterDepth, 0);
  }
});

test("submerged route shoulders remain water instead of becoming walkable holes", () => {
  const shallowShoulder = sampleWildsTerrain(-91.5, -37.5);
  const deepShoulder = sampleWildsTerrain(-92, -37.5);

  assert.equal(shallowShoulder.surface, "shallow-water");
  assert.ok(shallowShoulder.waterDepth > 0);
  assert.equal(deepShoulder.surface, "shallow-water");
  assert.ok(deepShoulder.waterDepth > 0.9);
  assert.ok(distanceToWildsMajorRoute(-92, -37.5) < 0.55);
});

test("steep mountain faces beside low basins remain rock instead of water", () => {
  for (let x = -96; x <= 96; x += 4) {
    for (let z = -96; z <= 96; z += 4) {
      const sample = sampleWildsTerrain(x, z);
      if (sample.slope >= 0.62 && distanceToWildsMajorRoute(x, z) > 0.55) assert.equal(sample.surface, "rock", `${x},${z}`);
    }
  }
});

test("terrain changes across distant geography without exceeding released bounds", () => {
  const values = [
    sampleWildsTerrain(220, 190).elevation,
    sampleWildsTerrain(-310, 125).elevation,
    sampleWildsTerrain(48, -286).elevation
  ];

  assert.ok(new Set(values).size > 1);
  assert.ok(values.every((value) => value >= -8 && value <= 28));
});

test("route grading bounds do not truncate distant distances or move the trail edge", () => {
  assert.ok(Number.isFinite(distanceToWildsMajorRoute(6202, -34219)));
  for (const [x,z] of [[6202,-34219],[-500000000,0],[177.1,76],[-177.1,-72],[80,-122]] as const) {
    assert.equal(sampleWildsTerrain(x,z).elevation, wildsTerrainElevation(x,z));
  }
  const length = Math.hypot(88,42);
  for (const offset of [.55,.55000049,.55000051,1.1]) {
    const x = 44 - offset * 42 / length, z = 21 + offset * 88 / length;
    assert.equal(distanceToWildsMajorRoute(x,z), Math.round(offset*1e6)/1e6);
    const sample = sampleWildsTerrain(x,z);
    assert.equal(sample.surface === "trail", offset < .5500005);
  }
});

test("streamed shallow cells match full surface classification across routes, shores and rock", () => {
  const surfaces = new Set<string>();
  for (let i = 0; i < 12000; i++) {
    const x = i % 257 * 1.5 - 190, z = i % 199 * 1.75 - 175;
    const {surface} = sampleWildsTerrain(x,z);
    surfaces.add(surface);
    assert.equal(isWildsShallowTerrain(x,z), surface === "shallow-water");
  }
  for (const band of ["deep-water","shallow-water","rock","trail"]) assert.ok(surfaces.has(band),band);
});

test("route clearance keeps the exact rounded distance decision inside and beyond authored terrain", () => {
  for (const radius of [.85, 1.2, 1.4]) {
    for (const x of [-34860, -129, -8, -.85, 0, 1.2, 1.4, 24, 6176]) {
      for (let z = -61; z <= 61; z += .5) {
        assert.equal(withinWildsMajorRoute(x, z, radius), distanceToWildsMajorRoute(x, z) < radius);
      }
    }
  }
});
