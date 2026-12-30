import { createWildsCrewPathStepState, planWildsCrewPathNearTarget, wildsCrewRouteNeedsReplan, writeWildsCrewFollowingStep } from "../src/features/play/wilds-crew-navigation";
import { emptyAdventureCondition } from "../src/features/play/adventure/card-condition";
import assert from "node:assert/strict";
import { test } from "node:test";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import { prepareWildsSiteRuntime } from "../src/features/play/wilds-site-runtime";
import { canWildsCrewTravel, createWildsCrewPhysicalSampler } from "../src/features/play/wilds-crew-physical-navigation";
import { wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";
import type { WildsTerrainObstacle } from "../src/features/play/wilds-terrain-obstacles";

const physical = admitWildsDiscoveryPhysicalNeighborhood(0, 0);
const runtime = prepareWildsSiteRuntime({ ...physical, mountainFields: [], surfaces: [], solids: [], ceilings: [], waterVolumes: [], sites: [], portals: [], encounterVolumes: [] });
const from = { x: 0, y: wildsTerrainElevation(0, 0), z: 0 };
const to = { x: 1.6, y: wildsTerrainElevation(1.6, 0), z: 0 };
const wall: WildsTerrainObstacle = { id: "canonical-thin-wall", kind: "structure", material: "solid", position: { x: .8, y: from.y + .75, z: 0 }, radius: 1.1, shape: { kind: "box", halfX: .005, halfY: .75, halfZ: 1 }, visualScale: 1 };
const output = () => ({ allowed: false, y: NaN });

test("accompanying climbers follow the admitted mountain skin while walls still block", () => {
  const mountain = { id: "test-mountain", siteKey: "mountain", spaceId: "wildz.space.outer.v1" as const,
    center: { x: 0, y: 7, z: 0 }, halfExtents: { x: 2, y: 7, z: 2 }, columns: 2, rows: 2,
    nodes: [-2, 2].flatMap(z => [-2, 2].map(x => ({ x, z, baseY: 0, topY: 7 + x * 2 }))) };
  const mountainRuntime = prepareWildsSiteRuntime({ ...runtime.physical, mountainFields: [mountain] });
  const start = { x: 0, y: 7, z: 0 }, end = { x: .6, y: 8.2, z: 0 }, out = output();
  const input = { runtime: mountainRuntime, spaceId: mountain.spaceId, obstacles: [], originX: 0, originZ: 0, canClimb: true };
  createWildsCrewPhysicalSampler({ ...input, canClimb: false })(start, end, "walk", out);
  assert.equal(out.allowed, false);
  createWildsCrewPhysicalSampler(input)(start, end, "walk", out);
  assert.equal(out.allowed, true);
  assert.ok(Math.abs(out.y - 8.2) < .00001);
  createWildsCrewPhysicalSampler({ ...input, obstacles: [{ ...wall, position: { x: .3, y: 8, z: 0 } }] })(start, end, "walk", out);
  assert.equal(out.allowed, false);
});

test("canonical swept obstacle test rejects a thin wall between clear endpoints", () => {
  const sample = createWildsCrewPhysicalSampler({ runtime, spaceId: "wildz.space.outer.v1", obstacles: [], originX: 0, originZ: 0 });
  const out = output(); sample(from, to, "walk", out); assert.equal(out.allowed, true);
  const blocked = createWildsCrewPhysicalSampler({ runtime, spaceId: "wildz.space.outer.v1", obstacles: [wall], originX: 0, originZ: 0 });
  blocked(from, to, "walk", out); assert.equal(out.allowed, false);
});

test("walk sampler refuses unsupported locomotion, uncovered caves, and distant movement", () => {
  const sample = createWildsCrewPhysicalSampler({ runtime, spaceId: "wildz.space.outer.v1", obstacles: [], originX: 0, originZ: 0 });
  const out = output();
  sample(from, to, "flight", out); assert.equal(out.allowed, false);
  sample(from, to, "swim", out); assert.equal(out.allowed, false);
  sample(from, { ...to, x: 40 }, "walk", out); assert.equal(out.allowed, false);
  const cave = createWildsCrewPhysicalSampler({ runtime, spaceId: "missing-cave", obstacles: [], originX: 0, originZ: 0 });
  cave(from, to, "walk", out); assert.equal(out.allowed, false);
});

test("obstacle budget fails closed instead of scanning an unbounded neighborhood", () => {
  const sample = createWildsCrewPhysicalSampler({ runtime, spaceId: "wildz.space.outer.v1", obstacles: Array.from({ length: 4097 }, (_, i) => ({ ...wall, id: String(i) })), originX: 0, originZ: 0 });
  const out = output(); sample(from, from, "walk", out); assert.equal(out.allowed, false);
});

test("cave floor support is required continuously and flooded floors are refused", () => {
  const surface = { id: "floor", siteKey: "cave", spaceId: "cave", kind: "interior-floor" as const, center: { x: 0, y: -10, z: 0 }, halfExtents: { x: 1, y: .1, z: 3 }, flooded: false };
  const caveRuntime = prepareWildsSiteRuntime({ ...runtime.physical, surfaces: [surface] });
  const cave = createWildsCrewPhysicalSampler({ runtime: caveRuntime, spaceId: "cave", obstacles: [], originX: 0, originZ: 0 });
  const a = { x: 0, y: -10, z: 0 }, out = output();
  cave(a, { ...a, x: .5 }, "walk", out); assert.equal(out.allowed, true); assert.equal(out.y, -10);
  cave(a, { ...a, x: 1.5 }, "walk", out); assert.equal(out.allowed, false);
  const flooded = createWildsCrewPhysicalSampler({ runtime: prepareWildsSiteRuntime({ ...runtime.physical, surfaces: [{ ...surface, flooded: true }] }), spaceId: "cave", obstacles: [], originX: 0, originZ: 0 });
  flooded(a, a, "walk", out); assert.equal(out.allowed, false);
});

test("fractional frame steps tolerate canonical coordinate quantization", () => {
  const sample = createWildsCrewPhysicalSampler({ runtime, spaceId: "wildz.space.outer.v1", obstacles: [], originX: 0, originZ: 0 });
  const a = { x: .0135783, z: .0463827, y: wildsTerrainElevation(.0135783, .0463827) };
  const b = { x: .02493042, z: .06820398, y: wildsTerrainElevation(.02493042, .06820398) };
  const out = output(); sample(a, b, "walk", out);
  assert.equal(out.allowed, true); assert.ok(Number.isFinite(out.y));
});

test("travel readiness fails closed for tired, injured, resting, dead and missing conditions", () => {
  const condition = emptyAdventureCondition("worker");
  assert.equal(canWildsCrewTravel(condition), true);
  assert.equal(canWildsCrewTravel(undefined), false);
  assert.equal(canWildsCrewTravel({ ...condition, fatigue: 85 }), false);
  assert.equal(canWildsCrewTravel({ ...condition, life: "dead" }), false);
  assert.equal(canWildsCrewTravel({ ...condition, injuries: [{ id: "injury", sourceEventId: "event", severity: 2, kind: "limb" }] }), false);
  assert.equal(canWildsCrewTravel({ ...condition, recovery: { state: "resting", trauma: 20, lastEventId: "event" } }), false);
});

test("planned canonical terrain routes advance repeatedly and physically recall to origin", async () => {
  const { planWildsCrewPath, createWildsCrewPathStepState, writeWildsCrewPathStep } = await import("../src/features/play/wilds-crew-navigation");
  const sampleSegment = createWildsCrewPhysicalSampler({ runtime, spaceId: "wildz.space.outer.v1", obstacles: [], originX: 0, originZ: 0 });
  const authority = { mode: "walk" as const, permittedModes: ["walk" as const], sampleSegment };
  const position = { ...from };
  for (const target of [to, from]) {
    const planned = planWildsCrewPath({ ...authority, start: position, target, cellSize: .8, maxNodes: 96 });
    assert.equal(planned.reason, "path");
    const state = createWildsCrewPathStepState();
    for (let i = 0; i < 200 && state.reason !== "arrived"; i++) {
      const before = { ...position };
      writeWildsCrewPathStep(position, planned.waypoints, state, { ...authority, speed: 5.5, deltaSeconds: 1 / 60 });
      assert.ok(Math.hypot(position.x - before.x, position.y - before.y, position.z - before.z) <= 5.5 / 60 + .000001);
      assert.notEqual(state.reason, "blocked");
    }
    assert.equal(state.reason, "arrived"); assert.ok(Math.hypot(position.x - target.x, position.z - target.z) < .000001);
  }
});


test("moving follow commits to tree and rock detours without timer cursor resets or collision crossing", () => {
  const tree: WildsTerrainObstacle = { ...wall, id: "tree", kind: "tree", position: { x: 1.6, y: wildsTerrainElevation(1.6, 0), z: 0 }, radius: .45, shape: { kind: "cylinder", radius: .45, height: 3 } };
  const rock: WildsTerrainObstacle = { ...tree, id: "rock", kind: "rock", position: { x: 3.2, y: wildsTerrainElevation(3.2, .7), z: .7 }, radius: .5, shape: { kind: "cylinder", radius: .5, height: 1 } };
  const sampleSegment = createWildsCrewPhysicalSampler({ runtime, spaceId: "wildz.space.outer.v1", obstacles: [tree, rock], originX: 0, originZ: 0 });
  const authority = { mode: "walk" as const, permittedModes: ["walk" as const], sampleSegment };
  const position = { ...from }, target = { x: 3.2, z: 0, y: wildsTerrainElevation(3.2, 0) };
  const routeState = createWildsCrewPathStepState(), directState = createWildsCrewPathStepState(), direct = [target];
  let route: readonly Readonly<typeof position>[] = [], replans = 0;
  for (let frame = 0; frame < 900; frame++) {
    target.x = 3.2 + Math.min(1.6, frame / 60 * .8); target.y = wildsTerrainElevation(target.x, target.z);
    if (frame % 18 === 0 && wildsCrewRouteNeedsReplan(route, routeState, directState)) {
      const planned = planWildsCrewPathNearTarget({ ...authority, start: position, target, cellSize: .6, maxNodes: 192, maxDistance: 24 });
      assert.equal(planned.reason, "path"); route = planned.waypoints; routeState.waypointIndex = 0; routeState.reason = "moving"; replans++;
    }
    const before = { ...position };
    writeWildsCrewFollowingStep(position, target, route, routeState, directState, direct, { ...authority, speed: 5.5, deltaSeconds: 1 / 60 });
    const out = output(); sampleSegment(before, position, "walk", out); assert.equal(out.allowed, true, `collision at frame ${frame}`);
  }
  assert.ok(replans > 0 && replans <= 4, `expected stable detours, got ${replans} replans`);
  assert.ok(Math.hypot(position.x - target.x, position.z - target.z) < .01, "must rejoin the moving player");
});

test("blocked alongside anchors choose nearby reachable support without moving the actor", () => {
  const tree: WildsTerrainObstacle = { ...wall, id: "anchor-tree", kind: "tree", position: { x: 1.6, y: wildsTerrainElevation(1.6, 0), z: 0 }, radius: .45, shape: { kind: "cylinder", radius: .45, height: 3 } };
  const sampleSegment = createWildsCrewPhysicalSampler({ runtime, spaceId: "wildz.space.outer.v1", obstacles: [tree], originX: 0, originZ: 0 });
  const position = { ...from };
  const planned = planWildsCrewPathNearTarget({ mode: "walk", permittedModes: ["walk"], sampleSegment, start: position, target: to, maxNodes: 192, cellSize: .6 });
  assert.equal(planned.reason, "path"); assert.ok(planned.visitedNodes <= 192); assert.deepEqual(position, from);
  const endpoint = planned.waypoints.at(-1)!;
  assert.ok(Math.hypot(endpoint.x - to.x, endpoint.z - to.z) <= 1.600001);
  const out = output(); sampleSegment(endpoint, endpoint, "walk", out); assert.equal(out.allowed, true);
});

test("only accompanied Follow may wade canonical shallow water; deep water still requires separate traversal",()=>{
 const shallow={x:-2.8,z:-58,y:wildsTerrainElevation(-2.8,-58)},deep={x:-2.8,z:-64,y:wildsTerrainElevation(-2.8,-64)};
 const base={runtime,spaceId:"wildz.space.outer.v1",obstacles:[],originX:-3,originZ:-60};
 const out=output(),ordinary=createWildsCrewPhysicalSampler(base),accompanying=createWildsCrewPhysicalSampler({...base,allowAccompaniedWading:true});
 ordinary(shallow,shallow,"walk",out);assert.equal(out.allowed,false);
 accompanying(shallow,shallow,"walk",out);assert.equal(out.allowed,true);assert.equal(out.y,shallow.y);
 accompanying(deep,deep,"walk",out);assert.equal(out.allowed,false);
 ordinary(deep,deep,"walk",out);assert.equal(out.allowed,false);
});

test("ordinary formation defers unused collision bins but the first segment still checks the current wall",async()=>{
  const {deferredCrewSampler}=await import("../src/features/play/wilds-crew-physical-navigation");
  let builds=0;
  const sample=(obstacles:readonly WildsTerrainObstacle[])=>deferredCrewSampler(()=>{
    builds++;
    return createWildsCrewPhysicalSampler({runtime,spaceId:"wildz.space.outer.v1",obstacles,originX:0,originZ:0,allowAccompaniedWading:true});
  });
  const clear=sample([]),blocked=sample([wall]),out=output();
  assert.equal(builds,0);
  clear(from,to,"walk",out);
  assert.equal(out.allowed,true);
  assert.equal(builds,1);
  for(let i=0;i<60;i++) blocked(from,to,"walk",out);
  assert.equal(builds,2);
  assert.equal(out.allowed,false);
  clear(from,to,"walk",out);
  assert.equal(out.allowed,true);
});

test("live followers sweep thin walls, walk around trunks, and leave space for animals",async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const {buildWildsObstacleIndex}=await import("../src/features/play/wilds-terrain-obstacles");
  const space="wildz.space.outer.v1";
  const traffic=createCreatureTraffic();
  const cover=buildWildsObstacleIndex([wall]);
  for(let i=0;i<60;i++){
    const b=traffic.move("crew",to,.28,.8,i*30,runtime,space,cover,from)!;
    assert.ok(b.x<.52 || b.x>1.08 || Math.abs(b.z)>1.28);
  }
  const trunk=buildWildsObstacleIndex([{...wall,kind:"tree",shape:{kind:"cylinder",radius:.18,height:2},position:{...from,x:.8}}]);
  let b=traffic.move("pack",to,.23,.8,2000,runtime,space,trunk,from)!;
  for(let i=1;i<65;i++){
    b=traffic.move("pack",to,.23,.8,2000+i*25,runtime,space,trunk,from)!;
    assert.ok(Math.hypot(b.x-.8,b.z)>.41);
  }
  assert.equal(b.x,to.x);
  const other=traffic.animal({animalId:"hare",species:"hare"},to,1,3610,runtime,space,trunk)!;
  assert.ok(Math.hypot(b.x-other.x,b.z-other.z)>.53);
  const free=traffic.move("different-space",to,.23,.8,3612,runtime,"cave",trunk,from)!;
  assert.equal(free.x,to.x);
});

