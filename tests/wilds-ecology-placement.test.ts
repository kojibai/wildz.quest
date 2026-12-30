import assert from "node:assert/strict";
import test from "node:test";
import { projectWildsEcologyInstance } from "../src/features/play/wilds-ecology-placement";
import { wildsTerrainRelativeElevation } from "../src/features/play/wilds-terrain-rendering";
import { wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";

test("approaching a tree never removes it from the visible world", () => {
  const tree = { x: 20, z: -4 };
  const shape: [number, number, number] = [1, 1.8, 1];

  const distant = projectWildsEcologyInstance(tree, { x: 0, z: 0 }, 0.64, shape, 13.6);
  const approached = projectWildsEcologyInstance(tree, { x: 19, z: -4 }, 0.64, shape, 13.6);

  assert.deepEqual(distant.scale, shape);
  assert.deepEqual(approached.scale, shape);
  assert.deepEqual(approached.position, [
    1,
    0.64 + wildsTerrainRelativeElevation(tree.x, tree.z, { x: 19, z: -4 }),
    0
  ]);
});

test("the original arrival clearing remains stable in world space", () => {
  const tree = { x: 4, z: 3 };
  const shape: [number, number, number] = [1, 1.8, 1];

  const atArrival = projectWildsEcologyInstance(tree, { x: 0, z: 0 }, 0.64, shape, 13.6);
  const afterTravel = projectWildsEcologyInstance(tree, { x: 30, z: 30 }, 0.64, shape, 13.6);

  assert.deepEqual(atArrival.scale, [0, 0, 0]);
  assert.deepEqual(afterTravel.scale, [0, 0, 0]);
});

test("ecology shares the player's authoritative local terrain projection", () => {
  const tree = { x: 45.25, z: -23.75 };
  const player = { x: 37.25, z: -18.5 };
  const projected = projectWildsEcologyInstance(tree, player, 0.64, [1, 1.8, 1]);

  assert.equal(projected.position[1], 0.64 + wildsTerrainRelativeElevation(tree.x, tree.z, player));
});

test("ecology accepts the already-admitted player anchor without changing placement", () => {
  const tree = { x: 45.25, z: -23.75 };
  const player = { x: 37.25, z: -18.5 };
  const anchorElevation = wildsTerrainElevation(player.x, player.z);

  const projected = projectWildsEcologyInstance(tree, player, 0.64, [1, 1.8, 1], 0, anchorElevation);

  assert.deepEqual(projected.position, [
    tree.x - player.x,
    0.64 + (wildsTerrainElevation(tree.x, tree.z) - anchorElevation),
    tree.z - player.z
  ]);
});

test("a harvest keeps one rooted transform across a dense batch and restores it on switch or reduced motion", async () => {
  const THREE = await import("three");
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const { projectWildsHarvestWorkPhase, projectWildsSourceWorkMotion } = await import("../src/features/play/wilds-work-presentation");
  let matrices = 0, now = 430;
  class TrackedMatrix extends THREE.Matrix4 {
    constructor() { super(); matrices++; }
  }
  const mounted = mountFrameComponent("src/features/play/WildsEnvironment.tsx", ["useInstances"], {
    THREE: { ...THREE, Matrix4: TrackedMatrix },
    performance: { now: () => now }, seededUnit: () => .25,
    projectWildsEcologyInstance, projectWildsHarvestWorkPhase, projectWildsSourceWorkMotion
  });
  const batch = Array.from({length: 1_000}, (_, index) => ({x: index, z: 0, variant: 0, scale: 1}));
  const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), batch.length);
  const ref = {current: mesh}, player = {x: 0, z: 0}, ground = batch.map(() => 2);
  const shape = () => [1, 2, 1];
  const active = (index: number) => batch.map((item, i) => i === index
    ? {...item, working: true, workStartedAtMs: 0, workSource: {settledAtMs: 50, startedAtMs: 0}}
    : item);
  const render = (items: typeof batch, reduced = false, kind = "timber") => {
    mounted.render(ref, items, player, 0, .8, shape, 13.6, undefined, undefined, kind, reduced, ground);
    mounted.flushEffects();
  };
  const read = (i: number) => mesh.instanceMatrix.array.slice(i * 16, (i + 1) * 16);
  const initial = active(100);
  render(initial);
  const a = read(100), b = read(200), uploads = mesh.instanceMatrix.version;
  assert.ok(matrices <= 2, "no duplicate matrix array for inactive neighbors");
  for (let i=0; i<100; i++) render(initial);
  assert.ok(matrices <= 2);
  assert.equal(mesh.instanceMatrix.version, uploads);
  mesh.instanceMatrix.clearUpdateRanges(); // renderer consumed the placement upload
  mounted.frame();
  mounted.frame();
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{start: 100 * 16, count: 16}]);
  assert.notDeepEqual(read(100), a);
  assert.deepEqual(read(200), b);
  const root = new THREE.Vector3(0, -.4, 0).applyMatrix4(new THREE.Matrix4().fromArray(read(100)));
  assert.ok(root.distanceTo(new THREE.Vector3(100, 2, 0)) < .00001);
  const next = active(200);
  render(next);
  mounted.frame();
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{start: 0, count: batch.length * 16}]);
  assert.deepEqual(read(100), a);
  assert.notDeepEqual(read(200), b);
  render(next, true);
  mounted.frame();
  assert.deepEqual(read(200), b);
  const still = mesh.instanceMatrix.version;
  mounted.frame();
  assert.equal(mesh.instanceMatrix.version, still);
  render(next);
  mounted.frame();
  now = 1000;
  mounted.frame();
  assert.deepEqual(read(200), b);
  render(active(0));
  now = 430;
  mounted.frame();
  assert.ok(read(0).every(Number.isFinite), "hidden arrival clearing remains finite");
  render(next, false, "stone");
  mesh.instanceMatrix.clearUpdateRanges();
  mounted.frame();
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [], "no upload between rock strikes");
  now = 520;
  mounted.frame();
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{start: 200 * 16, count: 16}]);
  assert.notDeepEqual(read(200), b);
  now = 730;
  mounted.frame();
  assert.deepEqual(read(200), b);
  const buffer = mesh.instanceMatrix;
  for (const length of [990, 999, 997, 1000, 0, 1000]) {
    render(batch.slice(0, length));
    assert.equal(mesh.instanceMatrix, buffer);
    assert.equal(mesh.count, length);
    assert.deepEqual(buffer.updateRanges, length ? [{start: 0, count: length * 16}] : []);
  }
  mounted.unmount();
  mesh.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
});

