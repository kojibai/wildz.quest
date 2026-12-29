import { WILDS_FOOT_PACE } from "../src/features/play/wilds-movement";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Color } from "three";
import type { BufferGeometry, Intersection } from "three";
import { wildsDeepWaterColors } from "../src/features/play/wilds-water-surface";
import { createWildsTerrainPatchStream, visibleTerrainCenter } from "../src/features/play/wilds-terrain-stream";
import { buildWildsTerrainWaterProjection, gradeWildsTerrainWaterProjection, buildWildsTerrainPatchProjection, gradeWildsTerrainMeshProjection } from "../src/features/play/wilds-terrain-rendering";
import { wildsTerrainSurfaceTint } from "../src/features/play/wilds-place-presentation";
import { createWildsResidentSelector } from "../src/features/play/wilds-resident-livestock";
import { createWildsExplorerGait, recordWildsExplorerStep, writeWildsExplorerGait } from "../src/features/play/wilds-explorer-gait";

test("streamed buffers retain position, lighting, world grain, triangle order and construction grading", () => {
  const build = createWildsTerrainPatchStream();
  const pad = { id: "test", ownerId: "owner", sourceHead: "a", center: {x: -12, y: 2, z: 12}, halfExtents: {x: 2, z: 3}, yaw: .55 };
  function check(x: number, z: number, radius: number, pads: (typeof pad)[], reused: number) {
    const segments = radius * 2;
    const ref = gradeWildsTerrainMeshProjection(buildWildsTerrainPatchProjection(x, z, radius, segments, pads), pads);
    const actual = build(x, z, radius, segments, pads);
    assert.equal(actual.reused, reused);
    assert.deepEqual(actual.positions, new Float32Array(ref.positions));
    assert.deepEqual(actual.normals, new Float32Array(ref.normals));
    assert.deepEqual(actual.colors, new Float32Array(ref.vertices.flatMap(v => [...wildsTerrainSurfaceTint(v.surface)])));
    assert.deepEqual(actual.uvs, new Float32Array(ref.vertices.flatMap(v => [v.world.x / 3, v.world.z / 3])));
    assert.deepEqual([...actual.indices], ref.indices);
  }
  check(432, -2626, 4, [], 0);
  check(433, -2626, 4, [], 72);
  check(-1, 0, 3, [], 0);
  check(0, 1, 3, [], 36);
  check(0, 0, 2, [pad], 0);
  check(1, 0, 2, [structuredClone(pad)], 20);
  pad.center.y = 4;
  check(1, 0, 2, [pad], 0);
  check(1, 0, 2, [], 0);
});

test("shared water edges use the shallow tint while the far vertex keeps its deep tint", () => {
  const colors = wildsDeepWaterColors({
    origin: { x: 5196, z: -31512 }, waterline: 0,
    shallow: { positions: [0,0,0, 2,0,0, 0,0,2], normals: [], indices: [0,1,2] },
    deep: { positions: [0,0,2, 2,0,0, 2,0,2], normals: [], indices: [0,1,2] }
  });
  const edge = new Color("#479a96").toArray();
  assert.deepEqual(colors, new Float32Array([...edge, ...edge, ...new Color("#205569").toArray()]));
});

test("large farms retain exact 72-unit cutoff, tie order, space and resident identity", () => {
  const animals = Array.from({length: 10000}, (_, i) => ({
    animalId: String(i), spaceId: i % 11 ? "outer" : "room", position: {x: (i % 100 - 50) * 12, z: (Math.floor(i / 100) - 50) * 12}
  }));
  const select = createWildsResidentSelector(animals);
  for (const x of [-32.01, -32, 0, .42, 31.99, 32, 672, 672.01]) {
    const p = {x,z:0};
    const distance = (a: typeof animals[number]) => Math.hypot(a.position.x - x, a.position.z);
    const expected = animals.filter(a => a.spaceId === "outer" && distance(a) <= 72)
      .sort((a,b) => distance(a)-distance(b) || a.animalId.localeCompare(b.animalId)).slice(0,6);
    const result = select(p, "outer", 6);
    assert.deepEqual(result, expected);
    assert.equal(select(p, "outer", 6), result);
  }
});