test("sweeps see moves, removals, expiry and re-entry in the current space immediately",async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const traffic=createCreatureTraffic();
  const place = (id:string, x:number, ms:number, space="room") =>
    traffic.move(id,{x,y:0,z:0},.12,.6,ms,runtime,space)!;
  const blocked = (id:string, x:number, ms:number) => {
    const body = place(id,x,ms);
    assert.ok(Math.hypot(body.x-x,body.z) > .275);
    assert.equal(traffic.remove(id),true);
  };
  const resident = place("resident",0,0);
  blocked("visitor",0,0);
  assert.equal(place("resident",.2,100),resident);
  assert.equal(resident.x,.2);
  blocked("other",.42,100);
  assert.equal(traffic.remove("resident"),true);
  assert.equal(traffic.remove("resident"),false);
  assert.equal(place("new",.2,100).x,.2);
  blocked("other",.2,600);
  assert.equal(place("replacement",.2,601).x,.2);
  assert.equal(place("same-address",.2,602,"second-room").x,.2);
  assert.equal(place("returned",.2,603).x,.2);
});

test("rapid deck changes on the recorded rock face plant every new follower from frame one",async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const {wildsSiteRuntimeGroundY,summitFormation}=await import("../src/features/play/wilds-site-runtime");
  const ridge=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(45,-268));
  const space="wildz.space.outer.v1";
  const floor=(x:number,z:number)=>wildsSiteRuntimeGroundY(ridge,space,x,z,wildsTerrainElevation(x,z));
  const leader={x:5830,z:-34212,y:floor(5830,-34212)};
  assert.ok(leader.y>35);
  const traffic=createCreatureTraffic();
  const radius=.58*.82;
  let now=0;
  for (let i=0;i<16;i++) {
    const id="crew"+i;
    const goal=summitFormation(ridge,space,leader,leader.y,leader.x-(i%2 ? .85 : 1.08),leader.z+.42,radius);
    assert.ok(goal);
    assert.ok(Math.hypot(goal.x-leader.x,goal.z-leader.z)>=.38+radius);
    assert.ok(Math.abs(goal.y-leader.y)<.35);
    for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]] as const)
      assert.ok(Math.abs(floor(goal.x+dx*radius*.72,goal.z+dz*radius*.72)-goal.y)<.2);
    for (let frame=0;frame<10;frame++) {
      const p=traffic.move(id,goal,radius,1.62*.82,now+=16,ridge,space,undefined,leader);
      assert.ok(p);
      assert.deepEqual({x:p.x,y:p.y,z:p.z},goal);
    }
    traffic.remove(id);
  }
});

