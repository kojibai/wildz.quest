import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createWildsResourceMarkers } from "../src/features/play/wilds-resource-marker";

test("batched work markers preserve every face, normal, pip and gap at all capacity levels", () => {
  const parts = createWildsResourceMarkers();
  const material = new THREE.MeshStandardMaterial();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.62, .055, 7, 24), material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = .055;
  const pips = Array.from({ length: 4 }, (_, i) => {
    const angle = i * Math.PI / 2;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(.065, 6, 5), material);
    mesh.position.set(Math.cos(angle) * .78, .08, Math.sin(angle) * .78);
    return mesh;
  });
  const hay = Array.from({ length: 9 }, (_, i) => {
    const angle = i / 9 * Math.PI * 2, radius = .18 + i % 3 * .12;
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(.12, .7, 5), material);
    mesh.position.set(Math.cos(angle) * radius, .34, Math.sin(angle) * radius);
    mesh.rotation.set(0, angle, (i % 2 ? 1 : -1) * .12);
    return mesh;
  });

  function compare(geometry: THREE.BufferGeometry, originals: THREE.Mesh[]) {
    const merged = new THREE.Mesh(geometry, material);
    assert.equal(geometry.groups.length, 0);
    let base = 0, index = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const mesh of originals) {
      mesh.updateMatrixWorld();
      const source = mesh.geometry;
      for (let i = 0; i < source.index!.count; i++) {
        assert.equal(geometry.index!.getX(index++), base + source.index!.getX(i));
      }
      for (let i = 0; i < source.getAttribute("position").count; i++, base++) {
        a.fromBufferAttribute(source.getAttribute("position"), i).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(geometry.getAttribute("position"), base);
        assert.ok(a.distanceTo(b) < 1e-6);
        a.fromBufferAttribute(source.getAttribute("normal"), i).transformDirection(mesh.matrixWorld);
        b.fromBufferAttribute(geometry.getAttribute("normal"), base);
        assert.ok(a.distanceTo(b) < 1e-6);
        assert.equal(geometry.getAttribute("uv").getX(base), source.getAttribute("uv").getX(i));
        assert.equal(geometry.getAttribute("uv").getY(base), source.getAttribute("uv").getY(i));
      }
    }
    assert.equal(index, geometry.index!.count);
    assert.equal(base, geometry.getAttribute("position").count);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    for (const x of [-.78, -.62, -.4, 0, .22, .62, .78, .88]) {
      for (const z of [-.78, -.62, -.02, 0, .62, .78]) {
        ray.ray.origin.set(x,2,z);
        const before = ray.intersectObjects(originals)[0], after = ray.intersectObject(merged)[0];
        assert.equal(!!before, !!after);
        if (before) assert.ok(before.point.distanceTo(after!.point) < 1e-5);
      }
    }
  }

  try {
    compare(parts.capacityFull, [ring, ...pips]);
    [parts.capacity1, parts.capacity2, parts.capacity3, parts.capacity4]
      .forEach((part, i) => compare(part, pips.slice(0, i + 1)));
    compare(parts.hayTuft, hay);
    assert.deepEqual(parts.capacityPip.getAttribute("position").array, pips[0]!.geometry.getAttribute("position").array);
    assert.deepEqual(parts.capacityRing.index!.array, ring.geometry.index!.array);
    assert.deepEqual(parts.capacityRing.getAttribute("position").array, ring.geometry.getAttribute("position").array);
  } finally {
    for (const mesh of [ring, ...pips, ...hay]) mesh.geometry.dispose();
    for (const part of Object.values(parts)) part.dispose();
    material.dispose();
  }
});
