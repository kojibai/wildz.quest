import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Group, Mesh, Vector3 } from 'three';
import { WILDS_FOREARM_LENGTH, WILDS_UPPER_ARM_LENGTH } from '../src/features/play/wilds-player-actions';
import { createWildsExplorerLedgePose, prepareWildsExplorerLedgeHands, writeWildsExplorerLedgeHand, writeWildsExplorerLedgePose } from '../src/features/play/wilds-explorer-ledge-pose';
import { beginWildsMantle, startWildsLedgeTraversal, writeWildsLedgePose, WILDS_LEDGE_HANG_HEIGHT, WILDS_LEDGE_STAND_OFF } from '../src/features/play/wilds-ledge-traversal';

function buildArm(parent: Group, side: -1 | 1) {
  const shoulder = new Group(), elbow = new Group(), hand = new Mesh();
  shoulder.position.set(side * .25, .43, 0);
  elbow.position.y = -WILDS_UPPER_ARM_LENGTH;
  hand.position.y = -WILDS_FOREARM_LENGTH;
  shoulder.add(elbow);
  elbow.add(hand);
  parent.add(shoulder);
  return { shoulder, elbow, hand };
}

function fixture(heading: number) {
  const edge = { id: 'ridge', spaceId: 'world', x: 41.5, y: 12, z: -6.25, heading, halfWidth: 1.4 };
  const right = new Vector3(Math.cos(heading), 0, -Math.sin(heading));
  const back = new Vector3(Math.sin(heading), 0, Math.cos(heading));
  const floorY = 9.9;
  const feet = new Vector3(edge.x, edge.y - WILDS_LEDGE_HANG_HEIGHT, edge.z).addScaledVector(back, WILDS_LEDGE_STAND_OFF);
  const grab = startWildsLedgeTraversal(edge, 0, feet);
  const viewOrigin = { x: feet.x, z: feet.z };
  const frame = new Group(), root = new Group(), torso = new Group();
  root.scale.setScalar(.82);
  root.rotation.y = heading;
  frame.add(root);
  root.add(torso);
  const left = buildArm(torso, -1), rightArm = buildArm(torso, 1);
  const motion = createWildsExplorerLedgePose();
  function draw(now: number, motionScale = 1) {
    frame.position.set(grab.actorX - viewOrigin.x, grab.worldY - floorY, grab.actorZ - viewOrigin.z);
    const pose = writeWildsExplorerLedgePose(motion, grab, now, motionScale, root.scale.x);
    torso.position.set(0, pose.spineY, pose.spineZ);
    torso.rotation.set(pose.spinePitch, 0, -pose.lean);
    prepareWildsExplorerLedgeHands(pose, torso, heading);
    for (const [side, arm] of [[-1, left], [1, rightArm]] as const) {
      arm.shoulder.rotation.set(0, 0, 0); arm.elbow.rotation.set(0, 0, 0); arm.hand.rotation.set(0, 0, 0);
      writeWildsExplorerLedgeHand(pose, grab, side, viewOrigin, floorY, root.scale.x, arm.shoulder, arm.elbow, arm.hand);
    }
    return pose;
  }
  function palm(side: -1 | 1) {
    return (side < 0 ? left : rightArm).hand.localToWorld(new Vector3(0, -.049, .022))
      .add(new Vector3(viewOrigin.x, floorY, viewOrigin.z));
  }
  const lip = new Vector3(edge.x, edge.y + .012, edge.z).addScaledVector(back, -.014);
  return { grab, viewOrigin, draw, palm, lip, right };
}

test('the two palms grip the same world-space lip through the catch and origin rebase', () => {
  for (const heading of [0, Math.PI / 2, Math.PI, -.69]) {
    const rig = fixture(heading);
    rig.draw(100);
    rig.viewOrigin.x += 20;
    rig.viewOrigin.z -= 14;
    rig.draw(145);
    for (const side of [-1, 1] as const) {
      const planted = rig.lip.clone().addScaledVector(rig.right, side * .189);
      assert.ok(rig.palm(side).distanceTo(planted) < .014, `contact drift at heading ${heading}, hand ${side}`);
    }
  }
});

test('one hand supports a sideways reach while the other lifts and sets down', () => {
  const rig = fixture(Math.PI / 2);
  rig.draw(100);
  const left = rig.palm(-1), right = rig.palm(1);
  rig.grab.targetAlong += .06;
  for (let step = 0; step < 3; step++) writeWildsLedgePose(rig.grab, .1);
  rig.draw(255);
  assert.ok(rig.palm(-1).distanceTo(left) < .014);
  assert.ok(rig.palm(1).y > right.y + .035);
  assert.ok(rig.palm(1).distanceTo(right) > .10);
  rig.draw(445);
  rig.draw(635);
  assert.ok(Math.abs(rig.palm(1).y - rig.lip.y) < .014);
  assert.ok(rig.palm(-1).distanceTo(left) < .014);
});

test('the mantle tucks the leading leg and recovers to a standing pose', () => {
  const rig = fixture(0);
  const hang = rig.draw(100, 0);
  const leftDrop = hang.leftDrop;
  beginWildsMantle(rig.grab);
  for (let step = 0; step < 4; step++) writeWildsLedgePose(rig.grab, .09);
  const early = rig.draw(450, 0);
  assert.ok(early.leftDrop < leftDrop - .17);
  assert.ok(early.spinePitch < -.70);
  for (let step = 0; step < 6; step++) writeWildsLedgePose(rig.grab, .09);
  const standing = rig.draw(970, 0);
  assert.equal(standing.spinePitch, 0);
  assert.equal(standing.hipY, .732);
  assert.ok(Math.abs(standing.leftReach) < 1e-12);
});
