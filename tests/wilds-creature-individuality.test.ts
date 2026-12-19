import test from "node:test";
import assert from "node:assert/strict";
import { createObservedCreatureTurn, directCreatureReply, projectCreatureBrain, proofGroundedCreatureReply } from "../src/features/play/creature-consciousness";
import { trailDelivery } from "../src/features/play/creature-voice-expression";
import { createListeningPose } from "../src/features/play/call-expression";
import { invitationCue, stormInvitation } from "../src/features/play/creature-conversation";
import { callDetails } from "../src/features/play/creature-call-lines";
import { favoriteInterest } from "../src/features/play/creature-interests";
import { applyWildsInput, initialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { sealCollectedCard, verifyAnyWildsCard } from "../src/features/play/portable-card";
import { createFieldAttention, noticeField, type FieldObservation } from "../src/features/play/wilds-field-reaction";
import { trailCharacter } from "../src/features/play/companion-presence";
import { emptyAdventureCondition } from "../src/features/play/adventure/card-condition";
import type { WildsDiscoverySiteProjection } from "../src/features/play/wilds-discovery-sites";

const starter=initialPlayState.inventory[0]!;
const owner=starter.manifest.ownerReceizId;
const brain=projectCreatureBrain(starter);

test("same species, same scene, different conversations and attention spans without model access",()=>{
  const replies=new Set<string>(), spans=new Set<number>(), interests=new Set<string>();
  const voices=new Set<string>(),storms=new Set<string>(),checks=new Set<string>(),hellos=new Set<string>();
  for (let i=0;i<48;i++) {
    const card=sealCollectedCard({formId:"mintcub-1",ownerReceizId:owner,encounterId:"voice:"+i,
      capturedAt:new Date(Date.parse(starter.manifest.capturedAt)+i*10000).toISOString()});
    const subject=projectCreatureBrain(card);
    const cold=projectCreatureBrain(JSON.parse(JSON.stringify(card)));
    const prompts=["Hello","What do you like?","How are you feeling?","What do you want to do?","Can you hear me?"];
    const lines=prompts.map(message=>{
      const reply=directCreatureReply(subject,message,42,{},owner);
      assert.ok(reply,message);
      assert.equal(reply,proofGroundedCreatureReply(cold,message,42,{},owner));
      return reply;
    });
    const seed=subject.performance.neuralInterface.seed;
    voices.add(JSON.stringify(trailDelivery(0,.8,undefined,seed)));
    const storm=directCreatureReply(subject,"Let's play",0,{conditions:"storm"},owner);
    assert.ok(storm);
    const concern=stormInvitation(storm);
    assert.ok(concern,storm);
    const explanation=directCreatureReply(subject,"Why?",0,{conditions:"storm",turnCue:invitationCue(storm)},owner);
    assert.ok(explanation?.startsWith(concern.why),explanation);
    storms.add(storm+" "+explanation);
    hellos.add(lines[0]!);
    checks.add(lines[4]!);
    replies.add(lines.join(" "));
    spans.add(trailCharacter(card,emptyAdventureCondition(card.id)).attentionSpan);
    interests.add(favoriteInterest(subject.performance.neuralInterface.seed).place);
  }
  assert.equal(replies.size,48);
  assert.equal(voices.size,48);
  assert.ok(storms.size>=30,String(storms.size));
  assert.ok(hellos.size>=20,String(hellos.size));
  assert.ok(checks.size>=20,String(checks.size));
  assert.ok(spans.size>30);
  assert.equal(interests.size,6);
});

test("an invitation survives real card append and cold reopen, with no inherited conversation after transfer",()=>{
  let state=structuredClone(initialPlayState);
  const ask=(message:string)=>{
    const card=state.inventory[0]!;
    const current=projectCreatureBrain(card);
    const reply=proofGroundedCreatureReply(current,message,0,{},owner);
    const turn=createObservedCreatureTurn({brain:current,message,reply,ownerActorId:owner,observer:"receiz-twin-local",
      observedAt:new Date(Date.parse(card.proof.sealedAt)+10000).toISOString()});
    state=restorePlayState(serializePlayState(applyWildsInput(state,{type:"record-creature-observation",turn})),owner);
    assert.ok(verifyAnyWildsCard(state.inventory[0]!).ok);
    assert.equal(projectCreatureBrain(state.inventory[0]!).memory.observedTurns.at(-1)?.digest,turn.digest);
    return reply;
  };
  assert.match(ask("I love echoes."),/echo game/);
  const reopened=projectCreatureBrain(state.inventory[0]!);
  assert.doesNotMatch(proofGroundedCreatureReply(reopened,"why?",0,{},"other.keeper"),/turn shy/);
  assert.doesNotMatch(proofGroundedCreatureReply(reopened,"What do you remember?",0,{},"other.keeper"),/I love echoes/);
  assert.match(proofGroundedCreatureReply(reopened,"yes",0,{conditions:"storm"},owner),/cover/);
  assert.match(ask("why?"),/turn shy/);
  assert.match(ask("yes"),/hum first/);
  ask("Avoid echoes.");
  assert.doesNotMatch(ask("What do you want to do?"),/echo/);
});

test("an exact older event beats a newer partial match and ties favor the latest event",()=>{
  const livedEvents=["A silver pine beside a stream.","A silver pine on a hill.","A silver stone."].map((summary,i)=>
    ({summary,digest:String(i),occurredAt:"",kind:"explore"}));
  const subject={...brain,memory:{...brain.memory,continuity:{livedEvents,locationId:"grove",status:"paused" as const,
    eventHead:null,relationships:[],discoveries:[],keepsakes:[]}}};
  assert.match(proofGroundedCreatureReply(subject,"Do you remember the silver pine?"),/pine on a hill/);
});

test("a curiosity can break a close trail choice, without overruling a request or a refusal",()=>{
  const companion=trailCharacter(starter,emptyAdventureCondition(starter.id));
  const seed=brain.performance.neuralInterface.seed;
  const favorite=favoriteInterest(seed).place;
  const near=favorite==="ruin" ? "cave" : "ruin";
  const trails=[near,favorite].map((family,index)=>({family,key:family,routes:[],entrance:{x:10+index,z:0,layer:"ground"}} as unknown as WildsDiscoverySiteProjection));
  const view:FieldObservation={seed,companion,player:{x:0,z:0},travel:"ground",firstName:"",quiet:false,weather:"dry",
    fatigue:0,injuries:0,stage:1,nearby:[],trails,visited:new Set(),capabilities:[],shared:[],returning:false};
  const offer=(options:Partial<NonNullable<FieldObservation["interests"]>>)=>{
    const memory=createFieldAttention();
    const interests={snow:false,wildlife:false,preferred:undefined,avoid:undefined,peaks:0,camps:0,discoveries:0,gesture:"",...options};
    noticeField(memory,view,0);
    return noticeField(memory,{...view,interests},2000)?.route?.companionSite;
  };
  assert.equal(offer({}),favorite);
  assert.equal(offer({preferred:near}),near);
  assert.equal(offer({avoid:new Set([favorite])}),near);
});

test("only a known live invitation can answer a follow-up before admission, with no new memory",async()=>{
  const {interests}=await import("../src/features/play/creature-interest-lines");
  const before=JSON.stringify(brain.memory);
  assert.equal(invitationCue("Send private words."),undefined);
  for(const interest of interests){
    const turnCue=invitationCue("My turn to choose! "+interest.offer);
    assert.equal(turnCue,interest.offer);
    assert.equal(directCreatureReply(brain,"Why?",0,{turnCue},owner),interest.why);
    assert.equal(directCreatureReply(brain,"Yes!",0,{turnCue},owner),interest.yes);
    assert.equal(directCreatureReply(brain,"What do you remember?",0,{turnCue},owner),
      directCreatureReply(brain,"What do you remember?",0,{},owner));
  }
  assert.equal(JSON.stringify(brain.memory),before);
});

test("a storm response follows the exact offer across cold reopen and accepts only known combinations",()=>{
  const offers=callDetails.map(item=>item.storm+" "+item.cover);
  const replies=new Set<string>();
  for (const line of offers) {
    const turn=createObservedCreatureTurn({brain,message:"Let's play",reply:line,ownerActorId:owner,observer:"receiz-twin-local",
      observedAt:new Date(Date.parse(starter.proof.sealedAt)+10000).toISOString()});
    const state=applyWildsInput(structuredClone(initialPlayState),{type:"record-creature-observation",turn});
    const restored=restorePlayState(serializePlayState(state),owner).inventory[0]!;
    const reopened=projectCreatureBrain(restored);
    const answer=directCreatureReply(reopened,"Why?",0,{conditions:"storm"},owner);
    assert.ok(answer);
    assert.ok(answer.startsWith(stormInvitation(line)!.why));
    replies.add(answer);
    assert.equal(stormInvitation(line+" Other words."),undefined);
    assert.equal(stormInvitation("Private "+line),undefined);
  }
  assert.equal(replies.size,6);
  assert.notEqual(createListeningPose(1).depth,createListeningPose(1+(99<<17)).depth);
});

test("a preference does not use up the next play invitation while a turn is pending",()=>{
  for (let seed=0;seed<128;seed++) {
    const subject={...brain,performance:{...brain.performance,neuralInterface:{...brain.performance.neuralInterface,seed}}};
    const preference=directCreatureReply(subject,"What do you like?",0,{},owner)!;
    const suggestion=directCreatureReply(subject,"What do you want to do?",0,{},owner)!;
    assert.ok(preference && suggestion);
    assert.ok(!preference.endsWith(favoriteInterest(seed).offer));
    assert.notEqual(preference,suggestion);
  }
});

test("one player's companions avoid public wording collisions across a full set of first calls",async()=>{
  const {createCallRepertoire}=await import("../src/features/play/field-voice-pack");
  const subjects=Array.from({length:48},(_,i)=>projectCreatureBrain(sealCollectedCard({
    formId:"mintcub-1",ownerReceizId:owner,encounterId:"voice:"+i,
    capturedAt:new Date(Date.parse(starter.manifest.capturedAt)+i*10000).toISOString()
  })));
  const prompts=["Hello","How are you?","Can you hear me?","What do you like?","What do you want to do?","Why?"];
  for (const conditions of ["dry","rain","storm","snowstorm","heat","frost","underwater","shelter","snow"] as const) {
    const session=createCallRepertoire();
    const seen=prompts.map(()=>new Set<string>());
    for (const subject of subjects) {
      let turnCue:ReturnType<typeof invitationCue>;
      for (const [index,message] of prompts.entries()) {
        const scene={conditions,turnCue,mayAskName:true};
        const reply=directCreatureReply(subject,message,42,scene,owner,session.recent);
        assert.ok(reply,message);
        assert.equal(reply,directCreatureReply(subject,message,42,scene,owner,session.recent),"preview cannot reserve words");
        if (index===4) turnCue=invitationCue(reply);
        session.heard(reply);
        assert.ok(session.recent.has(reply),"missing public audio for "+reply);
        assert.ok(!seen[index]!.has(reply),conditions+" "+message+" repeated "+reply);
        seen[index]!.add(reply);
      }
      assert.equal(subject.memory.observedTurns.length,0);
    }
  }
});

test("the session excludes public phrases only and cannot carry names or recall into another profile",async()=>{
  const {createCallRepertoire}=await import("../src/features/play/field-voice-pack");
  const session=createCallRepertoire();
  session.heard("I can hear you just fine. Hello there.");
  session.heard("I can hear you just fine. My private nickname is Fern.");
  session.heard("You said, “I can hear you just fine.”");
  assert.deepEqual([...session.recent],["I can hear you just fine. Hello there."]);
  assert.equal(createCallRepertoire().recent.size,0);
});
