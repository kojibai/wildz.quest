import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { applyCampAction, earnedFlashlight, emptyCamp, findFireSite, trailStatus } from "../src/features/play/wilds-trail-light";
import { applyWildsInput, initialPlayState } from "../src/features/play/game-state";
import { DEFAULT_WILDS_VISUAL_SETTINGS } from "../src/features/play/wilds-night-visibility";

const here={now:1e9,position:{x:0,y:3,z:0},outdoors:true,grounded:true,wet:false,earned:false,handsFree:true};
const site={x:0,y:3,z:-1.45};
const gather=applyCampAction(emptyCamp,here,"gather");
const camp=applyCampAction(gather,here,"build",site);
const carrying=applyCampAction(camp,here,"light");

test("First Light is earned on expedition completion, never by a visual preference",()=>{
  assert.equal(DEFAULT_WILDS_VISUAL_SETTINGS.lanternEnabled,false);
  assert.equal(earnedFlashlight(initialPlayState),false);
  assert.equal(applyCampAction(emptyCamp,here,"equip"),emptyCamp);
  const completed=applyWildsInput({...initialPlayState,missionProgress:95,player:{x:1.6,z:-2.1}},
    {type:"capture",encounterId:"encounter-voltray-test",capturedAt:"2026-07-13T15:00:00.000Z",ownerReceizId:"player.receiz.id"});
  assert.equal(earnedFlashlight(completed),true);
  assert.match(completed.lastEvent,/First Light earned/);
  const veteran={...here,earned:earnedFlashlight(structuredClone(completed))};
  assert.equal(trailStatus(emptyCamp,veteran).hand,null);
  const kit=applyCampAction(emptyCamp,veteran,"equip");
  assert.equal(trailStatus(kit,veteran).hand,"flashlight");
  assert.equal(trailStatus(kit,here).hand,null);
  assert.equal(trailStatus(applyCampAction(kit,veteran,"stow"),veteran).hand,null);
  const scene=readFileSync("src/features/play/WildsWorldCanvas.tsx","utf8");
  assert.match(scene,/lanternEnabled: trailLight\?\.hand === "flashlight"/);
  assert.doesNotMatch(readFileSync("src/features/play/WildsLantern.tsx","utf8"),/sphereGeometry|lantern-core/);
});

test("gather, build, light a stick, leave camp and return without moving the bonfire",()=>{
  assert.equal(applyCampAction(emptyCamp,here,"build",site),emptyCamp);
  assert.equal(applyCampAction(gather,here,"light"),gather);
  assert.equal(camp.kindling,false);
  assert.ok(camp.fire);
  assert.equal(trailStatus(carrying,here).hand,"torch");
  const far={...here,position:{...here.position,x:7}};
  assert.equal(trailStatus(carrying,far).hand,"torch");
  assert.equal(trailStatus(carrying,far).fire,camp.fire);
  assert.equal(applyCampAction(camp,far,"light"),camp);
  assert.equal(applyCampAction(camp,far,"douse"),camp);
  const doused=applyCampAction(carrying,here,"douse");
  assert.equal(doused.fire,null);
  assert.equal(trailStatus(doused,here).hand,"torch");
  assert.equal(trailStatus(carrying,{...here,wet:true}).hand,null);
  assert.equal(trailStatus(carrying,{...here,handsFree:false}).hand,null);
  const later={...here,now:carrying.torchUntil};
  assert.equal(trailStatus(carrying,later).hand,null);
  assert.equal(trailStatus(applyCampAction(carrying,later,"light"),later).hand,"torch");
  assert.equal(trailStatus(camp,{...here,now:camp.fire.until}).fire,null);
});

test("no camp on a wet, crowded or steep patch and a failed placement keeps the wood",()=>{
  const forward={x:0,z:-1};
  for(const ground of [()=>null,()=>10,(x:number,z:number)=>Math.hypot(x,z)>1.6?1:3]){
    assert.equal(findFireSite(here.position,forward,ground,()=>true),undefined);
  }
  assert.equal(findFireSite(here.position,forward,()=>3,()=>false),undefined);
  assert.deepEqual(findFireSite(here.position,forward,()=>3,()=>true),site);
  assert.equal(applyCampAction(gather,here,"build"),gather);
  for(const change of [{wet:true},{outdoors:false},{grounded:false},{handsFree:false}]){
    assert.equal(applyCampAction(gather,{...here,...change},"build",site),gather);
    assert.equal(applyCampAction(camp,{...here,...change},"light"),camp);
  }
});

test("trail lighting keeps a stable number of lights during ignition and stowing",()=>{
  const scene=readFileSync("src/features/play/WildsWorldCanvas.tsx","utf8");
  const fire=readFileSync("src/features/play/WildsTrailFire.tsx","utf8");
  const lantern=readFileSync("src/features/play/WildsLantern.tsx","utf8");
  assert.match(scene,/<WildsBonfire fire=\{interior \? null : trailLight\?\.fire\}/);
  assert.equal(fire.match(/<pointLight/g)?.length,1);
  assert.match(fire,/intensity=\{nearby\?9:0\}/);
  assert.match(fire,/nearby && <BurningRing/);
  assert.equal(lantern.match(/<pointLight/g)?.length,1);
  assert.doesNotMatch(lantern,/rig\.visible\s*=/);
});
