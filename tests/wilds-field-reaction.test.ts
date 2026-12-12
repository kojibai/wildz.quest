import assert from "node:assert/strict";
import test from "node:test";
import { createFieldAttention, explorerFirstName, noticeField, personalAddress, type FieldObservation } from "../src/features/play/wilds-field-reaction";
import { initialPlayState } from "../src/features/play/game-state";
import { projectCreatureBrain } from "../src/features/play/creature-consciousness";
import { creatureVoiceSignature } from "../src/features/play/creature-voice-signature";
import type { WildsEcologySite } from "../src/features/play/wilds-ecology";
import type { WildsDiscoverySiteProjection } from "../src/features/play/wilds-discovery-sites";

const observation: FieldObservation = {
  seed:404, firstName:"Ari", quiet:false, fatigue:0, injuries:0, stage:1, player:{x:0,z:0},
  weather:"dry", travel:"ground", nearby:[], trails:[], visited:new Set(), capabilities:[], shared:[], returning:false
};

test("voice identity and first name are independent across a cold reopen", () => {
  const card=initialPlayState.inventory[0]!;
  const reopened=JSON.parse(JSON.stringify(card));
  assert.equal(creatureVoiceSignature(reopened),projectCreatureBrain(card).performance.neuralInterface.signature);
  for(const value of ["Wildz Explorer","Explorer","wildz explorer 10","@handle","actor.receiz.id",undefined,""]) assert.equal(explorerFirstName(value),"");
  assert.equal(explorerFirstName("  Ana-María   Santos  "),"Ana-María");
  assert.equal(explorerFirstName("李 立"),"李");
  assert.match(personalAddress("Ari","Do you remember my name?",true)!.words,/Ari/);
  assert.equal(personalAddress("Ari","I missed you",true),null);
  assert.equal(personalAddress("Ari","Tell me where to go",false),null);
  assert.equal(personalAddress("","I'm back",false),null);
});

test("a nearby rescue triggers a warning then recognizes the actual aftermath without narrating on a loop", () => {
  const state=createFieldAttention();
  const site={id:"beacons",familyId:"settlement-distress",radius:8,position:{x:5,z:0},phase:"active"} as WildsEcologySite;
  assert.equal(noticeField(state,{...observation,nearby:[{...site,position:{x:4500,z:15}}]},0),null);
  const warning=noticeField(state,{...observation,nearby:[site]},500)!;
  assert.equal(warning.tone,"alert");
  assert.deepEqual(warning.target,site.position);
  assert.equal(noticeField(state,{...observation,nearby:[site]},1400),null);
  const after={...site,phase:"aftermath" as const};
  assert.match(noticeField(state,{...observation,nearby:[after]},20000)!.text,/steady/);
  assert.equal(noticeField(state,{...observation,nearby:[after]},80000),null);
  assert.equal(noticeField(state,{...observation,nearby:[{...site,phase:"expired"}]},90000),null);
});

test("field talk follows actual shelter, condition and encounter layer and lets a place be quiet", () => {
  const state=createFieldAttention();
  assert.equal(noticeField(state,observation,0),null);
  assert.match(noticeField(state,{...observation,returning:true},2000)!.text,/Ari/);
  assert.equal(noticeField(state,observation,46000),null);
  assert.match(noticeField(state,{...observation,weather:"shelter"},48000)!.text,/roof/);
  assert.equal(noticeField(state,{...observation,injuries:1},93000)!.tone,"soft");
  assert.equal(noticeField(state,observation,114000)!.named,false);
  assert.match(noticeField(state,{...observation,signal:{key:"water",medium:"water",point:{x:2,z:4}}},150000)!.text,/water/);
});

test("the current leader only suggests reachable, unvisited, nearby entrances", () => {
  const state=createFieldAttention();
  const sites=["air","water","ground"].map((layer,i)=>({key:layer, family:"cave",routes:[], entrance:{x:10+i,z:0,layer}} as unknown as WildsDiscoverySiteProjection));
  noticeField(state,observation,0);
  const trail=noticeField(state,{...observation,trails:sites},1800)!;
  assert.equal(trail.key,"trail:ground");
  assert.equal(noticeField(state,{...observation,trails:sites,capabilities:["swim"],visited:new Set(["water"])},60000),null);
  assert.equal(noticeField(state,{...observation,trails:sites,capabilities:["swim"]},61000)!.key,"trail:water");
});