test("quicker footwork tracks accepted travel with no extra movement ticks", () => {
  for (const running of [false, true]) {
    const gait = createWildsExplorerGait();
    const pose = { stride: 0, weight: 0, footPlant: 0, moving: false, sway: 0 };
    let steps = 0, previous = 0;
    for (let i = 0; i < 100; i++) {
      recordWildsExplorerStep(gait, running ? WILDS_FOOT_PACE.run.step : WILDS_FOOT_PACE.walk.step, i * 45, running);
      writeWildsExplorerGait(pose, gait, i * 45 + 30);
      if (previous * pose.sway < 0) steps++;
      previous = pose.sway;
    }
    assert.ok(running ? steps >= 19 && steps <= 21 : steps >= 14 && steps <= 15);
  }
});

test("indexed water keeps every visible triangle and color in order across rotated graded sites", () => {
  const pad = { id:"pier", ownerId:"owner", sourceHead:"a", center:{x:-7,y:3,z:-103},halfExtents:{x:4,z:2},yaw:Math.PI/4 };
  for (const pads of [[],[pad]]) {
    const cells = gradeWildsTerrainWaterProjection(buildWildsTerrainWaterProjection(-1,-9,2,6,pads),pads);
    const indexed = gradeWildsTerrainWaterProjection(buildWildsTerrainWaterProjection(-1,-9,2,6,pads,"indexed"),pads);
    const originalColors = wildsDeepWaterColors(cells), indexedColors = wildsDeepWaterColors(indexed);
    for (const layer of ["deep","shallow"] as const) {
      const a = cells[layer], b = indexed[layer];
      assert.equal(a.indices.length,b.indices.length);
      for (let i=0;i<a.indices.length;i++) {
        for (let axis=0;axis<3;axis++) {
          const oldOffset = a.indices[i]*3+axis, nextOffset = b.indices[i]*3+axis;
          assert.equal(a.positions[oldOffset],b.positions[nextOffset]);
          assert.equal(a.normals[oldOffset],b.normals[nextOffset]);
          if (layer === "deep") assert.equal(originalColors[oldOffset],indexedColors[nextOffset]);
        }
      }
    }
    assert.ok(indexed.deep.positions.length + indexed.shallow.positions.length <
      .5 * (cells.deep.positions.length + cells.shallow.positions.length));
  }
});

test("visual streaming can reuse one neighboring tile but never a distant or rebased patch", () => {
  const before = {x:514, z:-2905};
  const stepped = {x:514, z:-2906};
  assert.equal(visibleTerrainCenter(stepped, before), before);
  assert.equal(visibleTerrainCenter(stepped, stepped), stepped);
  const distant = {x:516, z:-2906};
  assert.equal(visibleTerrainCenter(distant, before), distant);
  const rebased = {...stepped, origin:{worldVersion:11 as const,regionX:"1",regionZ:"0",localX:0,localZ:0}};
  assert.equal(visibleTerrainCenter(rebased, before), rebased);
});

test("a committed crossing reuses the GPU layout while a pending crossing cannot move the displayed soil", async () => {
  const THREE = await import("three");
  const { commitWildsTerrainPatch } = await import("../src/features/play/wilds-terrain-geometry");
  const build = createWildsTerrainPatchStream();
  const a = build(490, -3222, 2, 4, []);
  const mesh = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(a.indices, 1));
  commitWildsTerrainPatch(mesh, a);
  const attributes = {...mesh.attributes};
  const before = a.visibleLoam(5881, -38663);
  const b = build(491, -3222, 2, 4, []);
  assert.equal(b.indices, a.indices);
  assert.equal(mesh.getAttribute("position").array, a.positions);
  commitWildsTerrainPatch(mesh, b);
  for (const [name, data] of Object.entries({position:b.positions, normal:b.normals, uv:b.uvs, color:b.colors})) {
    assert.equal(mesh.getAttribute(name), attributes[name]);
    assert.equal(attributes[name]!.array, data);
  }
  assert.equal(a.visibleLoam(5881, -38663), before);
  assert.ok(Number.isFinite(before));
  assert.ok(mesh.boundingSphere!.radius > 30);
  const pad = { id:"pad", ownerId:"owner", sourceHead:"a", center:{x:5898,y:5,z:-38658}, halfExtents:{x:1,z:1}, yaw:0 };
  const fine = build(491, -3222, 2, 4, [pad]);
  const shifted = build(492, -3222, 2, 4, [pad]);
  assert.equal(fine.indices.length, shifted.indices.length);
  assert.notDeepEqual(fine.indices, shifted.indices);
  assert.throws(() => commitWildsTerrainPatch(mesh, fine), /topology_mismatch/);
  mesh.dispose();
});

