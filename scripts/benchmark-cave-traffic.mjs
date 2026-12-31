// Run on each compiled test tree with the same admitted cave and player path.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const base=resolve(process.argv[2] ?? ".test-build","src/features/play");
const load=name=>import(pathToFileURL(resolve(base,name+".js")).href);
const { admitWildsDiscoveryPhysicalNeighborhood }=await load("wilds-discovery-sites");
const { prepareWildsSiteRuntime,nearbyWildsSiteSolids }=await load("wilds-site-runtime");
const { createCreatureTraffic }=await load("wilds-creature-traffic");
const { naturalWildsCaveWalls }=await load("wilds-cave-geometry");
const world=admitWildsDiscoveryPhysicalNeighborhood(1,0);
const runtime=prepareWildsSiteRuntime(world);
const portal=world.portals.find(p=>p.siteKey.endsWith("3c9b406b0090e6c4"));
const space=portal.toSpaceId;
const floors=world.surfaces.filter(s=>s.spaceId===space);
const walls=naturalWildsCaveWalls(floors,world.ceilings.filter(c=>c.spaceId===space));
const first=floors[0], edge=first.center.x-first.halfExtents.x;
const scales=[.82,.62,.54];
const requests=Array.from({length:240},(_,i)=>{
  const leader={x:edge+.48,y:first.center.y,z:portal.position.z+Math.sin(i*.028)*1.62};
  return {leader,goal:{...leader,x:leader.x-1.22},time:i*1000/60+(i>120?800:0)};
});
const sections=nearbyWildsSiteSolids(runtime,space,edge+.48,portal.position.z,6).length;
const summary={sections,poses:0,missing:0,rock:0,explorer:0,pack:0};
const samples=[];
function run(measure,check) {
  const traffic=createCreatureTraffic();
  for(const {leader,goal,time} of requests) {
    const start=performance.now();
    const bodies=[];
    for (let i=0;i<scales.length;i++){
      const s=scales[i];
      const body=traffic.move("member"+i,goal,.58*s,1.62*s,time,runtime,space,undefined,leader);
      if (!check) continue;
      summary.poses++;
      if (!body){summary.missing++;continue;}
      if (walls.some(({center:c,halfExtents:h})=>
        body.y<c.y+h.y && body.y+body.height>c.y-h.y &&
        Math.hypot(Math.max(0,Math.abs(c.x-body.x)-h.x),Math.max(0,Math.abs(c.z-body.z)-h.z))<body.radius))
        summary.rock++;
      if (Math.hypot(body.x-leader.x,body.z-leader.z)<body.radius+.38)summary.explorer++;
      if (bodies.some(b=>Math.hypot(b.x-body.x,b.z-body.z)<body.radius+b.radius))summary.pack++;
      bodies.push(body);
    }
    if(measure)samples.push(performance.now()-start);
  }
}
run(false,true);
for(let i=0;i<6;i++)run(false,false);
for(let i=0;i<30;i++)run(true,false);
samples.sort((a,b)=>a-b);
const at=q=>Number(samples[Math.floor(samples.length*q)].toFixed(4));
console.log(JSON.stringify({...summary,steps:samples.length,medianMs:at(.5),p95Ms:at(.95),p99Ms:at(.99),maxMs:samples.at(-1)}));
