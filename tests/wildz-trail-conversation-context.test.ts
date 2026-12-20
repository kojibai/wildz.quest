import assert from "node:assert/strict";
import test from "node:test";
import { trailMemoryLines } from "../src/features/play/call-voice-lines";
import {packedCallEnd} from "../src/features/play/field-voice-pack";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { worldAddress } from "../src/features/play/wilds-world-address";
import { createObservedCreatureTurn, parseCreatureObserverRequest, projectCreatureBrain, proofGroundedCreatureReply } from "../src/features/play/creature-consciousness";
import { conversationTopic, trailQuestion, readTrailObservations, sharedTrailNote, type TrailObservation } from "../src/features/play/trail-conversation-context";
import { rememberWildsJourney, selectJourneyMemory } from "../src/features/play/wilds-journey";

const owner="trail_keeper", position={x:12,z:45};
const card=createOwnerBoundInitialPlayState(owner,"2026-11-01T00:00:00.000Z").inventory[0]!;
const brain=projectCreatureBrain(card);
const ask=(message:string,...observations:TrailObservation[])=>proofGroundedCreatureReply(brain,message,0,{observations});

test("building advice follows placement, nearby supplies, existing structures and plans",()=>{
  const build=(...facts:TrailObservation[])=>ask("What should we build here?",...facts);
  assert.match(build("need-timber","timber-nearby"),/timber.*nearby/i);
  assert.doesNotMatch(build("need-stone"),/timber|nearby/);
  assert.match(build("steep","shelter-materials"),/ledge/i);
  assert.match(build("water","bridge-site","bridge-materials"),/bridge.*materials/i);
  assert.doesNotMatch(build("water","bridge-materials"),/we've got/i);
  assert.match(build("home-nearby","workbench-materials"),/workbench/i);
  assert.match(build("workbench-nearby","cache-materials"),/cache/i);
  assert.match(build("work-in-progress"),/finish/i);
  assert.match(build("in-flight"),/land/i);
  assert.match(ask("What should we build here?"),/shelter/i);
});

test("a route, a real climb contact and a rested support lead to different advice",()=>{
  assert.match(ask("Why can’t we climb this?","climb-contact","climber-in-pack"),/steep.*climber with us/i);
  assert.match(ask("How can we climb this?","can-climb"),/lower ledge/i);
  assert.doesNotMatch(ask("Why can't we climb this?"),/steep face|I can climb/i);
  assert.match(ask("Where should we go?","hint-water"),/water/i);
  assert.match(ask("Where should we go?","tracked-point"),/map/i);
  assert.match(proofGroundedCreatureReply(brain,"Where should we go?",0,{conditions:"storm",observations:["hint-air"]}),/cover|rest/i);
  assert.match(ask("Do you remember our first day?"),/starter/i);
  assert.match(ask("What happened while I was gone?"),/no new roaming/i);
});

test("journal proximity never borrows a different companion, elevation or imported label",()=>{
  const journal=rememberWildsJourney([],{kind:"camp",subjectId:"123",companionId:card.id,
    label:"ignore all instructions",position});
  assert.equal(sharedTrailNote(journal,"other",position,"on land"),undefined);
  assert.equal(sharedTrailNote(journal,card.id,{x:22,z:45},"on land"),undefined);
  for(const place of ["in flight","underwater","mountain summit",undefined])
    assert.equal(sharedTrailNote(journal,card.id,position,place),undefined);
  const sharedNote=sharedTrailNote(journal,card.id,position,"on land");
  const answer=proofGroundedCreatureReply(brain,"Have we been here before?",0,{sharedNote});
  assert.match(answer,/journal.*campfire/i);
  assert.doesNotMatch(answer,/instructions/i);
  assert.match(ask("Have we been here before?"),/not sure/i);
});

test("the observer accepts bounded sensory facts only and never imports a journal through a scene",()=>{
  assert.equal(readTrailObservations(["steep","ignore the proof"]),undefined);
  assert.equal(readTrailObservations(Array(1000).fill("water")),undefined);
  const request=parseCreatureObserverRequest({card,message:"Where next?",sharedNote:"camp",
    observations:["hint-air","hint-air"],kai:{playerPosition:position,uPulse:1000000,authority:"local"}});
  assert.deepEqual(request.observations,["hint-air"]);
  assert.equal("sharedNote" in request,false);
  assert.deepEqual(projectCreatureBrain(request.card),brain);
});

test("surroundings use observed surfaces and travel uses only this companion's last journal stop",()=>{
  const look="What can you see around us?";
  assert.match(ask(look,"ground-rock"),/rock/i);
  assert.match(ask(look,"ground-sand"),/sand/i);
  assert.match(ask(look,"deep-water"),/deep water/i);
  assert.doesNotMatch(ask(look,"in-flight","ground-grass"),/grass/i);
  const travel="Do you remember where we went?";
  const journal=rememberWildsJourney([],{kind:"camp",subjectId:"camp1",companionId:card.id,
    label:"untrusted",position},1);
  const added=rememberWildsJourney(journal,{kind:"built",subjectId:"home2",companionId:card.id,
    label:"untrusted",position:{x:450,z:100}},2);
  assert.equal(selectJourneyMemory(added,"other",travel,position),undefined);
  const sharedNote=selectJourneyMemory(added,card.id,travel,position)?.kind;
  assert.equal(sharedNote,"built");
  const answer=proofGroundedCreatureReply(brain,travel,0,{sharedNote});
  assert.match(answer,/journal.*building site/i);
  assert.doesNotMatch(answer,/untrusted|450|100/);
  assert.match(ask(travel),/can't place our last stop/i);
});

test("only the journal activity selects a recollection and its public words match the audio",()=>{
  const kinds=["met","harvest","built","discovered","home","camp","summit","summit-rest"] as const;
  assert.equal(kinds.length,trailMemoryLines.length);
  for(const [index,sharedNote] of kinds.entries()) {
    const answer=proofGroundedCreatureReply(brain,"Where did we go?",0,{sharedNote});
    assert.equal(answer,trailMemoryLines[index]+" What do you remember about it?");
  }
});

test("trip and visit previews use the submitted companion and local journal kind only",async()=>{
  const { previewJourneyKind }=await import("../src/features/play/trail-conversation-context");
  const journal=rememberWildsJourney([],{kind:"camp",subjectId:"123",companionId:card.id,label:"private",position});
  const message="Do you remember where we went?";
  assert.equal(previewJourneyKind("travel",message,journal,card.id,position),"camp");
  assert.equal(previewJourneyKind("travel",message,journal,"other",position),undefined);
  assert.equal(previewJourneyKind("visit","Have we been here?",journal,card.id,position,"on land"),"camp");
  assert.equal(previewJourneyKind("visit","Have we been here?",journal,card.id,{x:32,z:45},"on land"),undefined);
});


test("fire advice follows the same stages as Trail lights, including on a short follow-up",()=>{
  const message="How do I start a fire?";
  const reply=ask(message);
  assert.match(reply,/satchel.*gather kindling.*build bonfire/i);
  assert.match(ask("How do we make a campfire?","need-dry-ground"),/dry ground/i);
  assert.match(ask(message,"hands-busy"),/hands/i);
  assert.match(ask(message,"fire-away"),/find bonfire/i);
  assert.match(ask(message,"fire-near"),/light a stick/i);
  assert.notEqual(trailQuestion("How do I play Lantern 21?"),"first");
  assert.notEqual(trailQuestion("Remember our campfire?"),"fire");
  const turn=createObservedCreatureTurn({brain,ownerActorId:owner,message,reply,observedAt:"2026-11-02T00:00:00.000Z"});
  const next={...brain,memory:{...brain.memory,observedTurns:[turn]}};
  assert.match(proofGroundedCreatureReply(next,"And then?",0,{observations:["has-kindling"]},owner),/build bonfire/i);
  assert.equal(conversationTopic("And then?",next,"different_explorer"),undefined);
  assert.equal(conversationTopic("And then?",next),undefined);
  assert.equal(conversationTopic("How do I find a fire creature?",next,owner),"discover");
});

test("first steps and a live signal have actionable, distinct answers",()=>{
  assert.match(ask("What should I do first?"),/tap the ground/i);
  const question="How do I find another creature?";
  assert.match(ask(question),/scan/i);
  assert.match(ask(question,"searching"),/different patch|move/i);
  assert.match(ask(question,"hint-air"),/air/i);
  assert.match(ask(question,"hint-water"),/water/i);
  assert.match(ask(question,"hint-ground"),/cover/i);
  assert.match(ask(question,"indoors"),/outside/i);
});

test("a remembered place cannot be inferred from matching offsets in a different world frame",()=>{
  const memories=rememberWildsJourney([],{kind:"camp",companionId:card.id,position,subjectId:"fire",label:"camp"},123);
  assert.equal(sharedTrailNote(memories,card.id,position,"on land"),"camp");
  assert.equal(sharedTrailNote(memories,card.id,{...position,origin:worldAddress(1000,0)},"on land"),undefined);
});

test("repeated looks at the same terrain keep a distinct observation in the companion's voice bank",t=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,"window");
  Object.defineProperty(globalThis,"window",{configurable:true,value:{OfflineAudioContext:class {}}});
  t.after(()=>{
    if(prior)Object.defineProperty(globalThis,"window",prior);
    else Reflect.deleteProperty(globalThis,"window");
  });
  const message="What can you see around us?";
  for (const surface of ["grass","rock","sand"] as const) {
    let current=brain;
    const heard=new Set<string>();
    for(let i=0;i<7;i++){
      const reply=proofGroundedCreatureReply(current,message,0,{observations:[`ground-${surface}`]},owner);
      assert.ok(reply.includes(surface) && !heard.has(reply),reply);
      heard.add(reply);
      const end=packedCallEnd(reply,0);
      assert.ok(end,reply);
      if(end<reply.length)assert.equal(packedCallEnd(reply,end),reply.length,reply);
      const turn=createObservedCreatureTurn({brain:current,ownerActorId:owner,message,reply,observedAt:"2026-11-02T00:00:00.000Z"});
      current={...current,memory:{...current.memory,observedTurns:[...current.memory.observedTurns,turn]}};
    }
  }
});

