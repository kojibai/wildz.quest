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

test("the pull alternates, bends the elbow on recovery and turns the palm independently of the flutter",()=>{
  for (const fps of [30,60,120]) {
    const pose=createWildsExplorerSwimPose();
    const left=pose.leftArm,right=pose.rightArm;
    let reach=0,pull=0,fold=0,open=0,palm=0;
    for(let frame=0;frame<fps*4;frame++){
      writeWildsExplorerSwimPose(pose,-2,.22,30,0,1,1/fps);
      if(frame<fps)continue;
      reach=Math.max(reach,left.shoulder-right.shoulder);
      pull=Math.max(pull,right.shoulder-left.shoulder);
      fold=Math.max(fold,left.elbow);
      open=Math.max(open,right.sweep);
      palm=Math.max(palm,Math.abs(left.palm-right.palm));
      assert.ok(left.elbow>0 && left.elbow<1.7 && left.shoulder<3);
      assert.equal(left.reach,-right.reach);
    }
    assert.ok(reach>2.4 && pull>2.4 && fold>1.5 && open>.9 && palm>.8);
    assert.equal(left,pose.leftArm);
    assert.equal(right,pose.rightArm);
  }
});

test("hovering hands scull, reduced motion keeps a steady pose and the stroke releases on land",()=>{
  const pose=createWildsExplorerSwimPose();
  const angles=new Set<number>();
  for(let i=0;i<90;i++){
    writeWildsExplorerSwimPose(pose,-3,0,Infinity,0,1,1/60);
    angles.add(pose.leftArm.sweep);
  }
  assert.ok(angles.size>50);
  for(let i=0;i<90;i++){
    writeWildsExplorerSwimPose(pose,-3,.22,0,0,0,1/60);
    assert.equal(pose.leftArm.shoulder,.91);
    assert.equal(pose.rightArm.elbow,.66);
    assert.equal(pose.rightArm.palm,.48);
  }
  for(let i=0;i<60;i++)writeWildsExplorerSwimPose(pose,undefined,0,Infinity,0,1,1/60);
  assert.equal(pose.blend,0);
});

test("the same swim start, cruise and coast keep the same stroke across display rates", () => {
  const swims = [30, 60, 120].map(fps => {
    const pose = createWildsExplorerSwimPose();
    const frames: number[][] = [];
    for (let frame = 1; frame <= 3 * fps; frame++) {
      writeWildsExplorerSwimPose(pose, -3, frame <= 2*fps ? .22 : 0, 0, 0, 1, 1/fps);
      if (frame % (fps/30) === 0) frames.push([pose.phase, pose.scull, pose.leftArm.elbow, pose.right.knee]);
    }
    return frames;
  });
  for (const frames of swims.slice(1)) frames.forEach((frame,i) => frame.forEach((value,j) => {
    assert.ok(Math.abs(value - swims[0]![i]![j]!) < 1e-10);
  }));
});

test("elbows and knees unload smoothly at reversal without an abrupt change of velocity", () => {
  for (const offset of [-.0001, .0001]) {
    const pose = createWildsExplorerSwimPose();
    pose.thrust = 1;
    pose.phase = .78 + offset;
    pose.scull = Math.PI + offset;
    writeWildsExplorerSwimPose(pose, -3, .22, 0, 0, 1, 0);
    assert.ok(Math.abs(pose.leftArm.elbow - .19) < .000001);
    assert.ok(Math.abs(pose.left.knee + .11) < .000001);
  }
});
