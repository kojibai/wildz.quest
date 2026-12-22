import assert from "node:assert/strict";
import { test } from "node:test";
import { type WildsPresence, WILDS_PRESENCE_TTL_MS } from "../src/features/play/multiplayer-core";
import { WildsFieldPresence, FIELD_PEER_LIMIT } from "../src/features/play/wilds-field-presence";
import { fieldPeers, rebasePeerTravel } from "../src/features/play/wilds-live-continuity";
import { FRAME_EDGE, readWorldCoordinates, sameOrigin } from "../src/features/play/wilds-world-frame";
import { indexWildsExplorers, orderFieldActors } from "../src/features/play/wilds-nearby-presence";
import { getWildsAtlasPresence, heartbeatWildsPresence, restoreWildsMultiplayerRoom, getWildsMultiplayerSnapshot, walkingSnapshot } from "../src/features/play/multiplayer-ledger";
import { pvpCardFromAsset } from "../src/features/play/multiplayer-card";
import { sealCollectedCard } from "../src/features/play/portable-card";

const at = "2026-09-13T12:00:00.000Z";
const now = Date.parse(at);
const activeCard = pvpCardFromAsset(sealCollectedCard({formId:"voltray-1", ownerReceizId:"walker",
  encounterId:"field", capturedAt:at}));
const peer = (playerId:string,x:number,z=0):WildsPresence => ({playerId,handle:playerId,style:"female",
  x,z,heading:0,status:"available",lastSeenAt:at,practice:false,activeCard});
const center = {x:0,z:0};

test("an idle field releases expired buckets while a renewed explorer keeps its lease and directory slot", () => {
  const field = new WildsFieldPresence();
  const atSecond = (id:string, second:number) => ({...peer(id,2),lastSeenAt:new Date(now+second*1000).toISOString()});
  field.update("west", atSecond("one",0));
  field.update("west", atSecond("two",1));
  field.update("west", {...atSecond("hidden",0), status:"private"});
  const moved = atSecond("one",4);
  field.update("east",moved);
  field.replace("west",[peer("one",0)],[]);
  const end = now+WILDS_PRESENCE_TTL_MS;
  assert.deepEqual(field.read("viewer",center,end+2000).players,[moved]);
  assert.deepEqual(field.page("viewer",0,end+2000).players,[moved]);
  field.update("east",atSecond("three",5));
  assert.equal(field.read("viewer",center,end+6000).total,0);
  assert.deepEqual(field.page("viewer",0,end+6000).players,[]);
  const back = atSecond("two",30);
  field.update("east",back);
  assert.deepEqual(field.read("viewer",center,now+30000).players,[back]);
});

test("a walking pair survives repeated near-ties without preventing a real departure", () => {
  let shown = new Set<string>();
  for (let i=0; i<100; i++) {
    const crowd = Array.from({length:12},(_,n)=>peer("p"+n,0,i%2 ? 1.24 : 1.26));
    const next = indexWildsExplorers([peer("friend",1.25),...crowd])(center,shown);
    assert.equal(next.length,12);
    shown = new Set(next.map(p=>p.playerId));
    assert.ok(shown.has("friend"));
  }
  assert.equal(indexWildsExplorers([peer("friend",29)])(center,shown).length,1);
  assert.equal(indexWildsExplorers([peer("friend",31)])(center,shown).length,0);
  assert.equal(indexWildsExplorers([])(center,shown).length,0);
});

test("field survives room seams, omits stale and private poses, and cannot renew a lease", () => {
  const index = new WildsFieldPresence();
  const before = peer("friend",47.9);
  const after = {...before,x:48.1,lastSeenAt:new Date(now+100).toISOString()};
  index.update("east",after);
  index.update("west",before);
  index.replace("west",[before],[]);
  const read = (clock:number) => index.read("self",before,clock,["friend"]).players;
  assert.deepEqual(read(now+110),[after]);
  assert.deepEqual(read(now+101+WILDS_PRESENCE_TTL_MS),[]);
  index.update("east",{...after,status:"private"});
  assert.deepEqual(read(now+120),[]);
});

