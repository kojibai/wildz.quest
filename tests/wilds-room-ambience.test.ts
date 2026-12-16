import { test } from "node:test";
import assert from "node:assert/strict";
import {roomAmbience,roomBlend} from "../src/features/play/wilds-room-ambience";
import {nearbyWildsCover} from "../src/features/play/wilds-grounded-movement";
import {initialPlayState} from "../src/features/play/game-state";
import {writeWildsWeatherExposure} from "../src/features/play/wilds-weather-exposure";
import {createWildsKaiWeatherSample} from "../src/features/play/wilds-kai-wind";
import type {WildsTerrainObstacle} from "../src/features/play/wilds-terrain-obstacles";

test("walking beneath, beside and on a roof uses current solids, even in a large settlement",()=>{
  const space={...initialPlayState.siteSpace,position:{x:0,y:0,z:0}};
  const roof:WildsTerrainObstacle={id:"roof",kind:"structure",material:"solid",position:{x:0,y:3,z:0},radius:4,
    visualScale:1,shape:{kind:"box",halfX:2,halfY:.2,halfZ:2},airbornePolicy:"clearable"};
  const far=Array.from({length:10000},(_,i)=>({...roof,id:String(i),position:{x:100+i*5,y:3,z:0}}));
  assert.equal(roomAmbience(space,undefined,far),false);
  const built=[...far,roof];
  assert.equal(roomAmbience(space,undefined,built),true);
  for(const position of [{x:0,y:3.2,z:0},{x:2.1,y:0,z:0}])
    assert.equal(roomAmbience({...space,position},undefined,built),false);
  assert.equal(roomAmbience(space,undefined,far),false);
  const wall={...roof,id:"wall",position:{x:-7,y:1.5,z:0},shape:{kind:"box" as const,halfX:.15,halfY:1.5,halfZ:3}};
  const town=[wall,...built];
  const close=nearbyWildsCover(town,space.position,8);
  assert.equal(close.length,2);
  const sample=(solids:readonly WildsTerrainObstacle[],x:number)=>writeWildsWeatherExposure(
    {rain:0,wind:1,sheltered:false},{...createWildsKaiWeatherSample(),precipitation:1,windX:6,windSpeed:6},
    {x,y:0,z:0},solids);
  for(const x of [-2,-1,0,1,2])assert.deepEqual(sample(close,x),sample(town,x));
});

test("trail shelter posts have cover at deck level only, bridges remain open",()=>{
  const deck={id:"wildz.support.shelter:home",deckY:.4};
  const at=(y:number,id=deck.id)=>roomAmbience({...initialPlayState.siteSpace,position:{x:0,y,z:0}},
    undefined,[],null,{...deck,id});
  assert.equal(at(.4),true);
  assert.equal(at(3.25),false);
  assert.equal(at(.4,"wildz.support.bridge:crossing"),false);
});

test("threshold blend is frame-rate independent and reverses without snapping",()=>{
  const sample=(fps:number)=>Array.from({length:fps/5}).reduce<number>(v=>roomBlend(v,true,1/fps),0);
  assert.ok(Math.abs(sample(30)-sample(120))<1e-6);
  let mix=sample(60);
  assert.ok(mix>.8 && mix<1);
  for(let i=0;i<60;i++)mix=roomBlend(mix,false,1/60);
  assert.equal(mix,0);
});
