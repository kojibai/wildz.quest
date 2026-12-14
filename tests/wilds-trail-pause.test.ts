import test from "node:test";
import assert from "node:assert/strict";
import {createTrailPause,writeTrailPause} from "../src/features/play/trail-pause";
import {buildWildsObstacleIndex} from "../src/features/play/wilds-terrain-obstacles";
import {createWildsKaiWeatherSample} from "../src/features/play/wilds-kai-wind";
import type {WildsCrewSegmentSampler} from "../src/features/play/wilds-crew-navigation";

function setup(){
  const state=createTrailPause();
  const friend={quiet:false,curious:true,confidence:.96,healing:false,tired:false};
  const sight={animalId:"goat",spaceId:"wildz.space.outer.v1",x:-4,y:1,z:.4,atMs:710,startedAt:500,species:"meadow-goat" as const};
  const leader={x:0,y:1,z:0};
  const position={x:-1.08,y:1,z:.4};
  const weather=createWildsKaiWeatherSample();
  const cover=buildWildsObstacleIndex([{id:"roof",kind:"structure",shape:{kind:"box",halfX:1,halfY:.1,halfZ:1},
    material:"solid",position:{x:-2.3,y:3.5,z:.4},radius:1.5,visualScale:1}]);
  const sample:WildsCrewSegmentSampler=(_from,_to,_mode,result)=>{result.allowed=true;result.y=1;};
  const tick=(now:number,cast=sample)=>{
    const goal={x:leader.x-1.08,y:1,z:.4};
    const moving=writeTrailPause(state,goal,position,leader,now,.02,friend,sight,weather,cover,cast);
    if(moving) Object.assign(position,goal);
    return moving;
  };
  for(let i=0;i<700;i+=20)assert.equal(tick(i),false);
  return {tick,state,leader,position,friend,weather,sight};
}
test("a fresh sighting earns one grounded approach, then a pause and bounded catchup",()=>{
  const {tick,state,leader,position}=setup();
  for(let t=720;t<=1700;t+=20)assert.ok(tick(t));
  assert.equal(state.phase,"watch");
  const spot=position.x;
  assert.ok(spot<-1.7);
  leader.x+=.25;
  assert.ok(tick(1720));
  assert.equal(position.x,spot);
  for(let t=1740;t<=4200;t+=20){
    const old=position.x;
    tick(t);
    assert.ok(Math.abs(old-position.x)<.13);
  }
  assert.equal(state.phase,"alongside");
  assert.ok(Math.abs(position.x-(leader.x-1.08))<.001);
});
test("unsupported, flooded, stale and recovering approaches never leave formation",()=>{
  for(const y of [NaN,-3,1.8]) {
    const {tick}=setup();
    assert.equal(tick(720,(_a,_b,_m,out)=>{out.allowed=true;out.y=y;}),false);
  }
  const blocked=setup();
  let calls=0;
  assert.equal(blocked.tick(720,(_a,_b,_m,out)=>{out.allowed=++calls===1;out.y=1;}),false);
  assert.equal(calls,2);
  const stale=setup();
  assert.equal(stale.tick(9000),false);
  const hurt=setup();
  hurt.friend.healing=true;
  assert.equal(hurt.tick(720),false);
});
test("actual cover takes precedence and the companion leaves when the shower clears",()=>{
  const {tick,state,weather}=setup();
  weather.precipitation=.8;
  tick(720);
  assert.equal(state.phase,"shelter");
  for(let t=740;t<4100;t+=20) tick(t);
  assert.equal(state.phase,"shelter");
  weather.precipitation=0;
  tick(4100);
  assert.equal(state.phase,"return");
});

import {homeQuietHours, advanceHomeRoutine, createHomeRoutine} from "../src/features/play/wilds-home-residents";
import {KAI_N_DAY_MICRO} from "../src/features/play/kai-klok-moment";
import {writeWildsResidentGreeting} from "../src/features/play/wilds-presence-motion";
import {projectWildsFaunaMotion} from "../src/features/play/wilds-fauna-motion";

test("porch guests settle in the last Kai ark, wake at predawn and still acknowledge the explorer",()=>{
  const day=Number(KAI_N_DAY_MICRO);
  assert.equal(homeQuietHours(day*.5,0,false),false);
  assert.equal(homeQuietHours(day*.82,0,true),true);
  assert.equal(homeQuietHours(day*.82,0,false),false);
  assert.equal(homeQuietHours(day*.9,1,false),true);
  assert.equal(homeQuietHours(day*.99,1,false),false);
  const r=createHomeRoutine(),lane={start:{x:0,y:0,z:0},end:{x:2,y:0,z:0},length:2};
  advanceHomeRoutine(r,lane,{x:12,z:0},0,6,.02,false,false,false,false,true,true);
  assert.ok(r.resting);
  advanceHomeRoutine(r,lane,{x:4,z:0},0,6,.02,false,false,false,false,true,true);
  assert.ok(r.looking);
  assert.equal(r.speed,0);
});
test("returning residents give a warmer greeting without changing their ground path",()=>{
  const {pose}=projectWildsFaunaMotion("goat","meadow-goat",100_000,1);
  const greet=(familiar:boolean)=>{
    const copy={...pose};
    writeWildsResidentGreeting(copy,{familiar,startedAt:0,seenAt:130,x:3,z:2},{x:0,y:0,z:0},0,"meadow-goat",130,false);
    return copy;
  };
  assert.ok(greet(true).ear>greet(false).ear);
  assert.equal(greet(true).locomotion,pose.locomotion);
});