test("surface picking preserves Three hits, face order and occlusion across graded ground and shoreline buffers", async () => {
  const THREE = await import("three");
  const { commitWildsTerrainPatch, raycastWildsSurface } = await import("../src/features/play/wilds-terrain-geometry");
  const stream = createWildsTerrainPatchStream();
  const material = new THREE.MeshBasicMaterial({side: THREE.DoubleSide});
  const native = THREE.Mesh.prototype.raycast;
  const other = new THREE.Mesh();
  function compare(geometry: BufferGeometry) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.raycast = raycastWildsSurface;
    mesh.position.set(-31.4, -1.8, 7.2);
    mesh.rotation.set(.02, -.65, .03);
    mesh.scale.set(1.1, .9, 1.3);
    mesh.updateMatrixWorld();
    const originalRange = {...geometry.drawRange};
    const indices = geometry.index!.array;
    let hitCount = 0;
    for (let i = 0; i < 24; i++) {
      // Include exact edges, repeated vertices, glancing rays and misses.
      const at = indices[Math.floor(i * indices.length / 24)];
      const aim = new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, at);
      if (i % 3 === 1) aim.add(new THREE.Vector3(.4, 0, .12));
      const origin = aim.clone().add(new THREE.Vector3(i % 2 ? 0 : 16, 31, i % 3 ? .3 : -6));
      mesh.localToWorld(aim);
      mesh.localToWorld(origin);
      const ray = new THREE.Raycaster(origin, aim.sub(origin).normalize(), i % 8 === 2 ? 100 : 0, i % 8 === 5 ? 4 : Infinity);
      const prior = {object: other, distance: 1, point: origin.clone()};
      const expected: Intersection[] = [prior], actual: Intersection[] = [prior];
      native.call(mesh, ray, expected);
      mesh.raycast(ray, actual);
      assert.deepEqual(actual, expected);
      assert.equal(actual[0].object, other);
      assert.ok(actual.slice(1).every(hit => hit.object === mesh));
      hitCount += actual.length - 1;
    }
    assert.ok(hitCount > 0);
    assert.deepEqual(geometry.drawRange, originalRange);
    assert.equal(geometry.index!.array, indices);
  }

  const a = stream(416, 413, 4, 8, []);
  const ground = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(a.indices, 1));
  commitWildsTerrainPatch(ground, a);
  compare(ground);
  const b = stream(417, 413, 4, 8, []);
  commitWildsTerrainPatch(ground, b);
  compare(ground);
  // Same arrays, new revisions. Invalidate bounds when either changes.
  ground.setIndex(ground.index!.clone());
  ground.setAttribute("position", ground.attributes.position.clone());
  compare(ground);
  ground.translate(113, 2, 0);
  compare(ground);
  ground.index!.array.reverse();
  ground.index!.needsUpdate = true;
  compare(ground);
  ground.setDrawRange(3, ground.index!.count - 6);
  compare(ground);
  ground.dispose();

  const pad = { id:"pad", ownerId:"owner", sourceHead:"a", center:{x:4,y:8,z:3}, halfExtents:{x:2,z:2}, yaw:.35 };
  const graded = stream(0, 0, 2, 4, [pad]);
  const site = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(graded.indices, 1));
  commitWildsTerrainPatch(site, graded);
  compare(site);
  site.dispose();
  const water = buildWildsTerrainWaterProjection(416, 413, 4, 8, [], "indexed", undefined, a.positions, "visible");
  for (const layer of [water.deep, water.shallow]) {
    assert.ok(layer.indices.length >= 768);
    const geometry = new THREE.BufferGeometry().setIndex(new THREE.Uint32BufferAttribute(layer.indices, 1));
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(layer.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(layer.normals, 3));
    if (layer.shore) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(layer.shore, 2));
    geometry.computeBoundingSphere();
    compare(geometry);
    geometry.dispose();
  }
  material.dispose();
});

test("scenery retains only overlapping local tiles and preserves fresh projection order", async () => {
  const { createWildsSceneryTiles } = await import("../src/features/play/wilds-scenery-tiles");
  for (const [progress, mastery, density] of [[23, 0, .5], [100, 10, 1]]) {
    const project = createWildsSceneryTiles(progress, mastery, density);
    let previous = project(514, -2905);
    for (const [x, z, overlap] of [[514, -2906, 20], [513, -2905, 16], [518, -2906, 0], [514, -2905, 4]]) {
      const tiles = project(x, z);
      assert.equal(tiles.filter(tile => previous.includes(tile)).length, overlap);
      assert.deepEqual(tiles, createWildsSceneryTiles(progress, mastery, density)(x, z));
      previous = tiles;
    }
  }
});