test("a real first meeting is recognized locally on return without modifying the journal", () => {
  const state=createFieldAttention();
  const shared=[{id:"origin",subjectId:"held",position:{x:0,z:0},kind:"met" as const,timestamp:100, label:"First hello"}];
  const before=JSON.stringify(shared);
  noticeField(state,{...observation,shared},0);
  assert.match(noticeField(state,{...observation,shared},4000)!.text,/where we met|first hello/);
  assert.equal(noticeField(state,{...observation,shared},70000),null);
  assert.equal(JSON.stringify(shared),before);
});

test("field attention connects a creature's temperament with the animal actually present", () => {
  const animal = {x:3,z:2,species:"hare" as const};
  const respond = (quiet:boolean) => {
    const state = createFieldAttention();
    const view = {...observation, seed:5, quiet, animal};
    noticeField(state, view, 0);
    const line = noticeField(state, view, 1300)!;
    assert.deepEqual(line.target, animal);
    assert.equal(line.named, false);
    assert.equal(noticeField(state, view, 60000), null);
    return line.text;
  };
  assert.match(respond(true),/ears/);
  assert.match(respond(false),/hop/);
});

test("a shared build gets a fresh reaction and a storm passing brings relief", () => {
  const state = createFieldAttention();
  noticeField(state,observation,0);
  const shared = [{id:"build",subjectId:"held",position:{x:2,z:1},kind:"built" as const,timestamp:100,label:"Home"}];
  assert.match(noticeField(state,{...observation,shared},500)!.text,/made that together, Ari/);
  assert.equal(noticeField(state,{...observation,shared,weather:"storm"},50000)!.tone,"alert");
  assert.match(noticeField(state,{...observation,shared},90000)!.text,/quiet again/);
  assert.equal(noticeField(state,{...observation,shared},150000),null);
  assert.equal(explorerFirstName("Ari J."),"Ari");
  assert.doesNotMatch(personalAddress("","What is my name?",false)!.words,/Explorer/);
});

test("a suggested trail preserves a chosen route and celebrates only a witnessed discovery",()=>{
  const site = { key:"ruin-1",family:"ruin",entrance:{x:15,z:0,layer:"ground"},routes:[] } as unknown as WildsDiscoverySiteProjection;
  const state = createFieldAttention();
  noticeField(state,observation,0);
  const view = {...observation,trails:[site]};
  assert.equal(noticeField(state,{...view,tracking:true},14000),null);
  const route=noticeField(state,view,16000)?.route;
  assert.deepEqual(route,{x:15,z:0,label:"What the wild kept",companionSite:site.key});
  state.suggestedSite=site.key;
  assert.equal(noticeField(state,{...view,tracking:true,player:site.entrance},51000),null);
  const shared=[{id:"actual",kind:"discovered" as const,subjectId:site.key,position:site.entrance,label:"Discovered a ruin",timestamp:51500}];
  const arrived={...view,shared,player:site.entrance,visited:new Set([site.key])};
  assert.match(noticeField(state,arrived,52000)!.text,/found it/);
  assert.equal(noticeField(state,arrived,98000),null);
});

test("a shared pause follows travel and carried battle outcomes affect the next reaction",()=>{
  const state=createFieldAttention();
  const companion = {temperament:"curious",quiet:false,curious:true,bond:80,confidence:.8,wins:0,losses:0,healing:false,injuries:0,tired:false,healed:0,side:-1,lead:.2};
  const view={...observation,companion};
  noticeField(state,view,0);
  assert.equal(noticeField(state,view,50000),null);
  const stop={...view,player:{x:8,z:0}};
  assert.equal(noticeField(state,stop,60000),null);
  assert.equal(noticeField(state,stop,70000)?.key,"quiet");
  assert.equal(noticeField(state,stop,112000),null);
  const won={...stop,companion:{...companion,wins:1}};
  assert.match(noticeField(state,won,120000)!.text,/first win/);
  assert.equal(noticeField(state,{...won,companion:{...won.companion,healing:true}},180000)?.key,"worn");
  assert.equal(noticeField(state,won,240000)?.key,"healed");
});

test("light offers, a shared camp and the torch respond to the moment and respect the quiet interval",()=>{
  for(const [extra,key] of [
    [{canIlluminate:true},"offer-light"],
    [{fire:{x:1,z:0},canIlluminate:true,packFriend:{name:"Fern",count:2}},"campfire"],
    [{torch:true,canIlluminate:true},"torch"]
  ] as const){
    const state=createFieldAttention();
    noticeField(state,observation,0);
    const scene={...observation,...extra};
    const first=noticeField(state,scene,1500);
    assert.equal(first?.key,key);
    assert.equal(!!first?.offerLight,key==="offer-light");
    if(key==="campfire") assert.match(first!.text,/Fern/);
    assert.equal(noticeField(state,scene,2000),null);
  }
});
