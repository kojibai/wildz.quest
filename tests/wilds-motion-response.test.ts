import { WILDS_FOOT_PACE } from "../src/features/play/wilds-movement";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createCombatPose, writeCombatPose } from "../src/features/play/wilds-combat-pose";
import { createWildsStance, writeWildsStance } from "../src/features/play/wilds-explorer-footing";
import { createWildsExplorerGait, recordWildsExplorerStep, wildsLegReach, wildsStrideReach, writeWildsExplorerGait } from "../src/features/play/wilds-explorer-gait";
import { writeWildsActorTravel } from "../src/features/play/wilds-companion-gait";
import { prepareWildsSiteRuntime, createWildsFootSupport, wildsVisibleFootSupport } from "../src/features/play/wilds-site-runtime";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";

test("the first accepted stride loads immediately without borrowing from the next step", () => {
  const gait = createWildsExplorerGait();
  const sample = { stride: 0, sway: 0, footPlant: 0, weight: 0, moving: false };
  recordWildsExplorerStep(gait, WILDS_FOOT_PACE.run.step, 0, true);
  writeWildsExplorerGait(sample, gait, 0);
  assert.ok(sample.stride > .10);
  const initial = sample.stride;
  recordWildsExplorerStep(gait, WILDS_FOOT_PACE.run.step, 0, true);
  writeWildsExplorerGait(sample, gait, 0);
  assert.ok(Math.abs(initial - sample.stride) < 1e-12);
  assert.ok(Math.abs(gait.phase + gait.pending - 1.05 / 5.2) < 1e-12);
  assert.ok(wildsStrideReach(WILDS_FOOT_PACE.run.step, true) > wildsStrideReach(.08, true));
  assert.equal(wildsStrideReach(WILDS_FOOT_PACE.run.step, true), wildsStrideReach(15, true));
  recordWildsExplorerStep(gait, 20, 1);
  writeWildsExplorerGait(sample, gait, 1);
  assert.equal(sample.moving, false);
});

test("the loaded ankle holds its forward point across small steps and releases on a warp or turn", () => {
  for (const side of [-1, 1]) for (const heading of [0, .62, Math.PI, -1.22]) {
    const pose = createWildsStance();
    const scale = .82;
    writeWildsStance(pose, 0, 0, 1, heading, scale, .06, -side, true);
    writeWildsStance(pose, -.018 * Math.sin(heading), -.018 * Math.cos(heading), 1, heading, scale, .052, -side, true);
    const loaded = side < 0 ? pose.left : pose.right;
    assert.ok(Math.abs(.018 + loaded * scale - side * .06 * scale) < 1e-12);
    assert.equal(side < 0 ? pose.right : pose.left, -side * .052);
    writeWildsStance(pose, 120, 350, 7, heading, scale, .13, -side, true);
    assert.equal(pose.left, -.13);
    writeWildsStance(pose, 120, 350, 7, heading + 2, scale, .17, -side, true);
    assert.equal(pose.right, .17);
    writeWildsStance(pose, 120, 350, 7, heading, scale, .01, -side, false);
    assert.equal(pose.side, 0);
  }
});

test("cached site buckets preserve each floor, triangle and cell crossing at negative and positive boundaries", () => {
  const physical = admitWildsDiscoveryPhysicalNeighborhood(0, 0);
  const spaceId = "wildz.space.outer.v1";
  for (const y of [.31, .53]) {
    const runtime = prepareWildsSiteRuntime({...physical, surfaces: [...physical.surfaces, {
      id: "bridge", kind: "crossing-floor", siteKey: "bank", spaceId, flooded: false,
      center: {x:-16, y, z:16}, halfExtents: {x:.24, y:.05, z:.33}
    }]});
    const cached = createWildsFootSupport(runtime, spaceId);
    for (let i=0; i<500; i++) {
      const x = -16 + Math.sin(i) * .38, z = 16 + Math.cos(i) * .4;
      const soil = i % 9 === 0 ? NaN : Math.sin(i * .13) * .44;
      const floor = i % 3 === 0 ? 0 : .2;
      assert.equal(cached(x,z,soil,floor), wildsVisibleFootSupport(runtime,spaceId,x,z,soil,floor));
    }
  }
});

test("articulated recoil consumes each contact once and remains bounded through reversal, pause and recovery", () => {
  for (const hz of [30,60,120]) {
    const pose = createCombatPose();
    const hit = Object.freeze({damage:.45,lateral:-.7});
    writeCombatPose(pose, 1/hz, 0, false, hit, 1);
    assert.ok(pose.chest.angle < 0 && pose.bank.angle < 0);
    const before = pose.chest.angle;
    writeCombatPose(pose, 0, 1, false, hit, 1);
    assert.equal(pose.chest.angle, before);
    for (let i=0; i<2*hz; i++) {
      writeCombatPose(pose, i===3 ? 2 : 1/hz, i<5 ? 1 : 0, false, hit, 1);
      for (const part of [pose.chest,pose.head,pose.limbs,pose.bank]) assert.ok(Math.abs(part.angle) <= .52);
    }
    assert.equal(pose.active, false);
    writeCombatPose(pose, 1/hz, 0, true, undefined, 1);
    assert.ok(pose.active);
    writeCombatPose(pose, 1/hz, 1, true, hit, 0);
    assert.equal(pose.head.angle, 0);
    assert.equal(pose.chest.velocity, 0);
  }
});

