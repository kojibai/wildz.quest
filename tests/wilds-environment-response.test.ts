import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createWildsEnvironmentResponse, wildsAmbientResponse, writeWildsExplorerDisturbance } from "../src/features/play/wilds-environment-response";
import { WILDS_EXPLORER_SHIN, WILDS_EXPLORER_THIGH, wildsPlantedLegTilt, wildsSlopingAnkleDrop } from "../src/features/play/wilds-explorer-footing";
import { createWildsWaterSurface } from "../src/features/play/wilds-water-surface";

test("wildlife responds within its own medium, quietly at rest, with no wake from deep dives or reduced motion", () => {
  const field = createWildsEnvironmentResponse();
  writeWildsExplorerDisturbance(field, 0, undefined, 0, 0, 1);
  assert.equal(wildsAmbientResponse(field, false, .5, 2.6, 0), 0);
  writeWildsExplorerDisturbance(field, 0, undefined, 0, 1, 1);
  assert.ok(wildsAmbientResponse(field, false, .5, 2.6, 0) > .5);
  assert.equal(wildsAmbientResponse(field, false, .5, 8, 0), 0);
  assert.equal(wildsAmbientResponse(field, true, 0, 0, .5), 0);
  assert.equal(field.wake, 0);
  writeWildsExplorerDisturbance(field, -4, 1.7, 0, 1, 1);
  assert.equal(field.wake, 0);
  assert.ok(wildsAmbientResponse(field, true, .5, -3, .5) > .5);
  writeWildsExplorerDisturbance(field, -3, 0, 0, 1, 0);
  assert.equal(field.wake, 0);
  assert.equal(wildsAmbientResponse(field, true, .5, -3, .5), 0);
});

test("wake follows the same swimmer across patch rebases and stays off decorative rivers", () => {
  const field = createWildsEnvironmentResponse();
  field.rain = .37;
  writeWildsExplorerDisturbance(field, -2.41, 0, -Math.PI / 2, 1, 1);
  const player = { x: 5193, z: -31508 };
  const scene = new THREE.Scene();
  for (const river of [false, true]) {
    const water = createWildsWaterSurface(river);
    const shader = { ...THREE.ShaderLib.physical, uniforms: {} } as Parameters<typeof water.compile>[0];
    water.compile(shader, {} as THREE.WebGLRenderer);
    assert.match(shader.fragmentShader, /wildsSwimmer/);
    for (const x of [5184, 5160]) {
      water.update(x, -31524, 10, scene, undefined, field, player);
      const activity = shader.uniforms.wildsActivity.value as THREE.Vector2;
      assert.equal(activity.x, river ? 0 : 1);
      assert.equal(activity.y, field.rain);
      if (river) continue;
      const swimmer = shader.uniforms.wildsSwimmer.value as THREE.Vector4;
      assert.equal(swimmer.x - x % 192 + x, player.x);
      assert.equal(swimmer.y - (-31524 % 192) - 31524, player.z);
      assert.equal(swimmer.z, 1);
      assert.ok(Math.abs(swimmer.w) < 1e-8);
    }
    water.update(0, 0, 0, scene);
    assert.equal(shader.uniforms.wildsActivity.value.lengthSq(), 0);
  }
});

test("front and rear ankle heights follow the admitted grade within reach, with a steady supporting leg", () => {
  assert.equal(wildsSlopingAnkleDrop(.59, .2, 0), .59);
  assert.ok(wildsSlopingAnkleDrop(.59, .2, .3) < .59);
  const downhill = wildsSlopingAnkleDrop(.59, -.2, .3);
  const limit = wildsSlopingAnkleDrop(.69, -.2, .3);
  assert.ok(Math.abs(Math.hypot(limit,.2) - (WILDS_EXPLORER_THIGH + WILDS_EXPLORER_SHIN - .001)) < 1e-8);
  assert.ok(downhill > .59);
  assert.ok(Math.hypot(downhill,.2) <= WILDS_EXPLORER_SHIN + WILDS_EXPLORER_THIGH);
  const tilt = wildsPlantedLegTilt(.03, .04, .59, -1);
  assert.ok(Math.abs(.03 + Math.tan(tilt + .04) * .59) < .00001);
  assert.ok(Math.abs(wildsPlantedLegTilt(.03, .04, .59, 1)) < Math.abs(tilt));
});