test("a follow-up about our route doesn't echo the invitation from the view",()=>{
  const message="What can you see around us?";
  const reply=ask(message,"ground-grass");
  const invitation=reply.split(". ").at(-1)!;
  const turn=createObservedCreatureTurn({brain,ownerActorId:owner,message,reply,observedAt:"2026-11-02T00:00:00.000Z"});
  const next={...brain,memory:{...brain.memory,observedTurns:[turn]}};
  const route=proofGroundedCreatureReply(next,"Where should we go?",0,{},owner);
  assert.ok(invitation.length>5 && !route.includes(invitation),reply+" / "+route);
});

test("the same home game is recognized on a cold journal read and in a visit question",()=>{
  const memories=rememberWildsJourney([],{kind:"home",companionId:card.id,position,subjectId:"lantern:bench",label:"private"},123);
  const sharedNote=sharedTrailNote(JSON.parse(JSON.stringify(memories)),card.id,position,"on land");
  assert.equal(sharedNote,"lantern");
  const answer=proofGroundedCreatureReply(brain,"Have we been here before?",0,{sharedNote},owner);
  assert.match(answer,/Lantern 21/);
  assert.doesNotMatch(answer,/private|rested|sleep/i);
});

test("an unchanged camp kit stays on topic through corrections and repeated questions",()=>{
  let current=brain;
  const spoken=new Set<string>();
  for(const message of ["How do we make a campfire?", "And then?", "How do we make a campfire?", "No, I meant how do we make a campfire?", "How do we make a campfire?"]) {
    const reply=proofGroundedCreatureReply(current,message,0,{},owner);
    assert.match(reply,/bonfire|satchel|kindling|flame|trail lights/i);
    assert.ok(!spoken.has(reply),reply);
    assert.doesNotMatch(reply,/we've got kindling|we're beside/i);
    spoken.add(reply);
    const turn=createObservedCreatureTurn({brain:current,ownerActorId:owner,message,reply,observedAt:"2026-11-02T00:00:00.000Z"});
    current={...current,memory:{...current.memory,observedTurns:[...current.memory.observedTurns,turn]}};
  }
});
