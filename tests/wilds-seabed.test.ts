import { createWildsTravelPrograms } from "../src/features/play/wilds-opening-programs";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createReef, createReefGeometry, reefCapacity } from "../src/features/play/wilds-seabed";
import { createWildsEnvironmentResponse } from "../src/features/play/wilds-environment-response";
import { createWildsTerrainPatchStream } from "../src/features/play/wilds-terrain-stream";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION as sea } from "../src/features/play/wilds-terrain-authority";

test("a cold return and a quality change keep the same plants on the same submerged terrain", () => {
  function visit(cx: number, radius: number, segments: number) {
    const ox = (cx - radius) * 12, oz = (-3222 - radius) * 12;
    const patch = createWildsTerrainPatchStream()(cx, -3222, radius, segments, []);
    const mesh = new THREE.InstancedMesh(createReefGeometry(), new THREE.MeshBasicMaterial(), reefCapacity);
    createReef().place(mesh, patch.positions, ox, oz, (radius * 2 + 1) * 12);
    const plants = new Map<string, number[]>();
    const m = new THREE.Matrix4();
    for (let i = 0; i < mesh.count; ++i) {
      mesh.getMatrixAt(i, m);
      const v = m.elements;
      assert.ok(v[13] + v[5] < sea);
      const x = ox + v[12], z = oz + v[14];
      if (x < 5910 || x > 5952) continue;
      const key = x + "," + z;
      assert.ok(!plants.has(key));
      plants.set(key, [...v.slice(0, 12), v[13], ...mesh.instanceColor!.array.slice(i * 3, i * 3 + 3)]);
    }
    return plants;
  }
  const first = visit(493, 2, 4);
  assert.ok(first.size > 5);
  assert.deepEqual(visit(493, 2, 4), first);
  assert.deepEqual(visit(494, 3, 6), first);
  assert.deepEqual(visit(493, 4, 8), first);
});

test("the reef reuses its buffers, never grows above water and settles with reduced motion", () => {
  const reef = createReef();
  const mesh = new THREE.InstancedMesh(createReefGeometry(), new THREE.MeshBasicMaterial(), reefCapacity);
  const grid = new Float32Array(121 * 6);
  for (let i = 0; i < 242; ++i) grid.set([i % 11 * 6, sea - 2, Math.floor(i % 121 / 11) * 6], i * 3);
  reef.place(mesh, grid, 0, 0, 60);
  assert.ok(mesh.count > 0 && mesh.count <= reefCapacity);
  const { instanceColor, instanceMatrix } = mesh;
  for (let i = 0; i < 500; ++i) reef.place(mesh, grid, i * 12, 0, 60);
  assert.equal(mesh.instanceColor, instanceColor);
  assert.equal(mesh.instanceMatrix, instanceMatrix);
  const version = mesh.instanceMatrix.version;
  reef.place(mesh, new Float32Array(grid.length), 0, 0, 60);
  assert.equal(mesh.count, 0);
  assert.equal(mesh.visible, false);
  assert.equal(mesh.instanceMatrix.version, version);
  reef.place(mesh, grid.subarray(0, 99), 0, 0, 60);
  assert.equal(mesh.visible, true);
  assert.ok(mesh.count > 0 && mesh.count <= 33);
  for (const attr of [instanceMatrix, instanceColor!]) {
    assert.deepEqual(attr.updateRanges, [{start: 0, count: mesh.count * attr.itemSize}]);
  }
  const shader = { ...THREE.ShaderLib.basic, uniforms: {} } as Parameters<typeof reef.compile>[0];
  reef.compile(shader);
  const current = shader.uniforms.reefFlow!.value as THREE.Vector3;
  const field = createWildsEnvironmentResponse();
  field.visualSeconds = 23;
  reef.update(field, false);
  assert.equal(current.z, 23);
  reef.update(field, true);
  assert.equal(current.length(), 0);
});

test("dry travel retains the colored reef program and releases it with the scene", () => {
  const batch = createWildsTravelPrograms();
  const reef = batch.meshes.find(mesh => mesh instanceof THREE.InstancedMesh);
  assert.ok(reef instanceof THREE.InstancedMesh);
  assert.ok(reef.instanceColor && reef.material instanceof THREE.MeshBasicMaterial);
  assert.equal(reef.material.vertexColors, true);
  assert.equal(reef.material.side, THREE.DoubleSide);
  assert.equal(reef.material.onBeforeCompile.toString(), createReef().compile.toString());
  assert.equal(reef.parent, null);
  let releases = 0;
  reef.material.addEventListener("dispose", () => releases++);
  (reef as THREE.InstancedMesh).addEventListener("dispose", () => releases++);
  batch.dispose();
  assert.equal(releases, 2);
});
