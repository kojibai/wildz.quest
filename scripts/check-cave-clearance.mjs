// Run after compiling the tests. Exercise every distinct cave mouth near the origin.
// Ask the pack to move into the rock while the explorer moves across the opening.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const base=resolve(process.argv[2] ?? ".test-build","src/features/play");
const load=name=>import(pathToFileURL(resolve(base,name+".js")).href);
const { admitWildsDiscoveryPhysicalNeighborhood }=await load("wilds-discovery-sites");
const { WILDS_PLAYER_BODY_RADIUS }=await load("wilds-player-body");
const { createCreatureTraffic }=await load("wilds-creature-traffic");
const { caveBoundaries }=await load("wilds-cave-boundaries");
const { prepareWildsSiteRuntime,wildsSiteRuntimeGroundY,caveHasFooting }=await load("wilds-site-runtime");
const stats={neighborhoods:0,caves:0,exits:0,missingExits:0,poses:0,missing:0,rock:0,explorer:0,pack:0,void:0};
const seen=new Set();
for (let i=-3;i<=3;i++) for (let j=-3;j<=3;j++) {
  const world=admitWildsDiscoveryPhysicalNeighborhood(i,j);
  const runtime=prepareWildsSiteRuntime(world);
  stats.neighborhoods++;
  for(const portal of world.portals) {
    const space=portal.toSpaceId;
    if (seen.has(space)) continue;
    seen.add(space);
    stats.caves++;
    const {walls,exits}=caveBoundaries(world,space);
    stats.missingExits+=(portal.returnPassage?2:1)-exits.length;
    for(const {center,axis,sign} of exits){
      stats.exits++;
      const traffic=createCreatureTraffic();
      const along=axis==="x"?"z":"x";
      for(let n=0;n<120;n++){
        const leader={...center,[axis]:center[axis]+sign*.56,[along]:center[along]+Math.sin(n*Math.PI/60)*.4};
        leader.y=wildsSiteRuntimeGroundY(runtime,space,leader.x,leader.z,leader.y);
        const goal={...leader,[axis]:leader[axis]-sign*1.22};
        const pack=[];
        for(const s of [.82,.62,.54]) {
          const body=traffic.move(String(s),goal,.58*s,1.62*s,n*1000/60+(n>=60?800:0),runtime,space,undefined,leader);
          stats.poses++;
          if(!body){stats.missing++;continue;}
          const {x,y,z,height,radius}=body;
          if (!caveHasFooting(runtime,space,x,y,z)) stats.void++;
          if (walls.some(({center:c,halfExtents:h})=>y<c.y+h.y && y+height>c.y-h.y &&
              Math.hypot(Math.max(0,Math.abs(c.x-x)-h.x),Math.max(0,Math.abs(c.z-z)-h.z))<radius-1e-6)) stats.rock++;
          if (Math.hypot(x-leader.x,z-leader.z)<radius+WILDS_PLAYER_BODY_RADIUS-1e-6)stats.explorer++;
          if (pack.some(b=>Math.hypot(b.x-x,b.z-z)<radius+b.radius-1e-6))stats.pack++;
          pack.push(body);
        }
      }
    }
  }
}
console.log(stats);

assert.ok(stats.caves>0 && stats.poses>0);
for (const key of ["missingExits","missing","rock","explorer","pack","void"]) {
  assert.equal(stats[key],0,key);
}
