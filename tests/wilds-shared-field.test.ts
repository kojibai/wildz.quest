import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldPlay, playingPeers, readFieldPlay, recordFinishes, tableScore } from "../src/features/play/wilds-field-play";
import { dealLanternHand, passTrailGate, startTrailRace } from "../src/features/play/wilds-field-games";
import { WILDS_PRESENCE_TTL_MS } from "../src/features/play/multiplayer-core";
import { getWildsAtlasPresence, heartbeatWildsPresence } from "../src/features/play/multiplayer-ledger";
import { initialPlayState } from "../src/features/play/game-state";
import { pvpCardFromAsset } from "../src/features/play/multiplayer-card";
import { fieldPeers } from "../src/features/play/wilds-live-continuity";

const site="wildz.showcase:alderspan-manor";
test("Lantern sends only face-up player cards, never a deck or a dealer's hidden card",()=>{
  const hand=dealLanternHand(()=>.51);
  const projection=fieldPlay(null,site,hand);
  assert.deepEqual(readFieldPlay({...projection,deck:hand.deck,secret:"ignored",dealer:hand.dealer}),projection);
  assert.deepEqual(Object.keys(projection!).sort(),["cards","kind","site","stood"]);
  for(const cards of [[9,9],[0,52],[-1,5],["1",4],Array(1000).fill(1)]) assert.equal(readFieldPlay({...projection,cards}),undefined);
  assert.equal(tableScore([0,9]),21);
  assert.equal(tableScore([9,10,11]),0);
});

test("two starts on the same course compare independent gate times through room and atlas projections",()=>{
  const first = Date.parse("2026-12-15T09:10:00Z");
  const origin = {x:22,z:2,id:site,name:"Alderspan"};
  const send=(playerId:string,ms:number,play?:unknown)=>heartbeatWildsPresence({
    playerId, handle:playerId, roomKey:"wilds:platform:0:0",x:22,z:2,style:"male",practice:true,heading:0,
    activeCard:pvpCardFromAsset(initialPlayState.inventory[0]!),play,now:new Date(first+ms).toISOString()
  }).self;
  const watch=(now:number)=>getWildsAtlasPresence({center:origin,actorId:"walker",now:first+now,field:true}).players;
  const run=(name:string,start:number,step:number)=>{
    let race=startTrailRace(origin,name,()=>0,0);
    for (const gate of race.gates) race=passTrailGate(race,gate,start+race.index*step);
    return fieldPlay(race);
  };
  send("A",0,{kind:"race",site,gate:1});
  const before=watch(0);
  assert.equal(before[0]?.play?.kind,"race");
  send("B",5,run("B",6000,3000));
  send("A",10,run("A",1000,4000));
  const current=watch(12);
  const joined=fieldPeers(current,before,new Set(),first+13);
  const peers=playingPeers(joined,first+13);
  const scores=recordFinishes([],site,peers);
  assert.deepEqual(scores.map(row=>[row.id,row.ms]),[["B",12000],["A",16000]]);
  assert.equal(recordFinishes(scores,site,peers),scores);
  assert.deepEqual(recordFinishes([],"another",peers),[]);
  assert.equal(send("A",15).play,undefined);
  assert.equal(playingPeers(watch(16),first+16).length,1);
  assert.equal(playingPeers(current,first+WILDS_PRESENCE_TTL_MS+100).length,0);
  assert.equal(recordFinishes(scores,site,[]),scores);
  assert.equal(send("B",20,{kind:"race",site,gate:2,ms:1}).play,undefined);
});
