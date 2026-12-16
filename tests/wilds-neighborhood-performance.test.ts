import test from "node:test";
import assert from "node:assert/strict";
import { createWildsOrderedSpatialIndex } from "../src/features/play/wilds-ordered-spatial-index";
import { createWildsAerialCollisionSample, createWildsAerialCollisionSampler, nearbyWildsAerialObstacles, writeWildsAerialCollisionSample } from "../src/features/play/wilds-grounded-movement";
import type { WildsTerrainObstacle } from "../src/features/play/wilds-terrain-obstacles";

test("ordered broad phase preserves duplicates, boundary contacts and oversized fallback", () => {
  const shared = { minX: -32, maxX: 0, minZ: -32, maxZ: 0 };
  const giant = { minX: -10000, maxX: 10000, minZ: -10000, maxZ: 10000 };
  const far = { minX: 2000, maxX: 2001, minZ: 2000, maxZ: 2001 };
  const values = [shared, far, giant, shared];
  const query = createWildsOrderedSpatialIndex(values, value => value);
  assert.deepEqual(query({ minX: 0, maxX: 0, minZ: 0, maxZ: 0 }), [shared, giant, shared]);
  assert.equal(query({ minX: 1e100, maxX: 1e100, minZ: 0, maxZ: 0 }), values);
  assert.equal(query({ minX: NaN, maxX: 0, minZ: 0, maxZ: 0 }), values);
});

test("moving aerial broad phase matches exhaustive constraints and blocker ordering", () => {
  const obstacles: WildsTerrainObstacle[] = Array.from({ length: 1000 }, (_, i) => ({
    id: `reverse-${1000 - i}`, kind: i % 4 === 0 ? "ceiling" : i % 4 === 1 ? "aerial-hazard" : "structure",
    material: "solid", position: { x: (i % 40) * 12 - 240, y: i % 5, z: Math.floor(i / 40) * 12 - 144 },
    radius: 9, shape: { kind: "box", halfX: 6, halfY: 2, halfZ: 6 }, visualScale: 1
  }));
  // Equal heights and repeated ids must retain original narrow-phase ordering.
  obstacles.push({ ...obstacles[0]!, id: "tie", position: { x: 0, y: 3, z: 0 }, radius: 20 });
  obstacles.push({ ...obstacles[0]!, id: "tie", position: { x: 0, y: 3, z: 0 }, radius: 20 });
  const sample = createWildsAerialCollisionSampler();
  for (let i = 0; i < 300; i++) {
    const point = { x: (i * 17 % 480) - 240, z: (i * 29 % 288) - 144 };
    const expected = writeWildsAerialCollisionSample(point, i % 9, obstacles, createWildsAerialCollisionSample(), 1.55, .38, obstacles);
    assert.deepEqual(sample(point, i % 9, obstacles, createWildsAerialCollisionSample(), 1.55, .38, obstacles), expected);
  }
  assert.ok(nearbyWildsAerialObstacles(obstacles, { x: 0, z: 0 }, .38).length < obstacles.length / 10);
});

test("moving within cached cells preserves candidates and crossing any cell edge refreshes them", () => {
  const values = Array.from({ length: 25 }, (_, index) => {
    const x = (index % 5 - 2) * 32, z = (Math.floor(index / 5) - 2) * 32;
    return { minX: x, maxX: x + 1, minZ: z, maxZ: z + 1 };
  });
  const query = createWildsOrderedSpatialIndex(values, value => value);
  const first = query({ minX: 2, maxX: 3, minZ: 2, maxZ: 3 });
  assert.equal(query({ minX: 10, maxX: 30, minZ: 10, maxZ: 30 }), first);
  for (const bounds of [
    { minX: -1, maxX: 3, minZ: 2, maxZ: 3 },
    { minX: -1, maxX: 32, minZ: 2, maxZ: 3 },
    { minX: -1, maxX: 32, minZ: -1, maxZ: 3 },
    { minX: -1, maxX: 32, minZ: -1, maxZ: 32 },
    { minX: 2, maxX: 3, minZ: 2, maxZ: 3 }
  ]) {
    const freshQuery = createWildsOrderedSpatialIndex(values, value => value);
    assert.deepEqual(query(bounds), freshQuery(bounds));
  }
  // Invalid/oversized queries still take the conservative full-source path.
  assert.equal(query({ minX: NaN, maxX: 3, minZ: 2, maxZ: 3 }), values);
  assert.equal(query({ minX: 0, maxX: 10000, minZ: 0, maxZ: 0 }), values);
  assert.equal(query({ minX: 3, maxX: 2, minZ: 2, maxZ: 3 }), values);
  assert.deepEqual(query({ minX: 2, maxX: 3, minZ: 2, maxZ: 3 }), first);
});

test("construction admission never reuses an index for mutable imported coordinates", async () => {
  const { nearbyWildsConstruction } = await import("../src/features/play/wilds-construction-neighborhood");
  type Components = Parameters<typeof nearbyWildsConstruction>[0];
  // Only the spatial fields are needed by the broad phase; admission verifies full proofs afterwards.
  const component = { transform: { position: { x: 10000, z: 10000 } } };
  const components = { a: component } as unknown as Components;
  nearbyWildsConstruction(components, { x: 0, z: 0 }, 32);
  component.transform.position.x = 0;
  component.transform.position.z = 0;
  assert.ok(nearbyWildsConstruction(components, { x: 0, z: 0 }, 32).includes(components.a!));
});

test("interleaved actors reuse cell candidates within one snapshot and evict older windows", () => {
  const windows = Array.from({length: 5}, (_, i) => ({minX:i*32, maxX:i*32+1, minZ:-1, maxZ:1}));
  const query = createWildsOrderedSpatialIndex(windows, item=>item);
  const a = query(windows[0]!);
  for(const window of windows.slice(1,4)) assert.deepEqual(query(window),[window]);
  assert.equal(query({...windows[0]!,maxX:31}),a);
  assert.deepEqual(query(windows[4]!),[windows[4]]);
  assert.notEqual(query(windows[0]!),a);
  assert.deepEqual(query(windows[0]!),a);
  assert.equal(query({...windows[0]!,maxX:Infinity}),windows);
  assert.equal(query({...windows[0]!,maxZ:-2}),windows);
  assert.deepEqual(createWildsOrderedSpatialIndex(windows.slice(1), item=>item)(windows[0]!),[]);
});

test("immutable construction reuses the four corner views and evicts older frames", async () => {
  const {indexWildsConstruction} = await import("../src/features/play/wilds-construction-neighborhood");
  const {FRAME_EDGE, pointAtAddress, pointAddress} = await import("../src/features/play/wilds-world-frame");
  const components = Object.freeze({});
  const views = [[-1,-1],[-1,1],[1,-1],[1,1],[100000,1]].map(([x,z]) =>
    pointAtAddress(pointAddress({x:FRAME_EDGE+x!, z:FRAME_EDGE+z!})).origin);
  const cached = views.slice(0,4).map(origin => indexWildsConstruction(components,origin));
  for (let i=0; i<4; i++) assert.equal(indexWildsConstruction(components,views[i]),cached[i]);
  indexWildsConstruction(components,views[4]);
  assert.notEqual(indexWildsConstruction(components,views[0]),cached[0]);
});