test("one harvested slot leaves neighboring transforms intact, including pending offscreen changes", async () => {
  const THREE = await import("three");
  const { mountFrameComponent } = await import("./support/frame-component-harness");
  const mounted = mountFrameComponent("src/features/play/WildsEnvironment.tsx", ["useInstances"], {
    THREE, seededUnit: () => .25, projectWildsEcologyInstance
  });
  const batch = Array.from({length:1000}, (_, x) => ({x, z:0, variant:0, scale:1}));
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), batch.length);
  const ref = {current:mesh}, player = {x:0,z:0}, ground = batch.map(() => 2);
  let projections = 0;
  const shape = (item: typeof batch[number]) => {
    projections++;
    return {y:.5, scale:[1,item.scale,1], tint:item.scale};
  };
  const render = (items: typeof batch, anchor = player) => {
    projections = 0;
    mounted.render(ref, items, anchor, 0, .5, shape, 0, undefined, undefined, "stone", false, ground);
    mounted.flushEffects();
  };
  render(batch);
  assert.equal(projections, 1000);
  mesh.instanceMatrix.clearUpdateRanges();
  mesh.instanceColor!.clearUpdateRanges();
  mesh.computeBoundingSphere();
  const initialBounds = mesh.boundingSphere;
  const cut = batch.slice();
  cut[53] = {...cut[53]!,scale:.3};
  render(cut);
  assert.ok(initialBounds && mesh.boundingSphere === initialBounds);
  assert.equal(projections, 1);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{start:53*16,count:16}]);
  assert.deepEqual(mesh.instanceColor!.updateRanges, [{start:53*3,count:3}]);
  const pair = cut.slice();
  pair[65] = {...pair[65]!,scale:.6};
  render(pair);
  assert.equal(projections, 1);
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{start:53*16,count:16}, {start:65*16,count:16}]);
  const sparse = mesh.instanceMatrix.array.slice(), colors = mesh.instanceColor!.array.slice();
  render(pair, {...player});
  assert.equal(projections, 1000);
  assert.deepEqual(mesh.instanceMatrix.array, sparse);
  assert.deepEqual(mesh.instanceColor!.array, colors);
  mounted.unmount();
  mesh.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
});
