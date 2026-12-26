import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { wildsStepClearance, wildsWalkingFootLift } from "../src/features/play/wilds-explorer-gait";
import { wildsSoleGap } from "../src/features/play/wilds-explorer-footing";

test("planted soles measure signed clearance against rotated steep ramps at world scale", () => {
  const boot = new THREE.SphereGeometry(1, 12, 8).getAttribute("position");
  const point = new THREE.Vector3();
  for (const grade of [-1.6, -.3, 0, .9, 1.9]) {
    for (const yaw of [0, .7, Math.PI, 4]) {
      const m = new THREE.Matrix4().makeRotationY(yaw)
        .multiply(new THREE.Matrix4().makeRotationX(Math.atan(grade)))
        .scale(new THREE.Vector3(.84, .84, .84)).setPosition(.09, .054, -.13);
      const loam = (x: number, z: number) => 8 - grade * ((z + 4)*Math.cos(yaw) + (x - 68)*Math.sin(yaw));
      let expected = Infinity;
      for (let i = 0; i < boot.count; i++) {
        point.fromBufferAttribute(boot, i);
        if (point.y > 0) continue;
        point.set(.09 * point.x * (1 - .12*point.z), .07 * Math.max(-.61, .65*point.y), .17*point.z - .055).applyMatrix4(m);
        expected = Math.min(expected, 8 + point.y - loam(68 + point.x, -4 + point.z));
      }
      const gap = wildsSoleGap(m.elements, 68, -4, 8, (x,z,field) => field!(x,z), loam);
      assert.ok(Math.abs(gap - expected) < 1e-6, `${grade} / ${yaw}: ${gap} vs ${expected}`);
    }
  }
});

test("each sole takes the higher support at a trail seam and ignores missing ground", () => {
  const m = new THREE.Matrix4().makeTranslation(0, .05, 0).elements;
  const seam = (_x: number, z: number) => z < -.1 ? .03 : NaN;
  assert.ok(wildsSoleGap(m, 0, 0, 0, seam) < -.02);
  assert.equal(wildsSoleGap(m, 0, 1, 0, seam), Infinity);
});

test("braking on either foot passes through double support as the prior step comes down", () => {
  for (const sign of [-1, 1] as const) {
    for (const sway of [0, .1, .5, .86, 1]) {
      assert.equal(Math.abs(wildsStepClearance(sign*sway, .106, sign, 0)), wildsWalkingFootLift(sign*sway, sign, .106));
    }
    assert.equal(wildsStepClearance(sign*.5, .1, sign, .025), 0);
    assert.ok(sign * wildsStepClearance(sign*.5, .1, sign, .02) > 0);
    assert.ok(sign * wildsStepClearance(sign*.5, .1, sign, .03) < 0);
  }
});

test("a banked ankle on a steep traverse finds the uphill edge of the boot", () => {
  const shoe = new THREE.SphereGeometry(1, 12, 8).getAttribute("position");
  const p = new THREE.Vector3();
  for (const slope of [-1.73, -.8, .8, 1.73]) {
    const pose = new THREE.Matrix4().makeRotationZ(Math.sign(slope)*.33).setPosition(0, .08, 0);
    const height = (x: number) => 3 + slope*x;
    let expected = Infinity;
    for (let i = 0; i < shoe.count; i++) {
      p.fromBufferAttribute(shoe, i);
      if (p.y > 1e-6) continue;
      p.set(.09 * p.x * (1 - .12*p.z), .07 * Math.max(-.61, .65*p.y), .17*p.z - .055).applyMatrix4(pose);
      expected = Math.min(expected, 3 + p.y - height(p.x));
    }
    assert.ok(Math.abs(wildsSoleGap(pose.elements, 0, 0, 3, height) - expected) < .000001);
  }
});
