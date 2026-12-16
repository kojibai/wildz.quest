import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, Vector3 } from "three";
import { createWildsSleepingRigPlacement, projectWildsGroundSleepPose, sameWildsSleepSupport } from "../src/features/play/wilds-sleep-contact";

test("sleep uses the visible body support on a slope and a raised mattress", () => {
  const parent = new Group(), root = new Group();
  parent.position.set(23, 12, -14);
  parent.add(root);
  root.scale.setScalar(.87);
  const body = new Mesh(new BoxGeometry(.4, 1.24, .37));
  body.position.y = .72;
  root.add(body);
  const bag = new Mesh(new BoxGeometry(1, 1, 1));
  bag.position.z = 2;
  bag.visible = false;
  root.add(bag);
  const bed = { position: [0, .5, 0] as const, surfaceY: .3, heading: Math.PI / 2, pitch: Math.PI / 2 };
  const ground = projectWildsGroundSleepPose(x => .18 * x);
  const placement = createWildsSleepingRigPlacement();
  for (const pose of [ground, bed]) {
    root.rotation.set(pose.pitch, pose.heading, 0, "YXZ");
    root.position.set(pose.position[0], pose.position[1], pose.position[2]);
    root.position.y = placement(root, pose);
    root.updateWorldMatrix(true, true);
    const vertex = new Vector3();
    const distances = Array.from({ length: body.geometry.attributes.position.count }, (_, index) => {
      vertex.fromBufferAttribute(body.geometry.attributes.position, index);
      parent.worldToLocal(body.localToWorld(vertex));
      const relativeSurface = pose.surfaceY! + (vertex.x - pose.position[0]) * ("slopeX" in pose ? pose.slopeX ?? 0 : 0);
      return vertex.y - relativeSurface;
    });
    assert.ok(Math.abs(Math.min(...distances) - .002) < .000001);
    assert.ok(sameWildsSleepSupport(pose, { ...pose }));
  }
});

test("sleep at the 5320, -33557 summit stays supported from the corners and center at rest", async () => {
  const { admitWildsDiscoveryPhysicalNeighborhood } = await import("../src/features/play/wilds-discovery-sites");
  const { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY } = await import("../src/features/play/wilds-site-runtime");
  const { wildsSummitRestCenter } = await import("../src/features/play/wilds-sleep-contact");
  const physical = admitWildsDiscoveryPhysicalNeighborhood(41,-263);
  const runtime = prepareWildsSiteRuntime(physical);
  const height = (x:number,z:number) => wildsSiteRuntimeGroundY(runtime,"wildz.space.outer.v1",x,z,-10);
  for (const [x,z] of [[5320,-33557],[5320.921,-33556.7],[5319.5695,-33558.3]] as const) {
    const y = height(x,z);
    const center = wildsSummitRestCenter(physical.climbingLandmarks,x,y,z);
    assert.ok(center);
    const ground = (dx:number,dz:number) => height(x+dx,z+dz)-y;
    const pose = projectWildsGroundSleepPose(ground,center);
    assert.ok(Math.abs(pose.pitch-Math.PI/2)<.13);
    for (let i=0;i<=16;i++) for (const side of [-.2,0,.2]) {
      const dx = pose.position[0]+side, dz = pose.position[2]-1.45*i/16;
      const offset = pose.surfaceY!+(dz-pose.position[2])*pose.slopeZ!-ground(dx,dz);
      assert.ok(offset >= -.006 && offset < .14, String(offset));
    }
  }
});

test("the short 6486, -35492 cap supports the sleeper without tipping the boots up over the edge",async()=>{
  const {admitWildsDiscoveryPhysicalNeighborhood}=await import("../src/features/play/wilds-discovery-sites");
  const {prepareWildsSiteRuntime,wildsSiteRuntimeGroundY}=await import("../src/features/play/wilds-site-runtime");
  const {wildsSummitRestCenter}=await import("../src/features/play/wilds-sleep-contact");
  const physical=admitWildsDiscoveryPhysicalNeighborhood(50,-278);
  const runtime=prepareWildsSiteRuntime(physical);
  const floor=(x:number,z:number)=>wildsSiteRuntimeGroundY(runtime,"wildz.space.outer.v1",x,z,-10);
  for(const [x,z] of [[6486,-35492],[6485.93,-35491.93],[6486.27,-35492.52],[6486.60,-35492.05]]){
    const y=floor(x,z);
    const cap=wildsSummitRestCenter(physical.climbingLandmarks,x,y,z);
    assert.ok(cap && cap.alongZ && cap.halfRun<.725);
    const pose=projectWildsGroundSleepPose((dx,dz)=>floor(x+dx,z+dz)-y,cap);
    assert.ok(Math.abs(pose.pitch-Math.PI/2)<.1);
    for(const dx of [-.2,0,.2]) for(const dz of [-.45,0,.45]){
      const plane=y+pose.surfaceY!+(cap.z+dz-pose.position[2])*pose.slopeZ!;
      const gap=plane-floor(x+cap.x+dx,z+cap.z+dz);
      assert.ok(gap>-.004 && gap<.12,String(gap));
    }
  }
});