test("an occupied shoulder leaves a follower resting clear of both bodies until the explorer walks on",async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const traffic=createCreatureTraffic(), space="wildz.space.outer.v1";
  const rest={...from};
  const occupied={...to,x:1,y:wildsTerrainElevation(1,0)};
  for(let i=0;i<90;i++){
    traffic.move("other",occupied,.34,.9,i*16,runtime,space);
    const p=traffic.move("pack",occupied,.38,.9,i*16,runtime,space,undefined,from);
    assert.ok(p);
    assert.ok(Math.hypot(p.x-from.x,p.z-from.z)>.76);
    assert.ok(Math.hypot(p.x-occupied.x,p.z-occupied.z)>.72);
    if (i===0) Object.assign(rest,p);
    else assert.deepEqual([p.x,p.y,p.z],[rest.x,rest.y,rest.z]);
  }
  traffic.remove("other");
  const settled=traffic.move("pack",occupied,.38,.9,1450,runtime,space,undefined,from)!;
  assert.deepEqual([settled.x,settled.y,settled.z],[rest.x,rest.y,rest.z]);
  const next={x:.25,y:wildsTerrainElevation(.25,0),z:0};
  const goal={x:1.25,y:wildsTerrainElevation(1.25,0),z:0};
  let gap=Math.hypot(goal.x-rest.x,goal.z-rest.z);
  for(let i=1;i<=15;i++) {
    const p=traffic.move("pack",goal,.38,.9,1450+i*16,runtime,space,undefined,next)!;
    const remaining=Math.hypot(goal.x-p.x,goal.z-p.z);
    assert.ok(remaining<=gap);
    gap=remaining;
  }
  assert.equal(gap,0);
});

