// Run after pnpm test. Synthetic immutable snapshots and physical neighborhoods only.
import { performance } from "node:perf_hooks";
import assert from "node:assert/strict";
import { trailCard, trailTravelCard } from "../.test-build/src/features/play/trail-card-index.js";
import { createWildsCrewPhysicalSampler, deferredCrewSampler } from "../.test-build/src/features/play/wilds-crew-physical-navigation.js";
import { prepareWildsSiteRuntime } from "../.test-build/src/features/play/wilds-site-runtime.js";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../.test-build/src/features/play/wilds-discovery-sites.js";
import { createSupportPresence, writeSupportPresence } from "../.test-build/src/features/play/wilds-support-presence.js";
import { createWildsPresenceMotion } from "../.test-build/src/features/play/wilds-presence-motion.js";
import { createWildsKaiWeatherSample } from "../.test-build/src/features/play/wilds-kai-wind.js";
import { buildWildsObstacleIndex } from "../.test-build/src/features/play/wilds-terrain-obstacles.js";

function measure(label, repeats, run) {
  const times=[];
  for(let i=0;i<11;i++){
    const start=performance.now();
    for(let j=0;j<repeats;j++) run(j);
    if(i>1) times.push((performance.now()-start)/repeats);
  }
  console.log(label,times.sort((a,b)=>a-b)[4].toFixed(5),"ms");
}
const cards=Array.from({length:50000},(_,i)=>({id:"card-"+i}));
const last=cards.at(-1);
assert.equal(trailCard(cards,last.id),last);
measure("Former extra roster map, 50k cards",2,()=>{
  assert.equal(new Map(cards.map(c=>[c.id,c])).get(last.id),last);
});
measure("First travel lookup, 50k fresh rows",2,()=>assert.equal(trailTravelCard(cards.slice(),last.id),last));
measure("Travel lookup with existing selection index",10000,()=>assert.equal(trailTravelCard(cards,last.id),last));

const runtime=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(0,0));
const obstacles=Array.from({length:625},(_,i)=>({id:String(i),kind:"structure",material:"solid",
  position:{x:(i%25-12)*2,y:3,z:(Math.floor(i/25)-12)*2},radius:1,shape:{kind:"box",halfX:.8,halfY:.1,halfZ:.8},visualScale:1}));
const prepare=()=>createWildsCrewPhysicalSampler({runtime,spaceId:"wildz.space.outer.v1",obstacles,originX:0,originZ:0,allowAccompaniedWading:true});
const crew=[];
function refresh(build){for(let i=0;i<3;i++) crew[i]=build();}
measure("Former three-follower neighborhood setup, 625 obstacles",30,()=>refresh(prepare));
measure("Ordinary formation setup without an independent segment",10000,()=>refresh(()=>deferredCrewSampler(prepare)));
const weather={...createWildsKaiWeatherSample(),precipitation:.8,windX:6,windSpeed:6};
const cover=buildWildsObstacleIndex(obstacles);
const {attention}=createWildsPresenceMotion();
const friend={curious:true,quiet:false,healing:false,tired:false,confidence:.6};
const player={x:0,z:0},local=[{x:1.05,y:0,z:.72},{x:1.62,y:0,z:1.34}];
const pair=[createSupportPresence(),createSupportPresence()];
let frame=0;
measure("Two new reactions per frame in rain while moving",10000,()=>{
  const now=++frame*1000/60;
  player.x=Math.sin(frame/160)*14;
  for(let i=0;i<2;i++)writeSupportPresence(pair[i],friend,152+i,i,local[i],0,3,player,0,attention,weather,cover,now);
});