test("a cold restore indexes roaming companions, keeps tracked players and preserves full room and atlas", () => {
  const roomKey = "invite:0011223344556677";
  const self = peer("self",0);
  const players = [self,...Array.from({length:150},(_,n)=>peer("p"+n,2+n/100)),peer("friend",4),peer("meet",900)];
  const roamer = peer("roamer",800);
  roamer.roamingCreatures = [{assetId:"a",proofDigest:"d",name:"pet",ownerId:"roamer",ownerHandle:"roamer",
    x:1,z:0,phase:"roaming",returning:false}];
  players.push(roamer);
  restoreWildsMultiplayerRoom({schema:"receiz.wilds_multiplayer_room.v1", revision:1, updatedAt:at,
    roomKey, players, messages:[], challenges:[], battles:[]});
  const retain = ["meet","friend"];
  const view = getWildsAtlasPresence({actorId:"self",center,now,field:true,retain});
  assert.equal(view.players.length,FIELD_PEER_LIMIT);
  assert.equal(new Set(view.players.map(p=>p.playerId)).size,FIELD_PEER_LIMIT);
  for (const id of [...retain,"roamer"]) assert.ok(view.players.some(p=>p.playerId===id));
  assert.equal(view.players.some(p=>p.playerId==="self"),false);
  const full = getWildsMultiplayerSnapshot(roomKey,at);
  assert.equal(walkingSnapshot(full,self,retain).players.length,FIELD_PEER_LIMIT+1);
  assert.equal(full.players.length,players.length);
  assert.equal(getWildsAtlasPresence({actorId:"self",center,now}).players.length,players.length-1);
});

test("leaving the roster retains rendered players through empty packets but drops stale and private rows", () => {
  const keep = new Set(["friend"]);
  const previous = [...Array.from({length:5000},(_,i)=>peer("p"+i,500)),peer("friend",1)];
  const reduced = fieldPeers(previous,[],keep,now+300);
  assert.ok(reduced.length<=96 && reduced.some(p=>p.playerId==="friend"));
  const hidden = fieldPeers(reduced,[{...peer("friend",1),status:"private"}],keep,now+400);
  assert.ok(!hidden.some(p=>p.playerId==="friend"));
  assert.deepEqual(fieldPeers(reduced,[],keep,now+WILDS_PRESENCE_TTL_MS+1),[]);
});

test("a delayed heartbeat cannot rewind a newer accepted coordinate", () => {
  const roomKey="wilds:platform:2:2";
  const row = {...peer("seam",100,101),roomKey};
  heartbeatWildsPresence({...row,now:stamp(300)});
  const late = heartbeatWildsPresence({...row,x:99,now:stamp(100)});
  assert.equal(late.self.x,100);
  assert.equal(late.snapshot.players.find(p=>p.playerId===row.playerId)?.x,100);
  function stamp(ms:number) { return new Date(now+ms).toISOString(); }
});

test("dense spawn stacks retain late arrivals, handle departures and never skip a closer pose", () => {
  const index = new WildsFieldPresence();
  for (let i=0;i<2000;i++) index.update("spawn",peer("guest"+i,2));
  index.update("spawn",peer("closest",1));
  const last = "guest1999";
  const read = () => index.read("guest0",center,now,[last]);
  assert.deepEqual(read().players.slice(0,2).map(p=>p.playerId),[last,"closest"]);
  assert.equal(read().players.length,FIELD_PEER_LIMIT);
  index.update("spawn",{...peer(last,2),status:"private"});
  assert.equal(read().players.some(p=>p.playerId===last),false);
  assert.equal(read().total,1999);
  assert.throws(()=>index.read("guest0",{x:Infinity,z:0},now),/position_invalid/);
});

import { CROWD_LIMIT, DETAIL_RANGE, mergeWalkingCrowd, crowdPose, crowdInFrame } from "../src/features/play/wilds-walking-crowd";
import { buildNotice, createBuildSignals } from "../src/features/play/wilds-building-notices";

test("a partner stays visible among 3,000 closer walkers, with one pose per bystander", () => {
  const index = new WildsFieldPresence();
  index.update("village",peer("friend",3));
  const held = new Set(["friend"]);
  for (let i=0;i<3000;i++) index.update("village",peer("visitor"+i,Math.sin(i),Math.cos(i)));
  for (let t=0;t<10;t++) {
    const observer={x:t/100,z:0};
    const page=index.read("self",observer,now,[...held],true);
    const cast = indexWildsExplorers(page.players,DETAIL_RANGE)(observer,held);
    assert.ok(cast.some(p=>p.playerId==="friend"));
    assert.equal(cast.length,12);
    const rows=mergeWalkingCrowd([],page.crowd??[],page.players,"self",observer,now);
    assert.equal(rows.length,3001);
    assert.equal(new Set(rows.map(row=>row[0])).size,3001);
    assert.equal(rows.filter(row=>!cast.some(p=>p.playerId===row[0])).length,2989);
  }
});

