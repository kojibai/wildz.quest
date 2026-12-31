import assert from "node:assert/strict";
import test from "node:test";
import { shotBodyDistance, shotCover } from "../src/features/play/wilds-shot-cover";
import { prepareWildsSiteRuntime } from "../src/features/play/wilds-site-runtime";
import { admitWildsDiscoveryPhysicalNeighborhood } from "../src/features/play/wilds-discovery-sites";
import type { WildsTerrainObstacle } from "../src/features/play/wilds-terrain-obstacles";
import { dealRiver, playRiver, riverChoice, riverScore } from "../src/features/play/wilds-field-games";
import { copyField, createField, NEUTRAL, stepField } from "../src/features/play/field-combat";
import { startFlight, stepFlight } from "../src/features/play/dream-flight";
import { startEcho, tideWindow, echoMatches, advanceEcho, firstDreamChapter, nextDreamChapter, dreamJourney } from "../src/features/play/dream-echoes";
import { createWildsDreamTrial } from "../src/features/play/wilds-dream-trial";
import { initialPlayState } from "../src/features/play/game-state";

const body:WildsTerrainObstacle={id:"trainer",kind:"structure",material:"solid",visualScale:1,
  position:{x:4,y:100,z:0},radius:.5,shape:{kind:"cylinder",radius:.5,height:1.8}};
const start={x:0,y:101,z:0},east={x:1,y:0,z:0},down={x:0,y:-1,z:0};
test("equipment and camera share closed cylinders, caps and thin slabs",()=>{
  assert.equal(shotBodyDistance(start,east,56,body),3.5);
  assert.equal(shotBodyDistance({...start,z:.51},east,56,body),56);
  assert.equal(shotBodyDistance({...start,y:102},east,56,body),56);
  assert.equal(shotBodyDistance({...start,x:4,y:103},down,56,body),1.2);
  assert.equal(shotBodyDistance(start,east,56,{...body,material:"soft"}),56);
  assert.equal(shotBodyDistance(start,east,56,{...body,shape:{kind:"box",halfX:.01,halfY:2,halfZ:.5}}),3.99);
});
test("nearest cover wins across cells and excludes exterior bodies in a cave",()=>{
  const physical=admitWildsDiscoveryPhysicalNeighborhood(0,0),space="wildz.space.outer.v1";
  const wall={id:"wall",siteKey:"wall",spaceId:space,center:{x:16.12,y:101,z:0},halfExtents:{x:.04,y:1,z:3}};
  const runtime=prepareWildsSiteRuntime({...physical,surfaces:[],solids:[wall],mountainFields:[],ceilings:[]});
  assert.ok(Math.abs(shotCover(runtime,space,start,east,32,[],[])-16.08)<1e-6);
  assert.equal(shotCover(runtime,space,start,east,32,[],[body]),3.5);
  assert.equal(shotCover(runtime,space,start,east,32,[body],[]),3.5);
  assert.equal(shotCover(runtime,"interior",start,east,32,[body],[]),32);
  assert.ok(shotCover(runtime,space,{...start,y:4},down,32,[],[])<32);
});
test("open river exchanges preserve the deck and the dealer takes a useful discard",()=>{
  assert.equal(riverScore([0,11,12]),31);
  assert.equal(riverScore([0,24,38]),11);
  const hand={...dealRiver(()=>.41),player:[12,16,17],dealer:[0,11,38],river:24};
  assert.equal(riverChoice(hand.player,hand.river),0);
  const next=playRiver(hand,0);
  assert.deepEqual(next.dealer,[0,11,12]);
  assert.equal(next.river,38);
  assert.equal(next.result,"loss");
  assert.equal(playRiver(next,1),next);
  for(const choice of [-1,0,1,2]){
    let round=dealRiver(()=>.42);
    for(let i=0;i<3;i++){
      round=playRiver(round,choice);
      const visible=[...round.player,...round.dealer,round.river,...round.deck.slice(round.draw)];
      assert.equal(new Set(visible).size,visible.length);
    }
    assert.ok(round.result);
  }
});
test("a visible windup permits a repeatable sidestep, fatigue favours guarding",()=>{
  const stats={id:"fox",power:30,guard:10,speed:40,hp:100,ranged:false};
  const field=createField("rail",stats,stats,true);
  field.tick=12;field.nextThink=13;
  Object.assign(field.actors[0],{x:-.6,action:"heavy",impact:19,start:5,ready:36});
  field.actors[1].x=.6;
  const replay=copyField(field),tired=copyField(field);
  tired.actors[1].energy=3;
  for(const state of [field,replay,tired])stepField(state,NEUTRAL,NEUTRAL,[]);
  assert.equal(field.actors[1].action,"dodge");
  assert.deepEqual(field,replay);
  assert.equal(tired.actors[1].action,"guard");
});
test("nine prior runes bend flight and tide without generating a single new contact",()=>{
  const now=15900000000000,trial=createWildsDreamTrial(initialPlayState.selectedAssetId,now);
  const stage=firstDreamChapter(dreamJourney(trial,"one",[]),trial);
  const taps=trial.rounds.flat().map((rune,i)=>({rune,uPulse:now+(i+1)*1000000}));
  const next=nextDreamChapter(stage,trial,taps,0,2);
  assert.deepEqual(next.wake,taps.map(t=>t.rune));
  const a=startFlight(next.trial),b=startFlight(next.trial);
  a.wake=next.wake;
  for(const f of [a,b])stepFlight(f,.08,1,next.trial.enteredUPulse);
  assert.notDeepEqual([a.gateX,a.gateY],[b.gateX,b.gateY]);
  assert.deepEqual(a.taps,[]);
  const g=startEcho(next.trial,"tide",1,next);
  const rune=next.trial.rounds[0]![0]!;
  g.wake=[rune];g.angle=rune*90;
  const other={...g,wake:[]};
  assert.equal(tideWindow(g)-tideWindow(other),6);
  assert.ok(echoMatches(g));
  for(const e of [g,other])advanceEcho(e,.05,next.trial.enteredUPulse);
  assert.notEqual(g.angle,other.angle);
  assert.deepEqual(g.taps,[]);
});