test("a walking or running explorer keeps the same path as a companion rounds a trunk or tucks behind a wall",async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const {buildWildsObstacleIndex}=await import("../src/features/play/wilds-terrain-obstacles");
  const space="wildz.space.outer.v1", radius=.58*.82;
  const ground=(x:number,z:number)=>Object.freeze({x,z,y:wildsTerrainElevation(x,z)});
  const { writeWildsShoulderPresentation } = await import("../src/features/play/wilds-crew-follow-motion");
  for(const stride of [.16,.42,.525]) for(const direction of [-1,1]) for(const side of [-1,1]) {
    for(const kind of ["tree","rock","wall"] as const) {
      const wide = kind === "wall";
      const pose = {x:0,y:0,z:0,distance:0,travelled:0,speed:0};
      const traffic=createCreatureTraffic();
      const obstacle:WildsTerrainObstacle=wide
        ? {...wall,position:ground(side*2.8,0),radius:3,shape:{kind:"box",halfX:2.1,halfZ:1,halfY:2}}
        : {...wall, kind, position:ground(side*1.09,0), radius:kind==="tree"?.4:.58,
          shape:{kind:"cylinder",radius:kind==="tree"?.4:.58,height:kind==="tree"?3:.8}};
      const cover=buildWildsObstacleIndex([obstacle]);
      let last:typeof from|undefined;
      let deflected=false;
      for(let tick=0;tick*stride<=19;tick++) {
        const z=direction*(-8+tick*stride);
        const leader=ground(0,z), goal=ground(side*1.08,z+.42);
        // Three frames per 45ms input. Neither a repeated sample nor a
        // blocked shoulder may restart a step in the opposite direction.
        for(let frame=0;frame<3;frame++){
          const p=traffic.move("friend",goal,radius,1.62*.82,tick*45+frame*15,runtime,space,cover,leader);
          assert.ok(p);
          assert.ok(Math.hypot(p.x,p.z-z)>.38+radius);
          const moved = last ? Math.hypot(p.x-last.x,p.z-last.z) : 0;
          writeWildsShoulderPresentation(pose,{x:p.x,y:p.y-leader.y,z:p.z-z},moved,.015,!last,false);
          for(const [px,pz] of [[p.x,p.z],[pose.x,z+pose.z]]){
            if(wide) assert.ok(Math.abs(pz)>1+radius || side*px<.7-radius);
            else assert.ok(Math.hypot(px-obstacle.position.x,pz)>obstacle.radius+radius);
          }
          if(tick>1) assert.ok(pose.speed>0, "the gait continues between input steps");
          if(last) {
            const progress=direction*(p.z-last.z);
            assert.ok(frame ? progress>=-1e-7 : progress>0,JSON.stringify({stride,direction,side,wide,tick,frame,last,p}));
            assert.ok(Math.hypot(p.x-last.x,p.z-last.z)<stride*1.55);
          }
          if(Math.abs(p.x-goal.x)>.45) deflected=true;
          last={x:p.x,y:p.y,z:p.z};
        }
      }
      assert.ok(deflected);
      assert.ok(Math.abs(last!.x-side*1.08)<.01);
    }
  }
});

