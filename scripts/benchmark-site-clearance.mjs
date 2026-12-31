// Use the same compiled test tree as benchmark-cave-traffic.mjs.
// Test rendered placements independently of whether a collider exists.
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const base=resolve(process.argv[2] ?? ".test-build","src/features/play");
const load=name=>import(pathToFileURL(resolve(base,name+".js")).href);
const {admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySiteRegionForPosition}=await load("wilds-discovery-sites");
const {prepareWildsSiteRuntime,writeWildsSiteRuntimeMovement}=await load("wilds-site-runtime");
const {WILDS_BUILDING_SHOWCASES}=await load("wilds-building-showcases");
const {hallStaff}=await load("field-outfitters");
const {showcaseTable}=await load("wilds-field-games");
const {WILDS_PLAYER_BODY_RADIUS}=await load("wilds-player-body");
const queries=[];
const space="wildz.space.outer.v1";
function probe(label, runtime, x, y, z, tx, tz) {
  const output={x,z,floorY:y,ceilingY:0,surfaceId:null,flooded:false,blocked:false,blockedByClimb:false};
  queries.push({label, test:()=>{
    const result=writeWildsSiteRuntimeMovement(output,runtime,space,x,y,z,tx,tz,WILDS_PLAYER_BODY_RADIUS);
    return Math.hypot(result.x-x,result.z-z)>.000001;
  }});
}
for(const hall of WILDS_BUILDING_SHOWCASES) {
  const region=wildsDiscoverySiteRegionForPosition(hall.origin);
  const runtime=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z));
  const y=hall.origin.y;
  const {shop}=hallStaff(hall);
  for (const [station,offset] of [[showcaseTable(hall),.64],[shop,.66]]) {
    const {x,z}=station;
    probe("counter",runtime,x,y,z+1,x,z+.55);
    probe("resident",runtime,x+.8,y,z-offset,x+.55,z-offset);
  }
  for (const {position:p,size:s} of hall.parts) {
    const x=hall.origin.x+p.x,z=hall.origin.z+p.z;
    if(s.x===.18 && s.z===3.3)probe("rail",runtime,x-.6,y+1.52,z,x-.25,z);
    if(s.x===.2 && s.z===.27)probe("post",runtime,x,y,z+.65,x,z+.4);
  }
  probe("openDoor",runtime,hall.entrance.x,y,hall.entrance.z,hall.entrance.x,hall.entrance.z-.9);
}
const physical=admitWildsDiscoveryPhysicalNeighborhood(0,0);
for(let i=-8;i<=8;i++) {
  const x=16*i+.12;
  const solid={id:"wall",siteKey:"wall",spaceId:space,center:{x,y:101,z:0},halfExtents:{x:.04,y:1,z:3}};
  const runtime=prepareWildsSiteRuntime({...physical,surfaces:[],solids:[solid],mountainFields:[],ceilings:[]});
  probe("gridEdge",runtime,x-.6,100,0,x-.25,0);
  probe("sweep",runtime,x-.6,100,0,x+1,0);
  probe("clearAbove",runtime,x-.6,103,0,x+1,0);
}
const totals={};
for(const {label,test} of queries) {
  const result=totals[label]??={attempts:0,failures:0};
  result.attempts++;
  const expectMotion=label==="clearAbove"||label==="openDoor";
  if(test()!==expectMotion)result.failures++;
}
console.log(JSON.stringify(totals));
if (process.argv.includes("--check") && Object.values(totals).some(r=>r.failures)) process.exitCode=1;