test("walking from a distant silhouette to a full actor and back keeps one lease", () => {
  const walker=peer("friend",31);
  const select=indexWildsExplorers([walker],DETAIL_RANGE);
  const shown=new Set<string>();
  let previous=mergeWalkingCrowd([],[],[walker],"self",center,now);
  for(const x of [0,9,18,19,18,17,15,0]) {
    const at={x,z:0};
    const cast=select(at,shown);
    assert.equal(cast.length,Number(x>=19 || (shown.size>0 && x>=17)));
    shown.clear();
    cast.forEach(p=>shown.add(p.playerId));
    const poses=mergeWalkingCrowd(previous,[],[walker],"self",at,now);
    assert.equal(poses.length,1);
    assert.equal(poses,previous);
    previous=poses;
  }
  assert.equal(mergeWalkingCrowd(previous,[],[],"self",center,now+WILDS_PRESENCE_TTL_MS+1).length,0);
  assert.equal(mergeWalkingCrowd(previous,[],[{...walker,status:"private"}],"self",center,now).length,0);
  assert.equal(mergeWalkingCrowd(previous,[],[{...walker,x:62,lastSeenAt:new Date(now+1).toISOString()}],"self",center,now+1).length,0);
  const crowd=Array.from({length:5000},(_,i)=>crowdPose(peer("extra"+i,i%40)));
  assert.equal(mergeWalkingCrowd([],crowd,[walker],"self",center,now).length,CROWD_LIMIT);
});

test("only active public neighbors can signal a read, even beyond the 64 nearest", () => {
  const index=new WildsFieldPresence();
  const notice=buildNotice("world","real construction command");
  for(let i=0;i<100;i++) index.update("plaza",peer("walker"+i,1));
  index.update("other",peer("builder",30),notice);
  index.update("other",peer("far",49),buildNotice("world","distant"));
  index.update("other",{...peer("guest",1),practice:true},buildNotice("world","guest"));
  index.update("other",{...peer("private",1),status:"private"},buildNotice("world","private"));
  index.update("other",peer("invalid",1),"world:invalid");
  assert.deepEqual(index.read("self",center,now,[],true).builds,[notice]);
  assert.equal(index.read("builder",center,now,[],true).builds,undefined);
  assert.equal(index.read("self",center,now+WILDS_PRESENCE_TTL_MS+1,[],true).builds,undefined);
});

test("village refresh coalesces bursts, survives an unavailable read and catches missed publications", async t => {
  t.mock.timers.enable({apis:["Date","setTimeout"],now});
  const a=createBuildSignals(), b=createBuildSignals();
  const reads:string[]=[];
  const stop=b.listen(async channel=>{
    reads.push(channel);
    if(reads.length===1) throw Error("offline");
  });
  a.published("atlas","city");
  a.published("world","house");
  const signals=[a.current()!,a.current()!];
  for(let i=0;i<3000;i++) b.sample(signals);
  t.mock.timers.tick(1);
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.deepEqual(reads,["atlas","world"]);
  b.sample(signals);
  t.mock.timers.tick(9001);
  assert.equal(a.current(),undefined);
  assert.equal(reads.length,2);
  t.mock.timers.tick(60000);
  b.sample();
  t.mock.timers.tick(1);
  await new Promise<void>(resolve=>setImmediate(resolve));
  assert.deepEqual(reads,["atlas","world","world","atlas"]);
  stop();
  b.sample([buildNotice("world","late")]);
  t.mock.timers.tick(60000);
  assert.equal(reads.length,4);
});

test("the directory covers everyone once, skips self and private poses and stays stable across heartbeats",()=>{
  const field=new WildsFieldPresence();
  const people=Array.from({length:3000},(_,i)=>peer("walker"+i,i*2));
  for (const p of people) field.update("town",p);
  const read=()=>Array.from({length:field.page("walker18",0,now).pages},(_,i)=>{
    const page=field.page("walker18",i,now);
    assert.ok(page.players.length<=64);
    return page.players.map(p=>p.playerId);
  }).flat();
  const all=read();
  assert.equal(all.length,2999);
  assert.equal(new Set(all).size,2999);
  assert.ok(!all.includes("walker18"));
  for(const p of people.slice().reverse()) field.update("town",{...p,x:p.x+1});
  assert.deepEqual(read(),all);
  field.update("town",{...people[9]!,status:"private"});
  const next=read();
  assert.equal(next.length,2998);
  assert.equal(new Set(next).size,2998);
  assert.ok(!next.includes("walker9"));
  assert.equal(field.page("walker18",999999,now).page,46);
  const later=now+WILDS_PRESENCE_TTL_MS+1001;
  field.read("walker18",center,later);
  assert.deepEqual(field.page("walker18",0,later).players,[]);
});

test("a full first roster page still includes far explorers when the viewer and private players also occupy slots", () => {
  const field = new WildsFieldPresence();
  field.update("town", peer("viewer", 0));
  field.update("town", {...peer("hidden", 1), status:"private"});
  for (let i=0; i<FIELD_PEER_LIMIT; i++) field.update("town", peer("far"+i, 1000+i));
  const view = field.read("viewer", center, now);
  assert.equal(view.total, FIELD_PEER_LIMIT);
  assert.equal(view.players.length, FIELD_PEER_LIMIT);
  assert.ok(view.players.every(player => player.playerId.startsWith("far")));
});

