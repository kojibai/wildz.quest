// Run after pnpm test. Local synthetic load only, no network or player accounts.
import assert from "node:assert/strict";
import { indexWildsExplorers } from "../.test-build/src/features/play/wilds-nearby-presence.js";
import { getWildsAtlasPresence, restoreWildsMultiplayerRoom, heartbeatWildsPresence } from "../.test-build/src/features/play/multiplayer-ledger.js";
import { roomKeyForPosition } from "../.test-build/src/features/play/multiplayer-core.js";
import { fieldPeers, peerTravelFraction } from "../.test-build/src/features/play/wilds-live-continuity.js";
import { FIELD_PEER_LIMIT, WildsFieldPresence } from "../.test-build/src/features/play/wilds-field-presence.js";

const count = Number(process.argv[2] ?? 250000);
assert.ok(Number.isSafeInteger(count) && count >= 100 && count % 50 === 0);
const start = Date.now();
const stamp = t => new Date(t).toISOString();
const activeCard = {assetId:"synthetic-asset",proofDigest:"a".repeat(64),name:"SealCub",
  stats:{health:48,power:53,guard:40,speed:44,bond:15},abilities:[{name:"Grove Pulse",power:32},{name:"SealCub Bond",power:39}]};
const peer = (id,x,z,lastSeenAt) => ({playerId:id,handle:id,x,z,heading:0,style:"female",lastSeenAt,
  status:"available",practice:true,activeCard});
const samples = [];
let maxBytes=0, maxRows=0, missing=0, checks=0;
function read(center, now, retain=[]) {
  const t=performance.now();
  const page=getWildsAtlasPresence({center,actorId:center.playerId,now,field:true,crowd:true,retain});
  samples.push(performance.now()-t);
  maxRows=Math.max(maxRows,page.players.length);
  if (samples.length%500===1) maxBytes=Math.max(maxBytes,Buffer.byteLength(JSON.stringify(page)));
  assert.ok(page.players.length<=FIELD_PEER_LIMIT);
  return page;
}

// Each explorer has a partner 1.25m away. Move everyone and reverse arrival
// order in the second snapshot. Run the actual selector from every seat.
const rooms=[];
for (let tick=0;tick<2;tick++) {
  const now=start+tick*500, time=stamp(now);
  for(let group=0;group<count/50;group++) {
    const x=group%100,z=Math.floor(group/100);
    const players=Array.from({length:50},(_,i)=>peer("p"+(group*50+i),
      48*x+2+Math.floor(i/2)%5*9+tick,48*z+2+Math.floor(i/10)*9+(i%2)*1.25,time));
    rooms[group]=players;
    restoreWildsMultiplayerRoom({schema:"receiz.wilds_multiplayer_room.v1",revision:tick+1,updatedAt:time,
      roomKey:roomKeyForPosition("platform",players[0]),players:tick?[...players].reverse():players,messages:[],challenges:[],battles:[]});
  }
  for(const room of rooms) for(const [i,self] of room.entries()) {
    const partner=room[i^1].playerId;
    const page=read(self,now);
    assert.equal(page.total,count-1);
    const visible=indexWildsExplorers(page.players)(self);
    if (!visible.some(p=>p.playerId===partner)) missing++;
    checks++;
  }
  console.log({tick,checks,missing,elapsedSeconds:(Date.now()-start)/1000});
}
assert.equal(missing,0);

// Two walkers cross repeated boundaries amid the crowd. Drop consecutive packets,
// replay old poses and vary frame time. Keep all crowd leases live while testing.
const seats=[0,1].map(i=>({id:"walker"+i,held:new Set(),players:[],last:[],pos:8,step:{stamp:stamp(start+1000),remaining:0}}));
let frames=0, regressions=0, elapsed=0;
const crossings = new Set();
const refreshCount = Math.ceil(rooms.length/500);
let cursor=0;
let lastPair=[];
for(let frame=0;frame<10000;frame++) {
  const dt=frame%83===0 ? .048 : 1/60;
  elapsed+=dt;
  const ms=Math.round(elapsed*1000), now=start+1000+ms;
  // Stagger accepted room refreshes over ~8.5s. Never extend leases on read.
  for(let n=0;n<refreshCount;n++) {
    const group=cursor++%rooms.length, block=rooms[group], updatedAt=stamp(now);
    const roomKey=roomKeyForPosition("platform",block[0]);
    const players=block.map(p=>({...p,lastSeenAt:updatedAt}));
    for(const walker of lastPair) if(roomKeyForPosition("platform",walker)===roomKey) players.push(walker);
    restoreWildsMultiplayerRoom({schema:"receiz.wilds_multiplayer_room.v1",revision:3+frame,updatedAt,
      roomKey,players,messages:[],challenges:[],battles:[]});
  }
  const pair=seats.map((s,i)=>peer(s.id,8+ms*.007,10+i*1.25,stamp(now)));
  if(frame%21===0 || frame===9999) {
    lastPair=pair;
    crossings.add(roomKeyForPosition("platform",pair[0]));
    for (const p of pair) heartbeatWildsPresence({...p,now:stamp(now),roomKey:roomKeyForPosition("platform",p)});
    for(const [i,s] of seats.entries()) {
      const p=pair[i],view=read(p,now,[...s.held]);
      assert.equal(view.total,count+1);
      const packet=view.players;
      const phase=Math.floor(frame/21)%10;
      const incoming=phase===4||phase===5 ? [] : phase===7 ? s.last : packet;
      s.players=fieldPeers(s.players,incoming,s.held,now);
      s.last=packet;
      s.select=indexWildsExplorers(s.players);
    }
  }
  for(const [i,s] of seats.entries()) {
    const visible=s.select(pair[i],s.held);
    s.held=new Set(visible.map(p=>p.playerId));
    const other=visible.find(p=>p.playerId===seats[1-i].id);
    frames++;
    if (!other) { missing++; continue; }
    const pos=s.pos+(other.x-s.pos)*peerTravelFraction(s.step,other.lastSeenAt,dt);
    if(pos<s.pos) regressions++;
    s.pos=pos;
  }
}
samples.sort((a,b)=>a-b);
const percentile=q=>Number(samples[Math.floor(samples.length*q)].toFixed(4));
console.log({count,checks,frames,seconds:Math.round(elapsed),regions:crossings.size,missing,regressions,maxRows,maxBytes,medianMs:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99)});
assert.equal(missing,0);
assert.equal(regressions,0);

// Adversarial crowd. This measures a few observers in a packed spot, not
// simultaneous requests by the entire crowd. Keep a partner at the cutoff.
const dense = new WildsFieldPresence();
const time=stamp(start);
dense.update("plaza",peer("partner",3,0,time));
for (const group of rooms) for (const p of group) dense.update("plaza",{...p,x:1.24,z:0});
const held=new Set(["partner"]);
const durations=[];
for(let i=0;i<20;i++) {
  const center={x:0,z:i*.01};
  const t=performance.now();
  const view=dense.read("self",center,start,[...held],true);
  assert.equal(view.players.length+(view.crowd?.length??0),Math.min(4096,count+1));
  durations.push(performance.now()-t);
  assert.equal(view.total,count+1);
  assert.equal(view.players.length,FIELD_PEER_LIMIT);
  const cast=indexWildsExplorers(view.players)(center,held);
  assert.ok(cast.some(p=>p.playerId==="partner"));
}
console.log({plaza:count+1,observations:durations.length,medianMs:durations.sort((a,b)=>a-b)[10],worstMs:durations.at(-1)});