test("clear ground keeps the original shoulder offset on every render frame, including runs and turns", async () => {
  const { createCreatureTraffic } = await import("../src/features/play/wilds-creature-traffic");
  const traffic = createCreatureTraffic();
  const ground = (x: number, z: number) => Object.freeze({ x, z, y: wildsTerrainElevation(x,z) });
  let x = 6176, z = -34860;
  for (let i = 0; i < 200; i++) {
    const angle = Math.floor(i/8)*Math.PI/2;
    x += Math.cos(angle)*.525;
    z += Math.sin(angle)*.525;
    const leader = ground(x,z), goal = ground(x-1.08,z+.42);
    for (const offset of [0, 15, 30]) {
      const p = traffic.move("friend",goal,.58*.82,1.62*.82,45*i+offset,runtime,"wildz.space.outer.v1",undefined,leader);
      assert.ok(p);
      assert.equal(p.x,goal.x);
      assert.equal(p.z,goal.z);
      assert.equal(p.y,goal.y);
    }
  }
});

test("stopping mid-detour leaves room to rest, then the companion rejoins over several steps", async () => {
  const {createCreatureTraffic} = await import("../src/features/play/wilds-creature-traffic");
  const {buildWildsObstacleIndex} = await import("../src/features/play/wilds-terrain-obstacles");
  const traffic = createCreatureTraffic(), space = "wildz.space.outer.v1";
  const ground = (x:number,z:number) => Object.freeze({x,z,y:wildsTerrainElevation(x,z)});
  const cover = buildWildsObstacleIndex([{...wall,kind:"tree",radius:.45,position:ground(-1.08,0),
    shape:{kind:"cylinder",height:3,radius:.45}}]);
  let now = 0;
  const step = (z:number) => {
    const p = traffic.move("friend",ground(-1.08,z+.42),.58*.82,1.62*.82,now+=45,runtime,space,cover,ground(0,z));
    assert.ok(p);
    return {x:p.x,y:p.y,z:p.z};
  };
  for(let i=-16;i<2;i++) step(i*.42);
  const beside = step(.84);
  assert.ok(beside.x < -1.6);
  for(let i=0;i<90;i++) assert.deepEqual(step(.84),beside);
  let previous = beside;
  for(let i=3;i<19;i++) {
    const p = step(i*.42);
    assert.ok(p.x >= previous.x-1e-6 && p.x-previous.x < .20);
    previous = p;
  }
  assert.ok(Math.abs(previous.x+1.08)<.01);
});