test("compact atlas and room packets keep a live game through gaps, respect private and expire",()=>{
  const p=peer("a",1);
  const seen = {...p, play:{kind:"race" as const,site:"lodge",gate:2}};
  const pins=new Set(["a"]);
  let rows=fieldPeers([seen],[p],pins,now);
  for(let i=1;i<15;i++) rows=fieldPeers(rows,[],pins,now+i*1000);
  assert.deepEqual(rows,[seen]);
  assert.deepEqual(fieldPeers(rows,[{...p,lastSeenAt:new Date(now+1).toISOString()}],pins,now+5),[{...p,lastSeenAt:new Date(now+1).toISOString()}]);
  assert.deepEqual(fieldPeers(rows,[],pins,now+15001),[]);
  const hidden={...p,status:"private" as const};
  const publicRows=fieldPeers(rows,[hidden],pins,now);
  assert.deepEqual(publicRows,[]);
  assert.deepEqual(mergeWalkingCrowd([crowdPose(p)],[],publicRows,"self",center,now,[hidden]),[]);
});

test("adjacent walkers see each other from both sides of former coordinate cutoffs", () => {
  const index = new WildsFieldPresence();
  for (const x of [1_000_000,-1_000_000,500_000_000,-500_000_000]) {
    const a = peer("a",x-.1,-x);
    const b = peer("b",x+.1,-x);
    index.update("west",a);
    index.update("east",b);
    assert.deepEqual(index.read("a",a,now,[]).players,[b]);
    assert.deepEqual(index.read("b",b,now,[]).players,[a]);
  }
});

test("distance changes never reorder retained scene siblings or alter the roster", () => {
  const a={playerId:"a"}, b={playerId:"b"}, c={playerId:"c"};
  const roster = Object.freeze([c,a,b]);
  const initial = orderFieldActors(roster);
  assert.deepEqual(initial,[a,b,c]);
  assert.equal(orderFieldActors(initial),initial);
  assert.deepEqual(roster,[c,a,b]);
  const updated = {...c,walkingParty:[{slot:1}]};
  const next = orderFieldActors([updated,b]);
  assert.equal(next[0],b);
  assert.equal(next[1],updated);
});

test("crossing a frame mid-stride preserves the explorer, independent companion and missed crowd packet",()=>{
  for (const edge of [BigInt(FRAME_EDGE),BigInt(FRAME_EDGE)*10n**280n]) {
    const before = readWorldCoordinates(String(edge-1n), String(-edge+1n))!;
    const after = readWorldCoordinates(String(edge+1n), String(-edge-1n))!;
    assert.ok(!sameOrigin(before.origin,after.origin));
    const walker = {...peer("walker",before.x,before.z), ...before};
    const play = {kind:"race" as const,site:"lodge",gate:2};
    const compact = {...peer("walker",0), origin:after.origin, x:after.x-2, z:after.z+2};
    assert.equal(fieldPeers([{...walker,play}],[compact],new Set(),now)[0]?.play,play);
    assert.equal(fieldPeers([{...walker,play}],[{...compact,x:after.x}],new Set(),now)[0]?.play,undefined);
    const crowd = [crowdPose(walker)];
    assert.equal(crowdInFrame(crowd,before.origin,before.origin),crowd);
    const shifted = crowdInFrame(crowd,before.origin,after.origin);
    assert.deepEqual(shifted,[["walker",after.x-2,after.z+2,1,now]]);
    assert.equal(mergeWalkingCrowd(shifted,[],[],"self",after,now+300),shifted);
    assert.deepEqual(mergeWalkingCrowd([],[],[walker],"self",after,now+300),shifted);
    assert.deepEqual(crowdInFrame(shifted,after.origin,before.origin),crowd);
    assert.deepEqual(mergeWalkingCrowd(shifted,[],[],"self",after,now+WILDS_PRESENCE_TTL_MS+1),[]);
    for (const offset of [0,1.125]) {
      const step = {origin:before.origin,remaining:.18};
      const pose = {x:before.x+offset,y:.7,z:before.z-offset};
      const original = {...pose};
      for(let i=0;i<20;i++){
        rebasePeerTravel(step,pose,after.origin);
        assert.deepEqual(pose,{x:after.x-2+offset,y:.7,z:after.z+2-offset});
        assert.equal(step.remaining,.18);
        rebasePeerTravel(step,pose,before.origin);
        assert.deepEqual(pose,original);
      }
    }
  }
});
