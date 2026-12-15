import assert from "node:assert/strict";
import { test } from "node:test";
import { type WildsPresence, WILDS_PRESENCE_TTL_MS } from "../src/features/play/multiplayer-core";
import { WildsFieldPresence, FIELD_PEER_LIMIT } from "../src/features/play/wilds-field-presence";
import { fieldPeers } from "../src/features/play/wilds-live-continuity";
import { indexWildsExplorers } from "../src/features/play/wilds-nearby-presence";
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
