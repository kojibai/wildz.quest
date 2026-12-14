import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWildsExplorerFin } from '../src/features/play/wilds-explorer-fin';
import { createWildsExplorerSwimPose, writeWildsExplorerSwimPose } from '../src/features/play/wilds-explorer-swim-pose';

test('flutter never banks a hovering, cruising, ascending or diving explorer', () => {
  for (const fps of [30, 60, 120]) {
    const pose = createWildsExplorerSwimPose();
    for (const [step, rise] of [[0, 0], [.2, 0], [.2, 1], [.2, -1]] as const) {
      let minFlex = 0, maxFlex = 0;
      for (let i = 0; i < 2 * fps; i++) {
        writeWildsExplorerSwimPose(pose, -5 + rise * i / fps, step, 10, 0, 1, 1 / fps);
        assert.equal(Math.abs(pose.bank), 0);
        assert.equal(pose.left.flex, -pose.right.flex);
        minFlex = Math.min(minFlex, pose.left.flex);
        maxFlex = Math.max(maxFlex, pose.left.flex);
      }
      assert.ok(minFlex < -.1 && maxFlex > .1);
    }
  }
});

test('swim lean follows only the turn and releases while fins keep moving', () => {
  const pose = createWildsExplorerSwimPose();
  const steer = (turn: number, motion = 1) => {
    writeWildsExplorerSwimPose(pose, -3, .2, 10, turn, motion, 1 / 60);
    return pose.bank;
  };
  const left = steer(.1);
  assert.ok(left < 0);
  assert.equal(steer(-.1), -left);
  assert.equal(Math.abs(steer(0)), 0);
  assert.ok(pose.left.flex !== 0);
  assert.equal(Math.abs(steer(.1, 0)), 0);
});

test('accepted swim travel drives staggered ankle kicks and builds smoothly from a hover', () => {
  const pose = createWildsExplorerSwimPose();
  for (let i = 0; i < 60; i++) writeWildsExplorerSwimPose(pose, -3, 0, Infinity, 0, 1, 1 / 60);
  assert.ok(pose.blend > .99);
  assert.equal(pose.thrust, 0);
  for (let i = 0; i < 60; i++) writeWildsExplorerSwimPose(pose, -3, .20, 45, 0, 1, 1 / 60);
  assert.ok(pose.thrust > .98 && pose.pitch < -1.4);
  assert.ok(pose.left.ankle < -1 && pose.right.ankle < -1);
  assert.equal(pose.left.flex, -pose.right.flex);
  writeWildsExplorerSwimPose(pose, -3, 0, 120, 0, 1, 1 / 60);
  assert.ok(pose.thrust > .8, 'a released kick coasts');
  for (let i = 0; i < 60; i++) writeWildsExplorerSwimPose(pose, undefined, 0, Infinity, 0, 1, 1 / 60);
  assert.equal(pose.blend, 0);
});

test('vertical travel steers pitch while reduced motion holds the equipment and neutral flutter', () => {
  const ascend = createWildsExplorerSwimPose(), descend = createWildsExplorerSwimPose();
  for (let i = 0; i < 20; i++) {
    writeWildsExplorerSwimPose(ascend, -3 + i / 60, 0, Infinity, 0, 0, 1 / 60);
    writeWildsExplorerSwimPose(descend, -3 - i / 60, 0, Infinity, 0, 0, 1 / 60);
  }
  assert.ok(ascend.pitch > descend.pitch + .2);
  assert.equal(ascend.blend, 1);
  assert.ok(Math.abs(ascend.left.flex) === 0 && Math.abs(descend.right.flex) === 0);
});

test('the fin morph deforms the distal blade and keeps the boot pocket fixed', () => {
  const geometry = createWildsExplorerFin();
  const rest = geometry.getAttribute('position');
  const [loaded, unloaded] = geometry.morphAttributes.position ?? [];
  assert.ok(loaded && unloaded);
  let blade = 0, socket = 0;
  for (let i = 0; i < rest.count; i++) {
    if (rest.getZ(i) < -.55) {
      assert.ok(loaded.getY(i) > rest.getY(i) && unloaded.getY(i) < rest.getY(i));
      blade++;
    } else if (rest.getZ(i) > -.24) {
      assert.equal(loaded.getY(i), rest.getY(i));
      assert.equal(unloaded.getY(i), rest.getY(i));
      socket++;
    }
  }
  assert.ok(blade > 20 && socket > 20);
  geometry.dispose();
});
