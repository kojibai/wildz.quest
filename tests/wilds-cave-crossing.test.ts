import assert from "node:assert/strict";
import test from "node:test";
import { admitWildsDiscoveryPhysicalNeighborhood, normalizeWildsSiteSpaceState } from "../src/features/play/wilds-discovery-sites";
import { caveBoundaries, CAVE_WALL_RELIEF } from "../src/features/play/wilds-cave-boundaries";
import { cutCaveExits, createCaveExitGeometry } from "../src/features/play/wilds-cave-geometry";
import { createCreatureTraffic } from "../src/features/play/wilds-creature-traffic";
import { prepareWildsSiteRuntime, walkThroughCave, wildsSiteRuntimeGroundY } from "../src/features/play/wilds-site-runtime";
import { initialPlayState, traverseWithoutKai, type PlayState } from "../src/features/play/game-state";

const physical=admitWildsDiscoveryPhysicalNeighborhood(1,0);
const runtime=prepareWildsSiteRuntime(physical);
const portal=physical.portals.find(p=>p.siteKey.endsWith("3c9b406b0090e6c4"))!;
const space=portal.toSpaceId;
const room=caveBoundaries(physical,space);

test("walk through the mouth in both directions during unavailable Kai reads, never trigger on proximity",()=>{
  const start={...portal.threshold!,z:portal.threshold!.z+1.7};
  let state:PlayState={...initialPlayState,player:{x:start.x,z:start.z},siteSpace:normalizeWildsSiteSpaceState(undefined,start)};
  const move=(x:number,z:number)=>{
    state=traverseWithoutKai(state,{type:"move-vector",x,z,mode:"walk",onFoot:true,walkThrough:true,siteRuntime:runtime});
  };
  move(.5,0);
  assert.equal(state.siteSpace.siteKey,null);
  for (let i=0;i<44 && !state.siteSpace.siteKey;i++) move(0,-1);
  assert.equal(state.siteSpace.siteKey,portal.siteKey);
  const door=room.exits[0]!;
  assert.equal(door.axis,"x");
  assert.ok(Math.abs(state.player.z-door.center.z)<.01);
  move(1,0);
  assert.equal(state.siteSpace.siteKey,portal.siteKey);
  for(let i=0;i<50 && state.siteSpace.siteKey;i++) move(-1,0);
  assert.equal(state.siteSpace.siteKey,null);
  assert.equal(state.player.x,portal.threshold!.x);
  move(0,1);
  assert.equal(state.siteSpace.siteKey,null);
  assert.equal(state.pendingTravelGrowthEvents.length,initialPlayState.pendingTravelGrowthEvents.length);
});

test("the rendered opening is cut from the same cached walls on both sides of Fernveil",()=>{
  const world=admitWildsDiscoveryPhysicalNeighborhood(0,0);
  const crossing=world.portals.find(p=>p.returnPassage)!;
  const shared=caveBoundaries(world,crossing.toSpaceId);
  assert.equal(shared,caveBoundaries(world,crossing.toSpaceId));
  assert.equal(shared.exits.length,2);
  assert.deepEqual(shared.exits.map(e=>e.flooded),[true,false]);
  const walls=cutCaveExits(shared.walls,shared.exits);
  for(const exit of shared.exits) {
    const p=exit.center;
    const through=({center:c,halfExtents:h}:typeof walls[number])=>
      Math.abs(c.x-p.x)<=h.x+.00001 && Math.abs(c.z-p.z)<=h.z+.00001 && Math.abs(c.y-p.y-1)<=h.y;
    assert.ok(shared.walls.some(through));
    assert.ok(!walls.some(through));
    const mesh=createCaveExitGeometry(exit);
    mesh.computeBoundingBox();
    assert.ok(mesh.boundingBox!.min.z<-1 && mesh.boundingBox!.min.y<0);
    mesh.dispose();
  }
  const a=normalizeWildsSiteSpaceState(undefined,{...crossing.position,x:crossing.position.x+1});
  const b=normalizeWildsSiteSpaceState(undefined,crossing.position);
  assert.equal(walkThroughCave(prepareWildsSiteRuntime(world),a,b,b.position,crossing.siteKey,false),undefined);
});

test("companions sweep the visible rock, the leader and each other along a wall, including recovery",()=>{
  const traffic=createCreatureTraffic();
  const wall=room.exits[0]!.center;
  for(let i=0;i<240;i++) {
    const x=wall.x+.48,z=wall.z+Math.sin(i*.028)*1.62;
    const leader={x,y:wildsSiteRuntimeGroundY(runtime,space,x,z,wall.y),z};
    const accepted:{x:number;z:number;radius:number}[]=[];
    for (const scale of [.82,.62,.54]) {
      const radius=scale*.58;
      const body=traffic.move(String(scale),{...leader,x:leader.x-1.22},radius,1.62*scale,i*16+(i>120?800:0),runtime,space,undefined,leader);
      assert.ok(body);
      assert.ok(body.constrained);
      assert.ok(Math.hypot(body.x-x,body.z-z)>=radius+.38-1e-6);
      for(const other of accepted)assert.ok(Math.hypot(body.x-other.x,body.z-other.z)>=radius+other.radius);
      for (const {center:c,halfExtents:h} of room.walls) {
        if (body.y>=c.y+h.y || body.y+body.height<=c.y-h.y) continue;
        assert.ok(Math.max(Math.abs(body.x-c.x)-h.x,Math.abs(body.z-c.z)-h.z)>=radius+CAVE_WALL_RELIEF-1e-6);
      }
      accepted.push(body);
    }
  }
});
