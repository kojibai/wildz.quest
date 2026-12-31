import {deriveKaiKlokMoment} from "../src/features/play/kai-klok-moment";
import assert from "node:assert/strict";
import test from "node:test";
import { fieldLines, fieldMomentLines } from "../src/features/play/field-voice-lines";
import { createWorkReply, createBondResponse, createFieldSession, createFieldAttention, createFieldTrails, explorerFirstName, noticeField, personalAddress, type FieldObservation } from "../src/features/play/wilds-field-reaction";
import { emptyAdventureCondition } from "../src/features/play/adventure/card-condition";
import { trailCharacter, trailCheckIn } from "../src/features/play/companion-presence";
import { companionQuery, companionSearch } from "../src/features/play/companion-collection";
import { creatureContinuityProjection, recentTrailStory } from "../src/features/play/creature-continuity";
import { verifyAnyWildsCard } from "../src/features/play/portable-card";
import { applyWildsInput, initialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { encounterFromSearch, isDiscoveryPhase } from "../src/features/play/encounter-state";
import { readWildsCrewCondition } from "../src/features/play/wilds-crew-policy";
import { projectCreatureBrain } from "../src/features/play/creature-consciousness";
import { creatureVoiceResonance, creatureVoiceSignature } from "../src/features/play/creature-voice-signature";
import type { WildsEcologySite } from "../src/features/play/wilds-ecology";
import type { WildsDiscoverySiteProjection } from "../src/features/play/wilds-discovery-sites";

const observation: FieldObservation = {
  seed:404, firstName:"Ari", quiet:false, fatigue:0, injuries:0, stage:1, player:{x:0,z:0},
  weather:"dry", travel:"ground", nearby:[], trails:[], visited:new Set(), capabilities:[], shared:[], returning:false
};

test("an empty scan still allows the held leader to speak after cold reopen and on an explored trail", () => {
  // Run the legacy fixture through the real v1 -> living card admission once.
  const established = restorePlayState(serializePlayState(initialPlayState));
  const card = established.inventory[0]!;
  assert.deepEqual(creatureVoiceResonance(card),creatureVoiceResonance(initialPlayState.inventory[0]!));
  assert.equal(creatureVoiceSignature(card),creatureVoiceSignature(initialPlayState.inventory[0]!));
  const player = { ...established.player, x: 5321, z: -33558 };
  const encounter = encounterFromSearch({kind:"empty"},player,card.manifest.capturedAt,card.manifest.ownerReceizId);
  const saved = serializePlayState({...established,player,encounter,selectedAssetId:card.id});
  const reopened = restorePlayState(saved);
  assert.equal(reopened.encounter.phase, "searching");
  assert.ok(isDiscoveryPhase(reopened.encounter.phase));
  for (const phase of ["idle","hint"] as const) assert.ok(isDiscoveryPhase(phase));
  for (const phase of ["battle_intro","player_turn","capture_ready","capsule","sealed","revealed"] as const)
    assert.equal(isDiscoveryPhase(phase),false);
  const leader = reopened.inventory.find(asset => asset.id === reopened.selectedAssetId)!;
  assert.equal(leader.proof.digest,card.proof.digest);
  const condition = readWildsCrewCondition(leader,reopened.adventureConditions)!;
  const view = {...observation,companion:trailCharacter(leader,condition),player:reopened.player,returning:true};
  const memory = createFieldAttention();
  assert.equal(noticeField(memory,view,0),null);
  assert.equal(noticeField(memory,view,1500)?.key,"return");
  assert.equal(noticeField(memory,view,55000),null);
  const walk = {...view, player:{...view.player,x:view.player.x+102}};
  assert.equal(noticeField(memory,walk,57000)?.key,"stride");
  assert.equal(noticeField(memory,{...walk,player:view.player},110000),null);
  assert.equal(noticeField(memory,view,380000),null);
  assert.equal(noticeField(memory,view,382000)?.key,"return");
  assert.equal(leader.proof.digest,card.proof.digest);
});

test("voice identity and first name are independent across a cold reopen", () => {
  const card=initialPlayState.inventory[0]!;
  const reopened=JSON.parse(JSON.stringify(card));
  assert.ok(creatureVoiceResonance(card));
  assert.deepEqual(creatureVoiceResonance(reopened),creatureVoiceResonance(card));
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

test("an offline reunion recalls an actual encounter once and keeps the carried record intact", () => {
  const state = structuredClone(initialPlayState);
  const card = state.inventory[0]!;
  const subject = {assetId:card.id, ownerReceizId:card.manifest.ownerReceizId};
  const at = (seconds:number) => new Date(Date.parse(card.proof.sealedAt) + seconds * 1000).toISOString();
  const active = applyWildsInput(state, {type:"activate-creature-continuity", ...subject, at:at(1)});
  assert.equal(recentTrailStory(card, subject.ownerReceizId), undefined);
  const settled = applyWildsInput(active, {type:"settle-creature-continuity", ...subject, at:at(122)});
  const bytes = JSON.stringify(settled.inventory[0]);
  const reopened: typeof card = JSON.parse(bytes);
  assert.ok(verifyAnyWildsCard(reopened).ok);
  const encounter = creatureContinuityProjection(reopened)!.relationships[0]!;
  assert.equal(recentTrailStory(reopened, "another keeper"), undefined);
  const story = recentTrailStory(reopened, subject.ownerReceizId)!;
  assert.ok(story.soft.includes(encounter.name));
  assert.ok(story.bright.includes(encounter.name));
  const view = {...observation, story};
  const memory = createFieldAttention();
  noticeField(memory, view, 0);
  assert.equal(noticeField(memory, view, 1500)?.text, story.soft);
  assert.notEqual(noticeField(memory, {...view,fire:view.player}, 300000)?.key, story.key);
  const hurt = createFieldAttention();
  noticeField(hurt, {...view, injuries:1}, 0);
  assert.equal(noticeField(hurt, {...view, injuries:1}, 1500)?.key, "rest");
  const search = companionSearch([reopened]);
  const find = (query:string) => search.matches(0,companionQuery(query));
  assert.ok(find(encounter.name));
  const friend = trailCharacter(reopened,emptyAdventureCondition(card.id));
  for (const [term,n] of [["stage",reopened.manifest.stage],["level",friend.level!],["ascension",friend.rank!]] as const) {
    find(term);
    assert.ok(find(term+" "+n+" "+encounter.name));
    assert.ok(!find(term+" "+(n+1)));
  }
  assert.equal(JSON.stringify(reopened),bytes);
});

test("trail searches wait for an opening, reuse only the exact spot and keep Track available up close", () => {
  const site = {key:"ruin",family:"ruin",entrance:{x:32,z:0,layer:"ground"},routes:[]} as unknown as WildsDiscoverySiteProjection;
  const lookup = createFieldTrails([site]);
  let reads = 0;
  const view = {...observation,player:{x:1,z:0},trails:(p:FieldObservation["player"])=>{reads++;return lookup(p)}};
  const memory = createFieldAttention();
  noticeField(memory, view, 0);
  noticeField(memory, {...view,tracking:true}, 15000);
  assert.equal(reads,0);
  assert.equal(noticeField(memory, view, 16000)?.route?.companionSite, site.key);
  noticeField(memory,view,17000);
  assert.equal(reads,1);
  assert.equal(lookup(view.player),lookup({...view.player}));
  assert.deepEqual(lookup({x:-.1,z:0}),[]);
  assert.deepEqual(lookup({x:0,z:0}),[site]);
  assert.deepEqual(lookup({x:31,z:0}),[site]);
});

test("idle glances follow the creature's rhythm and growth celebrates only an observed gain", () => {
  const card = initialPlayState.inventory[0]!;
  const companion = {...trailCharacter(card,emptyAdventureCondition(card.id)),level:3,rank:1};
  assert.equal(trailCheckIn(companion,100,700,1),0);
  const glance = trailCheckIn(companion,100,700,0);
  assert.ok(glance > 0 && glance <= .7);
  assert.notEqual(trailCheckIn(companion,2200,700,0),glance);
  const state = createFieldAttention();
  noticeField(state, {...observation,companion},0);
  assert.equal(noticeField(state,{...observation,companion},15000),null);
  const next = {...companion,level:4};
  assert.equal(noticeField(state,{...observation,companion:next},20000)?.key,"level:4");
  assert.equal(noticeField(state,{...observation,companion:next},60000),null);
  assert.equal(noticeField(state,{...observation,companion:{...next,rank:2}},61000)?.key,"ascended:2");
});

test("shelter recalls a storm and a meetup delayed by speech still requires a nearby player", () => {
  const state = createFieldAttention();
  noticeField(state,{...observation,weather:"storm"},0);
  assert.match(noticeField(state,{...observation,weather:"shelter"},1600)!.text,/thunder/);
  for (const stays of [true,false]) {
    const memory = createFieldAttention();
    const approach = {...observation,meetDistance:10};
    noticeField(memory,approach,0);
    assert.equal(noticeField(memory,{...approach,torch:true},1500)?.key,"torch");
    const near = {...observation,meetDistance:2};
    assert.equal(noticeField(memory,near,5000),null);
    const scene = stays ? near : observation;
    assert.equal(noticeField(memory,scene,18000)?.key,stays ? "rendezvous" : undefined);
    assert.equal(noticeField(memory,scene,70000),null);
  }
});

test("a returning leader remembers the story but never reacts to another leader's experiences", () => {
  const session = createFieldSession();
  const first = createFieldAttention();
  const leave = session("fern", first);
  const view = {...observation, story:{key:"story:first",soft:"Hello!",bright:"Hello there!"}};
  noticeField(first,view,0);
  assert.equal(noticeField(first,view,1500)?.key, "story:first");
  leave();
  const second = createFieldAttention();
  const finish = session("mist", second);
  assert.equal(second.lastStory, "");
  noticeField(second,{...view,injuries:1},2000);
  finish();
  const back = createFieldAttention();
  session("fern", back);
  assert.equal(back.previous,null);
  assert.equal(back.lastStory,"story:first");
  assert.equal(noticeField(back,view,42000),null);
  assert.equal(noticeField(back,view,45000),null);
  const separate = createFieldAttention();
  createFieldSession()("fern",separate);
  assert.equal(separate.lastStory, "");
});

test("a familiar place feels different as bond grows, and a tired companion avoids suggesting a detour", () => {
  const card = initialPlayState.inventory[0]!;
  const companion = {...trailCharacter(card,emptyAdventureCondition(card.id)),bond:80};
  const state = createFieldAttention();
  const shared = [{id:"hi",kind:"met" as const,label:"Hello",subjectId:"a",timestamp:1,position:{x:1,z:0}}];
  const view = {...observation,companion,shared,quiet:true};
  noticeField(state,view,0);
  assert.match(noticeField(state,view,2000)!.text,/footsteps/);
  const trail = {key:"ruin",family:"ruin",routes:[],entrance:{x:10,z:0,layer:"ground"}} as unknown as WildsDiscoverySiteProjection;
  const stop = {...observation,companion:{...companion,tired:true},fatigue:75,trails:[trail]};
  assert.equal(noticeField(state,stop,50000)?.key,"rest");
  assert.equal(noticeField(state,stop,90000),null);
  assert.equal(noticeField(state,{...observation,trails:[trail]},92000)?.key,"care");
  assert.equal(noticeField(state,{...observation,trails:[trail]},140000)?.key,"trail:ruin");
});

test("a landing reaction requires observed travel, respects recovery and never repeats on land", () => {
  for (const travel of ["air","swim"] as const) {
    const state = createFieldAttention();
    noticeField(state,{...observation,travel},0);
    assert.equal(noticeField(state,observation,1600)?.key,"land:"+travel);
    assert.equal(noticeField(state,observation,80000),null);
    noticeField(state,{...observation,travel},90000);
    assert.equal(noticeField(state,{...observation,injuries:1},130000)?.key,"hurt");
  }
});

test("a dive follows actual drift, depth and reachable water sites without surface chatter", () => {
  const dive = {depth:2, clearance:3, dx:0, dz:0, bubbles:false};
  const scene: FieldObservation = {...observation,travel:"swim",dive,weather:"snow",
    animal:{x:2,z:1,species:"meadow-goat"},signal:{key:"sky",medium:"air",point:{x:0,z:0}}};
  const attention = createFieldAttention();
  noticeField(attention, scene, 0);
  assert.equal(noticeField(attention,scene,2000),null);
  dive.bubbles = true;
  assert.equal(noticeField(attention,scene,2300)?.key,"dive:bubbles");
  dive.dx = .6;
  assert.equal(noticeField(attention,scene,2700),null);
  const drift = noticeField(attention,scene,40000);
  assert.equal(drift?.key,"dive:current");
  assert.ok(drift?.target && drift.target.x > 0);
  dive.clearance = .2;
  assert.equal(noticeField(attention,scene,80000)?.key,"dive:limit");
  dive.clearance = 1;
  dive.depth = 5;
  assert.equal(noticeField(attention,scene,120000)?.key,"dive:deep");
  const trails = ["ground","water"].map((layer,i)=>({key:layer, family:"cave",routes:[],
    entrance:{x:10+i,z:0,layer}} as unknown as WildsDiscoverySiteProjection));
  const route = noticeField(attention,{...scene,trails,capabilities:["swim"]},160000);
  assert.equal(route?.route?.companionSite,"water");
  assert.equal(noticeField(attention,{...scene,trails,capabilities:["swim"],tracking:true},200000),null);
});

test("a shared meeting and later home are linked only at their actual place", () => {
  const met = {id:"hi",kind:"met" as const,label:"Hi",subjectId:"m",timestamp:1,position:{x:1,z:0}};
  const home = {...met,id:"house",kind:"home" as const,timestamp:2};
  function recall(second: typeof home) {
    const state = createFieldAttention();
    const sample = {...observation,shared:[met,second]};
    noticeField(state,sample,0);
    return noticeField(state,sample,2000)?.text ?? "";
  }
  assert.match(recall(home),/Now it feels like home/);
  assert.doesNotMatch(recall({...home,timestamp:0}),/Now it feels like home/);
  assert.doesNotMatch(recall({...home,position:{x:42,z:0}}),/Now it feels like home/);
});

test("only water discoveries can become dive memories, with one local lookup per observation", () => {
  const state = createFieldAttention();
  const site = {key:"pool", entrance:{x:1,z:0,layer:"water"}} as WildsDiscoverySiteProjection;
  const memory = {id:"first",kind:"discovered" as const,subjectId:"shore",label:"Shore",timestamp:1,position:{x:1,z:0}};
  let reads = 0;
  const scene: FieldObservation = {...observation, travel:"swim",trails:()=>{reads++;return [site];},shared:[memory]};
  noticeField(state,scene,0);
  assert.equal(noticeField(state,scene,2000),null);
  assert.equal(reads,1);
  const found = {...memory,id:"second",subjectId:"pool",timestamp:2};
  assert.equal(noticeField(state,{...scene,shared:[memory,found]},4000)?.key,"place:second");
  assert.equal(reads,2);
  const reopened = createFieldAttention();
  const back = {...scene,shared:[memory,found]};
  noticeField(reopened,back,0);
  assert.match(noticeField(reopened,back,2000)?.text ?? "",/remember this dive/);
});

test('a blocked step teaches only the current leader and never persists as a saved observation',async()=>{
  const {recentTrailContact}=await import('../src/features/play/wilds-trail-guidance');
  const base={...initialPlayState,player:{x:-94,z:-235.5}};
  const pulse=deriveKaiKlokMoment({occurredAt:"2026-12-14T12:00:00.000Z",authority:"local"}).uPulse;
  const state=applyWildsInput(base,{type:"move",direction:"north",kaiUPulse:pulse});
  const leader=state.selectedAssetId!;
  assert.deepEqual(state.player,base.player);
  assert.equal(recentTrailContact(state.player,leader,pulse)?.kind,"swim");
  assert.equal(recentTrailContact(state.player,"other",pulse),undefined);
  assert.equal(recentTrailContact(state.player,leader,pulse+2_000_000),undefined);
  assert.equal(recentTrailContact({...state.player},leader,pulse),undefined);
  const memory=createFieldAttention();
  const shore={...observation,barrier:{kind:"swim" as const,potential:false}};
  assert.match(noticeField(memory,shore,0)!.text,/swimmer/);
  assert.equal(noticeField(memory,shore,55000),null);
  assert.notEqual(noticeField(createFieldAttention(),{...shore,capabilities:["swim"]},0)?.key,"guide:swim");
  const mountain=noticeField(memory,{...shore,barrier:{kind:"climb",potential:true}},67000);
  assert.match(mountain!.text,/right now.*climber/);
});

test('a submerged edge points at measured water and never invents an opening',()=>{
  const view={...observation,travel:"swim" as const,barrier:{kind:"climb" as const,potential:false}};
  const edge=noticeField(createFieldAttention(),view,0)!;
  assert.equal(edge.key,"guide:wall");
  assert.doesNotMatch(edge.text,/climber|north|south|east|west/);
  const water={x:-1,z:0,direction:"west"};
  const cue=noticeField(createFieldAttention(),{...view,barrier:{...view.barrier,water}},0)!;
  assert.equal(cue.target,water);
  assert.match(cue.text,/west/);
});

test("Bond only responds once to an accepted action on the exact leader, never a restore or cooldown rejection",()=>{
  const held = restorePlayState(serializePlayState(initialPlayState));
  const id = held.inventory[0]!.id;
  const signal = createBondResponse();
  signal.request(id,held.bondCooldowns[id],10);
  const input = {type:"train",assetId:id,at:"2026-12-14T12:00:00.000Z"} as const;
  const after = applyWildsInput({...held,energy:100},input);
  const until = after.bondCooldowns[id];
  assert.ok(until);
  assert.equal(signal.claim("other",until,2500),undefined);
  assert.equal(signal.claim(id,until,2501)?.moment,Date.parse(until));
  assert.equal(signal.claim(id,until,2502),undefined);
  assert.equal(createBondResponse().claim(id,until,10),undefined);
  signal.request(id,until,3000);
  assert.equal(signal.claim(id,applyWildsInput(after,input).bondCooldowns[id],3010),undefined);
  signal.request(id,undefined,10);
  assert.equal(signal.claim(id,until,60000),undefined);
});

test("Bond follows a sentence without waiting for ambient cooldown and responds to the moment",()=>{
  const bank = new Set<string>([...Object.values(fieldLines).flat(),...fieldMomentLines]);
  const memory = createFieldAttention();
  noticeField(memory,observation,0);
  const before = noticeField(memory,observation,1500);
  assert.ok(before);
  const cold = noticeField(memory,{...observation,weather:"snow"},4400,123);
  assert.equal(cold?.key,"bond");
  assert.match(cold!.text,/warm/);
  assert.ok(bank.has(cold!.text));
  assert.equal(noticeField(memory,observation,4500),null);
  let previous = cold!.text;
  for(let i=0;i<30;i++){
    const line=noticeField(memory,{...observation,quiet:i>15},600000*(i+1),1542+i)!;
    assert.equal(line.key,"bond");
    assert.ok(bank.has(line.text),line.text);
    assert.notEqual(line.text,previous);
    previous=line.text;
  }
});

test("a work explanation waits for its own speaker, expires and never repeats on rapid taps", () => {
  const memory=createFieldAttention(), reply=createWorkReply();
  reply.request("one","tired",10);
  assert.match(reply.take("one",900,memory)!.text,/too tired/);
  reply.request("one","tired",910);
  assert.equal(reply.take("one",920,memory),undefined);
  reply.request("one","injured",930);
  assert.equal(reply.take("two",950,memory),undefined);
  reply.request("one","quarry",1000);
  assert.equal(reply.take("one",15000,memory),undefined);
  reply.request("one","lumber",15001);
  reply.clear();
  assert.equal(reply.pending(),false);
});

test("the first walk teaches scanning and the first hint teaches the real interaction",()=>{
  const novice={...observation,learning:true};
  const state=createFieldAttention();
  noticeField(state,novice,0);
  assert.match(noticeField(state,novice,2000)!.text,/tap the ground to scan/i);
  assert.match(noticeField(state,{...novice,signal:{key:"bird",medium:"air",point:{x:1,z:1}}},18000)!.text,/tap the signal in the air/i);
  assert.equal(noticeField(state,{...novice,signal:{key:"bird",medium:"air",point:{x:1,z:1}}},19000),null);
});

test("a shared hand or lap returns as a specific memory at its own location",()=>{
  for (const [kind,subjectId,pattern] of [["home","lantern:bench",/hand|lantern/i],["home","river:bench",/river 31/i],
    ["discovered","higher:table",/higher or lower/i],["discovered","circuit:trail",/finish|circuit/i]] as const) {
    const state=createFieldAttention();
    const shared=[{kind,subjectId,id:subjectId,position:{x:1,z:0},label:"untrusted",timestamp:15}];
    const view={...observation,shared,returning:true};
    noticeField(state,view,0);
    const recall=noticeField(state,view,2000)!;
    assert.match(recall.text,pattern);
    assert.doesNotMatch(recall.text,/untrusted|rested|roof/i);
    assert.equal(recall.tone,"soft");
    assert.equal(noticeField(state,view,40000),null);
  }
});
