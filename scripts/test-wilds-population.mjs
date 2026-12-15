// Synthetic single-process spatial partitions. Never contact a live world.
// Run after pnpm test. This measures lookups, not simultaneous connections.
import assert from "node:assert/strict";
import {WildsFieldPresence} from "../.test-build/src/features/play/wilds-field-presence.js";
import {indexWildsExplorers} from "../.test-build/src/features/play/wilds-nearby-presence.js";
import {buildNotice} from "../.test-build/src/features/play/wilds-building-notices.js";
const total=Number(process.argv[2] ?? 20_000_000);
const size=50_000, times=[], pages=[];
assert.ok(Number.isSafeInteger(total) && total>=size && total%size===0);
const t=Date.now();
const activeCard={name:"Voltray",assetId:"test",proofDigest:"a".repeat(64)};
const initial={status:"available",practice:false,heading:0,style:"female",lastSeenAt:new Date(t).toISOString(),activeCard};
let actions=0, retained=0, worstBytes=0;
const seat={x:0,z:0};
for (let start=0;start<total;start+=size) {
  const field=new WildsFieldPresence();
  for(let i=0;i<size;i++){
    const id="p"+(start+i);
    const r=i<3000 ? 1.6 : 80+i%700;
    field.update("world",{...initial,playerId:id,handle:id,x:r*Math.cos(i),z:r*Math.sin(i)});
  }
  const partner="p"+start;
  const held=new Set([partner]);
  for(let tick=0;tick<25;tick++){
    const now=t+tick*350;
    const lastSeenAt=new Date(now).toISOString();
    const notice=buildNotice("world",start+"-"+tick);
    for(let i=0;i<100;i++){
      const id="p"+(start+i);
      field.update("world",{...initial,playerId:id,handle:id,x:i?Math.sin(i+tick*.2):3,z:Math.cos(tick*.2),lastSeenAt},i===99?notice:undefined);
      actions++;
    }
    const begin=performance.now();
    const view=field.read("viewer",seat,now,[partner],true);
    times.push(performance.now()-begin);
    const read=performance.now();
    const roster=field.page("viewer",tick*31,now);
    pages.push(performance.now()-read);
    assert.equal(roster.players.length,64);
    assert.equal(view.total,size);
    assert.equal(view.crowd.length+view.players.length,3000);
    assert.deepEqual(view.builds,[notice]);
    assert.ok(indexWildsExplorers(view.players,12)(seat,held).some(p=>p.playerId===partner));
    retained++;
    if (tick===0) worstBytes=Math.max(worstBytes,Buffer.byteLength(JSON.stringify({...view,directory:roster})));
  }
  if ((start+size)%5_000_000===0) console.log({processed:start+size,elapsedMs:Date.now()-t});
}
const sample=a=>{a.sort((x,y)=>x-y);return {p50:a[a.length/2],p99:a[Math.floor(.99*a.length)],max:a.at(-1)};};
console.log({total,concurrentPerPartition:size,actions,retained,elapsedMs:Date.now()-t,worstBytes,fieldMs:sample(times),pageMs:sample(pages)});
