import { test } from "node:test";
import assert from "node:assert/strict";
import { initialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { atFieldTable, fieldTableInView, passTrailGate, startTrailRace, trailBest, writeTrailPace } from "../src/features/play/wilds-field-games";
import { fieldPlay, playingPeers, recordFinishes } from "../src/features/play/wilds-field-play";
import { pvpCardFromAsset } from "../src/features/play/multiplayer-card";
import { mergeWildsJourneyJournal, parseWildsJourney, recallWildsJourney, rememberWildsJourney, sharedCampCounts,
  wildsJourneyMemoryId, type WildsJourneyInput } from "../src/features/play/wilds-journey";
import { FRAME_EDGE, readWorldCoordinates } from "../src/features/play/wilds-world-frame";

const site = {id:"wildz.showcase:alderspan-manor", name:"Alderspan Manor", x:22, z:2.78};
const companion = "fern";
const times = [0,1100,3000,4100,6200];
const memory: WildsJourneyInput = {kind:"discovered", subjectId:"circuit:"+site.id, position:{x:18,z:4.78},
  companionId:companion, label:"Finished together", bestLapMs:times};

test("a private rematch follows the actual gate times after a cold offline reopen", () => {
  let first = startTrailRace(site,companion,()=>0,0);
  for (const gate of first.gates) first = passTrailGate(first,gate,5000+times[first.index]!);
  assert.deepEqual(first.crossingsMs,times);
  const memories = rememberWildsJourney([],{...memory,bestLapMs:first.crossingsMs},55);
  const save = serializePlayState({...initialPlayState,journeyJournal:{version:1,ownerId:"keeper",memories}});
  const reopened = restorePlayState(save,"keeper").journeyJournal!.memories;
  const best = trailBest(reopened,site.id,companion);
  assert.deepEqual(best,times);
  assert.equal(trailBest(reopened,site.id,"someone else"),undefined);
  assert.equal(trailBest(reopened,"other course",companion),undefined);
  assert.equal(mergeWildsJourneyJournal("visitor",[],{version:1,ownerId:"keeper",memories}).memories.length,0);
  let race = startTrailRace(site,companion,()=>0,10,undefined,50,best);
  assert.equal(race.targetMs,6200);
  assert.equal(race.chasingBest,true);
  assert.equal(race.prism,undefined);
  assert.deepEqual(fieldPlay(race),{kind:"race",site:site.id,gate:0});
  race = passTrailGate(race,race.gates[0]!,500);
  const light = {x:0,y:0,z:0};
  for (const [i,gate] of race.gates.entries()) {
    writeTrailPace(race,race.started+times[i]!,light);
    assert.ok(Math.hypot(light.x-gate.x,light.z-gate.z)<1e-6);
  }
  assert.equal(race.index,1);
  assert.equal(passTrailGate(race,race.gates[3]!,2000),race);
  for (const gate of race.gates.slice(1)) race=passTrailGate(race,gate,500+times[race.index]!-120);
  assert.equal(race.leadMs,120);
  assert.equal(race.elapsed,6080);
  assert.deepEqual(fieldPlay(race),{kind:"race",site:site.id,gate:5,ms:6080});
});

test("new best preserves the first discovery and merges a single intact lap without duplicate notes", () => {
  const old = rememberWildsJourney([],{...memory,bestLapMs:undefined},10);
  const first = rememberWildsJourney(old,memory,20);
  const quicker = [0,1250,2700,4400,6100];
  const improved = rememberWildsJourney(first,{...memory,label:"Second lap",bestLapMs:quicker},30);
  assert.deepEqual(improved,[{...old[0],bestLapMs:quicker}]);
  assert.equal(rememberWildsJourney(improved,memory,40),improved);
  const later = rememberWildsJourney([],{...memory,bestLapMs:quicker},50);
  for (const [a,b] of [[first,later],[later,first]]) {
    const merged = mergeWildsJourneyJournal("owner",a!,{version:1,ownerId:"owner",memories:b});
    assert.deepEqual(merged.memories,improved);
  }
  for (const invalid of [[1,2,3,4,5],[0,2,2,3,4],[0,1,3,2,5],[0,1,2,3],[0,1,2,3,4.5],[0,1,2,3,1e90]]) {
    const held = parseWildsJourney(JSON.stringify([{...first[0],bestLapMs:invalid}]));
    assert.deepEqual(held,old);
    assert.equal(startTrailRace(site,companion,()=>0,0,undefined,50,invalid).chasingBest,undefined);
  }
});

test("journal addresses survive crossing, and identical local offsets never imply a shared fire", () => {
  const position=readWorldCoordinates(String(FRAME_EDGE+1),"0")!;
  const before=readWorldCoordinates(String(FRAME_EDGE-1),"0")!;
  const here={x:position.x,z:position.z};
  const fire={...memory,kind:"camp" as const,subjectId:"fire",position,bestLapMs:undefined};
  const notes=rememberWildsJourney([],fire,1);
  const other=rememberWildsJourney(notes,{...fire,companionId:"visitor",position:here},2);
  const restored=parseWildsJourney(JSON.stringify(other));
  assert.deepEqual(restored[0]!.position,position);
  assert.equal(restored[0]!.id,wildsJourneyMemoryId({...fire,position:here}));
  assert.equal(sharedCampCounts(restored,companion,["visitor"]).size,0);
  assert.match(recallWildsJourney(restored,companion,"our camp",before)!,/805306369, 0.*back near/);
  assert.doesNotMatch(recallWildsJourney(restored,companion,"our camp",here)!,/back near/);
  assert.deepEqual(parseWildsJourney(JSON.stringify([{...notes[0],position:{...position,origin:{...position.origin,regionX:"01"}}}])),[]);
});

test("a table, visitor and finish line remain in their own neighborhood on a rematch", () => {
  const left = readWorldCoordinates(String(FRAME_EDGE-1),"0")!;
  const right = readWorldCoordinates(String(FRAME_EDGE+.5),"0")!;
  const table = fieldTableInView({...left,y:.8,id:"home",name:"Home"},right.origin)!;
  assert.ok(atFieldTable(table,{...right,y:0}));
  const distant = readWorldCoordinates(String(FRAME_EDGE+49152+.5),"0")!;
  assert.equal(distant.x,right.x);
  assert.ok(!atFieldTable(fieldTableInView({...left,y:.8,id:"home",name:"Home"},distant.origin)!,{...distant,y:0}));
  const peer = {playerId:"runner",handle:"Runner",style:"male",heading:0,status:"available",lastSeenAt:new Date(0).toISOString(),
    practice:true,activeCard:pvpCardFromAsset(initialPlayState.inventory[0]!),
    play:{kind:"race",site:site.id,gate:5,ms:4700}} as const;
  const nearby = playingPeers([{...peer,...right}],0,right.origin);
  const away = playingPeers([{...peer,...distant}],0,right.origin);
  assert.equal(recordFinishes([],site.id,nearby,right).length,1);
  assert.equal(recordFinishes([],site.id,nearby,right,new Set(["runner"])).length,0);
  assert.equal(recordFinishes([],site.id,away,right).length,0);
});
