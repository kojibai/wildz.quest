// Run after pnpm test. Synthetic transient data only.
import { sameWildsMultiplayerPresence } from "../.test-build/src/features/play/use-wilds-multiplayer.js";
import { writeWildsWeatherExposure } from "../.test-build/src/features/play/wilds-weather-exposure.js";
import * as movement from "../.test-build/src/features/play/wilds-grounded-movement.js";
const stamp = new Date().toISOString();
const before = Array.from({length:64},(_,i)=>({
  playerId:String(i), handle:"test"+i, style:"male", x:i, z:0, heading:0, status:"available", practice:false,
  lastSeenAt:stamp, activeCard:{proofDigest:"a".repeat(64)},
  roamingCreatures:Array.from({length:32},(_,j)=>({assetId:i+":"+j, ownerId:String(i), ownerHandle:"test"+i,
    proofDigest:"b".repeat(64),name:"Test",x:i+j,z:j,phase:"roaming",returning:false}))
}));
const after=structuredClone(before);
const solids=Array.from({length:10000},(_,i)=>({id:"wildz.component:"+i,kind:"structure",radius:2,
  position:{x:i*3,y:4,z:0},shape:{kind:"box",halfX:1,halfY:.1,halfZ:1}}));
const point={x:0,y:0,z:0}, weather={precipitation:1,windX:1,windZ:0,windSpeed:1}, out={};
function time(name,fn,n){
  for(let i=0;i<10;i++)fn();
  const times=[];
  for(let i=0;i<n;i++){
    const start=performance.now();
    if(!fn())throw Error(name);
    times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  console.log(name,n,"p50 / p95 ms",times[Math.floor(n*.5)].toFixed(4),times[Math.floor(n*.95)].toFixed(4));
}
time("64 explorers with 32 roaming creatures each",()=>sameWildsMultiplayerPresence(before,after),400);
time("flight weather over 10,000 structures",()=>writeWildsWeatherExposure(out,weather,point,
  movement.nearbyWildsCover?.(solids,point,6)??solids).sheltered,10000);
