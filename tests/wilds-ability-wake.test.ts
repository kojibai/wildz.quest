import assert from "node:assert/strict";
import test from "node:test";
import { Object3D, Vector3 } from "three";
import { createAbilityWake, wakeCount, writeWakeParticle } from "../src/features/play/ability-wake";

test("all 24 work particles retain their transformed tips and outward facing triangles in one batch", () => {
  const { positions, indices } = createAbilityWake();
  assert.equal(wakeCount, 24);
  assert.equal(indices.length, 24 * 8 * 3);
  const pose = new Object3D();
  for (let i = 0; i < wakeCount; i++) {
    pose.position.set(i * .01, 1, -1);
    pose.rotation.set(.1 * i, i, .3);
    pose.scale.set(.012, .06, .024);
    pose.updateMatrix();
    writeWakeParticle(positions, i, pose.matrix.elements);
    const tips = Array.from({ length: 6 }, (_, j) => {
      const expected = new Vector3().setComponent(j >> 1, j % 2 ? -1 : 1).applyMatrix4(pose.matrix);
      const actual = new Vector3().fromArray(positions, i * 18 + j * 3);
      assert.ok(actual.distanceTo(expected) < 1e-6);
      return actual;
    });
    for (let j = i * 24; j < (i + 1) * 24; j += 3) {
      const a = tips[indices[j]! - i*6]!, b = tips[indices[j+1]! - i*6]!, c = tips[indices[j+2]! - i*6]!;
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      assert.ok(normal.dot(a.clone().sub(pose.position)) > 0);
    }
  }
});