test("a walking companion carries its own position across a world frame and back", async () => {
  const {createCreatureTraffic} = await import("../src/features/play/wilds-creature-traffic");
  const {FRAME_EDGE, readWorldCoordinates} = await import("../src/features/play/wilds-world-frame");
  const {frameHeight} = await import("../src/features/play/wilds-addressed-terrain");
  const traffic = createCreatureTraffic();
  const after = readWorldCoordinates(String(FRAME_EDGE), "0")!;
  const adjacent = prepareWildsSiteRuntime({...runtime.physical,origin:after.origin});
  let t=0;
  for(const dx of [-.25,0,.25,0,-.25]) {
    const p = readWorldCoordinates(String(FRAME_EDGE+dx),"0")!;
    const leader = {x:p.x,z:0,y:frameHeight(p.x,0,p.origin)};
    const goal = {x:p.x,z:1.2,y:frameHeight(p.x,1.2,p.origin)};
    const body = traffic.move("companion",goal,.23,.8,t+=30,p.origin ? adjacent : runtime,"wildz.space.outer.v1",undefined,leader);
    assert.ok(body && Math.hypot(body.x-goal.x,body.z-goal.z)<.5);
    assert.ok(Math.abs(body.y-goal.y)<.15);
  }
});

test("wild and resident animals keep their full silhouette clear of a cliff and still climb a continuous slope", async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const {wildsSiteRuntimeGroundY}=await import("../src/features/play/wilds-site-runtime");
  const space="wildz.space.outer.v1";
  const ridge={id:"ridge",siteKey:"mountain",spaceId:space as typeof space,center:{x:2,y:5,z:0},
    halfExtents:{x:2,y:5,z:4},columns:2,rows:2,
    nodes:[-4,4].flatMap(z=>[0,4].map(x=>({x,z,baseY:0,topY:from.y+3+x*.42})))};
  const cliff=prepareWildsSiteRuntime({...runtime.physical,mountainFields:[ridge],climbingLandmarks:[]});
  const ground=(x:number)=>({x,z:0,y:wildsSiteRuntimeGroundY(cliff,space,x,0,wildsTerrainElevation(x,0))});
  for (const species of ["meadow-goat","hare","ground-bird"] as const) {
    const actor={animalId:species,species};
    const traffic=createCreatureTraffic();
    for(let i=0;i<60;i++) {
      const p=traffic.animal(actor,ground(-1.3+i*.04),1,i*30,cliff,space);
      assert.ok(p && p.x <= (species==="meadow-goat" ? -.79 : -.3),species+" entered vertical rock");
    }
    const spawn=traffic.animal(actor,ground(-.04),1,3000,cliff,space);
    assert.ok(spawn && spawn.x<-.3 && spawn.y<from.y+1);
    for(let i=0;i<40;i++) {
      const goal=ground(1+i*.04);
      const p=traffic.animal(actor,goal,1,4000+i*30,cliff,space);
      assert.ok(p && p.x===goal.x && Math.abs(p.y-goal.y)<.00001);
      assert.ok(Math.abs((p.slopeX??0)-.42)<.0001 && Math.abs(p.slopeZ??0)<.0001);
    }
    const top=traffic.animal(actor,ground(-.02),1,5200,cliff,space);
    assert.ok(top && top.y>from.y+2);
  }
});

test("residents on a steep mountain face keep a foothold across motion samples", async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const {wildsSiteRuntimeGroundY}=await import("../src/features/play/wilds-site-runtime");
  const {wildsWildAnimalsForTile,projectWildsWildAnimalPosition}=await import("../src/features/play/wilds-animal-ecology");
  const space="wildz.space.outer.v1";
  const ridge=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(45,-268));
  const residents=wildsWildAnimalsForTile(486,-2852);
  assert.ok(residents.some(a=>a.species==="meadow-goat"));
  const traffic=createCreatureTraffic();
  for(let i=0;i<60;i++) for(const animal of residents){
    const motion=projectWildsWildAnimalPosition(animal,1000000000+i*36000);
    const {x,y,z}=motion.position;
    const goal={x,y:wildsSiteRuntimeGroundY(ridge,space,x,z,y),z};
    const point=traffic.animal(animal,goal,motion.pose.size,i*40,ridge,space);
    assert.ok(point && Number.isFinite(point.y),animal.animalId);
  }
});

