import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createWildsResourceMarkers, HAY_ROOT } from "../src/features/play/wilds-resource-marker";

test("living hay has rooted, uneven growth and seed heads within a single indexed draw", () => {
  const parts = createWildsResourceMarkers();
  const repeat = createWildsResourceMarkers();
  const lot = new THREE.SphereGeometry(.065, 6, 5);
  const tuft = parts.hayTuft;
  try {
    assert.deepEqual(Object.keys(parts).sort(), ["capacityPip", "hayTuft"]);
    assert.deepEqual(parts.capacityPip.getAttribute("position").array, lot.getAttribute("position").array);
    assert.equal(tuft.groups.length, 0);
    const position = tuft.getAttribute("position"), color = tuft.getAttribute("color");
    assert.equal(color.count, position.count);
    assert.ok(tuft.index && tuft.index.count / 3 <= 1100);
    assert.ok(tuft.index.array.every(index => index < position.count));
    for (const key of ["position", "color", "normal"]) {
      const values = tuft.getAttribute(key).array;
      assert.ok(values.every(Number.isFinite));
      assert.deepEqual(values, repeat.hayTuft.getAttribute(key).array);
    }
    const tips = new Set<number>();
    let roots = 0, foliage = 0;
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i);
      if (y < 0) {
        roots++;
        assert.ok(Math.abs(y - HAY_ROOT) < 1e-6);
        assert.ok(color.getY(i) < .12);
      }
      if (y > .65) tips.add(Math.round(y * 100));
      if (y > .15 && y < .5) foliage++;
      assert.ok(Math.hypot(position.getX(i), position.getZ(i)) < .75);
    }
    assert.ok(roots >= 120 && foliage >= 100 && tips.size > 12);
    tuft.computeBoundingBox();
    assert.ok(tuft.boundingBox!.max.y > .75 && tuft.boundingBox!.max.y < 1.1);
  } finally {
    for (const part of [...Object.values(parts), ...Object.values(repeat), lot]) part.dispose();
  }
});

test("hay remains reachable from each side at full height and after cutting, with no marker beyond the patch", () => {
  const { hayTuft, capacityPip } = createWildsResourceMarkers();
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true });
  const tuft = new THREE.Mesh(hayTuft, material);
  const ray = new THREE.Raycaster();
  try {
    for (const growth of [1, .58, .16]) {
      tuft.scale.y = growth;
      tuft.position.y = HAY_ROOT * (1 - growth);
      tuft.updateMatrixWorld();
      for (let i = 0; i < 8; i++) {
        const dir = new THREE.Vector3(Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4));
        ray.ray.origin.copy(dir).setY(tuft.position.y + growth * .19);
        ray.ray.direction.copy(dir).negate();
        assert.ok(ray.intersectObject(tuft).length);
        ray.ray.origin.copy(dir).setY(2);
        ray.ray.direction.set(0, -1, 0);
        assert.equal(ray.intersectObject(tuft).length, 0);
      }
    }
  } finally {
    material.dispose();
    capacityPip.dispose();
    hayTuft.dispose();
  }
});