test("a chamber or arena swap cannot kick the gait into a false sprint", () => {
  const gait = {x:NaN,z:NaN,distance:0,speed:0};
  writeWildsActorTravel(gait,3,7,1/60);
  assert.equal(gait.distance,0);
  writeWildsActorTravel(gait,3.125,7,1/60);
  assert.equal(gait.distance,.125);
  writeWildsActorTravel(gait,65,32,1/60);
  assert.equal(gait.distance,.125);
  assert.equal(gait.speed,0);
});

test("the sprint drives the knee, releases both boots and preserves accepted distance per cycle", async () => {
  const {wildsFlightArc,wildsRecoveryLift} = await import("../src/features/play/wilds-explorer-gait");
  const {WILDS_PAD_SPRINT_STEP} = await import("../src/features/play/wilds-movement");
  assert.equal(wildsFlightArc(0,0),0);
  assert.equal(wildsFlightArc(0,1),1);
  assert.equal(wildsFlightArc(.9,1),0);
  assert.equal(wildsFlightArc(-.9,1),0);
  assert.equal(wildsRecoveryLift(-.8,-.3,1),0);
  assert.ok(wildsRecoveryLift(.8,-.5,1)>wildsRecoveryLift(.8,.5,1));
  for (const hz of [30,60,120]) {
    const gait = createWildsExplorerGait();
    const dt = 1000/hz;
    for (let i=0;i<hz;i++) recordWildsExplorerStep(gait,WILDS_PAD_SPRINT_STEP*dt/45,i*dt,true,dt);
    assert.ok(Math.abs(gait.runMix-1.42)<1e-8);
    assert.ok(Math.abs((gait.phase+gait.pending)%1-(18*.44704/4.52)%1)<1e-8);
    recordWildsExplorerStep(gait,WILDS_FOOT_PACE.walk.step*dt/45,1000,false,dt);
    assert.equal(gait.runMix,0);
  }
});

test("pad cadence and reach grow continuously from a relaxed walk to a sprint", () => {
  const {walk,run}=WILDS_FOOT_PACE;
  const stride={stride:0,footPlant:0,moving:false,weight:0,sway:0};
  let previousReach=0, previousCadence=0;
  for (const step of [walk.step,(walk.step+run.step)/2,run.step,18*.44704*.045]) {
    const running=step>walk.step;
    const gait=createWildsExplorerGait();
    recordWildsExplorerStep(gait,step,0,running,45);
    const reach=wildsLegReach(1,gait,running,.82);
    const cadence=120*step/.045/gait.cycle;
    assert.ok(cadence>previousCadence && cadence<215);
    assert.ok(reach>previousReach && reach<.41);
    assert.equal(wildsLegReach(-1,gait,running,.82),-reach);
    if (!running) {
      assert.equal(reach,wildsStrideReach(step,false));
      assert.equal(gait.cycle,walk.cycle);
      assert.ok(cadence>134 && cadence<136);
      assert.ok(reach * 2 * .82 > .56);
    }
    // At center the planted ankle moves back at the same rate as the root advances.
    gait.phase=.0001; gait.pending=0;
    writeWildsExplorerGait(stride,gait,10);
    const travel=wildsLegReach(stride.stride,gait,running,.82)*.82;
    assert.ok(Math.abs(travel-gait.phase*gait.cycle)<1e-8);
    previousReach=reach;
    previousCadence=cadence;
  }
  assert.ok(previousReach>.4 && previousCadence>210);
});

test("sprint interpolation stays one display tick behind accepted travel across uneven frames", async () => {
  const { wildsAirborneReach } = await import("../src/features/play/wilds-explorer-gait");
  const gait = createWildsExplorerGait();
  const speed = 18 * .44704 / 1000;
  let now = 0;
  for (const dt of [17, 33, 17, 21, 35, 19, 25, 20, 40, 17]) {
    now += dt;
    recordWildsExplorerStep(gait, speed * dt, now, true, dt);
    assert.ok(Math.abs((gait.phase + gait.pending) * gait.cycle - speed * now) < 1e-8);
    assert.ok(Math.abs(gait.pending * gait.cycle - speed * 1000 / 60) < 1e-8);
  }
  const reach = wildsLegReach(1, gait, true, .82);
  assert.equal(wildsAirborneReach(reach, 0), reach);
  assert.equal(wildsAirborneReach(-reach, 0), -reach);
  const lead = wildsAirborneReach(reach, 1), rear = -wildsAirborneReach(-reach, 1);
  assert.ok(lead < rear && rear < .55 && (lead + rear) * .82 > .82);
});
