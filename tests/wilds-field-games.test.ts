import { roomAmbience } from "../src/features/play/wilds-room-ambience";
import assert from "node:assert/strict";
import { test } from "node:test";
import { WILDS_BUILDING_SHOWCASES } from "../src/features/play/wilds-building-showcases";
import { atFieldTable, dealLanternHand, handTotal, inShowcaseHall, passTrailGate, playLanternHand,
  showcaseTable, startTrailRace, writeTrailPace } from "../src/features/play/wilds-field-games";
import { initialPlayState, applyWildsInput } from "../src/features/play/game-state";
import { admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySiteRegionForPosition } from "../src/features/play/wilds-discovery-sites";
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY } from "../src/features/play/wilds-site-runtime";
import { wildsTerrainElevation } from "../src/features/play/wilds-terrain-authority";
import { parseWildsJourney, rememberWildsJourney } from "../src/features/play/wilds-journey";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { createPrismRun } from "../src/features/play/prism-run";

test("Lantern 21 uses one deck, soft aces, pushes, a dealer standing on 17, and terminal hands", () => {
  assert.equal(handTotal([0,13,8]),21);
  assert.equal(handTotal([0,13,8,12]),21);
  const soft = { deck: [9,0,6,5,4], player:[9,6], dealer:[0,5], result:null };
  assert.equal(playLanternHand(soft,"stand").result,"push");
  assert.equal(playLanternHand(soft,"hit").result,"loss");
  let random = 712;
  const outcomes = new Set();
  for(let n=0;n<1000;n++) {
    let hand = dealLanternHand(() => (random = Math.imul(random,16807) >>> 0)/4294967296);
    assert.equal(new Set(hand.deck).size,52);
    while (!hand.result) hand = playLanternHand(hand,handTotal(hand.player)<17 ? "hit" : "stand");
    assert.equal(playLanternHand(hand,"hit"),hand);
    outcomes.add(hand.result);
    assert.equal(new Set([...hand.player,...hand.dealer]).size,hand.player.length+hand.dealer.length);
  }
  assert.equal(outcomes.size,3);
});

for (const building of WILDS_BUILDING_SHOWCASES) {
  test(building.name+" has a reachable table and ordered ground gates with no space change", () => {
    const table = showcaseTable(building);
    const region = wildsDiscoverySiteRegionForPosition(building.origin);
    const siteRuntime = prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z));
    const ground = (x:number,z:number) => wildsSiteRuntimeGroundY(siteRuntime,initialPlayState.siteSpace.spaceId,x,z,wildsTerrainElevation(x,z));
    const x=building.entrance.x,z=building.entrance.z+2.78;
    let player = {...initialPlayState, player:{x,z},siteSpace:{...initialPlayState.siteSpace,position:{x,z,y:ground(x,z)}}};
    assert.equal(inShowcaseHall(building,player.siteSpace),false);
    const race = startTrailRace({...building.entrance,id:building.id,name:building.name},"fern",ground,0);
    assert.equal(passTrailGate(race,player.siteSpace.position,100),race);
    assert.equal(passTrailGate(race,race.gates[1]!,200),race);
    assert.equal(passTrailGate(race,{...race.gates[0]!,y:300},300),race);
    const walk = (dx:number,dz:number) => {
      player=applyWildsInput(player,{type:"move-vector",mode:"walk",x:dx,z:dz,siteRuntime});
    };
    for(let i=0;i<32 && player.player.z>building.origin.z;i++) walk(0,-1);
    for(let i=0;i<20 && player.player.x>table.x;i++) walk(-1,0);
    for(let i=0;i<20 && !atFieldTable(table,player.siteSpace.position);i++) walk(0,-1);
    assert.ok(inShowcaseHall(building,player.siteSpace));
    assert.ok(roomAmbience(player.siteSpace,building,[]));
    assert.ok(atFieldTable(table,player.siteSpace.position));
    assert.ok(!atFieldTable(table,{...player.siteSpace.position, y:table.y+3}));
    for(let i=0;i<24 && player.player.x<x-.18;i++) walk(1,0);
    for(let i=0;i<32 && player.player.z<z;i++) walk(0,1);
    assert.ok(!inShowcaseHall(building,player.siteSpace));
    assert.ok(!roomAmbience(player.siteSpace,building,[]));
    let running = race;
    for(const gate of race.gates) {
      for(let i=0;i<50;i++) {
        const dx=gate.x-player.player.x,dz=gate.z-player.player.z,d=Math.hypot(dx,dz);
        if (d<1.45) break;
        walk(dx/d,dz/d);
      }
      const next=passTrailGate(running,player.siteSpace.position,5000+running.index*3000);
      assert.equal(next.index,running.index+1,JSON.stringify({gate,player:player.siteSpace.position}));
      running=next;
    }
    assert.equal(running.elapsed,12000);
    const light={x:0,y:0,z:0};
    writeTrailPace(running,running.started+running.targetMs,light);
    assert.equal(light.x,running.gates[0]!.x);
    assert.equal(light.z,running.gates[0]!.z);
    assert.equal(running.prism,undefined);
    assert.equal(player.siteSpace.spaceId,initialPlayState.siteSpace.spaceId);
    const memory = {kind:"discovered" as const, subjectId:"circuit:"+running.id,companionId:running.companionId,label:"Finished together",position:player.player};
    const saved=rememberWildsJourney([],memory);
    assert.deepEqual(parseWildsJourney(JSON.stringify(saved)),saved);
    assert.equal(rememberWildsJourney(saved,memory),saved);
  });
}