test("the Moonwater goat walks off a blocked bearing, then resumes its own grazing rhythm",async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const {wildsSiteRuntimeGroundY}=await import("../src/features/play/wilds-site-runtime");
  const {wildsWildAnimalsForTile,projectWildsWildAnimalPosition}=await import("../src/features/play/wilds-animal-ecology");
  const {observeWildsKaiUPulse}=await import("../src/features/play/wilds-kai-runtime");
  const space="wildz.space.outer.v1";
  const ridge=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(50,-278));
  const actor=wildsWildAnimalsForTile(540,-2958).find(a=>a.species==="meadow-goat")!;
  const anchor={...actor.anchor};
  const sleeper={x:6486.27625,y:19.36,z:-35492.525};
  for(const time of ["15:29:01","15:31:10"]){
    const traffic=createCreatureTraffic();
    const start=Date.parse("2026-12-16T"+time+"-05:00");
    let x=0,z=0,firstX=0,firstZ=0,travel=0,rest=0,resumed=false;
    for(let i=0;i<1500;i++){
      const motion=projectWildsWildAnimalPosition(actor,observeWildsKaiUPulse(start+i*40));
      const p=motion.position;
      const goal={...p,y:wildsSiteRuntimeGroundY(ridge,space,p.x,p.z,p.y)};
      const point=traffic.animal(actor,goal,motion.pose.size,i*40,ridge,space,undefined,sleeper,motion);
      assert.ok(point);
      assert.ok(point.y<sleeper.y-1.3 || Math.hypot(point.x-sleeper.x,point.z-sleeper.z)>1.39);
      if(!i){firstX=x=point.x;firstZ=z=point.z;}
      const step=Math.hypot(point.x-x,point.z-z);
      assert.ok(step<=.04*1.8+.00001);
      travel+=step;
      if(i===299){
        assert.ok(travel>1 && Math.hypot(point.x-firstX,point.z-firstZ)>travel*.7,"no pacing inside a tiny patch");
      }
      if(i>300 && !step)rest++;
      if(rest>20 && step>.001)resumed=true;
      x=point.x;z=point.z;
    }
    assert.ok(resumed);
  }
  assert.deepEqual(actor.anchor,anchor);
});

test("a one-person pinnacle leaves a clear shelf for the companion on either side",async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const {summitFormation,wildsMountainFootprintTop,wildsSiteRuntimeGroundY}=await import("../src/features/play/wilds-site-runtime");
  const space="wildz.space.outer.v1",radius=.58*.82;
  const ridge=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(50,-278));
  for(const x of [6486,6486.3,6486.5])for(const z of [-35492,-35492.3,-35492.5]){
    const y=wildsSiteRuntimeGroundY(ridge,space,x,z,-5);
    const leader={x,y,z};
    for(const dx of [-1.08,.85,1.08,-.85]){
      const traffic=createCreatureTraffic();
      const goal=summitFormation(ridge,space,leader,y,x+dx,z+.42,radius) ??
        {x:x+dx,z:z+.42,y:wildsSiteRuntimeGroundY(ridge,space,x+dx,z+.42,-5)};
      for(let frame=0;frame<10;frame++){
        const point=traffic.move("friend",goal,radius,1.62*.82,frame*16,ridge,space,undefined,leader);
        assert.ok(point);
        assert.ok(Math.hypot(point.x-x,point.z-z)>=radius+.38);
        assert.ok(wildsMountainFootprintTop(ridge,space,point.x,point.z,radius)-point.y<=radius*.4);
      }
    }
  }
});

test("a companion beside a vertical mountain skirt chooses the same side of the cliff", async()=>{
  const {createCreatureTraffic}=await import("../src/features/play/wilds-creature-traffic");
  const space="wildz.space.outer.v1",radius=.58*.82;
  const ridge={id:"ridge",siteKey:"mountain",spaceId:space as typeof space,center:{x:2,y:5,z:0},
    halfExtents:{x:2,y:5,z:4},columns:2,rows:2,
    nodes:[-4,4].flatMap(z=>[0,4].map(x=>({x,z,baseY:0,topY:from.y+3})))};
  const cliff=prepareWildsSiteRuntime({...runtime.physical,mountainFields:[ridge],climbingLandmarks:[]});
  const leader={x:-.8,z:0,y:wildsTerrainElevation(-.8,0)};
  for(const x of [-.15,.28]){
    const traffic=createCreatureTraffic();
    const goal={x,z:.42,y:x<0?wildsTerrainElevation(x,.42):from.y+3};
    for(let i=0;i<15;i++){
      const p=traffic.move("friend",goal,radius,1.62*.82,i*16,cliff,space,undefined,leader);
      assert.ok(p && p.x<=-radius && p.y<from.y+1);
      assert.ok(Math.hypot(p.x-leader.x,p.z-leader.z)>=radius+.38);
    }
  }
});

