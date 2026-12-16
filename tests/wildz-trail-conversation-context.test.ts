import assert from "node:assert/strict";
import test from "node:test";
import { trailMemoryLines } from "../src/features/play/call-voice-lines";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { parseCreatureObserverRequest, projectCreatureBrain, proofGroundedCreatureReply } from "../src/features/play/creature-consciousness";
import { readTrailObservations, sharedTrailNote, type TrailObservation } from "../src/features/play/trail-conversation-context";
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