test("an admitted Prism run earns its existing trail only through both lanes and the finish", () => {
  const card=sealCollectedCard({ownerReceizId:"player",encounterId:"fixture:prism",formId:"mintcub-1",capturedAt:"2026-08-01T12:00:00Z"});
  const prism=createPrismRun("prism-arcade:"+card.proof.digest,card);
  const x=-144,z=96;
  const region=wildsDiscoverySiteRegionForPosition({x,z});
  const siteRuntime=prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z));
  const ground=(x:number,z:number)=>wildsSiteRuntimeGroundY(siteRuntime,initialPlayState.siteSpace.spaceId,x,z,wildsTerrainElevation(x,z));
  let player={...initialPlayState,player:{x,z},siteSpace:{...initialPlayState.siteSpace,position:{x,z,y:ground(x,z)}}};
  let race=startTrailRace({id:"prism-arcade",name:"Prism Arcade",x,z},card.id,ground,0,prism);
  for(const gate of race.gates){
    assert.equal(race.prism?.reward,null);
    for(let i=0;i<80;i++) {
      const dx=gate.x-player.player.x, dz=gate.z-player.player.z, d=Math.hypot(dx,dz);
      if (d<1.3) break;
      player=applyWildsInput(player,{type:"move-vector",mode:"walk",x:dx/d,z:dz/d,siteRuntime});
    }
    const next=passTrailGate(race,player.siteSpace.position,race.index*1100);
    assert.equal(next.index,race.index+1);
    race=next;
  }
  assert.equal(race.prism?.admittedProofDigest,card.proof.digest);
  assert.equal(race.prism?.reward?.unlockId,"prism-trail");
  assert.equal(passTrailGate(race,race.gates[0]!,999),race);
});

test("the light covers equal distances per second on unequal legs and splits use the actual crossing",()=>{
  const run=startTrailRace({id:"prism-arcade",x:40,z:5,name:"Circuit"},"one",()=>2,0);
  const start=passTrailGate(run,run.gates[0]!,1000);
  const point={x:0,y:0,z:0};
  for(let i=1;i<run.gates.length;i++){
    writeTrailPace(start,start.started+run.splits[i]!,point);
    assert.ok(Math.hypot(point.x-run.gates[i]!.x,point.z-run.gates[i]!.z)<1e-8);
  }
  assert.notEqual(run.splits[1],run.targetMs/4);
  const next=passTrailGate(start,start.gates[1]!,start.started+run.splits[1]!-500);
  assert.ok(Math.abs(next.leadMs!-500)<1e-6);
});
