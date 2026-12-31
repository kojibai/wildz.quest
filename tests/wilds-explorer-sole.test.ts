import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { prepareWildsSiteRuntime, wildsVisibleFootSupport } from "../src/features/play/wilds-site-runtime";
import { createWildsTerrainPatchStream } from "../src/features/play/wilds-terrain-stream";
import { frameHeight } from "../src/features/play/wilds-addressed-terrain";
import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { wildsStepClearance, wildsWalkingFootLift } from "../src/features/play/wilds-explorer-gait";
import { wildsSeamTilt, wildsSoleGap, wildsAnkleCorrection, wildsLandingApproach } from "../src/features/play/wilds-explorer-footing";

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
        point.set(.09 * point.x * (1 - .12*point.z), .07 * Math.max(-.61, .9*point.y), .17*point.z - .055).applyMatrix4(m);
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
      p.set(.09 * p.x * (1 - .12*p.z), .07 * Math.max(-.61, .9*p.y), .17*p.z - .055).applyMatrix4(pose);
      expected = Math.min(expected, 3 + p.y - height(p.x));
    }
    assert.ok(Math.abs(wildsSoleGap(pose.elements, 0, 0, 3, height) - expected) < .000001);
  }
});

test("level ankles still meet a rising ridge under the outside edge of the right shoe", () => {
  const x = 5814.25, z = -34218.5, space = "wildz.space.outer.v1";
  const site = prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(45, -268));
  const {visibleLoam} = createWildsTerrainPatchStream()(484, -2852, 4, 8, []);
  const floor = frameHeight(x,z);
  const support = (px: number, pz: number) => wildsVisibleFootSupport(site, space, px, pz, visibleLoam(px,pz), floor);
  const left = support(x-.097,z), right = support(x+.097,z);
  assert.ok(Math.abs(left-right) < .001);
  const pose = new THREE.Matrix4().makeRotationX(-.11).scale(new THREE.Vector3(.81,.81,.81));
  pose.setPosition(.097, -.003, 0);
  const gap = wildsSoleGap(pose.elements, x, z, floor, support);
  assert.ok(gap < -.025 && gap > -.04, String(gap));
  const tilt = wildsSeamTilt(-.002, gap, 0, 0, 0);
  assert.ok(tilt < 0 && tilt >= -.07);
  assert.equal(wildsSeamTilt(-.002, gap, -.16, .02, 0), tilt);
  assert.equal(wildsSeamTilt(gap, -.002, 0, 0, 0), -tilt);
  assert.equal(wildsSeamTilt(gap, gap, 0, 0, 0), 0);
  assert.equal(wildsSeamTilt(gap, -.002, .3, 0, 0), 0);
  pose.elements[12] += .49 * Math.sin(tilt);
  const insetGap = wildsSoleGap(pose.elements, x, z, floor, support);
  assert.ok(Math.abs(insetGap) < .008, String(insetGap));
  pose.elements[13] -= insetGap + .002;
  assert.ok(Math.abs(wildsSoleGap(pose.elements, x, z, floor, support) + .002) < 1e-6);
});

test("the first summit step clears the lip without extending the downhill leg over the cliff", () => {
  // Initial right sole distance, scale and swing from the 5830, -34212 departure.
  const scale = .8093, gap = -.1059, lift = .0245;
  const delta = wildsAnkleCorrection(gap, .005, scale, lift, .7751, false);
  assert.ok(delta < -.11);
  assert.ok(Math.abs(gap - delta * scale - (lift * scale - .005)) < 1e-7);
  assert.equal(wildsAnkleCorrection(3, .005, scale, 0, .5, false), .11);
  assert.ok(.31 + wildsAnkleCorrection(-.8,.002,scale,0,.31,false) >= .22);
});

test("a falling knee absorbs uphill contact before landing with no downward reach into air", () => {
  assert.equal(wildsLandingApproach(-30, .024), true);
  assert.equal(wildsLandingApproach(-30, .51), false);
  assert.equal(wildsLandingApproach(2, .024), false);
  assert.equal(wildsLandingApproach(undefined, 0), false);
  const delta = wildsAnkleCorrection(-.17, .002, .81, 0, .61, true);
  assert.ok(Math.abs(-.17 - .81 * delta + .002) < 1e-7);
  assert.equal(wildsAnkleCorrection(.062,.002,.81,0,.61,true),0);
});

test("stationary boots support the heel and ball at the same level on terrain and separate decks", async () => {
  const { wildsBootHeight, WILDS_EXPLORER_BOOT_SOLE } = await import("../src/features/play/wilds-explorer-footing");
  const boot = new THREE.SphereGeometry(1, 12, 8);
  const p = boot.getAttribute("position");
  let heel = 0, ball = 0;
  for (let i = 0; i < p.count; i++) {
    const y = .07 * wildsBootHeight(p.getY(i));
    assert.ok(y >= -WILDS_EXPLORER_BOOT_SOLE);
    if (y === -WILDS_EXPLORER_BOOT_SOLE) {
      const z = .17 * p.getZ(i) - .055;
      if (z > .04) heel++;
      if (z < -.15) ball++;
    }
  }
  assert.ok(heel >= 3 && ball >= 3);
  boot.dispose();
  for (const tilt of [0, .08, -.14]) {
    const pose = new THREE.Matrix4().makeRotationX(tilt).setPosition(0, WILDS_EXPLORER_BOOT_SOLE, 0);
    const flat = wildsSoleGap(pose.elements, 10, 11, 20, undefined);
    assert.ok(Math.abs(flat - wildsSoleGap(pose.elements, 10, 11, 20, () => 20)) < 1e-7);
    if (!tilt) assert.ok(Math.abs(flat) < 1e-7);
  }
});

test("the final stagger keeps each ankle over its landing point without holding the heel up", async () => {
  const { writeWildsRollingFoot, WILDS_EXPLORER_THIGH, WILDS_EXPLORER_SHIN } = await import("../src/features/play/wilds-explorer-footing");
  for (const running of [true, false]) for (const reach of [-.105, -.04, .04, .105]) {
    const thigh = { x: 0 }, shin = { x: 0 }, boot = { x: 0 };
    let lastPitch = Infinity;
    for (const weight of [1, .75, .5, .25, 0]) {
      writeWildsRollingFoot(thigh, shin, boot, .65, reach, 0, running, weight);
      const pitch = Math.abs(thigh.x + shin.x + boot.x);
      assert.ok(pitch < lastPitch);
      lastPitch = pitch;
      const forward = WILDS_EXPLORER_THIGH * Math.sin(thigh.x) + WILDS_EXPLORER_SHIN * Math.sin(thigh.x + shin.x);
      assert.ok(Math.abs(forward - reach) < 1e-6);
    }
    assert.ok(lastPitch < 1e-7);
  }
});