test("a walkable uphill grade ahead of the shoulder is not a wall", async () => {
  const { createCreatureTraffic } = await import("../src/features/play/wilds-creature-traffic");
  const spaceId = "wildz.space.outer.v1" as const;
  const ground = (x: number, z: number) => ({ x, y: 18 + z * .12, z });
  const hill = { id: "incline", siteKey: "incline", spaceId, center: { x: 0, y: 18, z: 0 },
    halfExtents: { x: 6, y: 18, z: 30 }, columns: 2, rows: 2,
    nodes: [-30, 30].flatMap(z => [-6, 6].map(x => ({ x, z, baseY: 0, topY: ground(x, z).y }))) };
  const uphill = prepareWildsSiteRuntime({ ...runtime.physical, mountainFields: [hill] });
  const traffic = createCreatureTraffic();
  for (let tick = 0; tick < 96; tick++) {
    const z = -12 + tick * .25;
    const goal = ground(-1.08, z + .42);
    const pose = traffic.move("companion", goal, .58 * .82, 1.62 * .82, tick * 45, uphill, spaceId, undefined, ground(0, z));
    assert.ok(pose);
    assert.ok(Math.hypot(pose.x - goal.x, pose.y - goal.y, pose.z - goal.z) < 1e-6);
  }
});

test("the other moving shoulder is not a stationary obstruction several steps ahead", async () => {
  const { createCreatureTraffic } = await import("../src/features/play/wilds-creature-traffic");
  const ground = (x: number, z: number) => ({ x, y: wildsTerrainElevation(x, z), z });
  const traffic = createCreatureTraffic();
  for (let tick = 0; tick < 80; tick++) {
    const leader = ground(tick * .25, 0);
    for (const [id, x, z, scale] of [["lead", -1.08, .42, .82], ["support", 1.05, .72, .62]] as const) {
      const goal = ground(leader.x + x, z);
      const pose = traffic.move(id, goal, .58 * scale, 1.62 * scale, tick * 45, runtime, "wildz.space.outer.v1", undefined, leader);
      assert.ok(pose);
      assert.equal(pose.x, goal.x);
      assert.equal(pose.z, goal.z);
    }
  }
});

test("open trail formation leaves room for a full lead step toward the explorer and for both pack mates", async () => {
  const { trailFormation, writeTrailLead } = await import("../src/features/play/companion-presence");
  const { active, careful, right, rear } = trailFormation;
  const lead = { x: 0, z: 0 };
  for (let i=0; i<120; i++) writeTrailLead(lead, -active.offsetX, -active.offsetZ,
    Math.hypot(active.offsetX, active.offsetZ), .32);
  assert.ok(Math.hypot(active.offsetX + lead.x, active.offsetZ + lead.z) > 1.38);
  assert.ok(Math.hypot(careful.offsetX, careful.offsetZ) > 1.4);
  assert.ok(Math.hypot(right.offsetX, right.offsetZ) > 1.5);
  assert.ok(Math.hypot(right.offsetX - rear.offsetX, right.offsetZ - rear.offsetZ) > 1.1);
});

test("a companion follows the edge to a walkable descent instead of pacing at the lip", async () => {
  const { createCreatureTraffic } = await import("../src/features/play/wilds-creature-traffic");
  const { wildsSiteRuntimeGroundY } = await import("../src/features/play/wilds-site-runtime");
  const space = "wildz.space.outer.v1";
  // A tall ledge at z=0 tapers to ground at the two ends.
  const ridge = { id:"shelf", siteKey:"mountain", spaceId:space as typeof space, center:{x:-2,y:5,z:0},
    halfExtents:{x:2,y:5,z:4}, columns:2, rows:3,
    nodes:[-4,0,4].flatMap(z=>[-4,0].map(x=>({x,z,baseY:0,topY:wildsTerrainElevation(x,z)+(z ? 0 : 2)}))) };
  const shelf = prepareWildsSiteRuntime({...runtime.physical, mountainFields:[ridge], climbingLandmarks:[]});
  const ground = (x:number,z:number) => ({x,z,y:wildsSiteRuntimeGroundY(shelf,space,x,z,wildsTerrainElevation(x,z))});
  const traffic = createCreatureTraffic();
  let p = ground(-1.1,0);
  traffic.move("buddy",p,.45,1.2,0,shelf,space,undefined,ground(-2.7,0));
  const goal = ground(1,0), leader = ground(2.62,-.6);
  let reversals = 0, last = 0;
  for (let i=1;i<=120;i++) {
    const q = traffic.move("buddy",goal,.45,1.2,i*20,shelf,space,undefined,leader);
    assert.ok(q);
    assert.ok(Math.abs(q.y-p.y)<=.55, "no cliff drop");
    assert.ok(Math.hypot(q.x-p.x,q.z-p.z)<=.45+1e-6,"no teleport");
    if (Math.abs(q.z-p.z)>.01) {
      if ((q.z-p.z)*last<0) reversals++;
      last = q.z-p.z;
    }
    p = {...q};
  }
  assert.ok(reversals<=2, String(reversals)+" reversals on one shelf");
  assert.ok(Math.hypot(p.x-goal.x,p.z-goal.z)<.01, JSON.stringify(p));
});
